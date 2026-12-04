/* Lets people put ALLINONE on their phone's Home Screen like a real app,
 * and turns on the offline helper (sw.js). */
(function (global) {
  'use strict';
  var doc = global.document;
  var nav = global.navigator || {};
  var DISMISS_KEY = 'allinone.installDismissed';
  var deferred = null;

  function standalone() {
    return !!((global.matchMedia && global.matchMedia('(display-mode: standalone)').matches) || nav.standalone);
  }
  function isIOS() {
    var ua = nav.userAgent || '';
    return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1);
  }
  function isPhone() {
    return !!(global.matchMedia && global.matchMedia('(max-width: 899px)').matches);
  }
  function dismissed() {
    try { return global.localStorage.getItem(DISMISS_KEY) === '1'; } catch (e) { return false; }
  }

  function canOffer() { return !standalone() && (deferred || isIOS()); }

  function iosSheet() {
    var o = doc.getElementById('iosInstall');
    if (!o) {
      o = doc.createElement('div');
      o.className = 'overlay';
      o.id = 'iosInstall';
      o.innerHTML =
        '<div class="modal install-sheet" role="dialog" aria-modal="true" aria-labelledby="iosInstallTitle">' +
          '<img src="img/icon-192.png" alt="" width="64" height="64" class="install-icon">' +
          '<h2 id="iosInstallTitle">Add ALLINONE to your Home Screen</h2>' +
          '<ol class="install-steps">' +
            '<li>Tap the <strong>Share</strong> button ' +
              '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-label="share icon"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg> in Safari.</li>' +
            '<li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>' +
            '<li>Tap <strong>Add</strong>. ALLINONE shows up with your apps.</li>' +
          '</ol>' +
          '<button class="btn primary" type="button" id="iosInstallOk">Got it</button>' +
        '</div>';
      doc.body.appendChild(o);
      o.addEventListener('click', function (e) { if (e.target === o || e.target.id === 'iosInstallOk') close(); });
    }
    function close() { o.hidden = true; }
    o.hidden = false;
    var ok = doc.getElementById('iosInstallOk');
    if (ok) ok.focus();
  }

  function install() {
    if (deferred) {
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; sync(); }, function () {});
    } else if (isIOS()) {
      iosSheet();
    }
  }

  function sync() {
    var side = doc.getElementById('installBtn');
    if (side) side.hidden = !canOffer();
    var banner = doc.getElementById('installBanner');
    if (banner) banner.hidden = !(canOffer() && isPhone() && !dismissed());
  }

  function build() {
    var foot = doc.querySelector('.sidebar-foot');
    if (foot && !doc.getElementById('installBtn')) {
      var b = doc.createElement('button');
      b.type = 'button';
      b.className = 'sb-settings';
      b.id = 'installBtn';
      b.hidden = true;
      b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M12 7v7M9 11l3 3 3-3"/></svg><span>Install app</span>';
      b.addEventListener('click', install);
      foot.insertBefore(b, foot.firstChild);
    }
    var wrap = doc.querySelector('.composer-wrap');
    if (wrap && !doc.getElementById('installBanner')) {
      var bar = doc.createElement('div');
      bar.className = 'install-banner';
      bar.id = 'installBanner';
      bar.hidden = true;
      bar.innerHTML =
        '<img src="img/icon-192.png" alt="" width="36" height="36">' +
        '<span class="ib-text"><strong>Get the ALLINONE app</strong><small>Add it to your Home Screen. Free, no store needed.</small></span>' +
        '<button type="button" class="ib-add">Add</button>' +
        '<button type="button" class="ib-x" aria-label="Not now">' +
          '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
      bar.querySelector('.ib-add').addEventListener('click', install);
      bar.querySelector('.ib-x').addEventListener('click', function () {
        try { global.localStorage.setItem(DISMISS_KEY, '1'); } catch (e) {}
        sync();
      });
      var composer = doc.getElementById('composer');
      wrap.insertBefore(bar, composer || null);
    }
    sync();
  }

  global.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    sync();
  });
  global.addEventListener('appinstalled', function () { deferred = null; sync(); });

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', build);
  else build();

  // Offline helper: only on real websites (https) or when testing on this computer.
  if ('serviceWorker' in nav && (global.location.protocol === 'https:' || global.location.hostname === 'localhost')) {
    global.addEventListener('load', function () {
      nav.serviceWorker.register('/sw.js').catch(function () {});
    });
  }
})(window);
