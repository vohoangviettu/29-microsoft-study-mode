---
title: Study mode web chat
status: pending
created: 2026-12-18
spec: ../../docs/project-spec.md
---

# Study mode web chat

Decisions (defaults approved): Gemini free tier, `*.pages.dev`, no access code, Learn grounding deferred.

| Phase | File | Status | Depends on |
|---|---|---|---|
| 1 Scaffold + chat UI (stub backend) | phase-01-scaffold-chat-ui.md | done (UI not browser-verified) | - |
| 2 Gemini adapter + streaming + prompt | phase-02-gemini-streaming.md | done (no live API call yet) | 1 |
| 3 Validation + rate limit + daily cap | phase-03-limits-and-protection.md | done | 2 |
| 4 Picker, export, a11y polish | phase-04-picker-export-polish.md | done (UI not browser-verified) | 2 |
| 5 Deploy + docs | phase-05-deploy-and-docs.md | pending | 3, 4 |
| 6 Learn doc grounding (optional, deferred) | - | deferred | 5 |

Phases 3 and 4 touch different files (backend vs frontend) and can run in parallel.

## Acceptance criteria
- Public `*.pages.dev` URL works on mobile + desktop, streaming replies.
- Tutor follows study-mode rules (one question at a time, no dumped exam answers).
- Per-IP limit, daily cap, input caps enforced; key never in client/repo.
- Unit tests pass; deploy steps documented.

## Open items
- Free model id verified from docs (gemini-3.8-flash, stable); quota numbers not found, check rate-limits page + do a live call once a key exists.
