'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
global.localStorage = global.localStorage || {
  _data: {},
  getItem(k) { return this._data[k] ?? null; },
  setItem(k, v) { this._data[k] = String(v); },
  removeItem(k) { delete this._data[k]; },
  get length() { return Object.keys(this._data).length; },
  key(i) { return Object.keys(this._data)[i] ?? null; }
};

require('../js/config.js');
require('../js/engine-catalog.js');
require('../js/storage.js');

const { storage } = global.ALLINONE;

describe('saved chats (sidebar)', () => {
  it('starts with no chats', () => {
    const state = storage.migrateState(null);
    assert.deepEqual(state.conversations, []);
    assert.equal(state.activeId, null);
  });

  it('turns an old single chat into the first sidebar chat', () => {
    const state = storage.migrateState({
      assistantName: 'Nova',
      setupComplete: true,
      history: [
        { role: 'ai', text: 'Hi! I am Nova', ts: 1000 },
        { role: 'user', text: 'Tell me a joke', ts: 2000 },
        { role: 'ai', text: 'Why did the ball bounce?', ts: 3000 }
      ]
    });
    assert.equal(state.conversations.length, 1);
    const chat = state.conversations[0];
    assert.equal(chat.title, 'Tell me a joke');
    assert.equal(chat.messages.length, 3);
    assert.equal(chat.updatedAt, 3000);
    assert.equal(state.activeId, chat.id, 'old chat stays open');
  });

  it('keeps saved chats newest first and drops broken ones', () => {
    const state = storage.migrateState({
      conversations: [
        { id: 'a', title: 'Old one', messages: [{ role: 'user', text: 'hi', ts: 1 }], updatedAt: 1 },
        { id: 'b', title: 'New one', messages: [{ role: 'user', text: 'yo', ts: 5 }], updatedAt: 5 },
        { id: 'c', title: 'Empty', messages: [] },
        { title: 'No id', messages: [{ role: 'user', text: 'x', ts: 2 }] },
        { id: 'd', messages: [{ role: 'robot', text: 'bad role' }] }
      ],
      activeId: 'a'
    });
    assert.deepEqual(state.conversations.map((c) => c.id), ['b', 'a']);
    assert.equal(state.activeId, 'a');
  });

  it('forgets an open chat that no longer exists', () => {
    const state = storage.migrateState({
      conversations: [{ id: 'a', title: 'A', messages: [{ role: 'user', text: 'hi', ts: 1 }] }],
      activeId: 'gone'
    });
    assert.equal(state.activeId, null);
  });

  it('keeps at most 50 chats', () => {
    const conversations = [];
    for (let i = 0; i < 60; i++) {
      conversations.push({ id: 'c' + i, title: 'Chat ' + i, messages: [{ role: 'user', text: 'm', ts: i }], updatedAt: i });
    }
    const state = storage.migrateState({ conversations });
    assert.equal(state.conversations.length, 50);
    assert.equal(state.conversations[0].id, 'c59');
  });

  it('makes short chat titles', () => {
    assert.equal(storage.titleFrom('  Tell   me a joke  '), 'Tell me a joke');
    assert.equal(storage.titleFrom(''), 'New chat');
    const long = storage.titleFrom('a'.repeat(80));
    assert.ok(long.length <= 42);
    assert.ok(long.endsWith('…'));
  });
});

describe('model picker list', () => {
  const { engineCatalog, config } = global.ALLINONE;

  it('lists the built-in brain as the model that runs today', () => {
    assert.equal(config.ENGINE.builtIn.id, 'offline-lite');
    assert.ok(config.ENGINE.builtIn.name);
    assert.ok(config.ENGINE.builtIn.detail);
  });

  it('names ALLINONE models ONE-1, ONE-2… and marks them not released', () => {
    const ours = engineCatalog.list().filter((m) => m.family === 'ALLINONE');
    assert.deepEqual(ours.map((m) => m.displayName), ['ONE-1', 'ONE-1 Pro', 'ONE-2', 'ONE-3.x', 'ONE-4']);
    for (const m of ours) {
      assert.equal(m.available, false);
      assert.ok(m.short, m.id + ' needs a short description');
    }
  });
});
