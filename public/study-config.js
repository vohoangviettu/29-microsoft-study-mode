// Shared by the browser UI and the Pages Function so both enforce the same rules.

export const TOPICS = [
  'AZ-900 Azure Fundamentals',
  'AZ-104 Azure Administrator',
  'AZ-204 Azure Developer',
  'Microsoft Entra ID',
  'Bicep and ARM templates',
  'Azure networking',
  'Azure DevOps',
  'Other',
];

export const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

export const LIMITS = {
  maxMessages: 40,        // 20 user/assistant turns
  maxUserChars: 2000,
  maxAssistantChars: 4000,
  maxTotalChars: 16000,
};

/**
 * Returns the most recent messages that fit LIMITS, always starting with a
 * user message. The server rejects over-limit requests, so the client trims first.
 */
export function trimHistory(messages) {
  const kept = [];
  let total = 0;
  for (let i = messages.length - 1; i >= 0 && kept.length < LIMITS.maxMessages; i--) {
    const size = messages[i].content.length;
    if (total + size > LIMITS.maxTotalChars) break;
    total += size;
    kept.unshift(messages[i]);
  }
  while (kept.length && kept[0].role !== 'user') kept.shift();
  return kept;
}
