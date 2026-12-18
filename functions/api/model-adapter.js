// Gemini streaming adapter. The only file that knows the provider's wire format,
// so swapping providers means rewriting just this module.

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

/** Error with an HTTP status and stable code the API layer can surface safely. */
export class ModelError extends Error {
  constructor(message, { status = 502, code = 'upstream_error' } = {}) {
    super(message);
    this.name = 'ModelError';
    this.status = status;
    this.code = code;
  }
}

function toGeminiContents(messages) {
  return messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
}

// Parses SSE blocks from a byte stream, yielding each JSON `data:` payload.
async function* readSseJson(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let match;
    while ((match = /\r?\n\r?\n/.exec(buffer))) {
      const block = buffer.slice(0, match.index);
      buffer = buffer.slice(match.index + match[0].length);
      for (const line of block.split(/\r?\n/)) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data) continue;
        try { yield JSON.parse(data); } catch { /* skip malformed chunk */ }
      }
    }
  }
}

/**
 * Streams text deltas for a chat. Throws ModelError on upstream problems.
 * @param {{apiKey: string, model: string, system: string,
 *          messages: {role: string, content: string}[],
 *          signal?: AbortSignal, fetchImpl?: typeof fetch}} opts
 */
export async function* streamChat({ apiKey, model, system, messages, signal, fetchImpl = fetch }) {
  const url = `${API_BASE}/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: toGeminiContents(messages),
        generationConfig: { maxOutputTokens: 700 },
      }),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ModelError('Could not reach the model service', { status: 502, code: 'upstream_unreachable' });
  }

  if (!response.ok) {
    // 429 = free-tier quota/rate limit; do not leak upstream body to clients.
    if (response.status === 429) {
      throw new ModelError('Model quota reached', { status: 503, code: 'quota_exhausted' });
    }
    throw new ModelError(`Model service error (${response.status})`, { status: 502, code: 'upstream_error' });
  }

  let emitted = false;
  for await (const chunk of readSseJson(response.body)) {
    const block = chunk.promptFeedback?.blockReason;
    if (block) throw new ModelError('Message was blocked', { status: 400, code: 'blocked' });

    const candidate = chunk.candidates?.[0];
    const text = (candidate?.content?.parts ?? []).map((p) => p.text ?? '').join('');
    if (text) {
      emitted = true;
      yield text;
    }
    if (candidate?.finishReason === 'SAFETY' && !emitted) {
      throw new ModelError('Reply was blocked', { status: 502, code: 'blocked' });
    }
  }

  if (!emitted) throw new ModelError('Empty reply from model', { status: 502, code: 'empty_reply' });
}
