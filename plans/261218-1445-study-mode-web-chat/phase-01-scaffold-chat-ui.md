# Phase 1: Scaffold + chat UI

## Requirements
Static chat page working end to end against a stub `/api/chat` that streams canned SSE.

## Files
Create: `package.json` (vitest, wrangler dev deps), `wrangler.toml`, `.gitignore`, `public/index.html`, `public/app.js`, `public/styles.css`, `public/vendor/` (marked, DOMPurify), `functions/api/chat.js` (stub), `README.md`.

## Steps
1. Init project, `.gitignore` (node_modules, .dev.vars, .wrangler).
2. Build UI: header, message list (aria-live), textarea (Enter send, Shift+Enter newline), Stop button, disabled-while-streaming.
3. SSE client: parse `data: {"delta"}` and `[DONE]`; render markdown via marked + DOMPurify.
4. localStorage history; New chat clears it.
5. Stub function streams canned text.

## Validation
`wrangler pages dev public` shows streaming chat; refresh keeps history; Stop aborts stream.

## Risks
Vendored libs: pin versions, note in README.
