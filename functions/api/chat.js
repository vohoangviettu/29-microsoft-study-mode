// Stub backend for phase 1: streams a canned tutor reply as SSE.
// Replaced by the real model call in the next phase; the wire format stays the same.

const CANNED_REPLY =
  "Hi, I'm your study-mode tutor (stub reply). Before we dive in: " +
  'what are you studying, and how comfortable are you with it?';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function onRequestPost({ request }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON', code: 'bad_request' }, { status: 400 });
  }
  if (!Array.isArray(body?.messages) || body.messages.length === 0) {
    return Response.json({ error: 'messages required', code: 'bad_request' }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload) => controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
      for (const word of CANNED_REPLY.split(/(?<= )/)) {
        send(JSON.stringify({ delta: word }));
        await sleep(40);
      }
      send('[DONE]');
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
