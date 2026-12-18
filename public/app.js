// Chat client: sends history to /api/chat and renders the streamed SSE reply.
// History and the topic/level choice live only in localStorage; the server is stateless.
import { LEVELS, TOPICS, trimHistory } from './study-config.js';

const STORAGE_KEY = 'study-mode-history-v1';
const PREFS_KEY = 'study-mode-prefs-v1';

const els = {
  messages: document.getElementById('messages'),
  form: document.getElementById('chat-form'),
  input: document.getElementById('input'),
  send: document.getElementById('send'),
  stop: document.getElementById('stop'),
  newChat: document.getElementById('new-chat'),
  copyChat: document.getElementById('copy-chat'),
  topic: document.getElementById('topic'),
  level: document.getElementById('level'),
  status: document.getElementById('status'),
};

/** @type {{role: 'user'|'assistant', content: string}[]} */
let history = loadHistory();
let controller = null;

function loadHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter(isValidMessage) : [];
  } catch {
    return [];
  }
}

function isValidMessage(m) {
  return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string';
}

function saveHistory() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
}

// ---- topic / level preferences -------------------------------------------

function fillSelect(select, values) {
  for (const v of values) select.add(new Option(v, v));
}

function loadPrefs() {
  try {
    const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    if (TOPICS.includes(prefs.topic)) els.topic.value = prefs.topic;
    if (LEVELS.includes(prefs.level)) els.level.value = prefs.level;
  } catch { /* ignore corrupt prefs */ }
}

function savePrefs() {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ topic: els.topic.value, level: els.level.value }));
}

// ---- rendering ------------------------------------------------------------

// Assistant text is rendered as markdown, then sanitized before touching the DOM.
function renderMarkdown(text) {
  return DOMPurify.sanitize(marked.parse(text));
}

function scrollToEnd() {
  els.messages.scrollTop = els.messages.scrollHeight;
}

function addBubble(role, content) {
  const el = document.createElement('div');
  el.className = `msg ${role}`;
  if (role === 'assistant') el.innerHTML = renderMarkdown(content);
  else el.textContent = content;
  els.messages.appendChild(el);
  scrollToEnd();
  return el;
}

function setStatus(text) {
  els.status.textContent = text;
}

function setStreaming(active) {
  els.send.disabled = active;
  els.input.disabled = active;
  els.stop.hidden = !active;
  if (!active) els.input.focus();
}

// ---- networking -----------------------------------------------------------

// Yields parsed JSON payloads from an SSE body; stops on the [DONE] sentinel.
async function* readSse(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      for (const line of block.split('\n')) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        try { yield JSON.parse(data); } catch { /* ignore malformed event */ }
      }
    }
  }
}

async function errorMessage(response) {
  const body = await response.json().catch(() => ({}));
  if (body.error) return body.error;
  if (response.status === 429) return 'Too many requests. Please wait a moment.';
  return `Request failed (${response.status}).`;
}

async function sendMessage(text) {
  setStatus('');
  history.push({ role: 'user', content: text });
  const userBubble = addBubble('user', text);
  const bubble = addBubble('assistant', '');
  let reply = '';
  let failed = false;
  controller = new AbortController();
  setStreaming(true);

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: trimHistory(history),
        topic: els.topic.value || undefined,
        level: els.level.value || undefined,
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(await errorMessage(response));

    for await (const event of readSse(response)) {
      if (typeof event.error === 'string') throw new Error(event.error);
      if (typeof event.delta !== 'string') continue;
      reply += event.delta;
      bubble.innerHTML = renderMarkdown(reply);
      scrollToEnd();
    }
  } catch (err) {
    if (err.name !== 'AbortError') {
      failed = true;
      setStatus(err.message || 'Something went wrong. Please try again.');
    }
  } finally {
    if (reply) {
      // Keep whatever streamed (also after Stop or a mid-stream error).
      history.push({ role: 'assistant', content: reply });
    } else {
      bubble.remove();
      if (failed) {
        // Nothing came back: undo the turn and give the text back to the user.
        history.pop();
        userBubble.remove();
        els.input.value = text;
      }
    }
    saveHistory();
    controller = null;
    setStreaming(false);
  }
}

// ---- transcript export ----------------------------------------------------

function transcriptMarkdown() {
  return history
    .map((m) => `**${m.role === 'user' ? 'You' : 'Tutor'}:**\n\n${m.content}`)
    .join('\n\n---\n\n');
}

async function copyTranscript() {
  if (!history.length) {
    setStatus('Nothing to copy yet.');
    return;
  }
  try {
    await navigator.clipboard.writeText(transcriptMarkdown());
    setStatus('Transcript copied.');
  } catch {
    setStatus('Could not copy. Your browser blocked clipboard access.');
  }
}

// ---- events ---------------------------------------------------------------

els.form.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = els.input.value.trim();
  if (!text || controller) return;
  els.input.value = '';
  sendMessage(text);
});

// Enter sends, Shift+Enter inserts a newline.
els.input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    els.form.requestSubmit();
  }
});

els.stop.addEventListener('click', () => controller && controller.abort());
els.copyChat.addEventListener('click', copyTranscript);
els.topic.addEventListener('change', savePrefs);
els.level.addEventListener('change', savePrefs);

els.newChat.addEventListener('click', () => {
  if (controller) controller.abort();
  history = [];
  saveHistory();
  els.messages.replaceChildren();
  setStatus('');
  els.input.focus();
});

fillSelect(els.topic, TOPICS);
fillSelect(els.level, LEVELS);
loadPrefs();
for (const m of history) addBubble(m.role, m.content);
