(() => {
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'openjarvis-mobile-settings-v1';
  const CHAT_KEY = 'openjarvis-mobile-chat-v1';
  const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
  const DEFAULT_SYSTEM = 'You are Jarvis, a helpful, clear and friendly personal AI assistant. Answer in the same language as the user. Keep answers practical and easy to understand.';
  let settings = read(STORE_KEY, { apiKey: '', model: DEFAULT_MODEL, systemPrompt: DEFAULT_SYSTEM });
  let history = read(CHAT_KEY, []);
  let busy = false;
  let recognition = null;

  function read(key, fallback) {
    try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; }
    catch { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { toast('Storage is full. Clear some chat history.'); }
  }
  function toast(message) {
    const node = $('toast'); node.textContent = message; node.style.display = 'block';
    clearTimeout(toast.timer); toast.timer = setTimeout(() => node.style.display = 'none', 3200);
  }
  function setStatus(message) { $('statusText').textContent = message; }
  function scrollBottom() { const box = $('messages'); box.scrollTop = box.scrollHeight; }
  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function basicMarkdown(text) {
    let safe = escapeHtml(text);
    safe = safe.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');
    safe = safe.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    safe = safe.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    safe = safe.replace(/\n/g, '<br>');
    return safe;
  }
  function renderMessage(message) {
    $('welcome')?.remove();
    const row = document.createElement('article');
    row.className = 'message ' + (message.role === 'user' ? 'user' : 'assistant');
    const avatar = document.createElement('div'); avatar.className = 'avatar'; avatar.textContent = message.role === 'user' ? 'You' : '✦';
    const bubble = document.createElement('div'); bubble.className = 'bubble'; bubble.innerHTML = basicMarkdown(message.text);
    row.append(avatar, bubble); $('messages').append(row); scrollBottom();
  }
  function renderHistory() {
    $('messages').innerHTML = '';
    if (!history.length) {
      $('messages').innerHTML = '<section class="welcome" id="welcome"><div class="orb">✦</div><h1>Your AI, on your phone.</h1><p>Ask questions, get help with study, writing, ideas and everyday tasks.</p><div class="suggestions"><button class="suggestion" data-prompt="Explain artificial intelligence in simple words.">✧ Learn something</button><button class="suggestion" data-prompt="Help me make a daily study plan.">▤ Study planner</button><button class="suggestion" data-prompt="Write a polite message asking for help.">✎ Write a message</button><button class="suggestion" data-prompt="Give me 5 useful things I can do with an AI assistant.">⌘ Explore AI</button></div></section>';
      return;
    }
    history.forEach(renderMessage);
  }
  function addMessage(role, text) {
    const item = { role, text, at: Date.now() }; history.push(item);
    if (history.length > 80) history = history.slice(-80);
    save(CHAT_KEY, history); renderMessage(item);
  }
  function friendlyError(error, status) {
    const raw = String(error || '');
    if (status === 400) return 'Request rejected. Check your API key and model name in Settings.';
    if (status === 401 || status === 403) return 'Google rejected this API key or this project may not have free-tier access. Check AI Studio → API keys and Billing.';
    if (status === 404) return 'Model not found. Open Settings and try a model currently available to your API key.';
    if (status === 429) return 'Free quota or rate limit reached. Wait for the limit to reset, or check your AI Studio rate limits.';
    if (status >= 500) return 'Google AI is temporarily unavailable. Please try again later.';
    return raw || 'Something went wrong. Please try again.';
  }
  async function sendMessage(text) {
    const prompt = String(text || '').trim();
    if (!prompt || busy) return;
    if (!settings.apiKey) { openSettings(); toast('Add your Gemini API key first.'); return; }
    addMessage('user', prompt); $('prompt').value = ''; resizeInput();
    busy = true; $('sendBtn').disabled = true; $('sendBtn').textContent = '…'; setStatus('Thinking…');
    const typing = document.createElement('div'); typing.className = 'typing'; typing.textContent = 'Jarvis is thinking…'; $('messages').append(typing); scrollBottom();
    try {
      const contents = history.filter(m => m.role === 'user' || m.role === 'assistant').map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }]
      }));
      const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(settings.model || DEFAULT_MODEL) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: settings.systemPrompt || DEFAULT_SYSTEM }] },
          contents,
          generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error(data?.error?.message || 'Gemini request failed'), { status: response.status });
      const answer = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      if (!answer) throw new Error('The model returned an empty answer. Try again.');
      typing.remove(); addMessage('assistant', answer);
    } catch (error) {
      typing.remove(); addMessage('assistant', '⚠ ' + friendlyError(error.message, error.status));
    } finally {
      busy = false; $('sendBtn').disabled = false; $('sendBtn').textContent = '➤'; setStatus('Ready'); $('prompt').focus();
    }
  }
  function openSettings() {
    $('apiKey').value = settings.apiKey || ''; $('model').value = settings.model || DEFAULT_MODEL;
    $('systemPrompt').value = settings.systemPrompt || DEFAULT_SYSTEM; $('settingsOverlay').classList.add('open');
  }
  function closeSettings() { $('settingsOverlay').classList.remove('open'); }
  function resizeInput() { const input = $('prompt'); input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; }
  function setupVoice() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { $('micBtn').addEventListener('click', () => toast('Voice input is not supported in this browser. Try Chrome.')); return; }
    recognition = new SpeechRecognition(); recognition.lang = navigator.language || 'en-US'; recognition.interimResults = true; recognition.continuous = false;
    recognition.onstart = () => $('micBtn').classList.add('listening');
    recognition.onend = () => $('micBtn').classList.remove('listening');
    recognition.onerror = (event) => toast(event.error === 'not-allowed' ? 'Allow microphone permission in Chrome.' : 'Voice input stopped.');
    recognition.onresult = (event) => {
      let result = ''; for (let i = event.resultIndex; i < event.results.length; i++) result += event.results[i][0].transcript;
      $('prompt').value = result; resizeInput();
    };
    $('micBtn').addEventListener('click', () => { try { recognition.start(); } catch { recognition.stop(); } });
  }
  $('sendBtn').addEventListener('click', () => sendMessage($('prompt').value));
  $('prompt').addEventListener('input', resizeInput);
  $('prompt').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage($('prompt').value); }
  });
  $('settingsBtn').addEventListener('click', openSettings);
  $('closeSettings').addEventListener('click', closeSettings);
  $('settingsOverlay').addEventListener('click', (event) => { if (event.target === $('settingsOverlay')) closeSettings(); });
  $('saveSettings').addEventListener('click', () => {
    settings = { apiKey: $('apiKey').value.trim(), model: $('model').value.trim() || DEFAULT_MODEL, systemPrompt: $('systemPrompt').value.trim() || DEFAULT_SYSTEM };
    save(STORE_KEY, settings); $('modelLabel').textContent = settings.model; closeSettings(); toast('Settings saved on this device.');
  });
  $('clearKey').addEventListener('click', () => { settings.apiKey = ''; save(STORE_KEY, settings); $('apiKey').value = ''; toast('API key removed from this browser.'); });
  $('clearHistory').addEventListener('click', () => {
    if (!confirm('Delete all saved chat messages on this device?')) return;
    history = []; save(CHAT_KEY, history); renderHistory(); toast('Chat history cleared.');
  });
  $('newChat').addEventListener('click', () => { history = []; save(CHAT_KEY, history); renderHistory(); $('prompt').focus(); });
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-prompt]');
    if (button) { $('prompt').value = button.dataset.prompt; sendMessage(button.dataset.prompt); }
  });
  $('modelLabel').textContent = settings.model || DEFAULT_MODEL;
  renderHistory(); setupVoice();
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
})();