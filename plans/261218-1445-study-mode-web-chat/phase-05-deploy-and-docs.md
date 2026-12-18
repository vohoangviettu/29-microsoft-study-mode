# Phase 5: Deploy + docs

## Files
Create: `docs/deployment-guide.md`, update `README.md`, add `docs/code-standards.md` only if needed.

## Steps
1. User creates Cloudflare account/Pages project and Gemini API key (user action; I never see the key).
2. Set secret `GEMINI_API_KEY`, `MODEL`, KV namespace via wrangler/dashboard.
3. Deploy; smoke test public URL (stream, limits, no key in responses/bundle).
4. Write deployment guide (setup, secrets, limits tuning, swapping provider, access-code fallback).

## Validation
Acceptance criteria in plan.md all met; repo scanned for secrets before commit.

## Rollback
Pages keeps previous deployments; roll back from dashboard.
