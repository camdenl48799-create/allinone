/* Daily message limits. Free users get FREE_DAILY_MESSAGES, ALLINONE Pro gets
 * PRO_DAILY_MESSAGES (both in js/config.js). They reset at midnight. */
(function (global) {
  'use strict';

  var ALLINONE = (global.ALLINONE = global.ALLINONE || {});
  var KEY = 'allinone.usage.v1';

  function num(name, fallback) {
    var n = ALLINONE.config && ALLINONE.config[name];
    return typeof n === 'number' && n > 0 ? n : fallback;
  }
  function freeLimit() { return num('FREE_DAILY_MESSAGES', 50); }
  function proLimit() { return num('PRO_DAILY_MESSAGES', 500); }
  function limit() { return isPro() ? proLimit() : freeLimit(); }
  function today(now) {
    var d = now ? new Date(now) : new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function read(now) {
    var s = null;
    try { s = JSON.parse(global.localStorage.getItem(KEY)); } catch (e) {}
    if (!s || s.day !== today(now)) s = { day: today(now), n: 0 };
    return s;
  }
  function isPro() { return !!(ALLINONE.pro && ALLINONE.pro.isPro()); }

  function used(now) { return read(now).n; }
  function left(now) { return Math.max(0, limit() - used(now)); }
  function canSend(now) { return left(now) > 0; }

  function count(now) {
    var s = read(now);
    s.n += 1;
    try { global.localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    refresh();
  }

  /* ---------- what people see ---------- */

  var doc = global.document;

  function openPro() { if (ALLINONE.pro) ALLINONE.pro.open(false); }

  /** Little "8 free messages left today" line under the message box. */
  function refresh() {
    if (!doc) return;
    var note = doc.getElementById('usageLeft');
    if (!note) {
      var disc = doc.getElementById('disclaimer');
      if (!disc || !disc.parentNode) return;
      note = doc.createElement('p');
      note.id = 'usageLeft';
      note.className = 'usage-left';
      note.setAttribute('aria-live', 'polite');
      disc.parentNode.insertBefore(note, disc);
    }
    var n = left();
    var pro = isPro();
    if (n > (pro ? 25 : 10)) { note.hidden = true; return; }
    note.hidden = false;
    note.innerHTML = '';
    var kind = pro ? 'Pro' : 'free';
    note.appendChild(doc.createTextNode(n === 0
      ? 'No ' + kind + ' messages left today. '
      : n + ' ' + kind + ' message' + (n === 1 ? '' : 's') + ' left today. '));
    if (!pro) {
      var b = doc.createElement('button');
      b.type = 'button';
      b.textContent = 'Get ' + proLimit() + ' a day with Pro';
      b.addEventListener('click', openPro);
      note.appendChild(b);
    }
  }

  /** Card in the chat when today's free messages are used up. */
  function showLimit() {
    var chat = doc && doc.getElementById('chat');
    if (!chat) return;
    var old = chat.querySelector('.limit-card');
    if (old) old.parentNode.removeChild(old);
    var card = doc.createElement('div');
    card.className = 'limit-card';
    card.setAttribute('role', 'status');
    if (isPro()) {
      card.innerHTML =
        '<strong>You\'ve used today\'s ' + proLimit() + ' Pro messages</strong>' +
        '<span>Wow, that\'s a lot of chatting! Your messages refill at midnight.</span>';
    } else {
      card.innerHTML =
        '<strong>You\'ve used today\'s ' + freeLimit() + ' free messages</strong>' +
        '<span>Come back tomorrow for more, or get ALLINONE Pro for ' + proLimit() + ' messages a day.</span>';
      var b = doc.createElement('button');
      b.type = 'button';
      b.className = 'btn primary';
      b.textContent = 'Get Pro: ' + proLimit() + ' a day';
      b.addEventListener('click', openPro);
      card.appendChild(b);
    }
    chat.appendChild(card);
    if (ALLINONE.ui && ALLINONE.ui.scrollToBottom) ALLINONE.ui.scrollToBottom();
    refresh();
  }

  function start() {
    refresh();
    if (ALLINONE.pro) ALLINONE.pro.onChange(function () {
      refresh();
      var card = doc.querySelector('.limit-card');
      if (card && canSend()) card.parentNode.removeChild(card);
    });
  }

  if (doc) {
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
    else start();
  }

  ALLINONE.usage = { limit: limit, freeLimit: freeLimit, proLimit: proLimit, used: used, left: left, canSend: canSend, count: count, showLimit: showLimit, refresh: refresh };
})(typeof window !== 'undefined' ? window : globalThis);
