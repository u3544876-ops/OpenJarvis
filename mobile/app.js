(() => {
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'openjarvis-mobile-settings-v1';
  const LEGACY_CHAT_KEY = 'openjarvis-mobile-chat-v1';
  const SESSIONS_KEY = 'openjarvis-mobile-sessions-v2';
  const ACTIVE_KEY = 'openjarvis-mobile-active-v2';
  const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
  const DEFAULT_SYSTEM = 'You are Jarvis, a helpful, clear and friendly personal AI assistant. Answer in the same language as the user. Keep answers practical and easy to understand.';
  let settings = read(STORE_KEY, { apiKey: '', model: DEFAULT_MODEL, systemPrompt: DEFAULT_SYSTEM, speakReplies: false });
  settings.speakReplies = Boolean(settings.speakReplies);
  let sessions = read(SESSIONS_KEY, null);
  if (!Array.isArray(sessions)) {
    const oldMessages = read(LEGACY_CHAT_KEY, []);
    const migratedMessages = Array.isArray(oldMessages) ? oldMessages : [];
    sessions = [{ id: makeId(), title: migratedMessages.length ? (migratedMessages.find(m => m.role === 'user')?.text?.slice(0, 42) || 'Previous chat') : 'New chat', messages: migratedMessages, updatedAt: Date.now() }];
    save(SESSIONS_KEY, sessions);
  }
  if (!sessions.length) sessions = [makeSession()];
  let activeSessionId = read(ACTIVE_KEY, sessions[0].id);
  if (!sessions.some(s => s.id === activeSessionId)) activeSessionId = sessions[0].id;
  let busy = false;
  let recognition = null;
  let liveVoice = false;
  let wakeMode = false;
  let voiceRestartTimer = null;

  function makeId() {
    return window.crypto?.randomUUID?.() || 'chat-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  }
  function makeSession() {
    return { id: makeId(), title: 'New chat', messages: [], updatedAt: Date.now() };
  }
  function read(key, fallback) {
    try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; }
    catch { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { toast('Storage is full. Clear some old chats.'); }
  }
  function persistSessions() {
    save(SESSIONS_KEY, sessions);
    save(ACTIVE_KEY, activeSessionId);
  }
  function activeSession() {
    return sessions.find(s => s.id === activeSessionId) || sessions[0];
  }
  function toast(message) {
    const node = $('toast'); node.textContent = message; node.style.display = 'block';
    clearTimeout(toast.timer); toast.timer = setTimeout(() => node.style.display = 'none', 3200);
  }
  function setStatus(message) { $('statusText').textContent = message; }
  function speakReply(text) {
    if ((!settings.speakReplies && !liveVoice) || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const spokenText = String(text).replace(/```[\s\S]*?```/g, ' code block ').replace(/[*#`_]/g, ' ');
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.lang = /[\u0600-\u06FF]/.test(text) ? 'ur-PK' : (/[^\x00-\x7F]/.test(text) ? 'hi-IN' : 'en-US');
    utterance.rate = 1;
    utterance.onend = () => { if (liveVoice) restartVoiceRecognition(); };
    window.speechSynthesis.speak(utterance);
  }
  function updateSpeakButton() {
    const button = $('speakBtn');
    if (!button) return;
    button.classList.toggle('active', settings.speakReplies);
    button.setAttribute('aria-pressed', String(settings.speakReplies));
    button.title = settings.speakReplies ? 'Turn voice replies off' : 'Read Jarvis replies aloud';
    button.setAttribute('aria-label', button.title);
    button.textContent = settings.speakReplies ? '🔊' : '🔈';
  }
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
    const row = document.createElement('article');
    row.className = 'message ' + (message.role === 'user' ? 'user' : 'assistant');
    const avatar = document.createElement('div'); avatar.className = 'avatar'; avatar.textContent = message.role === 'user' ? 'You' : '✦';
    const bubble = document.createElement('div'); bubble.className = 'bubble'; bubble.innerHTML = basicMarkdown(message.text);
    row.append(avatar, bubble); $('messages').append(row);
  }
  function renderWelcome() {
    $('messages').innerHTML = '<section class="welcome" id="welcome"><div class="orb">✦</div><h1>Your AI, on your phone.</h1><p>Ask questions, get help with study, writing, ideas and everyday tasks.</p><div class="suggestions"><button class="suggestion" data-prompt="Explain artificial intelligence in simple words.">✧ Learn something</button><button class="suggestion" data-prompt="Help me make a daily study plan.">▤ Study planner</button><button class="suggestion" data-prompt="Write a polite message asking for help.">✎ Write a message</button><button class="suggestion" data-prompt="Give me 5 useful things I can do with an AI assistant.">⌘ Explore AI</button></div></section>';
  }
  function renderChat() {
    const messages = $('messages');
    messages.innerHTML = '';
    const current = activeSession();
    if (!current || !current.messages.length) renderWelcome();
    else current.messages.forEach(renderMessage);
    $('chatTitle').textContent = current?.title || 'New chat';
    scrollBottom();
  }
  function addMessage(role, text, sessionId = activeSessionId) {
    const session = sessions.find(s => s.id === sessionId);
    if (!session) return;
    const item = { role, text, at: Date.now() };
    session.messages.push(item);
    if (session.messages.length > 80) session.messages = session.messages.slice(-80);
    if (role === 'user' && session.title === 'New chat') session.title = String(text).replace(/\s+/g, ' ').slice(0, 42) || 'New chat';
    session.updatedAt = Date.now();
    persistSessions();
    if (sessionId === activeSessionId) { $('welcome')?.remove(); renderMessage(item); scrollBottom(); $('chatTitle').textContent = session.title; }
    renderSessionList();
  }
  function renderSessionList() {
    const list = $('sessionList');
    if (!list) return;
    const sorted = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
    list.innerHTML = sorted.map(session => {
      const title = escapeHtml(session.title || 'New chat');
      const count = session.messages.length;
      return '<div class="session-row ' + (session.id === activeSessionId ? 'active' : '') + '">' +
        '<button class="session-open" data-session-id="' + escapeHtml(session.id) + '"><strong>' + title + '</strong><small>' + count + ' messages</small></button>' +
        '<button class="session-delete" data-delete-session="' + escapeHtml(session.id) + '" aria-label="Delete chat" title="Delete chat">×</button></div>';
    }).join('') || '<p class="empty-history">Your saved chats will appear here.</p>';
  }
  function openHistory() { renderSessionList(); $('historyOverlay').classList.add('open'); }
  function closeHistory() { $('historyOverlay').classList.remove('open'); }
  function createChat() {
    const session = makeSession();
    sessions.push(session);
    activeSessionId = session.id;
    persistSessions(); closeHistory(); renderChat(); $('prompt').focus();
  }
  function switchChat(id) {
    if (!sessions.some(s => s.id === id)) return;
    activeSessionId = id; persistSessions(); closeHistory(); renderChat();
  }
  function deleteChat(id) {
    const target = sessions.find(s => s.id === id);
    if (!target || !confirm('Delete "' + (target.title || 'this chat') + '" from this device?')) return;
    sessions = sessions.filter(s => s.id !== id);
    if (!sessions.length) sessions.push(makeSession());
    if (activeSessionId === id) activeSessionId = sessions[0].id;
    persistSessions(); renderSessionList(); renderChat(); toast('Chat deleted from this device.');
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
    const sessionId = activeSessionId;
    addMessage('user', prompt, sessionId); $('prompt').value = ''; resizeInput();
    busy = true; $('sendBtn').disabled = true; $('sendBtn').textContent = '…'; setStatus('Thinking…');
    const typing = document.createElement('div'); typing.className = 'typing'; typing.textContent = 'Jarvis is thinking…';
    if (sessionId === activeSessionId) { $('messages').append(typing); scrollBottom(); }
    try {
      const session = sessions.find(s => s.id === sessionId);
      const contents = (session?.messages || []).filter(m => m.role === 'user' || m.role === 'assistant').map(m => ({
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
      addMessage('assistant', answer, sessionId); if (sessionId === activeSessionId && (settings.speakReplies || liveVoice)) speakReply(answer);
    } catch (error) {
      addMessage('assistant', '⚠ ' + friendlyError(error.message, error.status), sessionId);
    } finally {
      typing.remove(); busy = false; $('sendBtn').disabled = false; $('sendBtn').textContent = '➤'; setStatus(liveVoice ? (wakeMode ? 'Say Hey Jarvis…' : 'Live voice on…') : 'Ready'); $('prompt').focus(); if (liveVoice && !('speechSynthesis' in window && window.speechSynthesis.speaking)) restartVoiceRecognition();
    }
  }
  function openSettings() {
    $('apiKey').value = settings.apiKey || ''; $('model').value = settings.model || DEFAULT_MODEL;
    $('systemPrompt').value = settings.systemPrompt || DEFAULT_SYSTEM; $('settingsOverlay').classList.add('open');
  }
  function closeSettings() { $('settingsOverlay').classList.remove('open'); }
  function resizeInput() { const input = $('prompt'); input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; }
  function restartVoiceRecognition() {
    if (!liveVoice || !recognition || busy || (window.speechSynthesis && window.speechSynthesis.speaking)) return;
    clearTimeout(voiceRestartTimer);
    voiceRestartTimer = setTimeout(() => { try { recognition.start(); } catch {} }, 450);
  }
  function setVoiceMode(mode) {
    liveVoice = mode !== 'off'; wakeMode = mode === 'wake';
    $('liveVoiceBtn').classList.toggle('active', liveVoice && !wakeMode);
    $('wakeVoiceBtn').classList.toggle('active', wakeMode);
    $('liveVoiceBtn').setAttribute('aria-pressed', String(liveVoice && !wakeMode));
    $('wakeVoiceBtn').setAttribute('aria-pressed', String(wakeMode));
    if (!liveVoice) { clearTimeout(voiceRestartTimer); try { recognition?.stop(); } catch {} if ('speechSynthesis' in window) window.speechSynthesis.cancel(); setStatus('Ready'); toast('Voice mode off.'); return; }
    if (!settings.apiKey) { setVoiceMode('off'); openSettings(); toast('Add your Gemini API key first.'); return; }
    setStatus(wakeMode ? 'Listening for Hey Jarvis…' : 'Live voice on…');
    try { recognition.start(); } catch { toast('Allow microphone permission, then try again.'); }
  }
  function setupVoice() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { $('micBtn').addEventListener('click', () => toast('Voice input is not supported in this browser. Try Chrome.')); $('liveVoiceBtn').disabled = true; $('wakeVoiceBtn').disabled = true; return; }
    recognition = new SpeechRecognition(); recognition.lang = /^(ur|hi)/i.test(navigator.language || '') ? (navigator.language || 'ur-PK') : 'en-US'; recognition.interimResults = false; recognition.continuous = true;
    recognition.onstart = () => { $('micBtn').classList.add('listening'); setStatus(wakeMode ? 'Say Hey Jarvis…' : 'Listening…'); };
    recognition.onend = () => { $('micBtn').classList.remove('listening'); if (liveVoice) restartVoiceRecognition(); else setStatus('Ready'); };
    recognition.onerror = (event) => { if (event.error === 'not-allowed') { setVoiceMode('off'); toast('Allow microphone permission in Chrome.'); } else if (event.error !== 'no-speech' && event.error !== 'aborted') toast('Voice input stopped.'); };
    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (!event.results[i].isFinal) continue;
        const heard = event.results[i][0].transcript.trim(); if (!heard) continue;
        if (wakeMode) {
          const match = heard.match(/(?:hey|ہی|اے)\s*jarvis[,:،]?\s*(.*)/i);
          if (!match) continue;
          const command = match[1].trim();
          if (command) { try { recognition.stop(); } catch {} sendMessage(command); }
          else { if ('speechSynthesis' in window) { window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance('Yes, I am listening.'); u.lang = 'en-US'; u.onend = restartVoiceRecognition; window.speechSynthesis.speak(u); } }
        } else { try { recognition.stop(); } catch {} sendMessage(heard); }
      }
    };
    $('micBtn').addEventListener('click', () => { if (liveVoice) { setVoiceMode('off'); return; } try { recognition.start(); } catch { try { recognition.stop(); } catch {} } });
    $('liveVoiceBtn').addEventListener('click', () => setVoiceMode(liveVoice && !wakeMode ? 'off' : 'live'));
    $('wakeVoiceBtn').addEventListener('click', () => setVoiceMode(wakeMode ? 'off' : 'wake'));
  }
  $('speakBtn').addEventListener('click', () => {
    settings.speakReplies = !settings.speakReplies;
    save(STORE_KEY, settings); updateSpeakButton();
    if (!settings.speakReplies && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    toast(settings.speakReplies ? 'Jarvis voice replies are on.' : 'Jarvis voice replies are off.');
  });
  $('sendBtn').addEventListener('click', () => sendMessage($('prompt').value));
  $('prompt').addEventListener('input', resizeInput);
  $('prompt').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage($('prompt').value); }
  });
  $('settingsBtn').addEventListener('click', openSettings);
  $('settingsNav').addEventListener('click', openSettings);
  $('closeSettings').addEventListener('click', closeSettings);
  $('settingsOverlay').addEventListener('click', (event) => { if (event.target === $('settingsOverlay')) closeSettings(); });
  $('saveSettings').addEventListener('click', () => {
    settings = { ...settings, apiKey: $('apiKey').value.trim(), model: $('model').value.trim() || DEFAULT_MODEL, systemPrompt: $('systemPrompt').value.trim() || DEFAULT_SYSTEM };
    save(STORE_KEY, settings); $('modelLabel').textContent = settings.model; closeSettings(); toast('Settings saved on this device.');
  });
  $('clearKey').addEventListener('click', () => { settings.apiKey = ''; save(STORE_KEY, settings); $('apiKey').value = ''; toast('API key removed from this browser.'); });
  $('clearHistory').addEventListener('click', () => {
    if (!confirm('Delete every saved chat from this device? This cannot be undone.')) return;
    sessions = [makeSession()]; activeSessionId = sessions[0].id; persistSessions(); renderChat(); renderSessionList(); toast('All chat history cleared.');
  });
  $('newChat').addEventListener('click', createChat);
  $('chatNav').addEventListener('click', () => { closeHistory(); closeSettings(); $('prompt').focus(); });
  $('historyBtn').addEventListener('click', openHistory);
  $('historyNav').addEventListener('click', openHistory);
  $('closeHistory').addEventListener('click', closeHistory);
  $('historyOverlay').addEventListener('click', (event) => { if (event.target === $('historyOverlay')) closeHistory(); });
  $('sessionList').addEventListener('click', (event) => {
    const remove = event.target.closest('[data-delete-session]');
    if (remove) { event.stopPropagation(); deleteChat(remove.dataset.deleteSession); return; }
    const open = event.target.closest('[data-session-id]');
    if (open) switchChat(open.dataset.sessionId);
  });
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-prompt]');
    if (button) { $('prompt').value = button.dataset.prompt; sendMessage(button.dataset.prompt); }
  });

  // Skills are stored as reviewed instruction templates, never executable code.
  const SKILLS_KEY = 'openjarvis-mobile-skills-v1';
  let skills = read(SKILLS_KEY, []);
  if (!Array.isArray(skills)) skills = [];
  function renderSkills() {
    const list = $('skillsList');
    if (!list) return;
    if (!skills.length) { list.innerHTML = '<p class="empty-history">No saved skills yet. Create one below.</p>'; return; }
    list.innerHTML = skills.map((skill) => '<article class="skill-card"><strong>' + escapeHtml(skill.name) + '</strong><p>' + escapeHtml(skill.description) + '</p><div class="skill-actions"><button class="secondary" data-use-skill="' + escapeHtml(skill.id) + '">Use skill</button><button class="secondary" data-delete-skill="' + escapeHtml(skill.id) + '">Delete</button></div></article>').join('');
  }
  function openSkills() { $('skillsOverlay').classList.add('open'); renderSkills(); }
  function closeSkills() { $('skillsOverlay').classList.remove('open'); }
  $('skillsBtn').addEventListener('click', openSkills);
  $('skillsNav').addEventListener('click', openSkills);
  $('closeSkills').addEventListener('click', closeSkills);
  $('skillsOverlay').addEventListener('click', (event) => { if (event.target === $('skillsOverlay')) closeSkills(); });
  $('saveSkill').addEventListener('click', () => {
    const name = $('skillName').value.trim();
    const description = $('skillDescription').value.trim();
    const instructions = $('skillInstructions').value.trim();
    const approved = $('skillApproval').checked;
    if (!name || !description || !instructions) { toast('Fill in the skill name, purpose and instructions.'); return; }
    if (name.length > 50 || description.length > 180 || instructions.length > 1800) { toast('Please shorten the skill details.'); return; }
    if (!approved) { toast('Review the instructions and confirm before saving.'); return; }
    if (/<script|javascript:|eval\s*\(|function\s*\(/i.test(instructions)) { toast('Executable code is not allowed in skills. Save plain-language instructions only.'); return; }
    if (skills.length >= 30) { toast('Skill library is full (30 skills). Delete one first.'); return; }
    skills.unshift({ id: makeId(), name, description, instructions, createdAt: Date.now() });
    save(SKILLS_KEY, skills); $('skillName').value = ''; $('skillDescription').value = ''; $('skillInstructions').value = ''; $('skillApproval').checked = false;
    renderSkills(); toast('Skill saved on this device after your approval.');
  });
  $('skillsList').addEventListener('click', (event) => {
    const use = event.target.closest('[data-use-skill]');
    const remove = event.target.closest('[data-delete-skill]');
    if (use) {
      const skill = skills.find(item => item.id === use.dataset.useSkill);
      if (!skill) return;
      closeSkills(); $('prompt').value = 'Apply this saved skill: ' + skill.name + '\\nPurpose: ' + skill.description + '\\nInstructions: ' + skill.instructions + '\\n\\nMy task: ';
      resizeInput(); $('prompt').focus(); toast('Skill loaded. Add your task, then press send.');
    } else if (remove) {
      if (!confirm('Delete this saved skill from this device?')) return;
      skills = skills.filter(item => item.id !== remove.dataset.deleteSkill); save(SKILLS_KEY, skills); renderSkills(); toast('Skill deleted.');
    }
  });

  $('modelLabel').textContent = settings.model || DEFAULT_MODEL;
  renderChat(); renderSessionList(); setupVoice(); updateSpeakButton();
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
})();