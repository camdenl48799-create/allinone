/* Bob looks things up on Wikipedia (topics) and Wiktionary (words). Free: no key, no account.
 * Only the topic or word (like "volcano") is sent, never the chat.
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
    save(topic.toLowerCase(), { title: ans.title, text: ans.text, url: ans.url });
  }
  function save(key, item) {
    var mem = memory();
    item.at = Date.now();
    mem[key] = item;
    var keys = Object.keys(mem);
    if (keys.length > MAX_MEMORY) {
      keys.sort(function (a, b) { return mem[a].at - mem[b].at; });
      keys.slice(0, keys.length - MAX_MEMORY).forEach(function (k) { delete mem[k]; });
    }
    try { global.localStorage.setItem(MEMORY_KEY, JSON.stringify(mem)); } catch (e) {}
  }

  /** info.failed is set when the site couldn't be reached (not when a page just doesn't exist). */
  function getJSON(url, info) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 7000) : null;
    return fetch(url, {
      headers: { 'Api-User-Agent': 'ALLINONE/1.0 (https://github.com/camdenl48799-create/allinone)' },
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok && r.status !== 404 && info) info.failed = true;
      return r.ok ? r.json() : null;
    }).catch(function () { if (timer) clearTimeout(timer); if (info) info.failed = true; return null; });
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

  /* ---------- the dictionary (Wiktionary) ---------- */

  var DICTIONARY = 'https://en.wiktionary.org';
  var LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/';
  var MAX_SAVED = 20;      // meanings kept per word (before the 13+ filter)
  var MAX_PER_TYPE = 3;    // meanings shown per noun / verb / ...
  var MAX_SHOWN = 6;       // meanings shown in total

  var HELLO = '^(?:(?:hey|hi|yo|ok|okay|so)[ ,]+)?(?:bob[ ,]+)?(?:(?:can|could) you |pls |please )?';
  var THE_WORD = '(?:the (?:word|term|phrase) )?';
  // Only questions that are clearly about a word's meaning.
  var ASK_WORD = [
    new RegExp(HELLO + '(?:tell me )?what (?:does|do|did) ' + THE_WORD + '(.+?) (?:mean|stand for)(?: in english)?[\\s?!.]*$', 'i'),
    new RegExp(HELLO + 'define ' + THE_WORD + '(.+?)[\\s?!.]*$', 'i'),
    new RegExp(HELLO + "(?:what(?:'s|s| is) |give me |tell me )?(?:the )?(?:definition|meaning) of " + THE_WORD + '(.+?)[\\s?!.]*$', 'i'),
    new RegExp(HELLO + 'look up the (?:word|term|phrase) (.+?)[\\s?!.]*$', 'i')
  ];
  // "what does that mean" is about the chat, and "the meaning of life" isn't a word question.
  var NOT_WORDS = /^(?:it|that|this|these|those|you|u|he|she|they|we|i|life|all (?:this|that)|(?:my|your|ur|his|her|their|our|this|that|these|those) .+)$/i;

  /** "what does ephemeral mean?" -> "ephemeral". Null when it isn't a word question. */
  function wordOf(text) {
    var clean = String(text || '').trim().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ');
    for (var i = 0; i < ASK_WORD.length; i++) {
      var m = clean.match(ASK_WORD[i]);
      if (!m) continue;
      var w = m[1].replace(/^["'\u201c\u201d*]+|["'\u201c\u201d*]+$/g, '').replace(/^(?:a|an|the) (?=.)/i, '').trim();
      if (!w || w.length > 40 || w.split(' ').length > 4) return null;
      if (!/[a-z\u00c0-\uffff]/i.test(w) || /[\/#<>|{}\[\]]/.test(w) || NOT_WORDS.test(w)) return null;
      return w;
    }
    return null;
  }

  /** Wiktionary sends web page code. Keep just the words. */
  function plain(html) {
    var t = String(html || '')
      .replace(/<style\b[\s\S]*?<\/style>/gi, '')
      .replace(/<(?:ol|ul|dl)\b[\s\S]*$/i, '')          // smaller sub-meanings
      .replace(/<[^>]*>/g, '')
      .replace(/&#(x?)([0-9a-f]+);/gi, function (all, hex, n) {
        var code = parseInt(n, hex ? 16 : 10);
        return code > 31 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
      })
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
      .replace(/[*`\[\]]/g, '')                          // would confuse the chat's formatting
      .replace(/\s+/g, ' ').trim();
    return t.length > 220 ? t.slice(0, 220).replace(/\s+\S*$/, '') + '…' : t;
  }

  /** Turn Wiktionary's answer into { language, meanings: [{ type, text }] }. English first. */
  function readEntry(data) {
    var groups = [];
    Object.keys(data || {}).forEach(function (code) {
      if (Array.isArray(data[code])) groups = groups.concat(data[code]);
    });
    function pickLanguage(name) {
      var meanings = [];
      groups.forEach(function (g) {
        if (!g || g.language !== name) return;
        (g.definitions || []).forEach(function (d) {
          var text = plain(d && d.definition);
          if (text && meanings.length < MAX_SAVED) meanings.push({ type: String(g.partOfSpeech || 'Meaning'), text: text });
        });
      });
      return meanings.length ? { language: name, meanings: meanings } : null;
    }
    var english = pickLanguage('English');
    if (english) return english;
    for (var i = 0; i < groups.length; i++) {
      var other = groups[i] && groups[i].language && pickLanguage(groups[i].language);
      if (other) return other;
    }
    return null;
  }

  function wordPath(word) {
    return encodeURIComponent(word.replace(/ /g, '_')).replace(/[()']/g, function (c) {
      return '%' + c.charCodeAt(0).toString(16).toUpperCase();
    });
  }

  /** Look a word up. Resolves to an entry, null (no such word), or { failed: true } (couldn't connect). */
  function define(word) {
    var key = 'word:' + word.toLowerCase();
    var known = memory()[key];
    if (known && known.entry) return Promise.resolve(known.entry);
    // Wiktionary cares about capitals: "ephemeral" exists but "Ephemeral" doesn't; "NASA" is the other way.
    var spellings = [word.toLowerCase(), word, word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(), word.toUpperCase()]
      .filter(function (s, i, all) { return all.indexOf(s) === i; });
    var info = { failed: false };
    var i = 0;
    function next() {
      if (i >= spellings.length || info.failed) return Promise.resolve(info.failed ? { failed: true } : null);
      var spelling = spellings[i++];
      return getJSON(DICTIONARY + '/api/rest_v1/page/definition/' + wordPath(spelling), info).then(function (d) {
        var entry = readEntry(d);
        if (!entry) return next();
        entry.word = spelling;
        entry.url = DICTIONARY + '/wiki/' + wordPath(spelling);
        save(key, { entry: entry });
        return entry;
      });
    }
    return next();
  }

  /** What Bob says for a word. isOk(text) can hide meanings (13+ filter). Null if none are left. */
  function wordReply(entry, isOk) {
    var types = [];
    var byType = {};
    var shown = 0;
    entry.meanings.forEach(function (m) {
      if (shown >= MAX_SHOWN || (isOk && !isOk(m.text))) return;
      if (!byType[m.type]) { byType[m.type] = []; types.push(m.type); }
      if (byType[m.type].length >= MAX_PER_TYPE) return;
      byType[m.type].push(m.text);
      shown++;
    });
    if (!shown) return null;
    return '**' + entry.word + '**' + (entry.language === 'English' ? '' : ' (' + entry.language + ')') + '\n' +
      types.map(function (t) {
        return '*' + t.toLowerCase() + '*\n' + byType[t].map(function (x) { return '- ' + x; }).join('\n');
      }).join('\n') +
      '\n\n*From Wiktionary: [' + entry.word + '](' + entry.url + ') · [CC BY-SA](' + LICENSE + ')*';
  }

  ALLINONE.lookup = { topicOf: topicOf, find: find, reply: reply, wordOf: wordOf, define: define, wordReply: wordReply, forget: function () {
    try { global.localStorage.removeItem(MEMORY_KEY); } catch (e) {}
  } };
})(typeof window !== 'undefined' ? window : globalThis);
