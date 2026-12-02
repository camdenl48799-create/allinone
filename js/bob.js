/*
 * Bob the Ball — the ALLINONE mascot.
 *
 * A red matte clay ball with googly eyes, a goofy smile and fingerprint
 * dents. He squishes and bounces, and changes shape to show what the
 * assistant is doing.
 *
 * Moods:
 *   idle      breathing, blinking, eyes follow the pointer
 *   thinking  rocks side to side, looks up at thought bubbles
 *   writing   squishes flat and morphs into a sheet of paper with writing
 *   math      eyes dart around while math symbols float by
 *   happy     two squishy hops
 *   stop      leans back and holds up a stop sign
 *   pause     sleepy eyes, holds up a pause sign
 *
 * Usage:
 *   el.innerHTML = ALLINONE.bob.svg({ size: 42, look: true });
 *   ALLINONE.bob.setMood(el, 'thinking');
 *   ALLINONE.bob.react(el, 'happy', 1400);
 *
 * Pure SVG + CSS (see css/bob.css). No network, no images, no libraries.
 */
(function (global) {
  'use strict';

  var ALLINONE = (global.ALLINONE = global.ALLINONE || {});

  var MOODS = ['idle', 'thinking', 'writing', 'math', 'happy', 'stop', 'pause'];

  var INK = '#1d1416';
  var MOUTH_DARK = '#3a0508';
  var MOUTH_PATH = 'M33 64 Q50 90 68 62 Q50 70 33 64 Z';

  // Two googly eyes on purpose a little mismatched, pupils a bit cross-eyed.
  var EYES = [
    { cx: 38, cy: 47, r: 10.5, pr: 4.6, ox: 1.2, oy: 1.4 },
    { cx: 62.5, cy: 45, r: 12.5, pr: 5.2, ox: -1.2, oy: 2 }
  ];

  var counter = 0;

  function n(v) { return Math.round(v * 100) / 100; }

  function octagon(cx, cy, r) {
    var pts = [];
    for (var i = 0; i < 8; i++) {
      var a = (Math.PI / 180) * (22.5 + 45 * i);
      pts.push(n(cx + r * Math.cos(a)) + ',' + n(cy + r * Math.sin(a)));
    }
    return pts.join(' ');
  }

  var STOP_OUTER = octagon(82, 22, 13.5);
  var STOP_INNER = octagon(82, 22, 11.6);

  function validMood(mood) {
    return MOODS.indexOf(mood) !== -1 ? mood : 'idle';
  }

  /* ---------- drawing ---------- */

  function defs(u, full) {
    var out =
      '<defs>' +
        '<radialGradient id="' + u + '-body" cx="38%" cy="30%" r="78%">' +
          '<stop offset="0" stop-color="#ff6670"/>' +
          '<stop offset=".5" stop-color="#e8222f"/>' +
          '<stop offset="1" stop-color="#930b15"/>' +
        '</radialGradient>' +
        '<radialGradient id="' + u + '-hi" cx="50%" cy="50%" r="50%">' +
          '<stop offset="0" stop-color="#fff" stop-opacity=".38"/>' +
          '<stop offset="1" stop-color="#fff" stop-opacity="0"/>' +
        '</radialGradient>' +
        eyeClips(u);

    if (full) {
      out +=
        '<radialGradient id="' + u + '-lid" cx="50%" cy="15%" r="95%">' +
          '<stop offset="0" stop-color="#f2444f"/>' +
          '<stop offset="1" stop-color="#b0121c"/>' +
        '</radialGradient>' +
        '<linearGradient id="' + u + '-paper" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0" stop-color="#fffaf6"/>' +
          '<stop offset="1" stop-color="#f3dbd4"/>' +
        '</linearGradient>' +
        '<clipPath id="' + u + '-ball"><circle cx="50" cy="56" r="37"/></clipPath>' +
        '<clipPath id="' + u + '-mouth"><path d="' + MOUTH_PATH + '"/></clipPath>' +
        // Matte clay: soft bumpy grain lit from the top left, multiplied onto the colour.
        '<filter id="' + u + '-clay" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">' +
          '<feTurbulence type="fractalNoise" baseFrequency="0.16" numOctaves="3" seed="4" result="noise"/>' +
          '<feDiffuseLighting in="noise" surfaceScale="1.4" diffuseConstant="1" lighting-color="#fff" result="light">' +
            '<feDistantLight azimuth="235" elevation="55"/>' +
          '</feDiffuseLighting>' +
          // Squeeze the lighting toward white so the bumps stay gentle.
          '<feComponentTransfer in="light" result="soft">' +
            '<feFuncR type="linear" slope=".3" intercept=".74"/>' +
            '<feFuncG type="linear" slope=".3" intercept=".74"/>' +
            '<feFuncB type="linear" slope=".3" intercept=".74"/>' +
          '</feComponentTransfer>' +
          '<feBlend in="SourceGraphic" in2="soft" mode="multiply" result="lit"/>' +
          '<feComposite in="lit" in2="SourceGraphic" operator="in"/>' +
        '</filter>';
    }

    return out + '</defs>';
  }

  function eyeClips(u) {
    var out = '';
    for (var i = 0; i < EYES.length; i++) {
      var e = EYES[i];
      out += '<clipPath id="' + u + '-eye' + i + '"><circle cx="' + e.cx + '" cy="' + e.cy + '" r="' + n(e.r - 0.6) + '"/></clipPath>';
    }
    return out;
  }

  function fingerprint(u) {
    function rings(stroke, opacity, width, shift) {
      return '' +
        '<g stroke="' + stroke + '" stroke-opacity="' + opacity + '" stroke-width="' + width + '"' +
          (shift ? ' transform="translate(.7 .7)"' : '') + '>' +
          '<ellipse cx="70" cy="75" rx="2.6" ry="1.8"/>' +
          '<ellipse cx="70" cy="75" rx="5" ry="3.6" stroke-dasharray="14 3"/>' +
          '<ellipse cx="70" cy="75" rx="7.4" ry="5.4" stroke-dasharray="20 4 9 3"/>' +
          '<ellipse cx="70" cy="75" rx="9.8" ry="7.2" stroke-dasharray="26 5 12 4"/>' +
          '<ellipse cx="70" cy="75" rx="12.2" ry="9" stroke-dasharray="18 6 22 5"/>' +
        '</g>';
    }

    return '' +
      '<g class="bob-dents" clip-path="url(#' + u + '-ball)" fill="none" stroke-linecap="round">' +
        '<g transform="rotate(-28 70 75)">' +
          rings('#6e0710', '.4', '1', false) +
          rings('#ff8790', '.22', '.8', true) +
        '</g>' +
        // A couple of small thumb-press dents.
        '<ellipse cx="28.5" cy="73" rx="3.3" ry="2.1" fill="#6e0710" fill-opacity=".16" stroke="none"/>' +
        '<path d="M25.6 74.5 Q28.5 76.2 31.4 74.5" stroke="#ff8a93" stroke-opacity=".32" stroke-width=".8"/>' +
        '<ellipse cx="61" cy="23.5" rx="2.5" ry="1.5" fill="#6e0710" fill-opacity=".14" stroke="none"/>' +
        '<path d="M58.8 24.6 Q61 25.9 63.2 24.6" stroke="#ff8a93" stroke-opacity=".3" stroke-width=".7"/>' +
      '</g>';
  }

  function ball(u, full) {
    return '' +
      '<g class="bob-ball">' +
        '<circle cx="50" cy="56" r="37" fill="url(#' + u + '-body)"' +
          (full ? ' filter="url(#' + u + '-clay)"' : '') + '/>' +
        '<ellipse cx="36" cy="34" rx="17" ry="11" fill="url(#' + u + '-hi)" transform="rotate(-24 36 34)"/>' +
        (full ? fingerprint(u) : '') +
      '</g>';
  }

  function paper(u) {
    return '' +
      '<g class="bob-paper">' +
        '<path d="M23 12 H66 L80 26 V92 H23 Z" fill="url(#' + u + '-paper)" stroke="#d6b3ac" stroke-width="1.2" stroke-linejoin="round"/>' +
        '<path d="M66 12 V26 H80 Z" fill="#ecd0c9" stroke="#d6b3ac" stroke-width="1.2" stroke-linejoin="round"/>' +
        '<g class="bob-lines" stroke="#e01e2b" stroke-width="2.4" stroke-linecap="round" fill="none">' +
          '<path pathLength="1" d="M31 69 H58"/>' +
          '<path pathLength="1" d="M36 75 H70"/>' +
          '<path pathLength="1" d="M36 81 H63"/>' +
          '<path pathLength="1" d="M31 87 H50"/>' +
        '</g>' +
      '</g>';
  }

  function eye(u, i, full) {
    var e = EYES[i];
    var px = n(e.cx + e.ox);
    var py = n(e.cy + e.oy);

    return '' +
      '<g class="bob-eye">' +
        '<circle cx="' + e.cx + '" cy="' + e.cy + '" r="' + e.r + '" fill="#fff" stroke="' + INK + '" stroke-width="1.6"/>' +
        '<g clip-path="url(#' + u + '-eye' + i + ')">' +
          '<g class="bob-look"><g class="bob-pose"><g class="bob-jiggle">' +
            '<circle cx="' + px + '" cy="' + py + '" r="' + e.pr + '" fill="#141012"/>' +
            '<circle cx="' + n(px - 1.5) + '" cy="' + n(py - 1.6) + '" r="1.4" fill="#fff"/>' +
          '</g></g></g>' +
        '</g>' +
        (full
          ? '<circle class="bob-lid" cx="' + e.cx + '" cy="' + e.cy + '" r="' + n(e.r + 0.3) + '" fill="url(#' + u + '-lid)" stroke="' + INK + '" stroke-width="1.6"/>'
          : '') +
      '</g>';
  }

  function grin(u, full) {
    return '' +
      '<g class="bob-mouth bob-m-grin">' +
        '<path d="' + MOUTH_PATH + '" fill="' + MOUTH_DARK + '"/>' +
        (full
          ? '<g clip-path="url(#' + u + '-mouth)">' +
              '<ellipse cx="55" cy="76" rx="7.5" ry="4.6" fill="#ff7a88"/>' +
              '<rect x="45.5" y="65" width="5.6" height="5.4" rx="1.2" fill="#fff"/>' +
            '</g>'
          : '<rect x="46" y="66.8" width="5" height="3.6" rx="1" fill="#fff"/>') +
        '<path d="M30 61 Q31.5 64.5 34.5 66 M71 59.5 Q70 63 66.5 64.5" fill="none" stroke="' + MOUTH_DARK + '" stroke-width="1.6" stroke-linecap="round"/>' +
      '</g>';
  }

  function face(u, full) {
    var out = '<g class="bob-face">';

    if (full) {
      out +=
        '<ellipse cx="27.5" cy="60" rx="5.2" ry="3" fill="#ff7c88" fill-opacity=".42"/>' +
        '<ellipse cx="74" cy="58" rx="5.5" ry="3.1" fill="#ff7c88" fill-opacity=".42"/>';
    }

    out += eye(u, 0, full) + eye(u, 1, full) + grin(u, full);

    if (full) {
      out +=
        '<g class="bob-brows" fill="none" stroke="' + MOUTH_DARK + '" stroke-width="3.2" stroke-linecap="round">' +
          '<path d="M27 30 L44 35"/><path d="M56 31 L74 25"/>' +
        '</g>' +
        '<ellipse class="bob-mouth bob-m-o" cx="56" cy="69" rx="3.6" ry="4.4" fill="' + MOUTH_DARK + '"/>' +
        '<path class="bob-mouth bob-m-flat" d="M41 70 Q50 67 59 70" fill="none" stroke="' + MOUTH_DARK + '" stroke-width="3" stroke-linecap="round"/>' +
        '<path class="bob-mouth bob-m-calm" d="M42 67 Q50 72 58 67" fill="none" stroke="' + MOUTH_DARK + '" stroke-width="2.8" stroke-linecap="round"/>';
    }

    return out + '</g>';
  }

  function sign() {
    return '' +
      '<g class="bob-sign">' +
        '<rect x="80.7" y="30" width="2.6" height="31" rx="1.2" fill="#d9d4d0"/>' +
        '<path d="M78 66 Q86 63.5 83 52" fill="none" stroke="#d9202d" stroke-width="7.5" stroke-linecap="round"/>' +
        '<circle cx="83" cy="51" r="4.6" fill="#e3262f" stroke="#8e0a14" stroke-width=".8"/>' +
        '<g class="bob-stopsign">' +
          '<polygon points="' + STOP_OUTER + '" fill="#e01e2b" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/>' +
          '<polygon points="' + STOP_INNER + '" fill="none" stroke="#a50f1a" stroke-width=".6"/>' +
          '<text x="82" y="24.6" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="7.4" font-weight="800" fill="#fff">STOP</text>' +
        '</g>' +
        '<g class="bob-pausesign">' +
          '<circle cx="82" cy="22" r="13" fill="#fff" stroke="' + INK + '" stroke-width="1.4"/>' +
          '<rect x="76.4" y="15.5" width="4" height="13" rx="1.3" fill="#e01e2b"/>' +
          '<rect x="83.6" y="15.5" width="4" height="13" rx="1.3" fill="#e01e2b"/>' +
        '</g>' +
      '</g>';
  }

  function thought() {
    return '' +
      '<g class="bob-thought" fill="#ffe3e6">' +
        '<circle cx="76" cy="22" r="2.3"/>' +
        '<circle cx="83" cy="13.5" r="3.3"/>' +
        '<circle cx="92" cy="4.5" r="4.6"/>' +
      '</g>';
  }

  function mathSymbols() {
    var syms = [
      ['+', 4, 30], ['×', 86, 22], ['÷', 0, 72], ['=', 90, 78], ['−', 44, 2]
    ];
    var out = '<g class="bob-fx" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="#ffb8bf" text-anchor="middle">';
    for (var i = 0; i < syms.length; i++) {
      out += '<text class="bob-sym" x="' + syms[i][1] + '" y="' + syms[i][2] + '" style="animation-delay:' + n(i * 0.32) + 's">' + syms[i][0] + '</text>';
    }
    return out + '</g>';
  }

  /**
   * Build Bob's SVG markup.
   * opts.size    pixel size (default 40)
   * opts.detail  'full' (animated, clay texture, all moods) or 'mini' (small and static)
   * opts.mood    starting mood (full detail only)
   * opts.look    true = eyes follow the pointer
   * opts.label   accessible name; omit for decorative use
   */
  function svg(opts) {
    opts = opts || {};
    var size = opts.size || 40;
    var full = opts.detail !== 'mini';
    var mood = full ? validMood(opts.mood) : 'idle';
    counter += 1;
    var u = 'bob' + counter;

    var a11y = opts.label
      ? ' role="img" aria-label="' + String(opts.label).replace(/[<>&"]/g, '') + '"'
      : ' aria-hidden="true" focusable="false"';

    var body = ball(u, full) + (full ? paper(u) : '') + face(u, full);

    return '' +
      '<svg class="bob" width="' + size + '" height="' + size + '" viewBox="0 0 100 100"' +
        ' xmlns="http://www.w3.org/2000/svg" overflow="visible"' +
        ' data-detail="' + (full ? 'full' : 'mini') + '"' +
        ' data-mood="' + mood + '" data-base-mood="' + mood + '"' +
        (opts.look ? ' data-look=""' : '') +
        a11y + '>' +
        defs(u, full) +
        '<ellipse class="bob-shadow" cx="50" cy="95.5" rx="27" ry="3.6" fill="#000" fill-opacity=".32"/>' +
        (full ? mathSymbols() : '') +
        '<g class="bob-hop"><g class="bob-squish">' +
          '<g class="bob-lean">' + body + '</g>' +
          (full ? sign() + thought() : '') +
        '</g></g>' +
      '</svg>';
  }

  /* ---------- picking a mood from a message ---------- */

  var WRITING_RE = /```|\b(code|coding|coder|script|scripts|scripting|lua|luau|javascript|typescript|python|html|css|json|sql|function|program|programming|debug|bug|api|write|essay|story|poem|letter)\b|c\+\+|c#/;
  var MATH_RE = /\d\s*[-+*/x×÷^%]\s*\(?\d|\b(math|maths|calculate|calculator|calc|solve|equation|plus|minus|times|divided|multiply|multiplied|percent|percentage|sqrt|square root|algebra|fraction)\b/;

  /** Which mood fits while the assistant works on this message. */
  function moodFor(text) {
    var t = String(text == null ? '' : text).toLowerCase();
    if (WRITING_RE.test(t)) return 'writing';
    if (MATH_RE.test(t)) return 'math';
    return 'thinking';
  }

  /* ---------- changing moods in the page ---------- */

  var timers = typeof WeakMap === 'function' ? new WeakMap() : null;

  function findBobs(target) {
    if (!target || typeof document === 'undefined') return [];
    if (typeof target === 'string') {
      var found = [];
      Array.prototype.forEach.call(document.querySelectorAll(target), function (el) {
        found = found.concat(findBobs(el));
      });
      return found;
    }
    if (target.classList && target.classList.contains('bob')) return [target];
    if (target.querySelectorAll) {
      return Array.prototype.slice.call(target.querySelectorAll('svg.bob[data-detail="full"]'));
    }
    return [];
  }

  function clearTimer(el) {
    if (!timers) return;
    var t = timers.get(el);
    if (t) { clearTimeout(t); timers.delete(el); }
  }

  function apply(el, mood) {
    if (el.getAttribute('data-mood') === mood) {
      // Restart the animation (so a second "happy" hops again).
      el.setAttribute('data-mood', 'idle');
      try { el.getBoundingClientRect(); } catch (e) { /* ignore */ }
    }
    el.setAttribute('data-mood', mood);
  }

  /** Set Bob's ongoing mood (he stays like this until told otherwise). */
  function setMood(target, mood) {
    mood = validMood(mood);
    findBobs(target).forEach(function (el) {
      clearTimer(el);
      el.setAttribute('data-base-mood', mood);
      if (el.getAttribute('data-mood') !== mood) el.setAttribute('data-mood', mood);
    });
  }

  /** Show a mood for a moment, then go back to the ongoing mood. */
  function react(target, mood, ms) {
    mood = validMood(mood);
    findBobs(target).forEach(function (el) {
      clearTimer(el);
      apply(el, mood);
      var t = setTimeout(function () {
        if (timers) timers.delete(el);
        el.setAttribute('data-mood', el.getAttribute('data-base-mood') || 'idle');
      }, ms || 1400);
      if (timers) timers.set(el, t);
    });
  }

  /* ---------- googly eyes follow the pointer ---------- */

  var looking = false;

  function startLooking() {
    if (looking || typeof document === 'undefined' || !document.addEventListener) return;
    looking = true;

    var px = 0;
    var py = 0;
    var queued = false;

    function update() {
      queued = false;
      var bobs = document.querySelectorAll('svg.bob[data-look]');
      for (var i = 0; i < bobs.length; i++) {
        var r = bobs[i].getBoundingClientRect();
        if (!r.width) continue;
        var dx = px - (r.left + r.width / 2);
        var dy = py - (r.top + r.height / 2);
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        var pull = Math.min(1, d / 140);
        bobs[i].style.setProperty('--lx', n((dx / d) * pull));
        bobs[i].style.setProperty('--ly', n((dy / d) * pull));
      }
    }

    function onMove(e) {
      px = e.clientX;
      py = e.clientY;
      if (!queued) {
        queued = true;
        (global.requestAnimationFrame || setTimeout)(update, 16);
      }
    }

    function center() {
      var bobs = document.querySelectorAll('svg.bob[data-look]');
      for (var i = 0; i < bobs.length; i++) {
        bobs[i].style.setProperty('--lx', 0);
        bobs[i].style.setProperty('--ly', 0);
      }
    }

    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerdown', onMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', center);
    global.addEventListener('blur', center);
  }

  ALLINONE.bob = {
    MOODS: MOODS.slice(),
    svg: svg,
    moodFor: moodFor,
    setMood: setMood,
    react: react,
    startLooking: startLooking
  };
})(typeof window !== 'undefined' ? window : globalThis);
