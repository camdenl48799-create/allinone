/* Bob looks things up on Wikipedia when he doesn't know them. Free: no key, no account.
 * Only the topic (like "volcano") is sent to Wikipedia, never the chat.
 * Answers are remembered on this device, so the next time is instant and works offline. */
(function (global) {
  'use strict';

  var ALLINONE = (global.ALLINONE = global.ALLINONE || {});
  var MEMORY_KEY = 'allinone.learned.v1';
  var MAX_MEMORY = 300;
  var WIKIS = ['simple', 'en'];   // Simple English first (easier words), then regular English

  // "what is a volcano" -> "volcano", "who was abraham lincoln?" -> "abraham lincoln"
  var ASK = /^(?:(?:hey|hi|yo|ok|okay|so)[ ,]+)?(?:bob[ ,]+)?(?:can you |could you |pls |please )?(?:tell me about|tell me what|what(?:'s| is| are| was| were)|who(?:'s| is| are| was| were)|where(?:'s| is| are| was)|when (?:is|was|did)|define|definition of|explain|meaning of|what does|look up|search(?: for)?|do you know (?:about|what|who)|info on|facts about)\s+(.+?)[\s?!.]*$/i;
  var NOT_TOPICS = /^(you|u|your|ur|yours|this|that|it|up|going on|happening|new|wrong|the time|the date|today|time|my name|your name|me|i|we|they|he|she|there|here)\b/i;

  function topicOf(text) {
    var m = String(text || '').trim().match(ASK);
    if (!m) return null;
    var t = m[1]
      .replace(/\s+(mean|means|stand for|do|work|happen)$/i, '')
      .replace(/^(a|an|the)\s+/i, '')
      .replace(/^(about|of)\s+/i, '')
      .trim();
    if (!t || t.length < 2 || t.length > 60 || NOT_TOPICS.test(t)) return null;
    if (t.split(/\s+/).length > 6) return null;   // long sentences aren't lookups
    return t;
  }

  function memory() {
    try { return JSON.parse(global.localStorage.getItem(MEMORY_KEY)) || {}; } catch (e) { return {}; }
  }
  function remember(topic, ans) {
    var mem = memory();
    mem[topic.toLowerCase()] = { title: ans.title, text: ans.text, url: ans.url, at: Date.now() };
    var keys = Object.keys(mem);
    if (keys.length > MAX_MEMORY) {
      keys.sort(function (a, b) { return mem[a].at - mem[b].at; });
      keys.slice(0, keys.length - MAX_MEMORY).forEach(function (k) { delete mem[k]; });
    }
    try { global.localStorage.setItem(MEMORY_KEY, JSON.stringify(mem)); } catch (e) {}
  }

  function getJSON(url) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 7000) : null;
    return fetch(url, {
      headers: { 'Api-User-Agent': 'ALLINONE/1.0 (https://github.com/camdenl48799-create/allinone)' },
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (timer) clearTimeout(timer);
      return r.ok ? r.json() : null;
    }, function () { if (timer) clearTimeout(timer); return null; });
  }

  /** First 2–3 sentences, up to about 420 characters. */
  function shorten(text) {
    var parts = String(text || '').replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]+(\s|$)/g) || [text];
    var out = '';
    for (var i = 0; i < parts.length; i++) {
      if (out && (out + parts[i]).length > 420) break;
      out += parts[i];
      if (i >= 2) break;
    }
    return out.trim();
  }

  function fromWiki(wiki, topic) {
    var base = 'https://' + wiki + '.wikipedia.org';
    var search = base + '/w/api.php?action=query&list=search&format=json&origin=*&srlimit=1&srsearch=' + encodeURIComponent(topic);
    return getJSON(search).then(function (d) {
      var hit = d && d.query && d.query.search && d.query.search[0];
      if (!hit) return null;
      return getJSON(base + '/api/rest_v1/page/summary/' + encodeURIComponent(hit.title.replace(/ /g, '_')));
    }).then(function (s) {
      if (!s || s.type === 'disambiguation' || !s.extract || s.extract.length < 40) return null;
      return {
        title: s.title,
        text: shorten(s.extract),
        url: (s.content_urls && s.content_urls.desktop && s.content_urls.desktop.page) || base + '/wiki/' + encodeURIComponent(s.title)
      };
    });
  }

  /** Look a topic up. Resolves to { title, text, url, remembered } or null. */
  function find(topic) {
    var known = memory()[topic.toLowerCase()];
    if (known) return Promise.resolve({ title: known.title, text: known.text, url: known.url, remembered: true });
    if (global.navigator && global.navigator.onLine === false) return Promise.resolve(null);
    var i = 0;
    function next() {
      if (i >= WIKIS.length) return Promise.resolve(null);
      return fromWiki(WIKIS[i++], topic).then(function (ans) { return ans || next(); }, next);
    }
    return next().then(function (ans) {
      if (ans) remember(topic, ans);
      return ans;
    });
  }

  /** The reply Bob says, with where it came from. */
  function reply(ans) {
    return ans.text + '\n\n*From Wikipedia: [' + ans.title + '](' + ans.url + ')*' +
      (ans.remembered ? '' : ' · I\'ll remember this. 🧠');
  }

  ALLINONE.lookup = { topicOf: topicOf, find: find, reply: reply, forget: function () {
    try { global.localStorage.removeItem(MEMORY_KEY); } catch (e) {}
  } };
})(typeof window !== 'undefined' ? window : globalThis);
