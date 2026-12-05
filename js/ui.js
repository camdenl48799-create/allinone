(function (global) {
  'use strict';

  var ALLINONE = (global.ALLINONE = global.ALLINONE || {});
  var config = ALLINONE.config;
  var bob = ALLINONE.bob;

  var els = {};
  var toastTimer = null;
  var assistantName = '';
  var chatHandlers = { open: function () {}, remove: function () {}, retry: function () {} };

  function $(id) { return document.getElementById(id); }

  function cacheDom() {
    els.app = $('app');
    els.sidebar = $('sidebar');
    els.scrim = $('scrim');
    els.menuBtn = $('menuBtn');
    els.sidebarClose = $('sidebarClose');
    els.sidebarLogo = $('sidebarLogo');
    els.newChatBtn = $('newChatBtn');
    els.newChatTopBtn = $('newChatTopBtn');
    els.chatList = $('chatList');
    els.chatListEmpty = $('chatListEmpty');

    els.brandLogo = $('brandLogo');
    els.aiNameLabel = $('aiNameLabel');
    els.chat = $('chat');
    els.starters = $('starters');
    els.composer = $('composer');
    els.input = $('input');
    els.sendBtn = $('sendBtn');
    els.stopBtn = $('stopBtn');
    els.disclaimer = $('disclaimer');
    els.modelPicker = $('modelPicker');
    els.modelBtn = $('modelBtn');
    els.modelName = $('modelName');
    els.modelMenu = $('modelMenu');
    els.statusText = $('statusText');
    els.liveDot = $('liveDot');
    els.aiProgress = $('aiProgress');
    els.aiProgressText = $('aiProgressText');
    els.aiProgressPct = $('aiProgressPct');
    els.aiProgressBar = $('aiProgressBar');
    els.aiProgressFill = $('aiProgressFill');
    els.aiProgressNote = $('aiProgressNote');
    els.downloadOverlay = $('downloadOverlay');
    els.downloadTitle = $('downloadTitle');
    els.downloadSize = $('downloadSize');
    els.downloadTip = $('downloadTip');
    els.downloadCancel = $('downloadCancel');
    els.downloadConfirm = $('downloadConfirm');
    els.aiSettings = $('aiSettings');
    els.aiSettingsText = $('aiSettingsText');
    els.aiRemoveBtn = $('aiRemoveBtn');
    els.settingsBtn = $('settingsBtn');

    els.setupOverlay = $('setupOverlay');
    els.setupLogo = $('setupLogo');
    els.nameSuggestions = $('nameSuggestions');
    els.setupNameInput = $('setupNameInput');
    els.setupError = $('setupError');
    els.setupStartBtn = $('setupStartBtn');

    els.settingsOverlay = $('settingsOverlay');
    els.settingsClose = $('settingsClose');
    els.settingsNameInput = $('settingsNameInput');
    els.settingsNameSave = $('settingsNameSave');
    els.settingsError = $('settingsError');
    els.settingsPersonality = $('settingsPersonality');
    els.settingsUserName = $('settingsUserName');
    els.settingsSafe = $('settingsSafe');
    els.settingsLookup = $('settingsLookup');
    els.clearChatBtn = $('clearChatBtn');
    els.resetAppBtn = $('resetAppBtn');

    els.toast = $('toast');
  }

  /* ---------- icons ---------- */

  var ICONS = {
    copy: '<rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15H4.5A2.5 2.5 0 0 1 2 12.5v-8A2.5 2.5 0 0 1 4.5 2h8A2.5 2.5 0 0 1 15 4.5V5"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    retry: '<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6"/><path d="m19 6-1 13.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19.5L5 6"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9.5h.01M15 9.5h.01"/>',
    math: '<path d="M5 7h6M8 4v6M14 7h5M5 17h6M14.5 14.5l4 4M18.5 14.5l-4 4"/>',
    cube: '<path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z"/>'
  };

  function icon(name, size) {
    var s = size || 18;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  /* ---------- Bob ---------- */

  // Small, still Bob for chat avatars (cheap enough for long chats).
  function logoSVG(size) {
    return bob.svg({ size: size || 40, detail: 'mini' });
  }

  function renderBobs() {
    if (els.brandLogo) els.brandLogo.innerHTML = bob.svg({ size: 36, look: true });
    if (els.setupLogo) els.setupLogo.innerHTML = bob.svg({ size: 80, look: true });
    if (els.sidebarLogo) els.sidebarLogo.innerHTML = logoSVG(26);
  }

  /** Bob's ongoing mood in the header (e.g. while a reply is being made). */
  function setBobMood(mood) {
    bob.setMood(els.brandLogo, mood);
  }

  /** Bob reacts for a moment, then goes back to what he was doing. */
  function bobReact(mood, ms, where) {
    bob.react(where === 'setup' ? els.setupLogo : els.brandLogo, mood, ms);
  }

  /* ---------- text formatting ---------- */

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function inlineFormat(str) {
    var t = escapeHtml(str);
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    t = t.replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
    return t;
  }

  function formatText(raw) {
    var lines = String(raw == null ? '' : raw).split('\n');
    var html = '';
    var inCode = false;
    var codeLines = [];
    var listOpen = false;

    function closeList() {
      if (listOpen) { html += '</ul>'; listOpen = false; }
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];

      if (/^\s*```/.test(line)) {
        if (inCode) {
          html += '<pre class="code"><code>' + escapeHtml(codeLines.join('\n')) + '</code></pre>';
          codeLines = []; inCode = false;
        } else {
          closeList(); inCode = true; codeLines = [];
        }
        continue;
      }

      if (inCode) { codeLines.push(line); continue; }

      var bullet = line.match(/^\s*[-*•]\s+(.*)$/);
      if (bullet) {
        if (!listOpen) { html += '<ul>'; listOpen = true; }
        html += '<li>' + inlineFormat(bullet[1]) + '</li>';
        continue;
      }

      closeList();

      if (line.trim() === '') { html += '<div class="gap"></div>'; continue; }
      html += '<div>' + inlineFormat(line) + '</div>';
    }

    if (inCode) html += '<pre class="code"><code>' + escapeHtml(codeLines.join('\n')) + '</code></pre>';
    closeList();

    return html;
  }

  /* ---------- chat area ---------- */

  function calm() {
    return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  var raf = global.requestAnimationFrame ? global.requestAnimationFrame.bind(global) : function (f) { return setTimeout(f, 16); };
  var unraf = global.cancelAnimationFrame ? global.cancelAnimationFrame.bind(global) : clearTimeout;

  /** Show a panel (overlay, menu, scrim). */
  function showSmooth(el) {
    if (!el) return;
    clearTimeout(el._closeTimer);
    el.classList.remove('closing');
    el.removeAttribute('inert');
    el.hidden = false;
  }

  /**
   * Hide a panel with a short fade. It counts as hidden right away (el.hidden is true),
   * it just stays painted for a moment while it fades out, and can't be clicked.
   */
  function hideSmooth(el, ms) {
    if (!el || el.hidden) return;
    el.hidden = true;
    if (calm()) return;
    el.classList.add('closing');
    el.setAttribute('inert', '');
    clearTimeout(el._closeTimer);
    el._closeTimer = setTimeout(function () {
      el.classList.remove('closing');
      el.removeAttribute('inert');
    }, ms || 190);
  }

  var follow = null;

  function nearBottom() {
    if (!els.chat) return true;
    if (follow) return true;
    return els.chat.scrollHeight - els.chat.scrollTop - els.chat.clientHeight < 80;
  }

  function stopFollow() {
    if (follow) { unraf(follow); follow = null; }
  }

  /** Glide down to the newest message (or jump there with instant = true). */
  function scrollToBottom(instant) {
    if (!els.chat) return;
    if (instant === true || calm()) {
      stopFollow();
      try { els.chat.scrollTop = els.chat.scrollHeight; } catch (e) {}
      syncScrollUi();
      return;
    }
    if (follow) return;
    function step() {
      var target = els.chat.scrollHeight - els.chat.clientHeight;
      var gap = target - els.chat.scrollTop;
      if (gap <= 1) {
        els.chat.scrollTop = target;
        follow = null;
        syncScrollUi();
        return;
      }
      els.chat.scrollTop += Math.max(1.5, gap * 0.22);
      follow = raf(step);
    }
    follow = raf(step);
  }

  /** Top bar line when scrolled, and the "jump to newest" button. */
  function syncScrollUi() {
    if (!els.chat || !els.app) return;
    els.app.classList.toggle('scrolled', els.chat.scrollTop > 6);
    if (els.jumpBtn) {
      var away = els.chat.scrollHeight - els.chat.scrollTop - els.chat.clientHeight > 240;
      els.jumpBtn.classList.toggle('show', away && !follow);
      els.jumpBtn.tabIndex = away ? 0 : -1;
    }
  }

  function bindScroll() {
    if (!els.chat) return;
    var jump = document.createElement('button');
    jump.type = 'button';
    jump.className = 'jump-btn';
    jump.tabIndex = -1;
    jump.setAttribute('aria-label', 'Go to newest message');
    jump.innerHTML = icon('down', 18);
    jump.addEventListener('click', function () { scrollToBottom(); });
    var wrap = document.querySelector('.composer-wrap');
    if (wrap) { wrap.insertBefore(jump, wrap.firstChild); els.jumpBtn = jump; }
    var ticking = false;
    els.chat.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      raf(function () { ticking = false; syncScrollUi(); });
    }, { passive: true });
    // If the person scrolls up themselves, stop pulling them back down.
    ['wheel', 'touchstart'].forEach(function (ev) {
      els.chat.addEventListener(ev, function (e) {
        if (ev === 'wheel' && e.deltaY > 0) return;
        stopFollow();
      }, { passive: true });
    });
  }

  function setEmpty(isEmpty) {
    if (els.app) els.app.classList.toggle('is-empty', !!isEmpty);
    if (els.starters) els.starters.hidden = !isEmpty;
  }

  function removeEmpty() {
    var empty = $('emptyState');
    var wasEmpty = !!(els.app && els.app.classList.contains('is-empty'));
    var wrap = document.querySelector('.composer-wrap');
    var before = wasEmpty && wrap && !calm() ? wrap.getBoundingClientRect().top : null;
    if (empty && empty.parentNode) empty.parentNode.removeChild(empty);
    setEmpty(false);
    // On big screens the message box starts in the middle; glide it down instead of jumping.
    if (before !== null) {
      var moved = before - wrap.getBoundingClientRect().top;
      if (Math.abs(moved) > 4) {
        wrap.style.transition = 'none';
        wrap.style.transform = 'translateY(' + moved + 'px)';
        void wrap.offsetHeight;
        wrap.style.transition = 'transform 0.45s var(--ease-out)';
        wrap.style.transform = '';
        setTimeout(function () { wrap.style.transition = ''; }, 480);
      }
    }
  }

  function showEmpty() {
    if (!els.chat) return;
    els.chat.innerHTML =
      '<section class="empty" id="emptyState">' +
        '<div class="empty-bob" id="heroBob">' + bob.svg({ size: 84, look: true }) + '</div>' +
        '<h2 class="empty-title">What can I help with?</h2>' +
        '<p class="empty-sub">I\'m <strong id="emptyName">' + escapeHtml(assistantName) + '</strong>. ' +
          'I run right on your device: no accounts, no API keys, and your chats stay private.</p>' +
      '</section>';
    setEmpty(true);
  }

  function copyText(text, button) {
    function done() {
      if (button) {
        button.innerHTML = icon('check', 16);
        button.classList.add('done');
        setTimeout(function () {
          button.innerHTML = icon('copy', 16);
          button.classList.remove('done');
        }, 1400);
      }
      toast('Copied');
    }

    try {
      if (global.navigator && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, fallback);
        return;
      }
    } catch (e) { /* use the fallback */ }
    fallback();

    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        done();
      } catch (e) {
        toast('Could not copy');
      }
    }
  }

  function addActions(wrap, text) {
    var body = wrap.querySelector('.msg-body');
    if (!body) return;
    var row = document.createElement('div');
    row.className = 'msg-actions';

    var copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'act';
    copy.setAttribute('aria-label', 'Copy reply');
    copy.title = 'Copy';
    copy.innerHTML = icon('copy', 16);
    copy.addEventListener('click', function () { copyText(text, copy); });

    var retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'act act-retry';
    retry.setAttribute('aria-label', 'Try again');
    retry.title = 'Try again';
    retry.innerHTML = icon('retry', 16);
    retry.hidden = true;
    retry.addEventListener('click', function () { chatHandlers.retry(); });

    row.appendChild(copy);
    row.appendChild(retry);
    body.appendChild(row);
  }

  // Only the newest reply gets a "Try again" button.
  function refreshRetry() {
    if (!els.chat) return;
    var buttons = els.chat.querySelectorAll('.act-retry');
    for (var i = 0; i < buttons.length; i++) buttons[i].hidden = true;
    var msgs = els.chat.querySelectorAll('.msg:not(.system)');
    var last = msgs[msgs.length - 1];
    if (last && last.classList.contains('ai') && !last.classList.contains('typing') && !last.classList.contains('streaming')) {
      var btn = last.querySelector('.act-retry');
      if (btn) btn.hidden = false;
    }
  }

  function buildAiMessage() {
    var wrap = document.createElement('div');
    wrap.className = 'msg ai';
    wrap.innerHTML =
      '<div class="avatar">' + logoSVG(28) + '</div>' +
      '<div class="msg-body"><div class="content"></div></div>';
    return wrap;
  }

  function addMessage(role, text, options) {
    options = options || {};
    if (!els.chat) return null;
    removeEmpty();

    var wrap;
    if (role === 'ai') {
      wrap = buildAiMessage();
      wrap.querySelector('.content').innerHTML = formatText(text);
      addActions(wrap, text);
    } else if (role === 'user') {
      wrap = document.createElement('div');
      wrap.className = 'msg user';
      var bubble = document.createElement('div');
      bubble.className = 'bubble';
      bubble.innerHTML = formatText(text);
      wrap.appendChild(bubble);
    } else {
      wrap = document.createElement('div');
      wrap.className = 'msg system';
      var note = document.createElement('div');
      note.className = 'note';
      note.innerHTML = formatText(text);
      wrap.appendChild(note);
    }

    els.chat.appendChild(wrap);
    if (!options.noRefresh) refreshRetry();
    if (!options.noScroll) scrollToBottom();
    return wrap;
  }

  function renderConversation(messages, name) {
    if (name) assistantName = name;
    clearChat();
    if (!messages || !messages.length) {
      showEmpty();
      return;
    }
    for (var i = 0; i < messages.length; i++) {
      var m = addMessage(messages[i].role, messages[i].text, { noScroll: true, noRefresh: true });
      if (m) m.classList.add('quiet');
    }
    refreshRetry();
    scrollToBottom(true);
    if (els.chat && !calm()) {
      els.chat.classList.remove('swap');
      void els.chat.offsetWidth;
      els.chat.classList.add('swap');
    }
  }

  function lastChildDeep(el) {
    var node = el.lastElementChild;
    if (!node) return el;
    if (node.tagName === 'UL') return node.lastElementChild || node;
    if (node.tagName === 'PRE') return node.querySelector('code') || node;
    return node;
  }

  /**
   * Write the reply out word by word, like newer AI apps.
   * done(textShown, wasStopped) runs once it has finished or been stopped.
   */
  function streamMessage(text, done) {
    removeEmpty();
    var full = String(text == null ? '' : text);
    var parts = full.split(/(\s+)/);
    var step = Math.max(1, Math.ceil(parts.length / 70));
    var shown = 0;
    var finished = false;

    var wrap = buildAiMessage();
    wrap.classList.add('streaming');
    var content = wrap.querySelector('.content');
    els.chat.appendChild(wrap);
    els.chat.setAttribute('aria-busy', 'true');
    scrollToBottom();

    function render(withCursor) {
      content.innerHTML = formatText(parts.slice(0, shown).join(''));
      if (withCursor) {
        var cursor = document.createElement('span');
        cursor.className = 'cursor';
        lastChildDeep(content).appendChild(cursor);
      }
    }

    // Smooth, steady writing: how much shows depends on time passed, painted every frame.
    var started = null;
    var timer = null;
    function tick(now) {
      if (finished) return;
      if (started === null) started = now;
      var want = Math.min(parts.length, Math.floor((now - started) / 24 * step) + 1);
      if (want !== shown) {
        var stick = nearBottom();
        shown = want;
        render(true);
        if (stick) scrollToBottom();
      }
      if (shown >= parts.length) { finish(false); return; }
      timer = raf(tick);
    }
    timer = raf(tick);

    function finish(stopped) {
      if (finished) return;
      finished = true;
      unraf(timer);
      els.chat.removeAttribute('aria-busy');
      wrap.classList.remove('streaming');
      var finalText = parts.slice(0, shown).join('').replace(/\s+$/, '');
      if (!finalText.trim()) {
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      } else {
        render(false);
        addActions(wrap, finalText);
      }
      refreshRetry();
      done(finalText, stopped);
    }

    return {
      stop: function () { finish(true); },
      // Used when switching chats mid-reply: stop quietly, keep nothing.
      abandon: function () {
        finished = true;
        unraf(timer);
        if (els.chat) els.chat.removeAttribute('aria-busy');
      }
    };
  }

  function removeLastAiMessage() {
    if (!els.chat) return;
    var msgs = els.chat.querySelectorAll('.msg.ai:not(.typing)');
    var last = msgs[msgs.length - 1];
    if (last && last.parentNode) last.parentNode.removeChild(last);
  }

  function clearChat() {
    if (els.chat) els.chat.innerHTML = '';
    hideTyping();
  }

  var TYPING_LABEL = { thinking: 'Thinking', writing: 'Writing', math: 'Doing the math', lookup: 'Looking it up' };

  function showTyping(mood) {
    if (!els.chat) return;
    hideTyping();
    removeEmpty();
    mood = mood || 'thinking';
    var wrap = document.createElement('div');
    wrap.className = 'msg ai typing';
    wrap.id = 'typingIndicator';
    wrap.innerHTML =
      '<div class="avatar">' + bob.svg({ size: 28, mood: mood === 'lookup' ? 'thinking' : mood }) + '</div>' +
      '<div class="msg-body"><span class="shimmer">' + (TYPING_LABEL[mood] || 'Thinking') + '</span>' +
      '<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></div>';
    els.chat.appendChild(wrap);
    setBobMood(mood === 'lookup' ? 'thinking' : mood);
    refreshRetry();
    scrollToBottom();
  }

  function hideTyping() {
    var el = $('typingIndicator');
    if (el && el.parentNode) el.parentNode.removeChild(el);
    setBobMood('idle');
  }

  /* ---------- sidebar ---------- */

  function dayGroup(ts) {
    var now = new Date();
    var startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var day = 86400000;
    if (ts >= startToday) return 'Today';
    if (ts >= startToday - day) return 'Yesterday';
    if (ts >= startToday - 6 * day) return 'Previous 7 days';
    return 'Older';
  }

  function renderChatList(conversations, activeId) {
    if (!els.chatList) return;
    els.chatList.innerHTML = '';
    if (els.chatListEmpty) els.chatListEmpty.hidden = conversations.length > 0;

    var lastGroup = null;
    conversations.forEach(function (chat) {
      var group = dayGroup(chat.updatedAt);
      if (group !== lastGroup) {
        var heading = document.createElement('li');
        heading.className = 'chat-group';
        heading.textContent = group;
        heading.setAttribute('role', 'presentation');
        els.chatList.appendChild(heading);
        lastGroup = group;
      }

      var li = document.createElement('li');
      li.className = 'chat-row' + (chat.id === activeId ? ' active' : '');

      var open = document.createElement('button');
      open.type = 'button';
      open.className = 'chat-item';
      open.textContent = chat.title;
      open.title = chat.title;
      if (chat.id === activeId) open.setAttribute('aria-current', 'page');
      open.addEventListener('click', function () { chatHandlers.open(chat.id); });

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'chat-del';
      del.setAttribute('aria-label', 'Delete chat: ' + chat.title);
      del.title = 'Delete chat';
      del.innerHTML = icon('trash', 15);
      del.addEventListener('click', function () { chatHandlers.remove(chat.id); });

      li.appendChild(open);
      li.appendChild(del);
      els.chatList.appendChild(li);
    });
  }

  function onChatAction(handlers) {
    for (var k in handlers) {
      if (Object.prototype.hasOwnProperty.call(handlers, k)) chatHandlers[k] = handlers[k];
    }
  }

  function isSidebarOpen() {
    return !!(els.app && els.app.classList.contains('sidebar-open'));
  }

  function openSidebar() {
    if (!els.app) return;
    els.app.classList.add('sidebar-open');
    showSmooth(els.scrim);
    if (els.menuBtn) els.menuBtn.setAttribute('aria-expanded', 'true');
    setTimeout(function () {
      try { if (els.newChatBtn) els.newChatBtn.focus(); } catch (e) {}
    }, 60);
  }

  function closeSidebar() {
    if (!isSidebarOpen()) return;
    els.app.classList.remove('sidebar-open');
    hideSmooth(els.scrim, 260);
    if (els.menuBtn) {
      els.menuBtn.setAttribute('aria-expanded', 'false');
      if (els.sidebar && els.sidebar.contains(document.activeElement)) {
        try { els.menuBtn.focus(); } catch (e) {}
      }
    }
  }

  /* ---------- composer ---------- */

  function autosize() {
    if (!els.input) return;
    els.input.style.height = 'auto';
    els.input.style.height = Math.min(els.input.scrollHeight, 200) + 'px';
  }

  function syncSendButton() {
    if (els.sendBtn && els.input) els.sendBtn.disabled = !els.input.value.trim();
  }

  /** While a reply is being made, the send button turns into a stop button. */
  function setBusy(isBusy) {
    if (!els.sendBtn || !els.stopBtn) return;
    var active = document.activeElement;
    els.sendBtn.hidden = !!isBusy;
    els.stopBtn.hidden = !isBusy;
    if (isBusy && active === els.sendBtn) {
      try { els.stopBtn.focus(); } catch (e) {}
    } else if (!isBusy && active === els.stopBtn) {
      focusMessageInput();
    }
  }

  function renderStarters(starters, onPick) {
    if (!els.starters) return;
    els.starters.innerHTML = '';
    (starters || []).forEach(function (s) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'starter';
      btn.innerHTML =
        '<span class="starter-icon">' + icon(s.icon, 18) + '</span>' +
        '<span class="starter-text"><span class="starter-title">' + escapeHtml(s.title) + '</span>' +
        '<span class="starter-detail">' + escapeHtml(s.detail) + '</span></span>';
      btn.addEventListener('click', function () { onPick(s.prompt); });
      els.starters.appendChild(btn);
    });
  }

  function setAssistantName(name) {
    assistantName = name;
    if (els.aiNameLabel) els.aiNameLabel.textContent = name;
    if (els.input) els.input.placeholder = 'Message ' + name + '…';
    if (els.disclaimer) els.disclaimer.textContent = name + ' runs on your device and can make mistakes.';
    var emptyName = $('emptyName');
    if (emptyName) emptyName.textContent = name;
    try { document.title = name + ' · ' + config.APP_NAME; } catch (e) {}
  }

  /* ---------- model picker (in the message box) ---------- */

  var models = { main: [], more: [] };
  var selectedModel = null;
  var onModelSelect = function () {};

  function modelItem(m) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'model-item' + (m.available ? '' : ' soon');
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', m.id === selectedModel ? 'true' : 'false');
    if (!m.available) b.setAttribute('aria-disabled', 'true');
    b.innerHTML =
      '<span class="mi-text">' +
        '<span class="mi-name">' + escapeHtml(m.name) + '</span>' +
        '<span class="mi-detail">' + escapeHtml(m.detail) + '</span>' +
      '</span>' +
      '<span class="mi-end">' +
        (m.id === selectedModel
          ? icon('check', 18)
          : (m.badge ? '<span class="mi-badge mi-' + escapeHtml(m.badgeKind || 'soon') + '">' + escapeHtml(m.badge) + '</span>' : '')) +
      '</span>';
    b.addEventListener('click', function () { pickModel(m); });
    return b;
  }

  function renderModelMenu() {
    var menu = els.modelMenu;
    if (!menu) return;
    var moreWasOpen = !!menu.querySelector('.model-more.open');
    menu.innerHTML = '';

    // Each model can have a group heading ("Built in", "AI models"…).
    var lastHeading = null;
    function addItems(parent, list) {
      var lastGroup = lastHeading;
      list.forEach(function (m) {
        var g = m.group || (parent === menu && lastGroup === null ? 'Model' : null);
        if (g && g === lastHeading && parent !== menu) g = null;
        if (g && g !== lastGroup) {
          var label = document.createElement('div');
          label.className = 'mi-label';
          label.textContent = g;
          label.setAttribute('aria-hidden', 'true');
          parent.appendChild(label);
          lastGroup = g;
        }
        parent.appendChild(modelItem(m));
      });
      lastHeading = lastGroup;
    }

    addItems(menu, models.main);

    if (!models.more.length) return;

    var sep = document.createElement('div');
    sep.className = 'mi-sep';
    sep.setAttribute('role', 'separator');
    menu.appendChild(sep);

    var more = document.createElement('button');
    more.type = 'button';
    more.className = 'model-more';
    more.setAttribute('role', 'menuitem');
    more.setAttribute('aria-expanded', 'false');
    more.innerHTML = '<span>More models</span>' +
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

    var group = document.createElement('div');
    group.className = 'mi-group';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'More models');
    group.hidden = true;
    addItems(group, models.more);

    function setMore(open) {
      group.hidden = !open;
      more.classList.toggle('open', open);
      more.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    more.addEventListener('click', function () {
      var open = group.hidden;
      setMore(open);
      if (open) {
        var first = group.querySelector('.model-item');
        if (first) first.focus();
      }
    });
    setMore(moreWasOpen);

    menu.appendChild(more);
    menu.appendChild(group);
  }

  function isModelMenuOpen() {
    return !!(els.modelMenu && !els.modelMenu.hidden);
  }

  function menuButtons() {
    if (!els.modelMenu) return [];
    return Array.prototype.filter.call(els.modelMenu.querySelectorAll('button'), function (b) {
      return b.offsetParent !== null;
    });
  }

  function openModelMenu() {
    if (!els.modelMenu || !els.modelBtn) return;
    renderModelMenu();
    showSmooth(els.modelMenu);
    els.modelBtn.setAttribute('aria-expanded', 'true');
    var checked = els.modelMenu.querySelector('[aria-checked="true"]') || menuButtons()[0];
    if (checked) checked.focus();
  }

  function closeModelMenu(returnFocus) {
    if (!isModelMenuOpen()) return;
    hideSmooth(els.modelMenu, 130);
    els.modelBtn.setAttribute('aria-expanded', 'false');
    if (returnFocus) {
      try { els.modelBtn.focus(); } catch (e) {}
    }
  }

  function pickModel(m) {
    if (m.needsPro && ALLINONE.pro) {
      closeModelMenu(false);
      ALLINONE.pro.open(false);
      return;
    }
    if (!m.available) {
      toast(m.note || (m.name + ' is coming soon'), 3500);
      return;
    }
    closeModelMenu(true);
    onModelSelect(m.id, m);
  }

  /** Show a model as the chosen one (the app decides when). */
  function selectModel(id) {
    selectedModel = id;
    var all = models.main.concat(models.more);
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === id && els.modelName) els.modelName.textContent = all[i].name;
    }
    renderModelMenu();
  }

  /** main: models shown first. more: models under "More models". */
  function setModels(main, more, selectedId, onSelect) {
    models.main = main || [];
    models.more = more || [];
    selectedModel = selectedId;
    if (typeof onSelect === 'function') onModelSelect = onSelect;
    var all = models.main.concat(models.more);
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === selectedId && els.modelName) els.modelName.textContent = all[i].name;
    }
    renderModelMenu();
  }

  function bindModelPicker() {
    if (!els.modelBtn || !els.modelMenu) return;

    els.modelBtn.addEventListener('click', function () {
      if (isModelMenuOpen()) closeModelMenu(false); else openModelMenu();
    });

    els.modelBtn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        openModelMenu();
      }
    });

    els.modelMenu.addEventListener('keydown', function (e) {
      var items = menuButtons();
      var i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(i + 1) % items.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(i - 1 + items.length) % items.length].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModelMenu(true);
      } else if (e.key === 'Tab') {
        closeModelMenu(false);
      }
    });

    // Click anywhere else to close.
    document.addEventListener('pointerdown', function (e) {
      if (isModelMenuOpen() && els.modelPicker && !els.modelPicker.contains(e.target)) {
        closeModelMenu(false);
      }
    });
  }

  /* ---------- on-device AI: status, download prompt, progress ---------- */

  function setStatus(text, kind) {
    if (els.statusText) els.statusText.textContent = text;
    if (els.liveDot) els.liveDot.className = 'live-dot ' + (kind || 'ok');
  }

  var downloadHandler = null;

  function isDownloadOpen() {
    return !!(els.downloadOverlay && !els.downloadOverlay.hidden);
  }

  function confirmDownload(model, onConfirm) {
    if (!els.downloadOverlay) { onConfirm(); return; }
    downloadHandler = onConfirm;
    var phone = global.matchMedia && global.matchMedia('(pointer: coarse)').matches;
    els.downloadTitle.textContent = 'Download ' + model.displayName + '?';
    els.downloadSize.textContent = String(model.sizeLabel || '').replace('~', '');
    els.downloadTip.textContent = model.source === 'ONE'
      ? 'Works on most phones and computers. Use Wi-Fi if you can.'
      : phone && !model.phoneFriendly
      ? 'Heads up: this one is big for a phone. Qwen2.5 0.5B is the best pick for phones. Use Wi-Fi if you can.'
      : 'Use Wi-Fi if you can. Works best in Chrome or Edge on a computer, or on a newer iPhone or iPad.';
    showSmooth(els.downloadOverlay);
  }

  function closeDownload() {
    downloadHandler = null;
    hideSmooth(els.downloadOverlay);
  }

  function showAiProgress(name, p, isDownload) {
    if (!els.aiProgress) return;
    var pct = Math.round((p || 0) * 100);
    els.aiProgress.hidden = false;
    els.aiProgressText.textContent = (isDownload ? 'Downloading ' : 'Starting ') + name + '\u2026';
    els.aiProgressPct.textContent = pct + '%';
    els.aiProgressFill.style.width = pct + '%';
    els.aiProgressBar.setAttribute('aria-valuenow', String(pct));
    els.aiProgressNote.textContent = isDownload
      ? 'One-time download. You can keep chatting with Offline Lite while you wait.'
      : 'Loading the saved model into memory\u2026';
  }

  function hideAiProgress() {
    if (els.aiProgress) els.aiProgress.hidden = true;
  }

  function syncAiSettings(names) {
    if (!els.aiSettings) return;
    els.aiSettings.hidden = !names.length;
    if (els.aiSettingsText) els.aiSettingsText.textContent = names.length ? 'Saved on this device: ' + names.join(', ') : '';
  }

  /**
   * A reply that fills in as the AI writes it.
   * update(textSoFar) while writing, then done(finalText), or abandon().
   */
  function liveMessage() {
    removeEmpty();
    var wrap = buildAiMessage();
    wrap.classList.add('streaming');
    var content = wrap.querySelector('.content');
    els.chat.appendChild(wrap);
    els.chat.setAttribute('aria-busy', 'true');
    scrollToBottom();

    var latest = '';
    var queued = false;
    var closed = false;

    function paint() {
      queued = false;
      if (closed) return;
      var stick = nearBottom();
      content.innerHTML = formatText(latest);
      var cursor = document.createElement('span');
      cursor.className = 'cursor';
      lastChildDeep(content).appendChild(cursor);
      if (stick) scrollToBottom();
    }

    return {
      update: function (text) {
        latest = text;
        if (!queued) {
          queued = true;
          (global.requestAnimationFrame || setTimeout)(paint, 16);
        }
      },
      done: function (finalText) {
        if (closed) return;
        closed = true;
        var stick = nearBottom();
        els.chat.removeAttribute('aria-busy');
        wrap.classList.remove('streaming');
        if (!String(finalText || '').trim()) {
          if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        } else {
          content.innerHTML = formatText(finalText);
          addActions(wrap, finalText);
        }
        refreshRetry();
        if (stick) scrollToBottom();
      },
      abandon: function () {
        closed = true;
        if (els.chat) els.chat.removeAttribute('aria-busy');
      }
    };
  }

  function bindAi() {
    if (els.downloadCancel) els.downloadCancel.addEventListener('click', closeDownload);
    if (els.downloadConfirm) {
      els.downloadConfirm.addEventListener('click', function () {
        var fn = downloadHandler;
        closeDownload();
        if (fn) fn();
      });
    }
    if (els.downloadOverlay) {
      els.downloadOverlay.addEventListener('click', function (e) {
        if (e.target === els.downloadOverlay) closeDownload();
      });
    }
  }

  /* ---------- setup ---------- */

  function renderNameSuggestions(names, onPick) {
    if (!els.nameSuggestions) return;
    els.nameSuggestions.innerHTML = '';
    names.forEach(function (name) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'suggestion';
      btn.textContent = name;
      btn.addEventListener('click', function () {
        onPick(name);
        highlightSuggestion(name);
      });
      els.nameSuggestions.appendChild(btn);
    });
  }

  function highlightSuggestion(name) {
    if (!els.nameSuggestions) return;
    Array.prototype.forEach.call(els.nameSuggestions.children, function (child) {
      child.classList.toggle('selected', child.textContent === name);
    });
  }

  function openSetup(initialName) {
    if (!els.setupOverlay) return;
    showSmooth(els.setupOverlay);
    if (els.setupNameInput) els.setupNameInput.value = initialName || '';
    hideSetupError();
    setTimeout(function () {
      try { if (els.setupNameInput) els.setupNameInput.focus(); } catch (e) {}
    }, 60);
  }

  function closeSetup() {
    hideSmooth(els.setupOverlay, 260);
  }

  function getSetupName() {
    return els.setupNameInput ? els.setupNameInput.value : '';
  }

  function showSetupError(msg) {
    if (!els.setupError) return;
    els.setupError.textContent = msg;
    els.setupError.hidden = false;
  }

  function hideSetupError() {
    if (els.setupError) els.setupError.hidden = true;
  }

  /* ---------- settings ---------- */

  function buildPersonalityOptions(personalities, selectedId) {
    if (!els.settingsPersonality) return;
    els.settingsPersonality.innerHTML = '';
    personalities.forEach(function (p) {
      var opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.label + ' — ' + p.hint;
      els.settingsPersonality.appendChild(opt);
    });
    els.settingsPersonality.value = selectedId;
  }

  function syncSettings(state) {
    if (els.settingsNameInput) els.settingsNameInput.value = state.assistantName;
    if (els.settingsUserName) els.settingsUserName.value = state.userName || '';
    if (els.settingsPersonality) els.settingsPersonality.value = state.personality;
    if (els.settingsSafe) els.settingsSafe.checked = !!state.safeMode;
    if (els.settingsLookup) els.settingsLookup.checked = state.lookup !== false;
    hideSettingsError();
  }

  function openSettings(state) {
    if (!els.settingsOverlay) return;
    syncSettings(state);
    showSmooth(els.settingsOverlay);
  }

  function closeSettings() {
    hideSmooth(els.settingsOverlay);
  }

  function showSettingsError(msg) {
    if (!els.settingsError) return;
    els.settingsError.textContent = msg;
    els.settingsError.hidden = false;
  }

  function hideSettingsError() {
    if (els.settingsError) els.settingsError.hidden = true;
  }

  function getMessageInput() { return els.input ? els.input.value : ''; }

  function clearMessageInput() {
    if (!els.input) return;
    els.input.value = '';
    autosize();
    syncSendButton();
  }

  function focusMessageInput() {
    // Don't pop the phone keyboard open on its own.
    if (global.matchMedia && global.matchMedia('(hover: none)').matches) return;
    try { if (els.input) els.input.focus(); } catch (e) {}
  }

  function toast(message, ms) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.hidden = true; }, ms || 2200);
  }

  function bindLayout() {
    if (els.menuBtn) {
      els.menuBtn.addEventListener('click', function () {
        if (isSidebarOpen()) closeSidebar(); else openSidebar();
      });
    }
    if (els.sidebarClose) els.sidebarClose.addEventListener('click', closeSidebar);
    if (els.scrim) els.scrim.addEventListener('click', closeSidebar);
    if (els.input) {
      els.input.addEventListener('input', function () {
        autosize();
        syncSendButton();
      });
    }
    syncSendButton();
  }

  ALLINONE.ui = {
    init: function () {
      cacheDom();
      renderBobs();
      bindLayout();
      bindModelPicker();
      bindAi();
      bindScroll();
      bob.startLooking();
    },

    els: els,
    logoSVG: logoSVG,
    setBobMood: setBobMood,
    bobReact: bobReact,
    setBusy: setBusy,
    formatText: formatText,
    escapeHtml: escapeHtml,

    addMessage: addMessage,
    streamMessage: streamMessage,
    removeLastAiMessage: removeLastAiMessage,
    renderConversation: renderConversation,
    clearChat: clearChat,
    showTyping: showTyping,
    hideTyping: hideTyping,
    scrollToBottom: scrollToBottom,

    renderChatList: renderChatList,
    onChatAction: onChatAction,
    openSidebar: openSidebar,
    closeSidebar: closeSidebar,
    isSidebarOpen: isSidebarOpen,

    setAssistantName: setAssistantName,
    renderStarters: renderStarters,
    setModels: setModels,
    selectModel: selectModel,
    setStatus: setStatus,
    confirmDownload: confirmDownload,
    closeDownload: closeDownload,
    isDownloadOpen: isDownloadOpen,
    showAiProgress: showAiProgress,
    hideAiProgress: hideAiProgress,
    syncAiSettings: syncAiSettings,
    liveMessage: liveMessage,
    closeModelMenu: closeModelMenu,
    isModelMenuOpen: isModelMenuOpen,
    renderNameSuggestions: renderNameSuggestions,
    highlightSuggestion: highlightSuggestion,

    openSetup: openSetup,
    closeSetup: closeSetup,
    getSetupName: getSetupName,
    showSetupError: showSetupError,
    hideSetupError: hideSetupError,

    buildPersonalityOptions: buildPersonalityOptions,
    syncSettings: syncSettings,
    openSettings: openSettings,
    closeSettings: closeSettings,
    showSettingsError: showSettingsError,
    hideSettingsError: hideSettingsError,

    getMessageInput: getMessageInput,
    clearMessageInput: clearMessageInput,
    focusMessageInput: focusMessageInput,

    toast: toast
  };
})(window);
