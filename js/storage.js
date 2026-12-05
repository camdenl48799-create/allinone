(function (global) {
  'use strict';

  var ALLINONE = (global.ALLINONE = global.ALLINONE || {});
  var config = ALLINONE.config;

  var memoryStore = {};
  var available = true;

  try {
    var probeKey = '__allinone_probe__';
    global.localStorage.setItem(probeKey, '1');
    global.localStorage.removeItem(probeKey);
  } catch (err) {
    available = false;
    if (global.console) {
      console.warn('[ALLINONE] localStorage unavailable — falling back to in-memory storage.');
    }
  }

  var PREFIX = (config && config.STORAGE_KEY
    ? config.STORAGE_KEY.split('.').slice(0, 1).join('.')
    : 'allinone') + '.';

  function rawGet(key) {
    return available ? global.localStorage.getItem(key) : memoryStore[key];
  }

  function rawSet(key, value) {
    if (available) global.localStorage.setItem(key, value);
    else memoryStore[key] = value;
  }

  function rawRemove(key) {
    if (available) global.localStorage.removeItem(key);
    else delete memoryStore[key];
  }

  function cleanMessages(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || typeof m.text !== 'string') continue;
      if (m.role !== 'user' && m.role !== 'ai') continue;
      out.push({ role: m.role, text: m.text, ts: typeof m.ts === 'number' ? m.ts : Date.now() });
    }
    return out;
  }

  /** Short title for a chat, taken from its first message. */
  function titleFrom(text) {
    var t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!t) return 'New chat';
    return t.length > 42 ? t.slice(0, 41).trim() + '…' : t;
  }

  /**
   * Saved chats for the sidebar. Older saves only had one "history" list;
   * that becomes the first chat so nobody loses their messages.
   */
  function migrateConversations(saved) {
    var out = [];
    var maxChats = (config && config.MAX_CONVERSATIONS) || 50;

    if (Array.isArray(saved.conversations)) {
      for (var i = 0; i < saved.conversations.length; i++) {
        var c = saved.conversations[i];
        if (!c || typeof c.id !== 'string' || !c.id) continue;
        var messages = cleanMessages(c.messages);
        if (!messages.length) continue;
        out.push({
          id: c.id,
          title: typeof c.title === 'string' && c.title ? c.title.slice(0, 60) : titleFrom(messages[0].text),
          messages: messages,
          createdAt: typeof c.createdAt === 'number' ? c.createdAt : messages[0].ts,
          updatedAt: typeof c.updatedAt === 'number' ? c.updatedAt : messages[messages.length - 1].ts
        });
      }
    } else {
      var history = cleanMessages(saved.history);
      if (history.length) {
        var firstUser = history.filter(function (m) { return m.role === 'user'; })[0];
        out.push({
          id: 'c' + history[0].ts.toString(36),
          title: titleFrom(firstUser ? firstUser.text : 'Earlier chat'),
          messages: history,
          createdAt: history[0].ts,
          updatedAt: history[history.length - 1].ts
        });
      }
    }

    out.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    return out.slice(0, maxChats);
  }

  /**
   * Migrate any older saved state to the current schema.
   * Preserves userName, assistantName, personality, safeMode, history.
   * Adds engine defaults when missing.
   */
  function migrateState(saved) {
    if (!saved || typeof saved !== 'object') {
      return {
        version: config.STORAGE_VERSION || 2,
        assistantName: (config && config.DEFAULT_ASSISTANT_NAME) || 'Nova',
        userName: '',
        personality: (config && config.DEFAULT_PERSONALITY) || 'friendly',
        safeMode: true,
        setupComplete: false,
        history: [],
        conversations: [],
        activeId: null,
        engine: {
          mode: (config && config.ENGINE && config.ENGINE.defaultMode) || 'offline-lite',
          modelId: null
        }
      };
    }

    var conversations = migrateConversations(saved);
    var activeId = null;
    if (typeof saved.activeId === 'string') {
      for (var c = 0; c < conversations.length; c++) {
        if (conversations[c].id === saved.activeId) activeId = saved.activeId;
      }
    } else if (!Array.isArray(saved.conversations) && conversations.length) {
      // Old single-chat save: keep showing that chat.
      activeId = conversations[0].id;
    }

    var out = {
      version: config.STORAGE_VERSION || 2,
      assistantName: typeof saved.assistantName === 'string' ? saved.assistantName : ((config && config.DEFAULT_ASSISTANT_NAME) || 'Nova'),
      userName: typeof saved.userName === 'string' ? saved.userName : '',
      personality: typeof saved.personality === 'string' ? saved.personality : ((config && config.DEFAULT_PERSONALITY) || 'friendly'),
      safeMode: saved.safeMode === false ? false : true,
      lookup: saved.lookup === false ? false : true,
      setupComplete: saved.setupComplete === true,
      history: Array.isArray(saved.history) ? saved.history.slice() : [],
      conversations: conversations,
      activeId: activeId,
      engine: {
        mode: 'offline-lite',
        modelId: null,
        downloaded: []
      }
    };

    // Preserve any already-valid engine settings from a newer record
    if (saved.engine && typeof saved.engine === 'object') {
      if (Array.isArray(saved.engine.downloaded)) {
        out.engine.downloaded = saved.engine.downloaded.filter(function (id) {
          return typeof id === 'string' && (!ALLINONE.engineCatalog ||
            ALLINONE.engineCatalog.isSelectable(id) || ALLINONE.engineCatalog.isOwn(id));
        });
      }
      if (saved.engine.preferLite === true) out.engine.preferLite = true;
      if (saved.engine.mode === 'webgpu' || saved.engine.mode === 'offline-lite') {
        out.engine.mode = saved.engine.mode;
      }
      if (typeof saved.engine.modelId === 'string' && saved.engine.modelId) {
        // Only keep modelId if the catalog still considers it selectable
        if (ALLINONE.engineCatalog && typeof ALLINONE.engineCatalog.isSelectable === 'function') {
          if (ALLINONE.engineCatalog.isSelectable(saved.engine.modelId) || ALLINONE.engineCatalog.isOwn(saved.engine.modelId)) {
            out.engine.modelId = saved.engine.modelId;
          }
        } else {
          // Catalog not loaded yet — keep the string; later load will re-validate
          out.engine.modelId = saved.engine.modelId;
        }
      }
    }

    return out;
  }

  ALLINONE.storage = {
    available: available,

    load: function (key, fallback) {
      try {
        var raw = rawGet(key);
        if (raw === null || raw === undefined || raw === '') return fallback;
        var parsed = JSON.parse(raw);
        return parsed === null || parsed === undefined ? fallback : parsed;
      } catch (err) {
        if (global.console) {
          console.warn('[ALLINONE] Could not read storage key "' + key + '" — using defaults.', err);
        }
        return fallback;
      }
    },

    save: function (key, value) {
      try {
        var raw = JSON.stringify(value);
        rawSet(key, raw);
        return true;
      } catch (err) {
        if (global.console) {
          console.warn('[ALLINONE] Could not write storage key "' + key + '".', err);
        }
        return false;
      }
    },

    remove: function (key) {
      try { rawRemove(key); }
      catch (err) { /* ignore */ }
    },

    clearAll: function () {
      try {
        if (available) {
          var doomed = [];
          for (var i = 0; i < global.localStorage.length; i++) {
            var k = global.localStorage.key(i);
            if (k && k.indexOf(PREFIX) === 0) doomed.push(k);
          }
          for (var j = 0; j < doomed.length; j++) {
            global.localStorage.removeItem(doomed[j]);
          }
        } else {
          memoryStore = {};
        }
      } catch (err) { /* ignore */ }
    },

    migrateState: migrateState,
    titleFrom: titleFrom
  };
})(typeof window !== 'undefined' ? window : global);
