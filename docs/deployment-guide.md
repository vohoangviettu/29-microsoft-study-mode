# Deployment Guide

Deploys the chat app to Cloudflare Pages (free plan) with a Gemini free-tier key. Commands verified against wrangler 4.86; steps that need your Cloudflare account were not run by the author, so check output at each step.

## Prerequisites

- Node >= 20.12, `npm install` done in the repo.
- Free Cloudflare account.
- Gemini API key from Google AI Studio (free tier). Never commit it or paste it into chats, issues or logs.
- `npx wrangler login` (opens browser, grants wrangler access to your account).

## 1. Create the Pages project

```
npx wrangler pages project create microsoft-study-mode --production-branch main
```

The project name must match `name` in `wrangler.toml`. The site will be `https://microsoft-study-mode.pages.dev` (a suffix is added if the name is taken; use the URL wrangler prints).

## 2. Create the KV namespace (rate limits)

```
npx wrangler kv namespace create LIMITS
```

Copy the printed `id`.

## 3. Add bindings and variables to `wrangler.toml`

When `wrangler.toml` exists for a Pages project it is the source of truth: bindings and variables set only in the dashboard are ignored or locked. Append:

```toml
[[kv_namespaces]]
binding = "LIMITS"
id = "<id from step 2>"

[vars]
MODEL = "gemini-3.8-flash"
RATE_LIMIT_MAX = "20"
RATE_LIMIT_WINDOW_SECONDS = "600"
GLOBAL_DAILY_MAX = "400"
```

Notes:
- The KV id is not a secret and can be committed.
- Do not put the API key in `[vars]` (it would be committed). Use a secret (step 4).
- Keep `GLOBAL_DAILY_MAX` <= 500: the free KV plan allows ~1,000 writes/day and each allowed request writes 2 keys.
- If `npm run dev` complains about a duplicate `LIMITS` binding, remove `--kv LIMITS` from the `dev` script in `package.json`.
- Check the `MODEL` id is still on Google's free tier before deploying (Google changes models often).

## 4. Set the API key secret

```
npx wrangler pages secret put GEMINI_API_KEY --project-name microsoft-study-mode
```

Paste the key when prompted. Secrets are write-only after this.

## 5. Deploy

Run from the repo root so wrangler picks up `functions/` as well as `public/`:

```
npx wrangler pages deploy public --project-name microsoft-study-mode --branch main
```

`--branch main` makes this the production deployment. Other branch names create preview URLs.

## 6. Smoke test

Replace `$URL` with your site URL.

1. Page loads: open `$URL`. Pickers, input and notice are visible.
2. Streaming: send "Hi, I want to learn Azure Storage". A reply streams in and asks one question.
3. Key not exposed: view page source and network responses; the key must appear nowhere.
4. Bad input: `curl -s -X POST $URL/api/chat -H 'Content-Type: application/json' -d '{"messages":[],"topic":"x"}'` returns 400.
5. Cross-origin blocked: `curl -s -X POST $URL/api/chat -H 'Origin: http://evil.example' -H 'Content-Type: application/json' -d '{"messages":[{"role":"user","content":"hi"}]}'` returns 403.
6. Rate limit: send more than `RATE_LIMIT_MAX` valid requests quickly from one IP; the next returns 429 with `Retry-After`. (This spends free Gemini quota; lower `RATE_LIMIT_MAX` temporarily if you prefer.)
7. Tutor behavior: ask an exam-style question; it should guide, not answer outright, and share no links.

## Operations

- **Logs:** `npx wrangler pages deployment tail --project-name microsoft-study-mode`. Logs record error codes only, not message content.
- **Roll back:** Cloudflare dashboard > Workers & Pages > project > Deployments > pick an earlier deployment > Rollback.
- **Change limits or model:** edit `[vars]` in `wrangler.toml`, redeploy.
- **Rotate key:** create a new key in AI Studio, rerun step 4, revoke the old key.
- **Update the tutor prompt:** edit `.claude/agents/microsoft-study-mode.md`, run `npm run sync-prompt`, `npm test`, redeploy.
- **Quota exhausted:** users see "resting for today" (503). The global cap resets at UTC midnight. If Gemini's own quota is hit first, lower `GLOBAL_DAILY_MAX` or change `MODEL`.

## If abuse appears

Limits are per IP and approximate (KV is eventually consistent). Options, in order of effort:
1. Lower `RATE_LIMIT_MAX` and `GLOBAL_DAILY_MAX`.
2. Add a Cloudflare WAF rate-limiting rule or Turnstile in front of `/api/chat`.
3. Add a shared access code checked by `functions/api/chat.js` (not built yet).

## Privacy

Gemini free-tier content may be used by Google to improve its products. The UI tells users not to enter personal data. Switching to a paid Gemini plan or another provider (rewrite `functions/api/model-adapter.js` only) changes that.

## Provider swap

All provider specifics live in `functions/api/model-adapter.js`. Another provider needs a new `streamChat` that yields text deltas and throws `ModelError` for upstream failures; `chat.js` stays unchanged.
