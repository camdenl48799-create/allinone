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
      modelId: null,
      downloaded: []     // AI models saved on this device
    }
  };

  var leftoverDownloads = [];  // AI models saved by an older version that ALLINONE no longer uses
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

    // Downloads of AI models that are no longer offered get deleted later to free up space.
    var rawDownloads = saved && saved.engine && Array.isArray(saved.engine.downloaded) ? saved.engine.downloaded : [];
    var kept = (migrated.engine && migrated.engine.downloaded) || [];
    leftoverDownloads = rawDownloads.filter(function (id) {
      return typeof id === 'string' && /-MLC$/.test(id) && kept.indexOf(id) === -1;
    });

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
      state.engine.downloaded = Array.isArray(migrated.engine.downloaded) ? migrated.engine.downloaded.slice() : [];
      if (state.engine.mode === 'webgpu' && !state.engine.modelId) state.engine.mode = 'offline-lite';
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
        modelId: state.engine.modelId,
        downloaded: state.engine.downloaded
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
  // Earlier messages in this chat, so follow-ups like "what?" or "yes" make sense.
  function recentHistory(userText) {
    var history = activeMessages().slice(-12);
    var lastMsg = history[history.length - 1];
    if (lastMsg && lastMsg.role === 'user' && lastMsg.text === userText) history = history.slice(0, -1);
    return history;
  }

  function brainReply(userText, history) {
    try {
      return brain.respond(userText, {
        assistantName: state.assistantName,
        personality: state.personality,
        userName: state.userName,
        chatId: state.activeId,
        history: history
      });
    } catch (err) {
      if (global.console) console.error('[ALLINONE] Brain error:', err);
      return { text: 'Something went wrong on my end. Try that again?' };
    }
  }

  function finishReply(finalText, stopped) {
    if (finalText.trim()) pushMessage('ai', finalText);
    setBusy(false);
    ui.bobReact(stopped ? 'stop' : 'happy', stopped ? 2200 : 1500);
  }

  // Write a ready-made reply out word by word.
  function deliver(result) {
    applyAction(result.action);
    streaming = ui.streamMessage(result.text, function (finalText, stopped) {
      streaming = null;
      finishReply(finalText, stopped);
    });
  }

  // Even with the AI on, exact things (math, time, dice, games, names)
  // are answered by the built-in brain, which never gets them wrong.
  var TOOL_INTENTS = {
    'math': 1, 'math.percent': 1, 'math.sqrt': 1, 'time': 1, 'date': 1,
    'smalltalk.coin': 1, 'smalltalk.dice': 1, 'smalltalk.random': 1, 'smalltalk.rps': 1,
    'smalltalk.riddle': 1, 'smalltalk.pending': 1,
    'smalltalk.myname': 1, 'smalltalk.whoami': 1, 'smalltalk.rename': 1
  };

  // What a ONE model answers: questions the built-in brain can't (and open-ended topics).
  var ONE_HANDLES = { 'fallback': 1, 'topics': 1, 'more': 1, 'smalltalk.reflect': 1, 'smalltalk.reflect-me': 1 };

  function aiActive() {
    return state.engine.mode === 'webgpu' && ALLINONE.ai && ALLINONE.ai.isReady();
  }

  /** Bob doesn't know it: look it up on Wikipedia (free). Calls done(true) if he answered. */
  function tryLookup(userText, tool, done) {
    var topic = ALLINONE.lookup && state.lookup !== false && tool && tool.intent === 'fallback'
      ? ALLINONE.lookup.topicOf(userText) : null;
    if (!topic) return done(false);
    ui.showTyping('lookup');
    var token = ++lookupToken;
    looking = true;
    ALLINONE.lookup.find(topic).then(function (ans) {
      if (token !== lookupToken) return;          // stopped or a new message came in
      looking = false;
      if (!ans || (state.safeMode && !safety.checkOutput(ans.text).ok)) return done(false);
      ui.hideTyping();
      deliver({ text: ALLINONE.lookup.reply(ans) });
      done(true);
    }, function () { if (token === lookupToken) { looking = false; done(false); } });
  }
  /** "What does ... mean?" is answered from the dictionary, never guessed. */
  function defineWord(word) {
    ui.showTyping('lookup');
    var token = ++lookupToken;
    looking = true;
    function say(text) {
      if (token !== lookupToken) return;          // stopped or a new message came in
      looking = false;
      ui.hideTyping();
      deliver({ text: text });
    }
    ALLINONE.lookup.define(word).then(function (entry) {
      if (!entry) return say('I couldn\'t find "' + word + '" in the dictionary. 🤔 Can you check the spelling?');
      if (entry.failed) return say('I couldn\'t reach the dictionary just now. Check your internet and ask me again!');
      var isOk = state.safeMode ? function (t) { return safety.checkDefinition(t).ok; } : null;
      say(ALLINONE.lookup.wordReply(entry, isOk) || SAFE_REFUSAL);
    }).catch(function (err) {
      if (global.console) console.error('[ALLINONE] Dictionary error:', err);
      say('Something went wrong looking that up. Try again?');
    });
  }
  var lookupToken = 0;
  var looking = false;

  function makeReply(userText) {
    setBusy(true);
    var word = ALLINONE.lookup && state.lookup !== false ? ALLINONE.lookup.wordOf(userText) : null;
    if (word) return defineWord(word);
    ui.showTyping(bob.moodFor(userText));
    var history = recentHistory(userText);
    var first = brainReply(userText, history);
    tryLookup(userText, first, function (answered) {
      if (answered) return;
      ui.showTyping(bob.moodFor(userText));
      replyNormally(userText, history);
    });
  }

  function replyNormally(userText, history) {
    if (aiActive()) {
      var tool = brainReply(userText, history);
      var active = catalogModel(state.engine.modelId);
      // A small ONE model only answers what the built-in brain doesn't know;
      // the built-in brain keeps its jokes, games, math and everyday chat.
      var builtInAnswers = active && active.source === 'ONE'
        ? !(tool && ONE_HANDLES[tool.intent])
        : !!(tool && TOOL_INTENTS[tool.intent]);
      if (tool && builtInAnswers) {
        pendingReply = setTimeout(function () {
          pendingReply = null;
          ui.hideTyping();
          deliver(tool);
        }, 300);
        return;
      }
      aiReply(userText, history, tool);
      return;
    }

    var delay = 380 + Math.min(900, userText.length * 14);
    pendingReply = setTimeout(function () {
      pendingReply = null;
      ui.hideTyping();
      deliver(brainReply(userText, history));
    }, delay);
  }

  /* ---------- replies from the on-device AI model ---------- */

  var aiRun = null;  // { live, text, stopped, abandoned, blocked }

  var SAFE_REFUSAL = 'Sorry, I can\'t help with that one. Let\'s talk about something else! 😊';

  function personalityText() {
    for (var i = 0; i < config.PERSONALITIES.length; i++) {
      var p = config.PERSONALITIES[i];
      if (p.id === state.personality) return p.label + ' — ' + p.hint;
    }
    return 'Friendly — warm and encouraging';
  }

  function aiReply(userText, history, backup) {
    var run = { live: null, text: '', stopped: false, abandoned: false, blocked: false };
    aiRun = run;
    var model = ALLINONE.engineCatalog.get(state.engine.modelId);

    var messages = ALLINONE.ai.buildMessages({
      assistantName: state.assistantName,
      modelName: model ? model.displayName : 'an open model',
      personality: personalityText(),
      userName: state.userName,
      safeMode: state.safeMode,
      history: history,
      userText: userText,
      today: new Date().toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
    });

    function ensureLive() {
      if (!run.live) {
        ui.hideTyping();
        ui.setBobMood('writing');
        run.live = ui.liveMessage();
      }
    }

    ALLINONE.ai.chat(messages, function (text) {
      if (run.abandoned || run.blocked) return;
      if (run.stopped && !run.live) {
        // Stop was pressed before any words appeared: show nothing.
        ALLINONE.ai.stop();
        return;
      }
      if (state.safeMode && !safety.checkOutput(text).ok) {
        run.blocked = true;
        ALLINONE.ai.stop();
        return;
      }
      run.text = text;
      ensureLive();
      run.live.update(text);
    }, { assistantName: state.assistantName }).then(function (res) {
      if (run.abandoned) return;
      aiRun = null;
      if (run.stopped && !run.live) {
        ui.hideTyping();
        setBusy(false);
        ui.addMessage('system', 'Stopped. Send another message whenever you\'re ready.');
        ui.bobReact('stop', 2200);
        return;
      }
      // ONE wasn't sure (it would have been making things up): let the built-in brain answer instead.
      if (res && res.unsure && !run.live && !run.stopped) {
        ui.hideTyping();
        deliver(backup || { text: 'I\'m not sure about that one, and I don\'t want to make something up. Can you ask it another way?' });
        return;
      }
      ensureLive();
      var finalText = run.blocked ? SAFE_REFUSAL : (res.text || run.text);
      if (!finalText.trim() && !run.stopped) finalText = 'Hmm, I couldn\'t think of an answer to that. Can you ask it another way?';
      ui.setBobMood('idle');
      run.live.done(finalText);
      finishReply(finalText, run.stopped && !run.blocked);
    }).catch(function (err) {
      if (run.abandoned) return;
      aiRun = null;
      if (global.console) console.error('[ALLINONE] AI reply failed:', err);
      ui.hideTyping();
      if (run.live) {
        run.live.done(run.text);
        if (run.text.trim()) pushMessage('ai', run.text);
      }
      ui.addMessage('system', 'The AI model had a problem, so Offline Lite answered this one.');
      deliver(brainReply(userText, history));
    });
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

    if (looking) {
      looking = false;
      lookupToken++;
      ui.hideTyping();
      setBusy(false);
      if (!quiet) {
        ui.addMessage('system', 'Stopped. Send another message whenever you\'re ready.');
        ui.bobReact('stop', 2200);
      }
      return;
    }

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
      return;
    }

    if (aiRun) {
      if (quiet) {
        // Switching chats: drop this reply entirely.
        aiRun.abandoned = true;
        if (aiRun.live) aiRun.live.abandon();
        aiRun = null;
        ALLINONE.ai.stop();
        ui.hideTyping();
        setBusy(false);
      } else {
        // The words so far are kept; the AI's finish handler saves them.
        aiRun.stopped = true;
        ALLINONE.ai.stop();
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
  var BUILT_IN = (config.ENGINE && config.ENGINE.builtIn) ||
    { id: 'offline-lite', name: 'Offline Lite', detail: 'Built in' };
  var aiSupport = { ok: false, f16: false, reason: 'checking' };

  function catalogModel(id) {
    return ALLINONE.engineCatalog ? ALLINONE.engineCatalog.get(id) : null;
  }

  function isDownloadedId(id) {
    return state.engine.downloaded.indexOf(id) !== -1;
  }

  function selectedModelId() {
    return state.engine.mode === 'webgpu' && state.engine.modelId ? state.engine.modelId : BUILT_IN.id;
  }

  function allowDownloads() {
    return !!(config && config.ALLOW_MODEL_DOWNLOADS);
  }

  // ONE-1 loads by itself in the background: 'off' | 'loading' | 'ready' | 'failed'.
  var autoState = 'off';

  function autoModelId() {
    return (config && config.AUTO_MODEL) || null;
  }

  function modelLists() {
    if (!allowDownloads()) {
      var main = [{ id: BUILT_IN.id, name: BUILT_IN.name, detail: BUILT_IN.detail, available: true, group: 'Built in' }];
      var auto = autoModelId() && catalogModel(autoModelId());
      if (auto && auto.available && autoState !== 'failed' && autoState !== 'off') {
        main.push(autoState === 'ready'
          ? { id: auto.id, name: auto.displayName, detail: 'ALLINONE\'s own AI · built in', available: true, group: 'Built in' }
          : { id: auto.id, name: auto.displayName, detail: 'ALLINONE\'s own AI · built in', available: false,
              badge: 'Getting ready…', badgeKind: 'size', note: auto.displayName + ' is getting ready. Offline Lite answers until then.', group: 'Built in' });
      }
      return { main: main, more: [] };
    }
    var catalog = ALLINONE.engineCatalog ? ALLINONE.engineCatalog.list() : [];

    var aiModels = catalog.filter(function (m) { return m.available && m.source === 'WebLLM'; }).map(function (m) {
      var item = { id: m.id, name: m.displayName, detail: m.short || m.description, recommended: m.recommended };
      if (aiSupport.reason === 'checking') {
        item.available = false;
        item.badge = 'Checking…';
        item.badgeKind = 'size';
        item.note = 'Checking if this device can run on-device AI…';
      } else if (!aiSupport.ok) {
        item.available = false;
        item.badge = 'Needs WebGPU';
        item.badgeKind = 'warn';
        item.note = 'This browser can\'t run on-device AI yet. Try Chrome or Edge on a computer, or a newer iPhone or iPad.';
      } else {
        item.available = true;
        item.badge = isDownloadedId(m.id) ? 'Downloaded' : String(m.sizeLabel || '').replace('~', '');
        item.badgeKind = isDownloadedId(m.id) ? 'ok' : 'size';
      }
      return item;
    });

    var pro = !!(ALLINONE.pro && ALLINONE.pro.isPro());
    var ours = catalog.filter(function (m) { return m.family === 'ALLINONE'; }).map(function (m) {
      if (m.available && m.source === 'ONE' && m.pro && !pro) {
        return {
          id: m.id, name: m.displayName, detail: m.short || m.description, available: false,
          badge: 'Pro', badgeKind: 'pro', needsPro: true
        };
      }
      if (m.available && m.source === 'ONE') {
        return {
          id: m.id, name: m.displayName, detail: m.short || m.description, available: true,
          badge: isDownloadedId(m.id) ? 'Downloaded' : String(m.sizeLabel || '').replace('~', ''),
          badgeKind: isDownloadedId(m.id) ? 'ok' : 'size'
        };
      }
      return {
        id: m.id, name: m.displayName, detail: m.short || m.description,
        available: false, badge: m.pro ? 'Pro · soon' : 'Coming soon', badgeKind: 'soon', note: m.displayName + ' is coming soon'
      };
    });

    function group(list, label) {
      return list.map(function (item) { item.group = label; return item; });
    }

    // On phones, list the phone-friendly model first.
    var phone = global.matchMedia && global.matchMedia('(pointer: coarse)').matches;
    var recommended = aiModels.filter(function (m) { return m.recommended; });
    if (phone) {
      recommended.sort(function (a, b) {
        return (catalogModel(b.id).phoneFriendly ? 1 : 0) - (catalogModel(a.id).phoneFriendly ? 1 : 0);
      });
    }

    var main = group([{ id: BUILT_IN.id, name: BUILT_IN.name, detail: BUILT_IN.detail, available: true }], 'Built in')
      .concat(group(recommended, 'AI models · download once'))
      .concat(group(ours.slice(0, 2), 'ALLINONE models'));
    var more = group(aiModels.filter(function (m) { return !m.recommended; }), 'More AI models')
      .concat(group(ours.slice(2), 'ALLINONE models'));

    return { main: main, more: more };
  }

  function refreshPicker() {
    var lists = modelLists();
    ui.setModels(lists.main, lists.more, selectedModelId(), onModelPick);
  }

  function updateStatus() {
    var st = ALLINONE.ai ? ALLINONE.ai.status() : { status: 'off' };
    var model = catalogModel(state.engine.modelId);
    if (state.engine.mode === 'webgpu' && model && st.status === 'loading' && st.modelId === model.id) {
      ui.setStatus((isDownloadedId(model.id) ? 'Starting ' : 'Downloading ') + model.displayName + '… ' + Math.round(st.progress * 100) + '%', 'busy');
    } else if (state.engine.mode === 'webgpu' && model && st.status === 'ready') {
      ui.setStatus(model.displayName + ' · on your device', 'ok');
    } else {
      ui.setStatus('Offline Lite · on your device', 'ok');
    }
  }

  function useOfflineLite(quiet) {
    state.engine.mode = 'offline-lite';
    state.engine.modelId = null;
    saveState();
    ui.selectModel(BUILT_IN.id);
    ui.hideAiProgress();
    if (ALLINONE.ai) ALLINONE.ai.unload();
    updateStatus();
    if (!quiet) ui.toast('Switched to Offline Lite');
  }

  function startModel(id, isDownload) {
    var model = catalogModel(id);
    if (!model || !ALLINONE.ai) return;

    state.engine.mode = 'webgpu';
    state.engine.modelId = id;
    saveState();
    ui.selectModel(id);
    ui.showAiProgress(model.displayName, 0, isDownload);
    updateStatus();

    ALLINONE.ai.load(id, function (p) {
      ui.showAiProgress(model.displayName, p, isDownload);
    }).then(function (st) {
      if (!st || st.modelId !== id || st.status !== 'ready') return;  // another model was picked meanwhile
      if (!isDownloadedId(id)) state.engine.downloaded.push(id);
      saveState();
      ui.hideAiProgress();
      updateStatus();
      refreshPicker();
      ui.toast(model.displayName + ' is ready! Ask me anything. 🎉', 3000);
      ui.bobReact('happy', 1500);
    }).catch(function (err) {
      if (ALLINONE.ai.status().modelId !== id) return;
      if (global.console) console.error('[ALLINONE] AI model failed to load:', err);
      ui.hideAiProgress();
      useOfflineLite(true);
      ui.toast(ALLINONE.ai.friendlyError(err) + ' Using Offline Lite.', 4500);
    });
  }

  function onModelPick(id) {
    if (id === BUILT_IN.id) {
      if (autoModelId()) { state.engine.preferLite = true; saveState(); }
      if (state.engine.mode !== 'offline-lite') useOfflineLite(false);
      return;
    }
    if (!allowDownloads()) {
      if (id === autoModelId() && autoState === 'ready') {
        state.engine.preferLite = false;
        useAutoModel(false);
      }
      return;
    }
    var model = catalogModel(id);
    if (!model || !model.available) return;

    var st = ALLINONE.ai.status();
    if (st.modelId === id && (st.status === 'loading' || st.status === 'ready')) {
      ui.toast(st.status === 'ready' ? model.displayName + ' is already on.' : model.displayName + ' is still loading…');
      return;
    }

    if (isDownloadedId(id)) {
      startModel(id, false);
      return;
    }

    ui.confirmDownload(model, function () { startModel(id, true); });
  }

  /** Switch to the background-loaded model (ONE-1), quietly unless asked. */
  function useAutoModel(quiet) {
    var id = autoModelId();
    var model = catalogModel(id);
    if (!model) return;
    state.engine.mode = 'webgpu';
    state.engine.modelId = id;
    saveState();
    ui.selectModel(id);
    updateStatus();
    if (!quiet) ui.toast('Switched to ' + model.displayName);
  }

  /** Load ONE-1 in the background, with no popup or progress bar. */
  function autoLoad() {
    var id = autoModelId();
    if (!id || !ALLINONE.ai) return;
    var conn = global.navigator && global.navigator.connection;
    if (conn && conn.saveData) return;   // the person turned on Data Saver
    detectOwnModels().then(function () {
      var model = catalogModel(id);
      if (!model || !model.available) return;
      autoState = 'loading';
      refreshPicker();
      return ALLINONE.ai.load(id).then(function (st) {
        if (!st || st.status !== 'ready' || st.modelId !== id) { autoState = 'failed'; refreshPicker(); return; }
        autoState = 'ready';
        if (!isDownloadedId(id)) state.engine.downloaded.push(id);
        saveState();
        if (!busy && state.engine.mode === 'offline-lite' && !state.engine.preferLite) useAutoModel(true);
        refreshPicker();
      });
    }).catch(function (err) {
      autoState = 'failed';
      if (global.console) console.warn('[ALLINONE] ONE-1 could not load, staying on Offline Lite:', err);
      refreshPicker();
    });
  }

  function cleanUpOldDownloads() {
    if (!leftoverDownloads.length || !ALLINONE.ai) return;
    var ids = leftoverDownloads.slice();
    leftoverDownloads = [];
    saveState();
    Promise.all(ids.map(function (id) { return ALLINONE.ai.remove(id).catch(function () {}); })).then(function () {
      ui.toast('Removed an old AI model download to free up space.', 3500);
    });
  }

  // On startup: check if this device can run AI, and restart a model that's already saved.
  // ALLINONE's own models turn on by themselves once their files are on the site
  // (for ONE-1: models/one-1/manifest.json, tokenizer.json, weights.bin).
  function detectOwnModels() {
    var catalog = ALLINONE.engineCatalog ? ALLINONE.engineCatalog.list() : [];
    var own = catalog.filter(function (m) { return m.family === 'ALLINONE' && m.manifestUrl; });
    return Promise.all(own.map(function (m) {
      return fetch(m.manifestUrl, { cache: 'no-cache' }).then(function (res) {
        return res.ok ? res.json() : null;
      }).then(function (man) {
        if (!man || man.format !== 'ONE-weights-v1') return;
        ALLINONE.engineCatalog.markAvailable(m.id, {
          source: 'ONE',
          sizeLabel: '~' + Math.max(1, Math.round(man.bytes / 1e6)) + ' MB',
          version: man.version || (man.created + '-' + man.bytes),
          parts: man.parts || [{ file: 'weights.bin', bytes: man.bytes }],
          params: man.params,
          short: 'ALLINONE\'s own AI · runs on your device'
        });
      }).catch(function () { /* not released yet */ });
    }));
  }

  // Start the saved model again (if its download is still on this device).
  function restartSavedModel(id) {
    ALLINONE.ai.isDownloaded(id).then(function (saved) {
      if (state.engine.modelId !== id) return;
      if (saved) {
        startModel(id, false);
      } else {
        state.engine.downloaded = state.engine.downloaded.filter(function (d) { return d !== id; });
        useOfflineLite(true);
        refreshPicker();
        var model = catalogModel(id);
        ui.toast((model ? model.displayName : 'Your AI model') + ' isn\'t saved on this device anymore. Pick it again to download it.', 4500);
      }
    });
  }

  function setupModelPicker() {
    refreshPicker();
    updateStatus();
    if (!allowDownloads()) {
      // No download buttons. Start on the built-in brain, delete any other model saved
      // earlier, and quietly load ALLINONE's own AI (ONE-1) in the background.
      var keep = autoModelId();
      if (state.engine.mode !== 'offline-lite') useOfflineLite(true);
      var saved = (state.engine.downloaded || []).filter(function (id) { return id !== keep; });
      state.engine.downloaded = (state.engine.downloaded || []).filter(function (id) { return id === keep; });
      saveState();
      if (ALLINONE.ai && saved.length) {
        saved.forEach(function (id) { ALLINONE.ai.remove(id).catch(function () {}); });
      }
      if (ALLINONE.ai) ALLINONE.ai.onChange(updateStatus);
      autoLoad();
      return;
    }
    if (ALLINONE.pro) {
      ALLINONE.pro.onChange(function (pro) {
        var cur = catalogModel(state.engine.modelId);
        if (!pro && cur && cur.pro && state.engine.mode === 'webgpu') useOfflineLite(true);
        refreshPicker();
      });
    }
    if (!ALLINONE.ai) return;
    cleanUpOldDownloads();

    ALLINONE.ai.onChange(updateStatus);

    detectOwnModels().then(function () {
      refreshPicker();
      var id = state.engine.modelId;
      if (state.engine.mode !== 'webgpu' || !id) return;
      var m = catalogModel(id);
      if (m && m.pro && !(ALLINONE.pro && ALLINONE.pro.isPro())) useOfflineLite(true);
      else if (m && m.available && m.source === 'ONE') restartSavedModel(id);
      else if (!m || !m.available) useOfflineLite(true);
    });

    ALLINONE.ai.checkSupport().then(function (support) {
      aiSupport = support;
      refreshPicker();

      if (state.engine.mode !== 'webgpu' || !state.engine.modelId) return;
      var id = state.engine.modelId;
      var m = catalogModel(id);
      if (!m || m.source !== 'WebLLM') return;  // ONE models don't need WebGPU

      if (!support.ok) {
        useOfflineLite(true);
        return;
      }

      ALLINONE.ai.isDownloaded(id).then(function (saved) {
        if (state.engine.modelId !== id) return;
        if (saved) {
          startModel(id, false);
        } else {
          state.engine.downloaded = state.engine.downloaded.filter(function (d) { return d !== id; });
          useOfflineLite(true);
          refreshPicker();
          var model = catalogModel(id);
          ui.toast((model ? model.displayName : 'Your AI model') + ' isn\'t saved on this device anymore. Pick it again to download it.', 4500);
        }
      });
    });
  }

  function removeDownloads() {
    if (!state.engine.downloaded.length || !ALLINONE.ai) return;
    var ok = false;
    try { ok = global.confirm('Remove the downloaded AI model from this device? You can download it again later.'); }
    catch (e) { ok = true; }
    if (!ok) return;

    var ids = state.engine.downloaded.slice();
    useOfflineLite(true);
    state.engine.downloaded = [];
    saveState();
    refreshPicker();
    ui.syncAiSettings([]);
    Promise.all(ids.map(function (id) { return ALLINONE.ai.remove(id).catch(function () {}); })).then(function () {
      ui.toast('AI download removed');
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
        ui.syncAiSettings(state.engine.downloaded.map(function (id) {
          var m = catalogModel(id);
          return m ? m.displayName : id;
        }));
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

    if (ui.els.settingsLookup) {
      ui.els.settingsLookup.addEventListener('change', function () {
        state.lookup = ui.els.settingsLookup.checked;
        saveState();
        ui.toast(state.lookup ? 'Bob can look things up on Wikipedia and Wiktionary' : 'Lookups off');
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
    if (ui.els.aiRemoveBtn) ui.els.aiRemoveBtn.addEventListener('click', removeDownloads);
    if (ui.els.resetAppBtn)  ui.els.resetAppBtn.addEventListener('click', resetApp);

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (ui.isModelMenuOpen()) {
        ui.closeModelMenu(true);
      } else if (ui.isDownloadOpen()) {
        ui.closeDownload();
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
