import { SYSTEM_PROMPT } from './system-prompt.js';

// Appended last so it carries the most weight with smaller free-tier models.
const REINFORCEMENT =
  'Reminder: keep every reply short. Ask at most ONE question per reply. ' +
  'Never solve homework, quiz or exam questions outright; guide step by step. ' +
  'Never output URLs or links.';

/**
 * Builds the system instruction. Topic and level are optional; callers must
 * pass only allow-listed values (validated in the request layer).
 */
export function buildSystemPrompt({ topic, level } = {}) {
  const parts = [SYSTEM_PROMPT];
  const context = [];
  if (topic) context.push(`Topic: ${topic}.`);
  if (level) context.push(`Learner level: ${level}.`);
  if (context.length) parts.push(`Session context: ${context.join(' ')}`);
  parts.push(REINFORCEMENT);
  return parts.join('\n\n');
}
