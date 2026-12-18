# Phase 2: Gemini adapter + streaming + system prompt

## Requirements
Real tutoring replies via Gemini free tier, streamed to client. Provider isolated in one adapter.

## Files
Create: `functions/api/model-adapter.js`, `functions/api/system-prompt.js`, `scripts/sync-system-prompt.js`, tests. Modify: `functions/api/chat.js`.

## Steps
1. Verify current free Gemini model id + `streamGenerateContent` SSE format (current docs); put id in env `MODEL`.
2. Adapter `streamChat({system, messages})` -> async iterator of text deltas; map errors to 502/503.
3. Sync script extracts agent file body into `system-prompt.js` (single source of truth: `.claude/agents/microsoft-study-mode.md`); drop tool refs and URL-sharing clause (no tools in v1: never emit URLs).
4. Prompt builder appends topic/level.
5. chat.js: build prompt, stream adapter output as SSE.

## Validation
Unit: prompt builder, adapter stream parsing (mocked fetch). Manual: tutor asks one question, refuses exam dump; tune prompt if not.

## Risks
Free model weaker on "don't give answers": test several prompts, reinforce rules at end of system prompt.
