'use strict';

const { describe, it, beforeEach } = require('node:test');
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
require('../js/safety.js');
require('../js/ai-engine.js');

const { ai, safety, storage } = global.ALLINONE;

// A pretend WebLLM that behaves like the real one: progress while loading,
// words arriving one by one, and interruptGenerate() to stop.
function fakeWebLLM(opts = {}) {
  const calls = { created: [], reloaded: [], messages: null, deleted: [] };
  const cache = new Set(opts.cached || []);
  let interrupted = false;
  const engine = {
    async reload(id) { calls.reloaded.push(id); cache.add(id); },
    setInitProgressCallback() {},
    interruptGenerate() { interrupted = true; },
    async unload() {},
    chat: {
      completions: {
        async create(req) {
          calls.messages = req.messages;
          interrupted = false;
          if (opts.failChat) throw new Error('device lost');
          const words = (opts.reply || 'The sky looks blue because air scatters blue light.').split(' ');
          return (async function* () {
            for (let i = 0; i < words.length; i++) {
              if (interrupted) { yield { choices: [{ delta: {}, finish_reason: 'abort' }] }; return; }
              await new Promise((r) => setTimeout(r, 2));
              yield { choices: [{ delta: { content: (i ? ' ' : '') + words[i] } }] };
            }
            yield { choices: [{ delta: {}, finish_reason: 'stop' }] };
          })();
        }
      }
    }
  };
  return {
    calls,
    __support: opts.support || { ok: true, f16: true },
    async CreateWebWorkerMLCEngine(worker, id, cfg) {
      calls.created.push(id);
      if (opts.failLoad) throw new Error('Failed to fetch');
      for (const p of [0.25, 0.5, 1]) cfg.initProgressCallback({ progress: p, text: 'loading' });
      cache.add(id);
      return engine;
    },
    async hasModelInCache(id) { return cache.has(id); },
    async deleteModelAllInfoInCache(id) { calls.deleted.push(id); cache.delete(id); },
    stop() { engine.interruptGenerate(); }
  };
}

// The engine itself doesn't care which model; this is a stand-in name for a future ONE model.
const MODEL = 'ONE-1-q4f16_1-MLC';

