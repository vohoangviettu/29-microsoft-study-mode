# Phase 3: Validation, rate limit, daily cap

## Files
Create: `functions/api/limits.js`, `functions/api/validate.js`, tests. Modify: `functions/api/chat.js`, `wrangler.toml` (KV binding).

## Steps
1. Validate body: roles, max 20 turns, 2,000 chars/message, 12,000 total, allow-listed topic/level -> 400.
2. Per-IP limiter (KV, 20 req/10 min, 100/day) -> 429 + Retry-After. Limits via env vars.
3. Global daily cap -> 503 friendly message.
4. CORS restricted to site origin; generic error bodies (no upstream leakage).

## Validation
Unit tests for each limit and boundary; manual loop of requests hits 429.

## Risks
KV is eventually consistent: limits approximate, acceptable; document.
