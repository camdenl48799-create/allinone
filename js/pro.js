/* ALLINONE Pro: $10/month. Pro badge, color themes, Bob skins, early access,
 * and the smarter ONE models. Payments happen on Stripe's own page (api/pro.js);
 * this file never sees card details. */
(function (global) {
  'use strict';

  var ALLINONE = (global.ALLINONE = global.ALLINONE || {});
  var doc = global.document;
  var KEY = 'allinone.pro.v1';
  var RECHECK_MS = 12 * 3600 * 1000;      // ask Stripe again twice a day
  var OFFLINE_GRACE_MS = 7 * 24 * 3600 * 1000; // stay Pro offline for a week

  var THEMES = [
    { id: 'red', name: 'Red', color: '#e01e2b' },
    { id: 'blue', name: 'Ocean', color: '#2f6bff' },
    { id: 'purple', name: 'Grape', color: '#8b5cf6' },
    { id: 'green', name: 'Mint', color: '#16a34a' },
    { id: 'gold', name: 'Gold', color: '#e0a800' },
    { id: 'pink', name: 'Pink', color: '#ec4899' }
  ];
  var SKINS = [
    { id: 'classic', name: 'Classic', color: '#e8222f' },
    { id: 'blue', name: 'Blue', color: '#2f6bff' },
    { id: 'purple', name: 'Grape', color: '#8b5cf6' },
    { id: 'green', name: 'Slime', color: '#22c55e' },
    { id: 'gold', name: 'Golden', color: '#f5b400' },
    { id: 'ghost', name: 'Ghost', color: '#d9dbe0' }
  ];

  var listeners = [];
  var state = load();

  function load() {
    try { return JSON.parse(global.localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  function save() {
    try { global.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function isPro() {
    if (!state.code || !state.active) return false;
    return Date.now() - (state.checked || 0) < OFFLINE_GRACE_MS;
  }

  function toast(t, ms) {
    if (ALLINONE.ui && ALLINONE.ui.toast) ALLINONE.ui.toast(t, ms || 3500);
  }

  function api(body) {
    return fetch('/api/pro', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error(data.error || 'Something went wrong. Try again.');
          if (res.status === 404 && !data.error) {
            // The payment part of the site isn't there (this site has no /api/pro).
            err.message = 'Pro isn\'t open yet (the payment server isn\'t on this site).';
          } else if (data.notReady) {
            err.message = 'Pro isn\'t open yet' +
              (data.missing && data.missing.length ? ' (missing ' + data.missing.join(' and ') + ' in Vercel)' : '') +
              (data.problem ? ' (' + data.problem + ')' : '') + '.';
          } else if (data.stripe) {
            err.message = data.error + ' Stripe says: ' + data.stripe;
          }
          err.notReady = !!data.notReady || res.status === 404;
          throw err;
        }
        return data;
      });
    });
  }

  function setStatus(data) {
    var was = isPro();
    state.code = data.code || state.code;
    state.active = !!data.active;
    state.renews = data.renews || null;
    state.canceling = !!data.canceling;
    state.checked = Date.now();
    save();
    apply();
    if (was !== isPro()) listeners.forEach(function (fn) { try { fn(isPro()); } catch (e) {} });
  }

  /* ---------- looks: themes and Bob skins (Pro only) ---------- */

  function apply() {
    var root = doc.documentElement;
    var pro = isPro();
    var theme = pro && state.theme && state.theme !== 'red' ? state.theme : null;
    var skin = pro && state.skin && state.skin !== 'classic' ? state.skin : null;
    if (theme) root.setAttribute('data-accent', theme); else root.removeAttribute('data-accent');
    if (skin) root.setAttribute('data-bob-skin', skin); else root.removeAttribute('data-bob-skin');
    root.classList.toggle('is-pro', pro);
    var btn = doc.getElementById('proBtn');
    if (btn) {
      btn.classList.toggle('on', pro);
      btn.querySelector('span').textContent = pro ? 'ALLINONE Pro' : 'Get Pro';
    }
  }

  /* ---------- the Pro panel ---------- */

  function el(tag, cls, html) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  var CHECK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var PERKS = [
    ['Smarter ONE models', 'Get ONE-1 Pro and future bigger models first.'],
    ['Color themes and Bob skins', 'Make ALLINONE and Bob your color.'],
    ['Early access', 'Try new features before everyone else.'],
    ['Pro badge', 'Show you\'re a supporter.'],
    ['Keep ALLINONE going', 'You help pay for servers and new models.']
  ];

  function overlay() {
    var o = doc.getElementById('proOverlay');
    if (o) return o;
    o = el('div', 'overlay');
    o.id = 'proOverlay';
    o.hidden = true;
    o.innerHTML = '<div class="modal pro-modal" role="dialog" aria-modal="true" aria-labelledby="proTitle"></div>';
    o.addEventListener('click', function (e) { if (e.target === o) close(); });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !o.hidden) close(); });
    doc.body.appendChild(o);
    return o;
  }

  function swatches(list, current, onPick, label) {
    var row = el('div', 'pro-swatches');
    row.setAttribute('role', 'radiogroup');
    row.setAttribute('aria-label', label);
    list.forEach(function (it) {
      var b = el('button', 'pro-swatch');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', it.id === current ? 'true' : 'false');
      b.title = it.name;
      b.innerHTML = '<span class="dot" style="background:' + it.color + '"></span><span class="nm">' + it.name + '</span>';
      b.addEventListener('click', function () { onPick(it.id); });
      row.appendChild(b);
    });
    return row;
  }

  function render(welcome) {
    var m = overlay().querySelector('.pro-modal');
    m.innerHTML = '';
    var head = el('div', 'pro-head', '<span class="pro-chip">PRO</span>');
    var h = el('h2', '', isPro() ? (welcome ? 'Welcome to Pro! 🎉' : 'You\'re Pro') : 'ALLINONE Pro');
    h.id = 'proTitle';
    head.appendChild(h);
    m.appendChild(head);

    if (!isPro()) {
      m.appendChild(el('p', 'pro-price', '<strong>$10</strong> / month · cancel anytime'));
      var ul = el('ul', 'pro-perks');
      PERKS.forEach(function (p) {
        ul.appendChild(el('li', '', CHECK + '<span><strong>' + p[0] + '</strong><small>' + p[1] + '</small></span>'));
      });
      m.appendChild(ul);
      var buy = el('button', 'btn primary pro-buy', 'Get Pro for $10/month');
      buy.type = 'button';
      buy.addEventListener('click', function () {
        buy.disabled = true;
        buy.textContent = 'Opening secure checkout…';
        api({ action: 'checkout' }).then(function (d) {
          global.location.href = d.url;
        }).catch(function (err) {
          buy.disabled = false;
          buy.textContent = 'Get Pro for $10/month';
          toast(err.message, 8000);
        });
      });
      m.appendChild(buy);
      m.appendChild(el('p', 'pro-fine', 'Payments are handled by Stripe. ALLINONE never sees your card.'));

      var restore = el('details', 'pro-restore');
      restore.innerHTML = '<summary>Already have Pro? Enter your Pro code</summary>' +
        '<form class="pro-code-form"><input id="proCodeInput" autocomplete="off" spellcheck="false" placeholder="cus_…" aria-label="Pro code">' +
        '<button class="btn" type="submit">Restore</button></form>';
      restore.querySelector('form').addEventListener('submit', function (e) {
        e.preventDefault();
        var code = restore.querySelector('input').value.trim();
        if (!code) return;
        api({ action: 'status', code: code }).then(function (d) {
          if (d.active) { setStatus(d); render(true); toast('Pro restored on this device!'); }
          else toast('That code doesn\'t have an active Pro plan.', 4000);
        }).catch(function (err) { toast(err.message, 4000); });
      });
      m.appendChild(restore);
    } else {
      if (state.canceling && state.renews) {
        m.appendChild(el('p', 'pro-note', 'Your plan is canceled and ends on ' + new Date(state.renews * 1000).toLocaleDateString() + '.'));
      }
      m.appendChild(el('h3', 'pro-sub', 'Color theme'));
      m.appendChild(swatches(THEMES, state.theme || 'red', function (id) { state.theme = id; save(); apply(); render(); }, 'Color theme'));
      m.appendChild(el('h3', 'pro-sub', 'Bob skin'));
      m.appendChild(swatches(SKINS, state.skin || 'classic', function (id) { state.skin = id; save(); apply(); render(); }, 'Bob skin'));

      m.appendChild(el('h3', 'pro-sub', 'Your Pro code'));
      var codeRow = el('div', 'pro-code-row');
      var code = el('code', '', '');
      code.textContent = state.code;
      var copy = el('button', 'btn', 'Copy');
      copy.type = 'button';
      copy.addEventListener('click', function () {
        (global.navigator.clipboard ? global.navigator.clipboard.writeText(state.code) : Promise.reject())
          .then(function () { toast('Pro code copied'); }, function () { toast('Select the code and copy it'); });
      });
      codeRow.appendChild(code);
      codeRow.appendChild(copy);
      m.appendChild(codeRow);
      m.appendChild(el('p', 'pro-fine', 'Save this code. Type it in on your other phones or computers to use Pro there too. Keep it private.'));

      var manage = el('button', 'btn pro-manage', 'Manage or cancel subscription');
      manage.type = 'button';
      manage.addEventListener('click', function () {
        manage.disabled = true;
        api({ action: 'portal', code: state.code }).then(function (d) {
          global.location.href = d.url;
        }).catch(function (err) { manage.disabled = false; toast(err.message, 4000); });
      });
      m.appendChild(manage);
    }

    var x = el('button', 'icon-btn pro-x', '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', close);
    m.appendChild(x);
  }

  function open(welcome) {
    render(welcome);
    var o = overlay();
    o.classList.remove('closing');
    o.hidden = false;
    var first = o.querySelector('.pro-buy, .pro-swatch');
    if (first) first.focus();
  }
  function close() {
    var o = doc.getElementById('proOverlay');
    if (o) o.hidden = true;
  }

  function buildButton() {
    var foot = doc.querySelector('.sidebar-foot');
    if (!foot || doc.getElementById('proBtn')) return;
    var b = el('button', 'sb-settings pro-btn',
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/></svg><span>Get Pro</span>');
    b.type = 'button';
    b.id = 'proBtn';
    b.addEventListener('click', function () { open(false); });
    foot.insertBefore(b, foot.firstChild);
  }

  /* ---------- start up ---------- */

  function recheck() {
    if (!state.code || (global.navigator.onLine === false)) return;
    if (Date.now() - (state.checked || 0) < RECHECK_MS) return;
    api({ action: 'status', code: state.code }).then(setStatus).catch(function () { /* try again later */ });
  }

  function handleReturn() {
    var params;
    try { params = new URLSearchParams(global.location.search); } catch (e) { return; }
    var pro = params.get('pro');
    if (!pro) return;
    var sid = params.get('session_id');
    try { global.history.replaceState(null, '', global.location.pathname); } catch (e) {}
    if (pro === 'success' && sid) {
      api({ action: 'status', session_id: sid }).then(function (d) {
        setStatus(d);
        if (d.active) open(true);
        else toast('Payment received. Pro will turn on in a moment. Open Get Pro and restore with your code if it doesn\'t.', 6000);
      }).catch(function (err) { toast(err.message, 5000); });
    } else if (pro === 'cancel') {
      toast('No worries, you weren\'t charged.');
    }
  }

  function start() {
    buildButton();
    apply();
    handleReturn();
    recheck();
  }

  apply();
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
  else start();

  ALLINONE.pro = {
    isPro: isPro,
    open: open,
    close: close,
    onChange: function (fn) { listeners.push(fn); },
    // For "early access" features: if (ALLINONE.pro.early()) { ...new thing... }
    early: isPro,
    themes: THEMES,
    skins: SKINS
  };
})(window);
