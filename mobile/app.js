(() => {
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'openjarvis-mobile-settings-v1';
  const LEGACY_CHAT_KEY = 'openjarvis-mobile-chat-v1';
  const SESSIONS_KEY = 'openjarvis-mobile-sessions-v2';
  const ACTIVE_KEY = 'openjarvis-mobile-active-v2';
  const DEFAULT_MODEL = 'anthropic/claude-sonnet-5.6';
  const SUPABASE_URL = 'https://urlokledfngjrvifpqcp.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_-az5w0AuU2iHvKuhBACFcg_-YFzZx1w';
  let cloud = null, cloudUser = null, skillDraft = null;
  const DEFAULT_SYSTEM = 'You are Jarvis, a helpful, clear and friendly personal AI assistant. Answer in the same language as the user. Keep answers practical and easy to understand.';
  let settings = read(STORE_KEY, { apiKey: '', model: DEFAULT_MODEL, systemPrompt: DEFAULT_SYSTEM, speakReplies: false });
  if (String(settings.model || '').startsWith('gemini-') || settings.model === 'anthropic/claude-sonnet-4.5') settings.model = DEFAULT_MODEL;
  settings.apiKey = ''; // OpenRouter credentials are backend-only; discard any legacy browser copy.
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
    if (status === 401 || status === 403) return 'OpenRouter rejected this API key or this model is not available. Check your OpenRouter key and model access.';
    if (status === 404) return 'Model not found. Open Settings and try a model currently available to your API key.';
    if (status === 429) return 'OpenRouter rate limit or credits limit reached. Check your OpenRouter credits and usage.';
    if (status >= 500) return 'OpenRouter is temporarily unavailable. Please try again later.';
    return raw || 'Something went wrong. Please try again.';
  }
  function isSkillSaveRequest(text, recentMessages = []) {
    const current = String(text || '').toLowerCase();
    const recent = recentMessages.slice(-6).map(m => String(m.text || '')).join('\n').toLowerCase();
    const combined = current + '\n' + recent;
    const mentionsSkill = /\bskill\b|سکل|اسکل|مہارت/.test(combined);
    const asksBuildOrSave = /\b(make|create|build|save|sav|sev|store|remember|keep|banao|bana|banado|save it|save this|save karo|save kar lo|sev kar lo|isko save|isey save)\b|بنا[ؤو]?|تیار کرو|محفوظ|سیو|اپنے اندر|رکھ لو|محفوظ کر دو/.test(current);
    const structuredSkill = /(^|\n)\s*(#\s*)?(skill\s*:|📚\s*skill|##\s*skill)/i.test(combined);
    return mentionsSkill && (asksBuildOrSave || (structuredSkill && /save|sev|سیو|محفوظ|رکھ لو/.test(current)));
  }
  async function buildTestAndSaveFromChat(request, sessionId, recentMessages = []) {
    const say = (message) => addMessage('assistant', message, sessionId);
    say('میں تمہاری Skill تیار کر رہا ہوں، اس کے ٹیسٹ چلا رہا ہوں، ناکامی پر اسے بہتر کروں گا اور پھر Cloud میں محفوظ ہونے کی تصدیق کروں گا…');
    const invoke = async (body) => {
      const { data, error } = await cloud.functions.invoke('skills', { body: { ...body, model: settings.model || DEFAULT_MODEL } });
      if (error || data?.error) throw new Error(error?.message || data.error);
      return data;
    };
    const previousSkillText = recentMessages.slice(-6).filter(m => m.role === 'user').map(m => m.text).join('\n\n');
    const fullRequest = previousSkillText && !/skill|سکل|اسکل/i.test(request)
      ? 'Use this skill description from the recent conversation, then follow my latest instruction:\n' + previousSkillText + '\n\nLATEST REQUEST:\n' + request
      : request;
    let built = await invoke({ action: 'build', request: fullRequest });
    let draft = built.draft;
    let tested = await invoke({ action: 'test', skill: draft });
    let attempts = 0;
    while (tested.passed < tested.total && attempts < 2) {
      attempts++;
      const feedback = 'Improve this skill based on these failed simulated test results. Preserve the purpose and fix the failures: ' + JSON.stringify(tested.results.filter(r => !r.passed));
      const improved = await invoke({ action: 'improve', request: feedback, skill: draft });
      draft = improved.draft;
      tested = await invoke({ action: 'test', skill: draft });
    }
    draft.tests = draft.tests.map((test, i) => ({ ...test, test_result: tested.results[i] || null }));
    const saved = await invoke({ action: 'save', skill: draft });
    if (!saved.saved?.id) throw new Error('Save was not confirmed by the Cloud database.');
    const verify = await invoke({ action: 'get', id: saved.saved.id });
    if (!verify.skill?.id) throw new Error('The Cloud did not return the saved Skill for verification.');
    const report = tested.results.map((r, i) => (r.passed ? '✅' : '❌') + ' Test ' + (i + 1) + ': ' + (r.reason || r.actual || (r.passed ? 'Passed' : 'Failed'))).join('\n');
    say('✅ Skill Cloud میں محفوظ ہو گئی اور دوبارہ کھول کر تصدیق بھی ہو گئی۔\n\nنام: ' + draft.name + '\nکامیاب ٹیسٹ: ' + tested.passed + '/' + tested.total + '\n\n' + report + '\n\nTesting کی قسم: AI-simulated test run۔ یہ ہدایات کو دیے گئے نمونہ inputs پر چیک کرتی ہے؛ حقیقی ویب/فون actions تبھی test ہوں گے جب متعلقہ tools اس ایپ میں جوڑے جائیں۔');
    await loadSkills();
  }
  async function sendMessage(text) {
    const prompt = String(text || '').trim();
    if (!prompt || busy) return;
    if (!cloud || !cloudUser) { toast('Jarvis cloud is connecting. Please wait a moment and try again.'); await initCloud(); if (!cloudUser) return; }
    const sessionId = activeSessionId;
    addMessage('user', prompt, sessionId); $('prompt').value = ''; resizeInput();
    busy = true; $('sendBtn').disabled = true; $('sendBtn').textContent = '…'; setStatus('Thinking…');
    const typing = document.createElement('div'); typing.className = 'typing'; typing.textContent = 'Jarvis is thinking…';
    if (sessionId === activeSessionId) { $('messages').append(typing); scrollBottom(); }
    try {
      const recentMessages = sessions.find(s => s.id === sessionId)?.messages || [];
      if (isSkillSaveRequest(prompt, recentMessages)) {
        await buildTestAndSaveFromChat(prompt, sessionId, recentMessages);
      } else {
        const session = sessions.find(s => s.id === sessionId);
        const messages = [
          { role: 'system', content: settings.systemPrompt || DEFAULT_SYSTEM },
          ...(session?.messages || []).filter(m => m.role === 'user' || m.role === 'assistant').map(m => ({ role: m.role, content: m.text }))
        ];
        const { data, error } = await cloud.functions.invoke('skills', { body: { action: 'chat', model: settings.model || DEFAULT_MODEL, messages } });
        if (error) throw new Error(error.message || 'Jarvis cloud request failed.');
        if (data?.error) throw new Error(data.error);
        const answer = String(data?.answer || '').trim();
        if (!answer) throw new Error('The model returned an empty answer. Try again.');
        addMessage('assistant', answer, sessionId); if (sessionId === activeSessionId && (settings.speakReplies || liveVoice)) speakReply(answer);
      }
    } catch (error) {
      addMessage('assistant', '⚠ ' + friendlyError(error.message, error.status), sessionId);
    } finally {
      typing.remove(); busy = false; $('sendBtn').disabled = false; $('sendBtn').textContent = '➤'; setStatus(liveVoice ? (wakeMode ? 'Say Hey Jarvis…' : 'Live voice on…') : 'Ready'); $('prompt').focus(); if (liveVoice && !('speechSynthesis' in window && window.speechSynthesis.speaking)) restartVoiceRecognition();
    }
  }
  function openSettings() {
    $('model').value = settings.model || DEFAULT_MODEL;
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
    $('liveVoiceBtn').classList.toggle('active', liveVoice);
    $('liveVoiceBtn').setAttribute('aria-pressed', String(liveVoice));
    if (!liveVoice) { clearTimeout(voiceRestartTimer); try { recognition?.stop(); } catch {} if ('speechSynthesis' in window) window.speechSynthesis.cancel(); setStatus('Ready'); toast('Voice mode off.'); return; }
    if (!cloudUser) { setVoiceMode('off'); toast('Jarvis cloud is connecting. Try again in a moment.'); initCloud(); return; }
    setStatus(wakeMode ? 'Listening for Hey Jarvis…' : 'Live voice on…');
    try { recognition.start(); } catch { toast('Allow microphone permission, then try again.'); }
  }
  function setupVoice() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { $('micBtn').addEventListener('click', () => toast('Voice input is not supported in this browser. Try Chrome.')); $('liveVoiceBtn').disabled = true; return; }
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
  }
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
    settings = { ...settings, apiKey: '', model: $('model').value.trim() || DEFAULT_MODEL, systemPrompt: $('systemPrompt').value.trim() || DEFAULT_SYSTEM };
    save(STORE_KEY, settings); $('modelLabel').textContent = settings.model; closeSettings(); toast('Settings saved on this device.');
  });
  $('clearHistory').addEventListener('click', () => {
    if (!confirm('Delete every saved chat from this device? This cannot be undone.')) return;
    sessions = [makeSession()]; activeSessionId = sessions[0].id; persistSessions(); renderChat(); renderSessionList(); toast('All chat history cleared.');
  });
  $('newChat').addEventListener('click', createChat);
  $('newChatComposer')?.addEventListener('click', createChat);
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
  $('modelLabel').textContent = settings.model || DEFAULT_MODEL;

  async function initCloud() {
    try {
      if (!window.supabase?.createClient) throw new Error('Supabase library did not load.');
      if (!cloud) cloud = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
      let { data: { session } } = await cloud.auth.getSession();
      if (!session) {
        const { data, error } = await cloud.auth.signInAnonymously();
        if (error) throw error;
        session = data.session;
      }
      cloudUser = session?.user || null;
      if (cloudUser) { setStatus('Cloud connected'); }
      return !!cloudUser;
    } catch (e) { cloudUser = null; setStatus('Cloud offline'); toast('Cloud connection: ' + (e.message || 'Please reload.')); return false; }
  }
  async function openSkills() {
    $('skillsOverlay').classList.add('open');
    $('skillStatus').textContent = cloudUser ? 'Cloud connected' : 'Connecting to cloud…';
    await initCloud(); await loadSkills();
  }
  async function loadSkills() {
    if (!cloudUser) { $('skillList').innerHTML = '<p class="empty-history">Cloud connection unavailable. Check your internet and reopen Skills.</p>'; return; }
    $('skillList').innerHTML = '<p class="empty-history">Loading saved skills…</p>';
    const { data, error } = await cloud.functions.invoke('skills', { body: { action: 'list' } });
    if (error || data?.error) { $('skillList').textContent = error?.message || data.error; return; }
    const items = data.skills || [];
    $('skillList').innerHTML = items.length ? items.map(s => '<button class="skill-item" data-skill-id="' + escapeHtml(s.id) + '"><strong>' + escapeHtml(s.name) + '</strong><small>Version ' + s.version + ' · ' + escapeHtml(s.description || '') + '</small></button>').join('') : '<p class="empty-history">No saved skills yet. Create your first skill above.</p>';
  }
  async function buildSkill() {
    const request = $('skillRequest').value.trim();
    if (!request) { toast('First describe the skill you want Jarvis to build.'); return; }
    $('buildSkillBtn').disabled = true; $('buildSkillBtn').textContent = 'Building…';
    $('skillStatus').textContent = 'Jarvis is designing and reviewing your skill…';
    try {
      const { data, error } = await cloud.functions.invoke('skills', { body: { action: 'build', request, model: settings.model || DEFAULT_MODEL } });
      if (error || data?.error) throw new Error(error?.message || data.error);
      skillDraft = data.draft;
      $('skillDraft').innerHTML = '<h3>' + escapeHtml(skillDraft.name) + '</h3><p>' + escapeHtml(skillDraft.description || '') + '</p><p><b>Instructions</b></p><pre>' + escapeHtml(skillDraft.instructions) + '</pre><p><b>Test cases:</b> ' + skillDraft.tests.length + '</p><p class="notice">Draft reviewed once. Tests are proposed, not automatically executed yet. Review before saving.</p>';
      $('saveSkillBtn').hidden = false; $('improveSkillBtn').hidden = false;
      $('skillStatus').textContent = 'Draft ready — review it, then save.';
    } catch(e) { $('skillStatus').textContent = 'Could not build: ' + e.message; }
    finally { $('buildSkillBtn').disabled = false; $('buildSkillBtn').textContent = 'Build skill'; }
  }
  async function saveSkill() {
    if (!skillDraft) return;
    $('saveSkillBtn').disabled = true;
    try {
      const { data, error } = await cloud.functions.invoke('skills', { body: { action: 'save', skill: skillDraft } });
      if (error || data?.error) throw new Error(error?.message || data.error);
      $('skillStatus').textContent = 'Saved to your Jarvis cloud library.';
      skillDraft = null; $('skillDraft').innerHTML = ''; $('saveSkillBtn').hidden = true; $('improveSkillBtn').hidden = true;
      await loadSkills();
    } catch(e) { $('skillStatus').textContent = 'Save failed: ' + e.message; }
    finally { $('saveSkillBtn').disabled = false; }
  }
  async function improveDraft() {
    if (!skillDraft) return;
    const feedback = prompt('What should Jarvis improve in this skill?');
    if (!feedback) return;
    $('skillStatus').textContent = 'Improving skill…';
    const { data, error } = await cloud.functions.invoke('skills', { body: { action: 'improve', request: feedback, skill: skillDraft, model: settings.model || DEFAULT_MODEL } });
    if (error || data?.error) { $('skillStatus').textContent = error?.message || data.error; return; }
    skillDraft = data.draft;
    $('skillDraft').innerHTML = '<h3>' + escapeHtml(skillDraft.name) + '</h3><p>' + escapeHtml(skillDraft.description || '') + '</p><pre>' + escapeHtml(skillDraft.instructions) + '</pre><p>Test cases: ' + skillDraft.tests.length + '</p><p class="notice">Tests are proposed, not automatically executed yet.</p>';
    $('skillStatus').textContent = 'Improved draft ready for review.';
  }
  async function openSavedSkill(id) {
    const { data, error } = await cloud.functions.invoke('skills', { body: { action: 'get', id } });
    if (error || data?.error) { toast(error?.message || data.error); return; }
    const s = data.skill;
    $('skillDraft').innerHTML = '<h3>' + escapeHtml(s.name) + '</h3><p>' + escapeHtml(s.description || '') + '</p><pre>' + escapeHtml(s.instructions) + '</pre><p>Version ' + s.version + ' · ' + (s.tests || []).length + ' proposed tests</p>';
    $('skillStatus').textContent = 'Opened saved cloud skill.';
    skillDraft = null; $('saveSkillBtn').hidden = true; $('improveSkillBtn').hidden = true;
  }

  $('skillsBtn').addEventListener('click', openSkills);
  $('closeSkills').addEventListener('click', () => $('skillsOverlay').classList.remove('open'));
  $('buildSkillBtn').addEventListener('click', buildSkill);
  $('saveSkillBtn').addEventListener('click', saveSkill);
  $('improveSkillBtn').addEventListener('click', improveDraft);
  $('skillList').addEventListener('click', e => { const item = e.target.closest('[data-skill-id]'); if (item) openSavedSkill(item.dataset.skillId); });
  initCloud();
  renderChat(); renderSessionList(); setupVoice();
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
})();