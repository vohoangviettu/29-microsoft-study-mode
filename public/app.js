// Chat client: sends history to /api/chat and renders the streamed SSE reply.
// History lives only in localStorage; the server is stateless.
(() => {
  const STORAGE_KEY = 'study-mode-history-v1';

  const els = {
    messages: document.getElementById('messages'),
    form: document.getElementById('chat-form'),
    input: document.getElementById('input'),
    send: document.getElementById('send'),
    stop: document.getElementById('stop'),
    newChat: document.getElementById('new-chat'),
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

  // Assistant text is rendered as markdown, then sanitized before touching the DOM.
  function renderMarkdown(text) {
    return DOMPurify.sanitize(marked.parse(text));
  }

  function addBubble(role, content) {
    const el = document.createElement('div');
    el.className = `msg ${role}`;
    if (role === 'assistant') el.innerHTML = renderMarkdown(content);
    else el.textContent = content;
    els.messages.appendChild(el);
    els.messages.scrollTop = els.messages.scrollHeight;
    return el;
  }

  function setStreaming(active) {
    els.send.disabled = active;
    els.input.disabled = active;
    els.stop.hidden = !active;
    if (!active) els.input.focus();
  }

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

  async function sendMessage(text) {
    history.push({ role: 'user', content: text });
    saveHistory();
    addBubble('user', text);

    const bubble = addBubble('assistant', '');
    let reply = '';
    controller = new AbortController();
    setStreaming(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || `Request failed (${response.status})`);
      }

      for await (const event of readSse(response)) {
        if (typeof event.error === 'string') throw new Error(event.error);
        if (typeof event.delta !== 'string') continue;
        reply += event.delta;
        bubble.innerHTML = renderMarkdown(reply);
        els.messages.scrollTop = els.messages.scrollHeight;
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        bubble.className = 'msg error';
        bubble.textContent = err.message || 'Something went wrong. Please try again.';
      }
    } finally {
      // Keep whatever streamed (also after Stop); drop empty placeholders.
      if (reply) {
        history.push({ role: 'assistant', content: reply });
        saveHistory();
      } else if (bubble.className === 'msg assistant') {
        bubble.remove();
      }
      controller = null;
      setStreaming(false);
    }
  }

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

  els.newChat.addEventListener('click', () => {
    if (controller) controller.abort();
    history = [];
    saveHistory();
    els.messages.replaceChildren();
    els.input.focus();
  });

  for (const m of history) addBubble(m.role, m.content);
})();
