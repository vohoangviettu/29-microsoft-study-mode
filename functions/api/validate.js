// Request validation. Returns normalized data only; unknown fields are dropped.
import { LEVELS, LIMITS, TOPICS } from '../../public/study-config.js';

const fail = (error) => ({ ok: false, error });

function optionalChoice(value, allowed, label) {
  if (value === undefined || value === null || value === '') return { value: undefined };
  if (typeof value !== 'string' || !allowed.includes(value)) return { error: `Invalid ${label}` };
  return { value };
}

export function validateChatRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('Invalid request');

  const { messages } = body;
  if (!Array.isArray(messages) || messages.length === 0) return fail('messages required');
  if (messages.length > LIMITS.maxMessages) return fail('Conversation too long. Start a new chat.');

  const clean = [];
  let total = 0;
  for (const m of messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') {
      return fail('Invalid message');
    }
    const content = m.content.trim();
    if (!content) return fail('Empty message');
    const cap = m.role === 'user' ? LIMITS.maxUserChars : LIMITS.maxAssistantChars;
    if (content.length > cap) return fail('Message too long');
    total += content.length;
    clean.push({ role: m.role, content });
  }
  if (total > LIMITS.maxTotalChars) return fail('Conversation too long. Start a new chat.');
  if (clean[clean.length - 1].role !== 'user') return fail('Last message must be from the user');

  const topic = optionalChoice(body.topic, TOPICS, 'topic');
  if (topic.error) return fail(topic.error);
  const level = optionalChoice(body.level, LEVELS, 'level');
  if (level.error) return fail(level.error);

  return { ok: true, value: { messages: clean, topic: topic.value, level: level.value } };
}
