'use strict';

// Bob's Wikipedia lookups (js/lookup.js), with a fake Wikipedia (no internet needed).
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const store = {};
global.window = global;
global.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};
require('../js/lookup.js');
const { lookup } = global.ALLINONE;

let calls;
function fakeWiki(pages) {
  calls = [];
  global.fetch = async (url) => {
    calls.push(url);
    const wiki = url.includes('simple.') ? 'simple' : 'en';
    const page = pages[wiki];
    if (url.includes('list=search')) {
      return { ok: true, json: async () => ({ query: { search: page ? [{ title: page.title }] : [] } }) };
    }
    return { ok: true, json: async () => page };
  };
}

describe('Wikipedia lookups', () => {
  beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; });

  it('finds the topic in a question', () => {
    assert.equal(lookup.topicOf('what is a volcano?'), 'volcano');
    assert.equal(lookup.topicOf('who was Abraham Lincoln'), 'Abraham Lincoln');
    assert.equal(lookup.topicOf('tell me about black holes'), 'black holes');
    assert.equal(lookup.topicOf('how are you'), null);
    assert.equal(lookup.topicOf('what is your name'), null);
    assert.equal(lookup.topicOf('i like pizza'), null);
  });

  it('answers from Simple English Wikipedia, with the source', async () => {
    fakeWiki({ simple: { title: 'Volcano', type: 'standard', extract: 'A volcano is an opening in the Earth where hot melted rock comes out. Many volcanoes are mountains. Some erupt often.', content_urls: { desktop: { page: 'https://simple.wikipedia.org/wiki/Volcano' } } } });
    const ans = await lookup.find('volcano');
    assert.equal(ans.title, 'Volcano');
    assert.match(lookup.reply(ans), /From Wikipedia: \[Volcano\]\(https:\/\/simple\.wikipedia\.org\/wiki\/Volcano\)/);
    assert.ok(calls.every((u) => !u.includes('what is')), 'only the topic is sent');
  });

  it('tries regular Wikipedia when Simple English has nothing', async () => {
    fakeWiki({ en: { title: 'Quokka', type: 'standard', extract: 'The quokka is a small wallaby that lives in Western Australia. It is known for looking like it smiles.', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Quokka' } } } });
    const ans = await lookup.find('quokka');
    assert.equal(ans.url, 'https://en.wikipedia.org/wiki/Quokka');
  });

  it('remembers what it looked up (no internet needed the next time)', async () => {
    fakeWiki({ simple: { title: 'Moon', type: 'standard', extract: 'The Moon is the only natural satellite of the Earth. It goes around the Earth about once a month.', content_urls: { desktop: { page: 'https://simple.wikipedia.org/wiki/Moon' } } } });
    await lookup.find('moon');
    global.fetch = async () => { throw new Error('no internet'); };
    const again = await lookup.find('Moon');
    assert.equal(again.title, 'Moon');
    assert.equal(again.remembered, true);
  });

  it('gives up nicely on pages that list many meanings', async () => {
    fakeWiki({ simple: { title: 'Mercury', type: 'disambiguation', extract: 'Mercury may mean several things.' } });
    assert.equal(await lookup.find('mercury'), null);
  });
});
