# Microsoft Study Mode Web Chat: Spec (DRAFT for review)

Status: proposal, no code written. Date: 2026-12-18.

## 1. Goal
Web chat bot that delivers the `microsoft-study-mode` tutor (Socratic Microsoft/Azure teaching, see `.claude/agents/microsoft-study-mode.md`) to anyone via browser. Free hosting. Public, rate-limited.

## 2. Non-goals (v1)
- No accounts/login, no server-side chat storage, no database.
- No quiz scoring/progress tracking, no multi-language UI.
- No file uploads, no voice.
- No paid LLM (Claude swap is a later, config-level change).

## 3. Users and key flows
1. Visitor opens page, picks topic (e.g. AZ-900, AZ-104, AZ-204, Entra ID, Bicep, Free text) and level (Beginner/Intermediate/Advanced). Both optional; skipping = tutor asks, defaulting to entry level.
2. Visitor chats. Replies stream token by token, rendered as markdown.
3. Tutor follows study-mode rules: one question at a time, no direct homework answers, brief replies.
4. Visitor can start a new chat (clears local history) or export transcript (copy as markdown).

## 4. Architecture
```
Browser (static HTML/JS)  --POST /api/chat (SSE stream)-->  Cloudflare Pages Function
   localStorage history                                       - validate + rate limit
                                                              - build prompt (system + topic/level + history)
                                                              - call Gemini (streamGenerateContent)
                                                              - optional: Microsoft Learn docs lookup
                                                              - stream text back
```
- **Frontend:** plain HTML + vanilla JS + CSS, no build step. Markdown via a small vendored lib (marked + DOMPurify for sanitizing). Hosted on Cloudflare Pages.
- **Backend:** one Pages Function `functions/api/chat.js`. Holds `GEMINI_API_KEY` as a secret. Never exposed to browser.
- **LLM:** Gemini free tier, behind a single `callModel()` adapter so provider swap touches one file. Model name in env var `MODEL` (exact free-tier model to be verified at build time).
- **Docs grounding (v1.1, optional):** server calls Microsoft Learn search to supply verified links; tutor prompt only allows links returned by it. Endpoint to be verified before building. If unavailable, prompt tells model not to emit URLs (matches agent file behavior).
- **State:** client-only. Full history sent each request; server truncates to last N turns / max chars.

## 5. API contract
`POST /api/chat`
```json
{ "messages": [{"role":"user|assistant","content":"..."}], "topic":"AZ-104", "level":"beginner" }
```
Response: `text/event-stream`, events `data: {"delta":"..."}` and final `data: [DONE]`. Errors: JSON `{error, code}` with 400 (invalid), 429 (rate limit, `Retry-After`), 502 (upstream), 503 (quota exhausted, friendly message).

Limits (configurable): max 40 messages (20 turns), 2,000 chars/user message, 4,000 chars/assistant message, 16,000 chars total, topic/level from allow-list only.

## 6. System prompt
Source of truth: body of the agent file, copied into `functions/api/system-prompt.js` at build time (small script or manual sync; one place only). Server appends: `Topic: X. Level: Y.` (allow-listed values) and a rule that tools are unavailable unless docs grounding is on.

## 7. Abuse and cost protection
- Per-IP rate limit via KV counter (20 req/10 min). A per-IP daily counter was dropped: free KV allows ~1,000 writes/day, and each allowed request writes 2 keys (IP window + global day).
- Global daily request cap in KV; at cap, return 503 "tutor is resting, try tomorrow".
- Input caps above; reject non-allow-listed topic/level.
- CORS locked to the site origin. Optional shared access code (env var) if abuse occurs.
- Prompt-injection stance: user can't change system prompt; model output rendered as sanitized markdown only (no raw HTML).
- Gemini free tier may use prompts for training: show a notice "Do not enter personal/confidential data."

## 8. UI requirements
- Single page, responsive, light/dark via `prefers-color-scheme`.
- Header: title, topic/level selects, New chat button.
- Message list (aria-live), input textarea (Enter send, Shift+Enter newline), disabled while streaming, Stop button.
- Loading/error/rate-limit states with clear text. Keyboard accessible, WCAG AA contrast.

## 9. Repo layout
```
public/            index.html, app.js, styles.css, lib/
functions/api/     chat.js, system-prompt.js, model-adapter.js, limits.js
docs/              project-spec.md, deployment-guide.md (later)
wrangler.toml      Pages config + KV binding
.claude/agents/    existing agent file (prompt source)
README.md
```

## 10. Testing and acceptance
- Unit: request validation, limits, prompt builder (Vitest, run on Node).
- Manual/e2e: streaming works; study-mode behaviors (asks one question, refuses to dump exam answer); rate limit returns 429; key absent from client bundle and responses.
- Accept when: deployed on free Cloudflare plan, public URL works on mobile + desktop, all limits enforced, no secrets in repo, deploy steps documented.

## 11. Delivery phases (to break into tasks after approval)
1. Scaffold + static chat UI against a stub function.
2. Gemini adapter + streaming + system prompt.
3. Validation, rate limit, daily cap.
4. Topic/level picker, export, polish, a11y.
5. Deploy (Cloudflare Pages + secret + KV), deployment guide, README.
6. (Optional) Microsoft Learn docs grounding.

## 12. Risks
- Free-tier quota exhaustion under public traffic: daily cap + friendly message; fallback to access code.
- Free model less strict about "don't give answers": mitigate with prompt reinforcement, test, tune.
- Provider/model free-tier terms change: adapter isolates it.
- Learn endpoint/tool format unverified: phase 6 is optional.

## 13. Open questions
- Site name/domain (default `*.pages.dev`)?
- Keep Gemini default, or want Cloudflare Workers AI to stay single-vendor?
- Is a shared access code wanted from day one?
- Include Microsoft Learn grounding in v1 or defer (spec defers)?
