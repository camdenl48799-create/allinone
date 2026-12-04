/* Daily message limit for free users. ALLINONE Pro is unlimited.
 * Change the number in js/config.js (FREE_DAILY_MESSAGES). It resets at midnight. */
(function (global) {
  'use strict';

  var ALLINONE = (global.ALLINONE = global.ALLINONE || {});
  var KEY = 'allinone.usage.v1';

  function limit() {
    var n = ALLINONE.config && ALLINONE.config.FREE_DAILY_MESSAGES;
    return typeof n === 'number' && n > 0 ? n : 50;
  }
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
  function left(now) { return isPro() ? Infinity : Math.max(0, limit() - used(now)); }
  function canSend(now) { return left(now) > 0; }

  function count(now) {
    if (isPro()) return;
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
    if (n === Infinity || n > 10) { note.hidden = true; return; }
    note.hidden = false;
    note.innerHTML = '';
    note.appendChild(doc.createTextNode(n === 0
      ? 'No free messages left today. '
      : n + ' free message' + (n === 1 ? '' : 's') + ' left today. '));
    var b = doc.createElement('button');
    b.type = 'button';
    b.textContent = 'Go unlimited with Pro';
    b.addEventListener('click', openPro);
    note.appendChild(b);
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
    card.innerHTML =
      '<strong>You\'ve used today\'s ' + limit() + ' free messages</strong>' +
      '<span>Come back tomorrow for more, or get ALLINONE Pro for unlimited messages.</span>';
    var b = doc.createElement('button');
    b.type = 'button';
    b.className = 'btn primary';
    b.textContent = 'Get Pro for unlimited';
    b.addEventListener('click', openPro);
    card.appendChild(b);
    chat.appendChild(card);
    if (ALLINONE.ui && ALLINONE.ui.scrollToBottom) ALLINONE.ui.scrollToBottom();
    refresh();
  }

  function start() {
    refresh();
    if (ALLINONE.pro) ALLINONE.pro.onChange(function () {
      refresh();
      if (isPro()) {
        var card = doc.querySelector('.limit-card');
        if (card) card.parentNode.removeChild(card);
      }
    });
  }

  if (doc) {
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
    else start();
  }

  ALLINONE.usage = { limit: limit, used: used, left: left, canSend: canSend, count: count, showLimit: showLimit, refresh: refresh };
})(typeof window !== 'undefined' ? window : globalThis);
