/*
 * ONE worker — downloads a ONE model once, saves it in the browser, and runs it
 * in the background so the page stays smooth. Started by js/ai-engine.js.
 *
 * Messages in:  { type: 'load', manifestUrl }
 *               { type: 'generate', id, prompt, name, opts }
 *               { type: 'stop' }
 * Messages out: { type: 'progress', progress } · { type: 'ready', params }
 *               { type: 'text', id, text } · { type: 'done', id, text, stopped }
 *               { type: 'error', id?, message }
 */
/* global importScripts, ALLINONE */
importScripts('one-runtime.js');

var CACHE = 'allinone-one-models';
var model = null;
var tok = null;
var manifest = null;
var stopFlag = false;

function post(msg) { self.postMessage(msg); }

async function openCache() {
  try { return await caches.open(CACHE); } catch (e) { return null; }
}

// Small files: try the internet first (so updates show up), fall back to the saved copy.
async function getJson(url) {
  var cache = await openCache();
  try {
    var res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (cache) await cache.put(url, res.clone());
    return await res.json();
  } catch (err) {
    var saved = cache && await cache.match(url);
    if (saved) return saved.json();
    throw err;
  }
}

// The weights come in pieces. Each piece is saved, so it only downloads once.
async function getPart(url, key, expectedBytes, onBytes) {
  var cache = await openCache();
  var saved = cache && await cache.match(key);
  if (saved) {
    var buf = await saved.arrayBuffer();
    onBytes(buf.byteLength);
    return new Uint8Array(buf);
  }
  var res = await fetch(url);
  if (!res.ok) throw new Error('Download failed (HTTP ' + res.status + ')');
  var reader = res.body.getReader();
  var chunks = [];
  var got = 0;
  for (;;) {
    var step = await reader.read();
    if (step.done) break;
    chunks.push(step.value);
    got += step.value.length;
    onBytes(step.value.length);
  }
  var bytes = new Uint8Array(got);
  var off = 0;
  chunks.forEach(function (c) { bytes.set(c, off); off += c.length; });
  if (expectedBytes && got !== expectedBytes) throw new Error('Download was incomplete. Try again.');
  if (cache) {
    try { await cache.put(key, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } })); }
    catch (e) { /* not enough space to save; still works this time */ }
  }
  return bytes;
}

async function getWeights(base, version, parts, totalBytes) {
  var done = 0;
  var all = new Uint8Array(totalBytes);
  var off = 0;
  for (var i = 0; i < parts.length; i++) {
    var part = await getPart(base + parts[i].file, base + parts[i].file + '?v=' + version, parts[i].bytes, function (n) {
      done += n;
      post({ type: 'progress', progress: Math.min(0.99, done / totalBytes) });
    });
    all.set(part, off);
    off += part.length;
  }
  if (off !== totalBytes) throw new Error('The model files don\'t match. Try downloading again.');
  post({ type: 'progress', progress: 1 });
  return all.buffer;
}

async function load(manifestUrl) {
  var base = manifestUrl.slice(0, manifestUrl.lastIndexOf('/') + 1);
  manifest = await getJson(manifestUrl);
  if (manifest.format !== 'ONE-weights-v1') throw new Error('Unknown ONE model format');
  var tokJson = await getJson(base + 'tokenizer.json');
  var parts = manifest.parts || [{ file: 'weights.bin', bytes: manifest.bytes }];
  var buffer = await getWeights(base, manifest.version || (manifest.created + '-' + manifest.bytes), parts, manifest.bytes);
  tok = new ALLINONE.one.Tokenizer(tokJson);
  model = new ALLINONE.one.Model(manifest, ALLINONE.one.loadWeights(manifest, buffer));
  post({ type: 'ready', params: manifest.params });
}

async function generate(msg) {
  stopFlag = false;
  var name = msg.name || 'Bob';
  // Put in the assistant's name, and drop any broken characters.
  var fix = function (t) { return t.replace(/<\|name\|>/g, name).replace(/\uFFFD/g, ''); };
  // minConfidence: answers scoring below this are treated as "not sure" (made-up facts score about -1.2 to -2).
  var opts = Object.assign({ minConfidence: -0.75, checkTokens: 16 }, manifest.sampling || {}, msg.opts || {}, { yieldEvery: 1 });
  var res = await ALLINONE.one.generate(model, tok, tok.encode(msg.prompt), opts, function (text) {
    post({ type: 'text', id: msg.id, text: fix(text) });
  }, function () { return stopFlag; });
  post({ type: 'done', id: msg.id, text: fix(res.text), stopped: res.stopped, unsure: !!res.unsure });
}

self.onmessage = function (e) {
  var msg = e.data || {};
  if (msg.type === 'stop') { stopFlag = true; return; }
  if (msg.type === 'load') {
    load(msg.manifestUrl).catch(function (err) { post({ type: 'error', message: String(err && err.message || err) }); });
    return;
  }
  if (msg.type === 'generate') {
    if (!model) { post({ type: 'error', id: msg.id, message: 'The model is not loaded.' }); return; }
    generate(msg).catch(function (err) { post({ type: 'error', id: msg.id, message: String(err && err.message || err) }); });
  }
};