describe('on-device AI engine', () => {
  beforeEach(async () => { await ai.unload(); });

  it('uses the 32-bit model on GPUs without 16-bit support', () => {
    assert.equal(ai.resolveModelId(MODEL, true), MODEL);
    assert.equal(ai.resolveModelId(MODEL, false), 'ONE-1-q4f32_1-MLC');
  });

  it('downloads with progress, then becomes ready', async () => {
    global.ALLINONE_TEST_WEBLLM = fakeWebLLM();
    const seen = [];
    const st = await ai.load(MODEL, (p) => seen.push(p));
    assert.equal(st.status, 'ready');
    assert.deepEqual(seen, [0.25, 0.5, 1]);
    assert.ok(ai.isReady());
    assert.equal(await ai.isDownloaded(MODEL), true);
  });

  it('loads the f32 version when the GPU needs it', async () => {
    const fake = fakeWebLLM({ support: { ok: true, f16: false } });
    global.ALLINONE_TEST_WEBLLM = fake;
    const st = await ai.load(MODEL);
    assert.equal(st.runId, 'ONE-1-q4f32_1-MLC');
    assert.deepEqual(fake.calls.created, ['ONE-1-q4f32_1-MLC']);
  });

  it('streams a reply word by word', async () => {
    global.ALLINONE_TEST_WEBLLM = fakeWebLLM();
    await ai.load(MODEL);
    const updates = [];
    const res = await ai.chat([{ role: 'user', content: 'why is the sky blue?' }], (t) => updates.push(t));
    assert.equal(res.text, 'The sky looks blue because air scatters blue light.');
    assert.ok(updates.length > 3, 'should update as words arrive');
    assert.equal(res.stopped, false);
  });

  it('can be stopped partway', async () => {
    global.ALLINONE_TEST_WEBLLM = fakeWebLLM({ reply: 'one two three four five six seven eight nine ten' });
    await ai.load(MODEL);
    const res = await ai.chat([{ role: 'user', content: 'count' }], (t) => { if (t.split(' ').length === 3) ai.stop(); });
    assert.equal(res.stopped, true);
    assert.ok(res.text.split(' ').length < 10);
  });

  it('says clearly when it can\'t run (no WebGPU)', async () => {
    global.ALLINONE_TEST_WEBLLM = fakeWebLLM({ support: { ok: false, f16: false, reason: 'no-webgpu' } });
    await assert.rejects(ai.load(MODEL));
    assert.equal(ai.status().status, 'error');
    assert.match(ai.status().error, /WebGPU/);
    assert.equal(await ai.isDownloaded(MODEL), false);
  });

  it('explains download problems in plain words', async () => {
    global.ALLINONE_TEST_WEBLLM = fakeWebLLM({ failLoad: true });
    await assert.rejects(ai.load(MODEL));
    assert.match(ai.status().error, /couldn't download/i);
  });

  it('removes a downloaded model', async () => {
    const fake = fakeWebLLM({ cached: [MODEL] });
    global.ALLINONE_TEST_WEBLLM = fake;
    await ai.remove(MODEL);
    assert.ok(fake.calls.deleted.includes(MODEL));
    assert.equal(await ai.isDownloaded(MODEL), false);
  });

  it('hides "thinking" tags some models write', () => {
    assert.equal(ai.clean('<think>hmm let me see</think>Hello!'), 'Hello!');
    assert.equal(ai.clean('<think>still thinking'), '');
  });
});

describe('what the AI is told', () => {
  it('sets up who it is and how to behave', () => {
    const msgs = ai.buildMessages({ assistantName: 'Bob', modelName: 'ONE-1', userName: 'Camden', safeMode: true, userText: 'hi' });
    const system = msgs[0].content;
    assert.equal(msgs[0].role, 'system');
    assert.match(system, /You are Bob/);
    assert.match(system, /ONE-1/);
    assert.match(system, /no internet/i);
    assert.match(system, /Camden/);
    assert.match(system, /ages 13/);
    assert.match(system, /Never claim to be ChatGPT/);
    assert.deepEqual(msgs[msgs.length - 1], { role: 'user', content: 'hi' });
  });

  it('leaves out the 13+ rule when safe mode is off', () => {
    const system = ai.buildMessages({ safeMode: false, userText: 'x' })[0].content;
    assert.doesNotMatch(system, /ages 13/);
  });

  it('includes recent messages, newest first in the budget', () => {
    const history = [
      { role: 'ai', text: 'Hi! I am Bob.' },
      { role: 'user', text: 'tell me about space' },
      { role: 'ai', text: 'Space is big.' }
    ];
    const msgs = ai.buildMessages({ history, userText: 'how big?' });
    assert.deepEqual(msgs.slice(1).map((m) => m.role), ['user', 'assistant', 'user'], 'starts with the user');
    const long = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'ai' : 'user', text: 'x'.repeat(500) }));
    const trimmed = ai.buildMessages({ history: long, userText: 'q', budget: 2000 });
    assert.ok(trimmed.length <= 6);
  });
});

describe('AI safety and saving', () => {
  it('catches blocked words in AI replies (safe mode)', () => {
    assert.equal(safety.checkOutput('Here is a fun fact about octopuses.').ok, true);
    assert.equal(safety.checkOutput('this is some shit').ok, false);
  });

  it('only remembers downloads of models ALLINONE offers', () => {
    const st = storage.migrateState({ engine: { mode: 'webgpu', modelId: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', downloaded: ['Qwen2.5-0.5B-Instruct-q4f16_1-MLC', 'one-1', 42] } });
    assert.deepEqual(st.engine.downloaded, ['one-1'], 'ALLINONE\'s own model is kept; outside ones are dropped');
    assert.equal(st.engine.modelId, null);
  });
});
