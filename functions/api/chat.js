// POST /api/chat: builds the tutor prompt, streams the model reply as SSE.
// Request validation and rate limiting are added in the next phase.
import { buildSystemPrompt } from './build-prompt.js';
import { ModelError, streamChat } from './model-adapter.js';

const DEFAULT_MODEL = 'gemini-3.8-flash';

const jsonError = (error, code, status) => Response.json({ error, code }, { status });

const sse = (payload) => new TextEncoder().encode(`data: ${payload}\n\n`);

export async function onRequestPost({ request, env, streamImpl = streamChat }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonError('Invalid JSON', 'bad_request', 400);
  }
  if (!Array.isArray(body?.messages) || body.messages.length === 0) {
    return jsonError('messages required', 'bad_request', 400);
  }
  if (!env?.GEMINI_API_KEY) {
    console.error('GEMINI_API_KEY is not configured');
    return jsonError('The tutor is not available right now.', 'not_configured', 503);
  }

  const iterator = streamImpl({
    apiKey: env.GEMINI_API_KEY,
    model: env.MODEL || DEFAULT_MODEL,
    system: buildSystemPrompt({ topic: body.topic, level: body.level }),
    messages: body.messages,
    signal: request.signal,
  })[Symbol.asyncIterator]();

  // Pull the first delta before replying so upstream failures get a real HTTP status.
  let first;
  try {
    first = await iterator.next();
  } catch (err) {
    if (err instanceof ModelError) {
      console.error(`model error: ${err.code} ${err.message}`);
      const message = err.code === 'quota_exhausted'
        ? 'The tutor is resting for today. Please try again tomorrow.'
        : err.code === 'blocked'
          ? 'That message could not be processed. Try rephrasing it.'
          : 'The tutor is having trouble. Please try again.';
      return jsonError(message, err.code, err.status);
    }
    throw err;
  }

  const stream = new ReadableStream({
    async start(controller) {
      try {
        let step = first;
        while (!step.done) {
          controller.enqueue(sse(JSON.stringify({ delta: step.value })));
          step = await iterator.next();
        }
        controller.enqueue(sse('[DONE]'));
      } catch (err) {
        console.error(`stream error: ${err.message}`);
        controller.enqueue(sse(JSON.stringify({ error: 'The reply was interrupted. Please try again.' })));
      }
      controller.close();
    },
    cancel() {
      iterator.return?.();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
