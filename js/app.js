(function (global) {
  'use strict';

  var ALLINONE = global.ALLINONE;
  var config = ALLINONE.config;
  var storage = ALLINONE.storage;
  var safety = ALLINONE.safety;
  var brain = ALLINONE.brain;
  var ui = ALLINONE.ui;
  var bob = ALLINONE.bob;

  var state = {
    assistantName: config.DEFAULT_ASSISTANT_NAME,
    userName: '',
    personality: config.DEFAULT_PERSONALITY,
    safeMode: true,
    setupComplete: false,
    conversations: [],   // newest first: { id, title, messages, createdAt, updatedAt }
    activeId: null,      // null = a fresh, empty chat
    engine: {
      mode: (config.ENGINE && config.ENGINE.defaultMode) || 'offline-lite',
      modelId: null
    }
  };

  var busy = false;
  var pendingReply = null;  // timer while Bob is "thinking"
  var streaming = null;     // controller while the reply is being written out

  function validPersonality(id) {
    for (var i = 0; i < config.PERSONALITIES.length; i++) {
      if (config.PERSONALITIES[i].id === id) return true;
    }
    return false;
  }

  /* ---------- chats ---------- */

  function activeChat() {
    for (var i = 0; i < state.conversations.length; i++) {
      if (state.conversations[i].id === state.activeId) return state.conversations[i];
    }
    return null;
  }

  function activeMessages() {
    var chat = activeChat();
    return chat ? chat.messages : [];
  }

  function newId() {
    return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  // A chat only gets saved once something is said in it.
  function ensureChat(firstText) {
    var chat = activeChat();
    if (chat) return chat;
    var now = Date.now();
    chat = {
      id: newId(),
      title: storage.titleFrom(firstText),
      messages: [],
      createdAt: now,
      updatedAt: now
    };
    state.conversations.unshift(chat);
    state.conversations = state.conversations.slice(0, config.MAX_CONVERSATIONS || 50);
    state.activeId = chat.id;
    return chat;
  }

  function pushMessage(role, text) {
    var chat = ensureChat(text);
    chat.messages.push({ role: role, text: text, ts: Date.now() });
    if (chat.messages.length > config.MAX_HISTORY) {
      chat.messages = chat.messages.slice(-config.MAX_HISTORY);
    }
    chat.updatedAt = Date.now();

    // Most recently used chat goes to the top of the sidebar.
    var i = state.conversations.indexOf(chat);
    if (i > 0) {
      state.conversations.splice(i, 1);
      state.conversations.unshift(chat);
    }
    saveState();
    renderChatList();
  }

  function renderChatList() {
    ui.renderChatList(state.conversations, state.activeId);
  }

  function showActiveChat() {
    ui.renderConversation(activeMessages(), state.assistantName);
  }

  function openChat(id) {
    cancelReply(true);
    state.activeId = id;
    saveState();
    showActiveChat();
    renderChatList();
    ui.closeSidebar();
    ui.focusMessageInput();
  }

  function newChat() {
    cancelReply(true);
    state.activeId = null;
    saveState();
    showActiveChat();
    renderChatList();
    ui.closeSidebar();
    ui.focusMessageInput();
  }

  function deleteChat(id) {
    if (id === state.activeId) cancelReply(true);
    state.conversations = state.conversations.filter(function (c) { return c.id !== id; });
    if (state.activeId === id) {
      state.activeId = null;
      showActiveChat();
    }
    saveState();
    renderChatList();
    ui.toast('Chat deleted');
  }

  /* ---------- saving ---------- */

  function loadState() {
    // Prefer the current key; fall back to the previous v1 key so users keep their data.
    var saved = storage.load(config.STORAGE_KEY, null);
    if (!saved) {
      saved = storage.load('allinone.state.v1', null);
    }

    var migrated = storage.migrateState(saved);

    if (typeof migrated.assistantName === 'string') {
      var nameCheck = safety.checkName(migrated.assistantName);
      if (nameCheck.ok) state.assistantName = nameCheck.value;
    }

    if (typeof migrated.userName === 'string') {
      state.userName = migrated.userName.replace(/\s+/g, ' ').trim().slice(0, 24);
    }

    if (validPersonality(migrated.personality)) {
      state.personality = migrated.personality;
    }

    state.safeMode = migrated.safeMode !== false;
    state.setupComplete = migrated.setupComplete === true;
    state.conversations = migrated.conversations || [];
    state.activeId = migrated.activeId || null;

    if (migrated.engine && typeof migrated.engine === 'object') {
      state.engine.mode = migrated.engine.mode === 'webgpu' ? 'webgpu' : 'offline-lite';
      state.engine.modelId = typeof migrated.engine.modelId === 'string' ? migrated.engine.modelId : null;
    }

    brain.setUserName(state.userName);
  }

  function saveState() {
    storage.save(config.STORAGE_KEY, {
      version: config.STORAGE_VERSION || 2,
      assistantName: state.assistantName,
      userName: state.userName,
      personality: state.personality,
      safeMode: state.safeMode,
      setupComplete: state.setupComplete,
      conversations: state.conversations,
      activeId: state.activeId,
      // Older versions of the app read this list.
      history: activeMessages().slice(-config.MAX_HISTORY),
      engine: {
        mode: state.engine.mode,
        modelId: state.engine.modelId
      }
    });
  }

  function applyAction(action) {
    if (!action || !action.type) return;

    if (action.type === 'rename') {
      var check = safety.checkName(action.value);
      if (check.ok) {
        state.assistantName = check.value;
        saveState();
        ui.setAssistantName(state.assistantName);
        ui.syncSettings(state);
      }
    }

    if (action.type === 'setUserName') {
      state.userName = String(action.value).slice(0, 24);
      brain.setUserName(state.userName);
      saveState();
      ui.syncSettings(state);
    }
  }

  /* ---------- talking ---------- */

  function setBusy(value) {
    busy = value;
    ui.setBusy(value);
  }

  // Bob "thinks" for a moment, then writes the reply out word by word.
  function makeReply(userText) {
    setBusy(true);
    ui.showTyping(bob.moodFor(userText));

    var delay = 380 + Math.min(900, userText.length * 14);

    pendingReply = setTimeout(function () {
      pendingReply = null;
      ui.hideTyping();

      // Earlier messages in this chat, so Bob understands follow-ups like "what?" or "yes".
      var history = activeMessages().slice(-12);
      var lastMsg = history[history.length - 1];
      if (lastMsg && lastMsg.role === 'user' && lastMsg.text === userText) history = history.slice(0, -1);

      var result;
      try {
        result = brain.respond(userText, {
          assistantName: state.assistantName,
          personality: state.personality,
          userName: state.userName,
          chatId: state.activeId,
          history: history
        });
      } catch (err) {
        if (global.console) console.error('[ALLINONE] Brain error:', err);
        result = { text: 'Something went wrong on my end. Try that again?' };
      }

      applyAction(result.action);

      streaming = ui.streamMessage(result.text, function (finalText, stopped) {
        streaming = null;
        if (finalText.trim()) pushMessage('ai', finalText);
        setBusy(false);
        ui.bobReact(stopped ? 'stop' : 'happy', stopped ? 2200 : 1500);
      });
    }, delay);
  }

  function sendMessage(rawText) {
    var text = String(rawText == null ? '' : rawText).trim();
    if (!text || busy) return;

    if (state.safeMode) {
      var check = safety.checkMessage(text);
      if (!check.ok) {
        ui.addMessage('user', text);
        ui.addMessage('system', '⚠️ ' + check.reason);
        ui.clearMessageInput();
        ui.bobReact('stop', 2200);
        return;
      }
    }

    ui.addMessage('user', text);
    pushMessage('user', text);
    ui.clearMessageInput();
    makeReply(text);
  }

  /**
   * Stop the reply. While Bob is still thinking, nothing is kept.
   * While he is writing, the words so far are kept.
   * quiet = true when switching chats (no note, no stop sign).
   */
  function cancelReply(quiet) {
    if (!busy) return;

    if (pendingReply) {
      clearTimeout(pendingReply);
      pendingReply = null;
      ui.hideTyping();
      setBusy(false);
      if (!quiet) {
        ui.addMessage('system', 'Stopped. Send another message whenever you\'re ready.');
        ui.bobReact('stop', 2200);
      }
      return;
    }

    if (streaming) {
      if (quiet) {
        var s = streaming;
        streaming = null;
        s.abandon();
        setBusy(false);
      } else {
        streaming.stop();  // its finish callback saves the partial reply
      }
    }
  }

  function stopReply() {
    cancelReply(false);
  }

  // "Try again" on the last reply: drop it and answer the same message again.
  function retryLast() {
    if (busy) return;
    var chat = activeChat();
    if (!chat || !chat.messages.length) return;
    var last = chat.messages[chat.messages.length - 1];
    if (last.role !== 'ai') return;

    var prevUser = null;
    for (var i = chat.messages.length - 2; i >= 0; i--) {
      if (chat.messages[i].role === 'user') { prevUser = chat.messages[i]; break; }
    }
    if (!prevUser) return;

    chat.messages.pop();
    saveState();
    ui.removeLastAiMessage();
    makeReply(prevUser.text);
  }

  /* ---------- model picker ---------- */

  // The built-in brain is the only model that runs today. ALLINONE's own
  // ONE models are listed as "Coming soon" until they're actually released.
  function setupModelPicker() {
    var builtIn = (config.ENGINE && config.ENGINE.builtIn) ||
      { id: 'offline-lite', name: 'Offline Lite', detail: 'Built in' };
    var catalog = ALLINONE.engineCatalog ? ALLINONE.engineCatalog.list() : [];
    var ours = catalog.filter(function (m) { return m.family === 'ALLINONE'; }).map(function (m) {
      return { id: m.id, name: m.displayName, detail: m.short || m.description, available: false };
    });

    var main = [{ id: builtIn.id, name: builtIn.name, detail: builtIn.detail, available: true }]
      .concat(ours.slice(0, 1));
    var more = ours.slice(1);

    ui.setModels(main, more, builtIn.id, function () {
      state.engine.mode = 'offline-lite';
      state.engine.modelId = null;
      saveState();
    });
  }

  /* ---------- setup and settings ---------- */

  function openSetup() {
    ui.openSetup(state.assistantName || config.DEFAULT_ASSISTANT_NAME);
    ui.renderNameSuggestions(config.SUGGESTED_NAMES, function (name) {
      var input = ui.els.setupNameInput;
      if (input) input.value = name;
      ui.hideSetupError();
      ui.bobReact('happy', 1500, 'setup');
    });
    ui.highlightSuggestion(state.assistantName);
  }

  function confirmSetup() {
    var check = safety.checkName(ui.getSetupName());
    if (!check.ok) {
      ui.showSetupError(check.reason);
      ui.bobReact('stop', 1800, 'setup');
      return;
    }

    state.assistantName = check.value;
    state.setupComplete = true;
    state.activeId = null;
    saveState();

    ui.setAssistantName(state.assistantName);
    ui.closeSetup();
    showActiveChat();
    renderChatList();
    ui.bobReact('happy', 1500);
    ui.focusMessageInput();
  }

  function saveNameFromSettings() {
    var check = safety.checkName(ui.els.settingsNameInput.value);
    if (!check.ok) {
      ui.showSettingsError(check.reason);
      return;
    }

    var changed = check.value !== state.assistantName;
    state.assistantName = check.value;
    saveState();
    ui.setAssistantName(state.assistantName);
    ui.hideSettingsError();
    ui.toast('Name updated');

    if (changed && activeMessages().length) {
      ui.addMessage('system', 'You can call me **' + state.assistantName + '** now.');
    }
  }

  function deleteCurrentChat() {
    ui.closeSettings();
    if (state.activeId) deleteChat(state.activeId);
    else ui.toast('Nothing to delete yet');
  }

  function resetApp() {
    var ok = false;
    try {
      ok = global.confirm('Reset ALLINONE? This clears your assistant name, settings, and all chats.');
    } catch (e) {
      ok = true;
    }
    if (!ok) return;

    storage.clearAll();
    try { global.location.reload(); }
    catch (e) { /* ignore */ }
  }

  function bindEvents() {
    if (!ui.els || !ui.els.composer) {
      if (global.console) console.warn('[ALLINONE] Composer not found — UI events not bound.');
      return;
    }

    ui.els.composer.addEventListener('submit', function (e) {
      e.preventDefault();
      sendMessage(ui.getMessageInput());
    });

    // Enter sends, Shift+Enter makes a new line.
    ui.els.input.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      sendMessage(ui.getMessageInput());
    });

    if (ui.els.stopBtn) ui.els.stopBtn.addEventListener('click', stopReply);

    ui.onChatAction({ open: openChat, remove: deleteChat, retry: retryLast });

    [ui.els.newChatBtn, ui.els.newChatTopBtn].forEach(function (btn) {
      if (btn) btn.addEventListener('click', newChat);
    });

    if (ui.els.settingsBtn) {
      ui.els.settingsBtn.addEventListener('click', function () {
        ui.closeSidebar();
        ui.openSettings(state);
      });
    }
    if (ui.els.settingsClose) {
      ui.els.settingsClose.addEventListener('click', function () { ui.closeSettings(); });
    }
    if (ui.els.settingsOverlay) {
      ui.els.settingsOverlay.addEventListener('click', function (e) {
        if (e.target === ui.els.settingsOverlay) ui.closeSettings();
      });
    }

    if (ui.els.setupNameInput) {
      ui.els.setupNameInput.addEventListener('input', function () {
        ui.hideSetupError();
        ui.highlightSuggestion(ui.els.setupNameInput.value.trim());
      });
      ui.els.setupNameInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); confirmSetup(); }
      });
    }
    if (ui.els.setupStartBtn) {
      ui.els.setupStartBtn.addEventListener('click', confirmSetup);
    }

    if (ui.els.settingsNameSave) {
      ui.els.settingsNameSave.addEventListener('click', saveNameFromSettings);
    }
    if (ui.els.settingsNameInput) {
      ui.els.settingsNameInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); saveNameFromSettings(); }
      });
    }

    if (ui.els.settingsPersonality) {
      ui.els.settingsPersonality.addEventListener('change', function () {
        var value = ui.els.settingsPersonality.value;
        if (!validPersonality(value)) return;
        state.personality = value;
        saveState();
        ui.toast('Personality updated');
      });
    }

    if (ui.els.settingsUserName) {
      ui.els.settingsUserName.addEventListener('change', function () {
        var name = ui.els.settingsUserName.value.replace(/\s+/g, ' ').trim().slice(0, 24);
        state.userName = name;
        brain.setUserName(name);
        saveState();
        ui.els.settingsUserName.value = name;
      });
    }

    if (ui.els.settingsSafe) {
      ui.els.settingsSafe.addEventListener('change', function () {
        state.safeMode = ui.els.settingsSafe.checked;
        saveState();
        ui.toast(state.safeMode ? 'Safe mode on' : 'Safe mode off');
      });
    }

    if (ui.els.clearChatBtn) ui.els.clearChatBtn.addEventListener('click', deleteCurrentChat);
    if (ui.els.resetAppBtn)  ui.els.resetAppBtn.addEventListener('click', resetApp);

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (ui.isModelMenuOpen()) {
        ui.closeModelMenu(true);
      } else if (ui.els.settingsOverlay && !ui.els.settingsOverlay.hidden) {
        ui.closeSettings();
      } else if (ui.isSidebarOpen()) {
        ui.closeSidebar();
      }
    });
  }

  function init() {
    try { ui.init(); }
    catch (err) {
      if (global.console) console.error('[ALLINONE] UI init failed:', err);
    }

    try { loadState(); }
    catch (err) {
      if (global.console) console.error('[ALLINONE] Failed to load saved state — using defaults.', err);
    }

    ui.setAssistantName(state.assistantName);
    ui.renderStarters(config.STARTERS, sendMessage);
    setupModelPicker();
    ui.buildPersonalityOptions(config.PERSONALITIES, state.personality);
    ui.syncSettings(state);
    bindEvents();
    renderChatList();
    showActiveChat();

    if (state.setupComplete) {
      ui.closeSetup();
    } else {
      openSetup();
    }

    ALLINONE.app = {
      state: state,
      send: sendMessage,
      stop: stopReply,
      newChat: newChat,
      setAssistantName: function (name) {
        var check = safety.checkName(name);
        if (!check.ok) return false;
        state.assistantName = check.value;
        saveState();
        ui.setAssistantName(state.assistantName);
        ui.syncSettings(state);
        return true;
      },
      addSystemMessage: function (text) { ui.addMessage('system', text); },
      save: saveState
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
