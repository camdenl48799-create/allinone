'use strict';

// Bob's dictionary (js/lookup.js), with a fake Wiktionary (no internet needed).
// The fake answers copy the shape of real ones, web page code included.
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const store = {};
global.window = global;
global.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};
require('../js/config.js');
require('../js/safety.js');
require('../js/lookup.js');
const { lookup, safety } = global.ALLINONE;

const link = (w) => `<a rel="mw:WikiLink" href="/wiki/${w}" title="${w}">${w}</a>`;
const group = (partOfSpeech, language, ...defs) => ({ partOfSpeech, language, definitions: defs.map((definition) => ({ definition })) });
const WORDS = {
  ephemeral: { en: [
    group('Adjective', 'English', `Lasting for a ${link('short')} period of ${link('time')}.`),
    group('Noun', 'English', 'Something which lasts for a short period.')
  ] },
  NASA: { en: [group('Proper noun', 'English', 'National Aeronautics &amp; Space Administration.')] },
  lit: {
    en: [
      group('Symbol', 'Translingual', 'language code for Lithuanian.'),
      group('Adjective', 'English', 'Illuminated.', '', '<span></span> Sexually aroused.',
        'Exciting; fun. <style data-x="1">.defdate{font-size:smaller}</style>')
    ],
    fr: [group('Noun', 'French', 'bed')]
  },
  bonjour: { fr: [group('Interjection', 'French', 'hello, good day')] },
  adult: { en: [group('Noun', 'English', 'Sexual intercourse.')] }
};

let calls;
function online() {
  calls = [];
  global.fetch = async (url) => {
    calls.push(url);
    const page = WORDS[decodeURIComponent(url.split('/').pop())];
    return page ? { ok: true, status: 200, json: async () => page } : { ok: false, status: 404, json: async () => ({ status: 404 }) };
  };
}
const safe = (t) => safety.checkDefinition(t).ok;

describe('Dictionary', () => {
  beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; online(); });

  it('spots questions about a word', () => {
    for (const q of ['what does ephemeral mean?', 'define ephemeral', 'Bob, define the word "ephemeral"', 'definition of ephemeral',
      "what's the meaning of ephemeral", 'what does the word ephemeral mean in english', 'can you define ephemeral?', 'look up the word ephemeral']) {
      assert.equal(lookup.wordOf(q), 'ephemeral', q);
    }
    assert.equal(lookup.wordOf('what does break a leg mean'), 'break a leg');
    assert.equal(lookup.wordOf('what does NASA stand for'), 'NASA');
  });

  it('leaves other questions alone', () => {
    for (const q of ['what does that mean', 'what does it mean?', 'what do you mean', 'what does your name mean', 'what is the meaning of life',
      'what is a volcano', 'who was Abraham Lincoln', 'what does 5 mean', 'tell me a joke', 'what does this error in my code mean', 'hello']) {
      assert.equal(lookup.wordOf(q), null, q);
    }
  });

  it('gives clean meanings with the source, and sends only the word', async () => {
    const text = lookup.wordReply(await lookup.define('Ephemeral'), safe);
    assert.match(text, /\*\*ephemeral\*\*\n\*adjective\*\n- Lasting for a short period of time\.\n\*noun\*/);
    assert.match(text, /From Wiktionary: \[ephemeral\]\(https:\/\/en\.wiktionary\.org\/wiki\/ephemeral\)/);
    assert.match(text, /creativecommons\.org\/licenses\/by-sa\/4\.0/);
    assert.ok(!/<|href/.test(text));
    assert.deepEqual(calls, ['https://en.wiktionary.org/api/rest_v1/page/definition/ephemeral']);
  });

  it('finds words that need capitals', async () => {
    assert.match(lookup.wordReply(await lookup.define('nasa'), safe), /National Aeronautics & Space Administration/);
  });

  it('hides adult meanings in safe mode but keeps the rest', async () => {
    const entry = await lookup.define('lit');
    const text = lookup.wordReply(entry, safe);
    assert.match(text, /Illuminated/);
    assert.match(text, /Exciting; fun\./);
    assert.ok(!/aroused|Lithuanian|bed|defdate/i.test(text));
    assert.match(lookup.wordReply(entry), /aroused/, 'shown when safe mode is off');
    assert.equal(lookup.wordReply(await lookup.define('adult'), safe), null);
    assert.ok(safe('Belonging to the sex that produces eggs.'), 'normal meanings are not blocked');
  });

  it('explains a foreign word and says which language it is', async () => {
    assert.match(lookup.wordReply(await lookup.define('bonjour'), safe), /\*\*bonjour\*\* \(French\)\n\*interjection\*\n- hello, good day/);
  });

  it('tells "no such word" apart from "no internet"', async () => {
    assert.equal(await lookup.define('zzqxblorp'), null);
    global.fetch = async () => { throw new Error('no internet'); };
    assert.deepEqual(await lookup.define('ephemeral'), { failed: true });
    global.fetch = async () => ({ ok: false, status: 503 });
    assert.deepEqual(await lookup.define('ephemeral'), { failed: true });
  });

  it('remembers words for next time, without mixing them up with topics', async () => {
    await lookup.define('ephemeral');
    global.fetch = async () => { throw new Error('no internet'); };
    assert.equal((await lookup.define('ephemeral')).word, 'ephemeral');
    assert.equal(await lookup.find('ephemeral'), null);
  });
});
