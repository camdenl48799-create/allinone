'use strict';

// Checks that ONE's browser engine (js/one-runtime.js) reads text and thinks
// exactly like the Python training code (one/tokenizer.py, one/model.py).
// The fixture is a tiny ONE model trained on Bob's practice chats.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

global.window = global;
require('../js/one-runtime.js');
const { one } = global.ALLINONE;

const DIR = path.join(__dirname, 'fixtures', 'one-mini');
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
const tokJson = JSON.parse(fs.readFileSync(path.join(DIR, 'tokenizer.json'), 'utf8'));
const expected = JSON.parse(fs.readFileSync(path.join(DIR, 'expected.json'), 'utf8'));
// The weights come in pieces (like the real ONE-1); join them back together.
const buf = Buffer.concat(manifest.parts.map((p) => fs.readFileSync(path.join(DIR, p.file))));
const weightsBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

describe('ONE runtime', () => {
  const tok = new one.Tokenizer(tokJson);

  it('splits text into the same word pieces as Python', () => {
    expected.texts.forEach((t, i) => {
      assert.deepEqual(tok.encode(t), expected.encoded[i], JSON.stringify(t));
    });
  });

  it('turns word pieces back into the same text', () => {
    assert.equal(tok.decode(tok.encode('Hello there! 😂 café')), 'Hello there! 😂 café');
    assert.equal(tok.decode(tok.encode('<|user|>hi<|end|>')), '<|user|>hi<|end|>');
  });

  it('reads 16-bit numbers correctly', () => {
    assert.equal(one.halfToFloat(0x3c00), 1);
    assert.equal(one.halfToFloat(0xc000), -2);
    assert.equal(one.halfToFloat(0x0000), 0);
    assert.ok(Math.abs(one.halfToFloat(0x3555) - 0.333252) < 1e-5);
  });

  it('thinks the same as Python (same scores for the next word)', () => {
    const model = new one.Model(manifest, one.loadWeights(manifest, weightsBuffer));
    let logits;
    for (const id of expected.prompt) logits = model.step(id);
    let maxDiff = 0;
    for (let i = 0; i < logits.length; i++) maxDiff = Math.max(maxDiff, Math.abs(logits[i] - expected.last_logits[i]));
    assert.ok(maxDiff < 1e-3, 'largest difference ' + maxDiff);
  });

  it('writes the same reply as Python when always picking the top word', async () => {
    const model = new one.Model(manifest, one.loadWeights(manifest, weightsBuffer));
    const res = await one.generate(model, tok, expected.prompt, { temperature: 0, repetition_penalty: 1, max_new_tokens: 40 });
    assert.equal(res.text, expected.greedy_text);
  });

  it('streams text as it writes, and can be stopped', async () => {
    const model = new one.Model(manifest, one.loadWeights(manifest, weightsBuffer));
    const seen = [];
    let n = 0;
    const res = await one.generate(model, tok, expected.prompt, { temperature: 0, repetition_penalty: 1 },
      (t) => seen.push(t), () => ++n > 4);
    assert.equal(res.stopped, true);
    assert.ok(seen.length >= 3);
    assert.ok(seen.every((t, i) => i === 0 || t.startsWith(seen[i - 1].slice(0, -1))));
  });

  it('holds back an answer it is not sure about (never shows a word of it)', async () => {
    const model = new one.Model(manifest, one.loadWeights(manifest, weightsBuffer));
    const seen = [];
    const res = await one.generate(model, tok, expected.prompt,
      { temperature: 0, repetition_penalty: 1, max_new_tokens: 40, minConfidence: 0 }, (t) => seen.push(t));
    assert.equal(res.unsure, true);
    assert.equal(res.text, '');
    assert.equal(seen.length, 0);
  });

  it('answers normally when it is sure enough', async () => {
    const model = new one.Model(manifest, one.loadWeights(manifest, weightsBuffer));
    const res = await one.generate(model, tok, expected.prompt,
      { temperature: 0, repetition_penalty: 1, max_new_tokens: 40, minConfidence: -1000 });
    assert.ok(!res.unsure);
    assert.equal(res.text, expected.greedy_text);
  });

  it('splits the brain into pieces small enough for GitHub uploads', () => {
    assert.ok(manifest.parts.length > 1);
    assert.equal(manifest.parts.reduce((a, p) => a + p.bytes, 0), manifest.bytes);
    assert.match(manifest.version, /^[0-9a-f]{16}$/);
  });

  it('builds the chat prompt ONE was trained on', () => {
    const p = one.chatPrompt([
      { role: 'system', content: 'ignored' },
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'Hey!' },
      { role: 'user', content: 'tell me a joke' }
    ]);
    assert.equal(p, '<|user|>hi<|end|><|bob|>Hey!<|end|><|user|>tell me a joke<|end|><|bob|>');
  });
});
