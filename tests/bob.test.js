'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
require('../js/bob.js');

const { bob } = global.ALLINONE;

describe('Bob the Ball', () => {
  it('has all of his moods', () => {
    assert.deepEqual(bob.MOODS, ['idle', 'thinking', 'writing', 'math', 'happy', 'stop', 'pause']);
  });

  it('draws a full Bob with every mood part', () => {
    const svg = bob.svg({ size: 42, look: true });
    assert.match(svg, /^<svg class="bob" width="42" height="42"/);
    assert.match(svg, /data-detail="full"/);
    assert.match(svg, /data-look=""/);
    assert.match(svg, /aria-hidden="true"/);
    for (const part of ['bob-ball', 'bob-paper', 'bob-face', 'bob-lid', 'bob-sign',
      'bob-stopsign', 'bob-pausesign', 'bob-thought', 'bob-fx', 'bob-dents', 'bob-m-grin']) {
      assert.ok(svg.includes(part), 'missing ' + part);
    }
    assert.match(svg, /filter="url\(#bob\d+-clay\)"/);
  });

  it('draws a small, still Bob for chat avatars', () => {
    const svg = bob.svg({ size: 30, detail: 'mini' });
    assert.match(svg, /data-detail="mini"/);
    assert.ok(!svg.includes('bob-paper'));
    assert.ok(!svg.includes('bob-sign'));
    assert.ok(!svg.includes('-clay'));
    assert.ok(svg.length < bob.svg().length / 2, 'mini Bob should be much smaller');
  });

  it('gives every Bob his own ids so several can be on one page', () => {
    const ids = (s) => [...s.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    const a = ids(bob.svg());
    const b = ids(bob.svg());
    assert.ok(a.length > 0);
    assert.equal(new Set(a).size, a.length, 'ids repeat inside one Bob');
    assert.equal(a.filter((id) => b.includes(id)).length, 0, 'ids shared between two Bobs');
  });

  it('starts in the mood asked for, and falls back to idle', () => {
    assert.match(bob.svg({ mood: 'writing' }), /data-mood="writing"/);
    assert.match(bob.svg({ mood: 'dancing' }), /data-mood="idle"/);
  });

  it('can be given a name for screen readers', () => {
    const svg = bob.svg({ label: 'Bob <the> Ball' });
    assert.match(svg, /role="img" aria-label="Bob the Ball"/);
  });

  it('picks a mood that fits the message', () => {
    assert.equal(bob.moodFor('I need coding help'), 'writing');
    assert.equal(bob.moodFor('write me a Lua script for a door'), 'writing');
    assert.equal(bob.moodFor('Can you write a story?'), 'writing');
    assert.equal(bob.moodFor('What is (12 * 4) + 7?'), 'math');
    assert.equal(bob.moodFor('what is 3 x 5'), 'math');
    assert.equal(bob.moodFor('help me with math homework'), 'math');
    assert.equal(bob.moodFor('Tell me a joke'), 'thinking');
    assert.equal(bob.moodFor('Roblox Studio tips'), 'thinking');
    assert.equal(bob.moodFor(''), 'thinking');
    assert.equal(bob.moodFor(null), 'thinking');
  });

  it('does nothing (and does not crash) when there is no page', () => {
    assert.doesNotThrow(() => bob.setMood(null, 'happy'));
    assert.doesNotThrow(() => bob.react(undefined, 'stop', 10));
    assert.doesNotThrow(() => bob.startLooking());
  });
});
