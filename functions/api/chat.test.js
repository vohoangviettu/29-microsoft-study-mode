import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from './build-prompt.js';
import { onRequestPost } from './chat.js';
import { ModelError } from './model-adapter.js';

const post = (body) =>
  new Request('http://x/api/chat', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

const env = { GEMINI_API_KEY: 'k' };
const msgs = { messages: [{ role: 'user', content: 'hi' }] };

async function* ok(...parts) { for (const p of parts) yield p; }
async function* failing(err) { throw err; yield ''; }

describe('buildSystemPrompt', () => {
  it('contains study-mode rules, no tool references, no raw URL sharing', () => {
    const p = buildSystemPrompt();
    expect(p).toContain('DO NOT DO THE USER');
    expect(p).not.toMatch(/microsoft_docs_(search|fetch)/);
    expect(p).not.toContain('https://github.com/microsoftdocs/mcp');
  });

  it('appends topic and level', () => {
    const p = buildSystemPrompt({ topic: 'AZ-104', level: 'beginner' });
    expect(p).toContain('Topic: AZ-104.');
    expect(p).toContain('Learner level: beginner.');
  });
});

describe('POST /api/chat', () => {
  it('streams deltas then [DONE]', async () => {
    const res = await onRequestPost({ request: post(msgs), env, streamImpl: () => ok('Hi ', 'there') });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/event-stream');
    const text = await res.text();
    expect(text).toContain('data: {"delta":"Hi "}');
    expect(text).toContain('data: {"delta":"there"}');
    expect(text.trimEnd().endsWith('data: [DONE]')).toBe(true);
  });

  it('rejects invalid JSON and empty messages with 400', async () => {
    expect((await onRequestPost({ request: post('{nope'), env })).status).toBe(400);
    expect((await onRequestPost({ request: post({ messages: [] }), env })).status).toBe(400);
  });

  it('returns 503 when the API key is missing', async () => {
    const res = await onRequestPost({ request: post(msgs), env: {} });
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('not_configured');
  });

  it('turns an upstream quota error into a friendly 503', async () => {
    const err = new ModelError('q', { status: 503, code: 'quota_exhausted' });
    const res = await onRequestPost({ request: post(msgs), env, streamImpl: () => failing(err) });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toContain('tomorrow');
  });

  it('does not leak raw upstream error text', async () => {
    const err = new ModelError('secret upstream detail', { status: 502, code: 'upstream_error' });
    const res = await onRequestPost({ request: post(msgs), env, streamImpl: () => failing(err) });
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain('secret');
  });
});
