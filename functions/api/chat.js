// POST /api/chat: validates, rate-limits, builds the tutor prompt, streams the reply as SSE.
import { buildSystemPrompt } from './build-prompt.js';
import { checkLimits } from './limits.js';
import { ModelError, streamChat } from './model-adapter.js';
import { validateChatRequest } from './validate.js';

const DEFAULT_MODEL = 'gemini-3.8-flash';

const LIMIT_MESSAGES = {
  rate_limited: 'You are sending messages too fast. Please wait a bit and try again.',
  daily_cap: 'The tutor is resting for today. Please try again tomorrow.',
  limiter_unavailable: 'The tutor is busy. Please try again shortly.',
};

const jsonError = (error, code, status, headers) =>
  Response.json({ error, code }, { status, headers });

const sse = (payload) => new TextEncoder().encode(`data: ${payload}\n\n`);

export async function onRequestPost({ request, env, streamImpl = streamChat }) {
  // Same-origin only: browsers always send Origin on cross-site POSTs.
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) {
    return jsonError('Forbidden', 'forbidden', 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonError('Invalid JSON', 'bad_request', 400);
  }
  const parsed = validateChatRequest(body);
  if (!parsed.ok) return jsonError(parsed.error, 'bad_request', 400);
  const { messages, topic, level } = parsed.value;

  if (!env?.GEMINI_API_KEY) {
    console.error('GEMINI_API_KEY is not configured');
    return jsonError('The tutor is not available right now.', 'not_configured', 503);
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const limit = await checkLimits({ env, ip });
  if (!limit.allowed) {
    return jsonError(LIMIT_MESSAGES[limit.code], limit.code, limit.status, {
      'Retry-After': String(limit.retryAfter),
    });
  }

  const iterator = streamImpl({
    apiKey: env.GEMINI_API_KEY,
    model: env.MODEL || DEFAULT_MODEL,
    system: buildSystemPrompt({ topic, level }),
    messages,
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
