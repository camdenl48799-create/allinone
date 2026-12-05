/*
 * ONE runtime — runs ALLINONE's own ONE models in the browser.
 *
 * Pure JavaScript, no outside AI engine. It mirrors one/tokenizer.py and
 * one/model.py exactly: the same word pieces, the same transformer math.
 * Used inside js/one-worker.js so the page stays smooth while ONE thinks.
 */
(function (root) {
  'use strict';

  var ALLINONE = (root.ALLINONE = root.ALLINONE || {});

  /* ---------- tokenizer ---------- */

  var CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f﻿]/g;

  function normalize(text) {
    return String(text).replace(/\r\n?/g, '\n').replace(CONTROL, ' ');
  }

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function Tokenizer(json) {
    this.pattern = json.pattern;
    this.merges = json.merges;
    this.special = json.special;
    this.ranks = new Map();
    for (var i = 0; i < json.merges.length; i++) {
      this.ranks.set(json.merges[i][0] * 65536 + json.merges[i][1], i);
    }
    this.vocab = [];
    for (var b = 0; b < 256; b++) this.vocab.push(new Uint8Array([b]));
    for (var m = 0; m < json.merges.length; m++) {
      var x = this.vocab[json.merges[m][0]];
      var y = this.vocab[json.merges[m][1]];
      var joined = new Uint8Array(x.length + y.length);
      joined.set(x, 0);
      joined.set(y, x.length);
      this.vocab.push(joined);
    }
    this.specialById = {};
    var names = Object.keys(json.special);
    for (var s = 0; s < names.length; s++) this.specialById[json.special[names[s]]] = names[s];
    this.specialRe = new RegExp('(' + names.map(escapeRe).join('|') + ')');
    this.encoder = new TextEncoder();
    this.decoder = new TextDecoder('utf-8');
    this.cache = new Map();
  }

  Tokenizer.prototype.encodeChunk = function (chunk) {
    var hit = this.cache.get(chunk);
    if (hit) return hit;
    var sym = Array.prototype.slice.call(this.encoder.encode(chunk));
    while (sym.length >= 2) {
      var best = -1;
      var bestRank = Infinity;
      for (var i = 0; i < sym.length - 1; i++) {
        var r = this.ranks.get(sym[i] * 65536 + sym[i + 1]);
        if (r !== undefined && r < bestRank) { bestRank = r; best = i; }
      }
      if (best < 0) break;
      var a = sym[best];
      var b = sym[best + 1];
      var id = 256 + bestRank;
      var out = [];
      for (var j = 0; j < sym.length; j++) {
        if (j < sym.length - 1 && sym[j] === a && sym[j + 1] === b) { out.push(id); j++; }
        else out.push(sym[j]);
      }
      sym = out;
    }
    if (this.cache.size < 50000) this.cache.set(chunk, sym);
    return sym;
  };

  Tokenizer.prototype.encode = function (text) {
    text = normalize(text);
    var ids = [];
    var parts = text.split(this.specialRe);
    var re = new RegExp(this.pattern, 'g');
    for (var p = 0; p < parts.length; p++) {
      var part = parts[p];
      if (!part) continue;
      if (Object.prototype.hasOwnProperty.call(this.special, part)) { ids.push(this.special[part]); continue; }
      re.lastIndex = 0;
      var m;
      while ((m = re.exec(part)) !== null) {
        if (m[0] === '') { re.lastIndex++; continue; }
        var chunk = this.encodeChunk(m[0]);
        for (var k = 0; k < chunk.length; k++) ids.push(chunk[k]);
      }
    }
    return ids;
  };

  Tokenizer.prototype.decode = function (ids) {
    var parts = [];
    var total = 0;
    for (var i = 0; i < ids.length; i++) {
      var sp = this.specialById[ids[i]];
      var bytes = sp ? this.encoder.encode(sp) : this.vocab[ids[i]];
      if (!bytes) continue;
      parts.push(bytes);
      total += bytes.length;
    }
    var all = new Uint8Array(total);
    var off = 0;
    for (var j = 0; j < parts.length; j++) { all.set(parts[j], off); off += parts[j].length; }
    return this.decoder.decode(all);
  };

  /* ---------- weights ---------- */

  // 16-bit float -> 32-bit float.
  function halfToFloat(h) {
    var s = (h & 0x8000) ? -1 : 1;
    var e = (h >> 10) & 0x1f;
    var f = h & 0x3ff;
    if (e === 0) return s * Math.pow(2, -14) * (f / 1024);
    if (e === 31) return f ? NaN : s * Infinity;
    return s * Math.pow(2, e - 15) * (1 + f / 1024);
  }

  var HALF_TABLE = null;
  function halfTable() {
    if (!HALF_TABLE) {
      HALF_TABLE = new Float32Array(65536);
      for (var i = 0; i < 65536; i++) HALF_TABLE[i] = halfToFloat(i);
    }
    return HALF_TABLE;
  }

  function loadWeights(manifest, buffer) {
    var halves = new Uint16Array(buffer);
    var table = halfTable();
    var w = {};
    manifest.tensors.forEach(function (t) {
      var n = t.shape.reduce(function (a, b) { return a * b; }, 1);
      var arr = new Float32Array(n);
      for (var i = 0; i < n; i++) arr[i] = table[halves[t.offset + i]];
      w[t.name] = arr;
    });
    return w;
  }

  /* ---------- model ---------- */

  function Model(manifest, weights) {
    var c = manifest.config;
    this.cfg = c;
    this.w = weights;
    this.C = c.d_model;
    this.H = c.n_head;
    this.hs = c.d_model / c.n_head;
    this.L = c.n_layer;
    this.V = c.vocab_size;
    this.T = c.context;
    this.x = new Float32Array(this.C);
    this.h = new Float32Array(this.C);
    this.qkv = new Float32Array(3 * this.C);
    this.att = new Float32Array(this.C);
    this.tmp = new Float32Array(this.C);
    this.ff = new Float32Array(4 * this.C);
    this.scores = new Float32Array(this.T);
    this.logits = new Float32Array(this.V);
    this.reset();
  }

  Model.prototype.reset = function () {
    this.kc = [];
    this.vc = [];
    for (var l = 0; l < this.L; l++) {
      this.kc.push(new Float32Array(this.T * this.C));
      this.vc.push(new Float32Array(this.T * this.C));
    }
    this.pos = 0;
  };

  function layerNorm(out, x, g, b, n) {
    var mean = 0;
    for (var i = 0; i < n; i++) mean += x[i];
    mean /= n;
    var v = 0;
    for (var j = 0; j < n; j++) { var d = x[j] - mean; v += d * d; }
    var inv = 1 / Math.sqrt(v / n + 1e-5);
    for (var k = 0; k < n; k++) out[k] = (x[k] - mean) * inv * g[k] + b[k];
  }

  // out = W x + bias, W stored [rows, cols] like PyTorch.
  function matvec(out, W, x, bias, rows, cols) {
    for (var r = 0; r < rows; r++) {
      var s = bias ? bias[r] : 0;
      var o = r * cols;
      for (var c = 0; c < cols; c++) s += W[o + c] * x[c];
      out[r] = s;
    }
  }

  var GELU_K = Math.sqrt(2 / Math.PI);

  /** Feed one token; returns the scores for what comes next. */
  Model.prototype.step = function (token) {
    var C = this.C, H = this.H, hs = this.hs, w = this.w, t = this.pos;
    if (t >= this.T) throw new Error('context full');
    var x = this.x, h = this.h, qkv = this.qkv, att = this.att;
    var tok = w['tok.weight'], posW = w['pos.weight'];
    for (var i = 0; i < C; i++) x[i] = tok[token * C + i] + posW[t * C + i];

    var scale = 1 / Math.sqrt(hs);
    for (var l = 0; l < this.L; l++) {
      var p = 'blocks.' + l + '.';
      layerNorm(h, x, w[p + 'ln1.weight'], w[p + 'ln1.bias'], C);
      matvec(qkv, w[p + 'attn.qkv.weight'], h, w[p + 'attn.qkv.bias'], 3 * C, C);
      var kc = this.kc[l], vc = this.vc[l];
      for (var j = 0; j < C; j++) { kc[t * C + j] = qkv[C + j]; vc[t * C + j] = qkv[2 * C + j]; }

      for (var head = 0; head < H; head++) {
        var qo = head * hs;
        var max = -Infinity;
        for (var s = 0; s <= t; s++) {
          var dot = 0;
          for (var d = 0; d < hs; d++) dot += qkv[qo + d] * kc[s * C + qo + d];
          dot *= scale;
          this.scores[s] = dot;
          if (dot > max) max = dot;
        }
        var sum = 0;
        for (var s2 = 0; s2 <= t; s2++) { var e = Math.exp(this.scores[s2] - max); this.scores[s2] = e; sum += e; }
        for (var d2 = 0; d2 < hs; d2++) {
          var acc = 0;
          for (var s3 = 0; s3 <= t; s3++) acc += this.scores[s3] * vc[s3 * C + qo + d2];
          att[qo + d2] = acc / sum;
        }
      }
      matvec(this.tmp, w[p + 'attn.proj.weight'], att, w[p + 'attn.proj.bias'], C, C);
      for (var a = 0; a < C; a++) x[a] += this.tmp[a];

      layerNorm(h, x, w[p + 'ln2.weight'], w[p + 'ln2.bias'], C);
      matvec(this.ff, w[p + 'fc.weight'], h, w[p + 'fc.bias'], 4 * C, C);
      for (var f = 0; f < 4 * C; f++) {
        var u = this.ff[f];
        this.ff[f] = 0.5 * u * (1 + Math.tanh(GELU_K * (u + 0.044715 * u * u * u)));
      }
      matvec(this.tmp, w[p + 'out.weight'], this.ff, w[p + 'out.bias'], C, 4 * C);
      for (var o = 0; o < C; o++) x[o] += this.tmp[o];
    }
    layerNorm(h, x, w['ln_f.weight'], w['ln_f.bias'], C);
    matvec(this.logits, tok, h, null, this.V, C);
    this.pos++;
    return this.logits;
  };

  /** Pick the next token from the scores. */
  function sample(logits, opts, recent, rand) {
    var V = logits.length;
    var temp = opts.temperature == null ? 0.7 : opts.temperature;
    var pen = opts.repetition_penalty || 1;
    var scores = new Float32Array(logits);
    if (pen !== 1) {
      recent.forEach(function (id) { scores[id] = scores[id] > 0 ? scores[id] / pen : scores[id] * pen; });
    }
    if (opts.banned) opts.banned.forEach(function (id) { scores[id] = -Infinity; });
    if (temp <= 0) {
      var best = 0;
      for (var i = 1; i < V; i++) if (scores[i] > scores[best]) best = i;
      return best;
    }
    // Keep only the k best tokens (simple running top-k, no full sort).
    var k = Math.min(opts.top_k || 40, V);
    var idx = [];
    for (var t = 0; t < V; t++) {
      var sc = scores[t];
      if (sc === -Infinity) continue;
      if (idx.length < k) {
        idx.push(t);
        if (idx.length === k) idx.sort(function (a, b) { return scores[b] - scores[a]; });
      } else if (sc > scores[idx[k - 1]]) {
        var pos = k - 1;
        while (pos > 0 && scores[idx[pos - 1]] < sc) { idx[pos] = idx[pos - 1]; pos--; }
        idx[pos] = t;
      }
    }
    if (idx.length < k) idx.sort(function (a, b) { return scores[b] - scores[a]; });
    var max = scores[idx[0]];
    var probs = idx.map(function (id) { return Math.exp((scores[id] - max) / temp); });
    var total = probs.reduce(function (a, b) { return a + b; }, 0);
    var r = rand() * total;
    for (var j = 0; j < idx.length; j++) { r -= probs[j]; if (r <= 0) return idx[j]; }
    return idx[idx.length - 1];
  }

  /**
   * Write a reply. onText(textSoFar) runs as words appear; shouldStop() can end it early.
   * Resolves { text, stopped }.
   */
  /** How likely (log chance) the model thought this word was, before any sampling tweaks. */
  function logProb(logits, id) {
    var max = -Infinity;
    for (var i = 0; i < logits.length; i++) if (logits[i] > max) max = logits[i];
    var sum = 0;
    for (var j = 0; j < logits.length; j++) sum += Math.exp(logits[j] - max);
    return logits[id] - max - Math.log(sum);
  }

  async function generate(model, tok, promptIds, opts, onText, shouldStop) {
    opts = opts || {};
    var end = tok.special['<|end|>'];
    var maxNew = Math.min(opts.max_new_tokens || 160, Math.floor(model.T / 2));
    var keep = model.T - maxNew;
    var ids = promptIds.length > keep ? promptIds.slice(promptIds.length - keep) : promptIds;
    var rand = opts.random || Math.random;
    var banned = [tok.special['<|user|>'], tok.special['<|bob|>'], tok.special['<|pad|>']].filter(function (v) { return v != null; });
    model.reset();
    var logits;
    for (var i = 0; i < ids.length; i++) logits = model.step(ids[i]);
    var out = [];
    var stopped = false;
    // Confidence check: ONE scores how sure it is of each word it picks. When it's
    // making things up, that score drops a lot. Words are held back until the first
    // few have been checked, so an unsure answer is never shown.
    var minConf = typeof opts.minConfidence === 'number' ? opts.minConfidence : null;
    var checkN = opts.checkTokens || 16;
    var confSum = 0;
    var cleared = minConf === null;
    function unsure() {
      return out.length > 0 && confSum / out.length < minConf;
    }
    for (var n = 0; n < maxNew; n++) {
      if (shouldStop && shouldStop()) { stopped = true; break; }
      var recent = out.slice(-64);
      var next = sample(logits, { temperature: opts.temperature, top_k: opts.top_k, repetition_penalty: opts.repetition_penalty, banned: banned }, recent, rand);
      if (!cleared) confSum += logProb(logits, next);
      if (next === end) break;
      out.push(next);
      if (!cleared && out.length >= checkN) {
        if (unsure()) return { text: '', stopped: false, unsure: true };
        cleared = true;
      }
      if (onText && cleared) {
        var text = tok.decode(out);
        if (text.charAt(text.length - 1) !== '�') onText(text);
      }
      if (model.pos >= model.T) break;
      logits = model.step(next);
      if (opts.yieldEvery && n % opts.yieldEvery === 0) await new Promise(function (r) { setTimeout(r, 0); });
    }
    if (!cleared && !stopped && unsure()) return { text: '', stopped: false, unsure: true };
    return { text: tok.decode(out), stopped: stopped };
  }

  /** Turn a chat into ONE's prompt format. */
  function chatPrompt(messages, maxTurns) {
    var turns = messages.filter(function (m) { return m.role === 'user' || m.role === 'assistant'; }).slice(-(maxTurns || 6));
    var s = '';
    turns.forEach(function (m) {
      s += (m.role === 'user' ? '<|user|>' : '<|bob|>') + m.content + '<|end|>';
    });
    return s + '<|bob|>';
  }

  ALLINONE.one = {
    Tokenizer: Tokenizer,
    Model: Model,
    loadWeights: loadWeights,
    halfToFloat: halfToFloat,
    generate: generate,
    chatPrompt: chatPrompt,
    normalize: normalize
  };
})(typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : globalThis));
