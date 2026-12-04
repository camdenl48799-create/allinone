'use strict';

// Daily message limits (js/usage.js). Pro gets more, but not unlimited.
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const store = {};
global.window = global;
global.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};
global.ALLINONE = { config: { FREE_DAILY_MESSAGES: 3, PRO_DAILY_MESSAGES: 6 } };
require('../js/usage.js');
const { usage } = global.ALLINONE;

const DAY1 = new Date(2026, 11, 3, 10).getTime();
const DAY2 = new Date(2026, 11, 4, 9).getTime();

describe('Daily free message limit', () => {
  beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; global.ALLINONE.pro = undefined; });

  it('lets free users send up to the limit, then stops', () => {
    assert.equal(usage.left(DAY1), 3);
    usage.count(DAY1); usage.count(DAY1);
    assert.equal(usage.left(DAY1), 1);
    assert.equal(usage.canSend(DAY1), true);
    usage.count(DAY1);
    assert.equal(usage.left(DAY1), 0);
    assert.equal(usage.canSend(DAY1), false);
  });

  it('resets the next day', () => {
    usage.count(DAY1); usage.count(DAY1); usage.count(DAY1);
    assert.equal(usage.canSend(DAY1), false);
    assert.equal(usage.canSend(DAY2), true);
    assert.equal(usage.left(DAY2), 3);
  });

  it('Pro members get a bigger limit, but still have one', () => {
    for (let i = 0; i < 3; i++) usage.count(DAY1);
    assert.equal(usage.canSend(DAY1), false);
    global.ALLINONE.pro = { isPro: () => true };
    assert.equal(usage.left(DAY1), 3);
    assert.equal(usage.canSend(DAY1), true);
    for (let i = 0; i < 3; i++) usage.count(DAY1);
    assert.equal(usage.left(DAY1), 0);
    assert.equal(usage.canSend(DAY1), false);
    assert.equal(usage.canSend(DAY2), true);
  });
});
