import { describe, expect, it } from 'vitest';
import { ModelError, streamChat } from './model-adapter.js';

function sseResponse(chunks, status = 200) {
  const body = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
  return new Response(body, { status });
}

const event = (obj) => `data: ${JSON.stringify(obj)}\r\n\r\n`;
const textChunk = (text) => event({ candidates: [{ content: { parts: [{ text }] } }] });

const base = { apiKey: 'k', model: 'm', system: 'sys', messages: [{ role: 'user', content: 'hi' }] };

async function collect(iter) {
  const out = [];
  for await (const t of iter) out.push(t);
  return out;
}

describe('streamChat', () => {
  it('yields text deltas and maps roles, key header, system prompt', async () => {
    let captured;
    const fetchImpl = async (url, init) => {
      captured = { url, init };
      return sseResponse([textChunk('Hel'), textChunk('lo')]);
    };
    const out = await collect(streamChat({
      ...base,
      messages: [
        { role: 'user', content: 'a' },
        { role: 'assistant', content: 'b' },
        { role: 'user', content: 'c' },
      ],
      fetchImpl,
    }));
    expect(out).toEqual(['Hel', 'lo']);
    expect(captured.url).toContain('/models/m:streamGenerateContent?alt=sse');
    expect(captured.url).not.toContain('key=');
    expect(captured.init.headers['x-goog-api-key']).toBe('k');
    const sent = JSON.parse(captured.init.body);
    expect(sent.systemInstruction.parts[0].text).toBe('sys');
    expect(sent.contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);
  });

  it('handles events split across network chunks', async () => {
    const whole = textChunk('split');
    const fetchImpl = async () => sseResponse([whole.slice(0, 10), whole.slice(10)]);
    expect(await collect(streamChat({ ...base, fetchImpl }))).toEqual(['split']);
  });

  it('maps 429 to quota_exhausted (503)', async () => {
    const fetchImpl = async () => new Response('{"secret":"x"}', { status: 429 });
    await expect(collect(streamChat({ ...base, fetchImpl }))).rejects.toMatchObject({
      code: 'quota_exhausted', status: 503,
    });
  });

  it('maps other upstream failures to 502 without leaking the body', async () => {
    const fetchImpl = async () => new Response('internal details', { status: 500 });
    const err = await collect(streamChat({ ...base, fetchImpl })).catch((e) => e);
    expect(err).toBeInstanceOf(ModelError);
    expect(err.status).toBe(502);
    expect(err.message).not.toContain('internal details');
  });

  it('maps network failure to upstream_unreachable', async () => {
    const fetchImpl = async () => { throw new TypeError('network down'); };
    await expect(collect(streamChat({ ...base, fetchImpl }))).rejects.toMatchObject({
      code: 'upstream_unreachable',
    });
  });

  it('rejects blocked prompts', async () => {
    const fetchImpl = async () => sseResponse([event({ promptFeedback: { blockReason: 'SAFETY' } })]);
    await expect(collect(streamChat({ ...base, fetchImpl }))).rejects.toMatchObject({ code: 'blocked' });
  });

  it('errors on an empty reply', async () => {
    const fetchImpl = async () => sseResponse([event({ candidates: [{ finishReason: 'STOP' }] })]);
    await expect(collect(streamChat({ ...base, fetchImpl }))).rejects.toMatchObject({ code: 'empty_reply' });
  });
});
