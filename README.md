# Microsoft Study Mode Chat

Web chat tutor for Microsoft/Azure study. Socratic "study mode": guides with questions instead of handing out answers. Source prompt: `.claude/agents/microsoft-study-mode.md`.

Spec: `docs/project-spec.md`. Plan: `plans/261218-1445-study-mode-web-chat/`.

## Develop

Requires Node >= 20.12.

```
npm install
npm run sync-libs   # copy marked + DOMPurify into public/lib (already committed)
npm run dev         # http://localhost:8788
npm test
```

`public/` is the static site (no build step). `functions/api/chat.js` is the Cloudflare Pages Function behind `POST /api/chat` (streams Gemini replies).

## Browser libraries

`public/lib/` holds browser builds of `marked` and `DOMPurify`, copied from `node_modules` by `npm run sync-libs`. Re-run after upgrading either package.

## Configuration

Create `.dev.vars` (git-ignored) for local dev:

```
GEMINI_API_KEY=your-key
MODEL=gemini-3.8-flash   # optional; see Google AI free-tier models
```

In production set the same as Cloudflare Pages secrets/variables (see deployment guide).

## System prompt

`functions/api/system-prompt.js` is generated from `.claude/agents/microsoft-study-mode.md`. After editing the agent file run `npm run sync-prompt`. The web version drops MCP tool references and never shares URLs.

Gemini free-tier content may be used by Google to improve its products; the UI warns users not to enter personal data.

## Limits

Defaults (override with Pages variables): `RATE_LIMIT_MAX=20` requests per IP per `RATE_LIMIT_WINDOW_SECONDS=600`, `GLOBAL_DAILY_MAX=400` requests per UTC day. Limits use a KV namespace bound as `LIMITS` (local dev: `npm run dev` provides one). Without the binding, limiting is skipped. Cloudflare's free KV plan allows ~1,000 writes/day and each allowed request writes 2 keys, so keep `GLOBAL_DAILY_MAX` at or below 500.

Input limits: 40 messages, 2,000 chars per user message, 4,000 per assistant message, 16,000 total. The browser trims old messages automatically.
