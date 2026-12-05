/*
 * ALLINONE — on-device AI engine.
 *
 * Gives the assistant a real AI brain without servers or API keys:
 * a free, open AI model is downloaded once (only when the person chooses
 * one), saved in the browser, and then runs on this device's GPU using
 * WebGPU through WebLLM. Chats never leave the device.
 *
 * If the device can't run it (no WebGPU), ALLINONE keeps using its
 * built-in Offline Lite brain.
 *
 * Tests can swap in a pretend engine with window.ALLINONE_TEST_WEBLLM.
 */
(function (global) {
  'use strict';

  var ALLINONE = (global.ALLINONE = global.ALLINONE || {});

  var WEBLLM_URL = 'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.87/+esm';

  var state = {
    status: 'off',        // off | loading | ready | error
    modelId: null,        // catalog id, e.g. Llama-3.2-1B-Instruct-q4f16_1-MLC
    runId: null,          // id actually loaded (may be the f32 version)
    progress: 0,          // 0..1 while loading
    error: null
  };

  var engine = null;
  var worker = null;
  var modulePromise = null;
  var supportPromise = null;
  var loadToken = 0;
  var generating = false;
  var listeners = [];

  function testModule() {
    return global.ALLINONE_TEST_WEBLLM || null;
  }

  function emit() {
    var snapshot = status();
    listeners.forEach(function (fn) {
      try { fn(snapshot); } catch (e) { /* ignore */ }
    });
  }

  function setState(patch) {
    for (var k in patch) {
      if (Object.prototype.hasOwnProperty.call(patch, k)) state[k] = patch[k];
    }
    emit();
  }

  function status() {
    return {
      status: state.status,
      modelId: state.modelId,
      runId: state.runId,
      progress: state.progress,
      error: state.error
    };
  }

  function loadModule() {
    var fake = testModule();
    if (fake) return Promise.resolve(fake);
    if (!modulePromise) {
      var url = global.ALLINONE_WEBLLM_URL || WEBLLM_URL;
      modulePromise = import(url).catch(function (err) {
        modulePromise = null;
        throw err;
      });
    }
    return modulePromise;
  }

  /**
   * Can this device run on-device AI?
   * Resolves { ok, f16, reason } — never rejects.
   */
  function checkSupport() {
    var fake = testModule();
    if (fake && fake.__support) return Promise.resolve(fake.__support);
    if (!supportPromise) {
      supportPromise = (async function () {
        try {
          if (!global.navigator || !navigator.gpu) return { ok: false, f16: false, reason: 'no-webgpu' };
          var adapter = await navigator.gpu.requestAdapter();
          if (!adapter) return { ok: false, f16: false, reason: 'no-adapter' };
          return { ok: true, f16: !!(adapter.features && adapter.features.has('shader-f16')), reason: null };
        } catch (e) {
          return { ok: false, f16: false, reason: 'error' };
        }
      })();
    }
    return supportPromise;
  }

  /** Some GPUs can't do 16-bit math; those get the 32-bit version of the same model. */
  function resolveModelId(catalogId, f16) {
    if (f16) return catalogId;
    return String(catalogId).replace('q4f16_1', 'q4f32_1');
  }

  async function isDownloaded(catalogId) {
    var own = oneEntry(catalogId);
    if (own) {
      var fake = testModule();
      if (fake && fake.oneIsDownloaded) return fake.oneIsDownloaded(own);
      try {
        var cache = await caches.open('allinone-one-models');
        var parts = own.parts || [{ file: 'weights.bin' }];
        for (var i = 0; i < parts.length; i++) {
          if (!(await cache.match(oneBase(own) + parts[i].file + '?v=' + own.version))) return false;
        }
        return true;
      } catch (e) {
        return false;
      }
    }
    try {
      var support = await checkSupport();
      if (!support.ok) return false;
      var mod = await loadModule();
      return !!(await mod.hasModelInCache(resolveModelId(catalogId, support.f16)));
    } catch (e) {
      return false;
    }
  }

  function makeWorker() {
    if (testModule()) return null;
    var url = 'js/llm-worker.js';
    if (global.ALLINONE_WEBLLM_URL) url += '?lib=' + encodeURIComponent(global.ALLINONE_WEBLLM_URL);
    return new Worker(url, { type: 'module' });
  }

  /* ---------- ALLINONE's own ONE models (js/one-worker.js) ---------- */

  function absolute(url) {
    try { return new URL(url, global.location.href).href; } catch (e) { return url; }
  }

  function oneEntry(catalogId) {
    var e = ALLINONE.engineCatalog ? ALLINONE.engineCatalog.get(catalogId) : null;
    return e && e.source === 'ONE' ? e : null;
  }

  function oneBase(entry) {
    var url = absolute(entry.manifestUrl);
    return url.slice(0, url.lastIndexOf('/') + 1);
  }

  function chatPrompt(messages, name) {
    var turns = messages.filter(function (m) { return m.role === 'user' || m.role === 'assistant'; }).slice(-6);
    var s = '';
    turns.forEach(function (m) {
      var text = String(m.content || '');
      if (m.role === 'assistant' && name) text = text.split(name).join('<|name|>');
      s += (m.role === 'user' ? '<|user|>' : '<|bob|>') + text + '<|end|>';
    });
    return s + '<|bob|>';
  }

  // Wraps the worker so it looks like the other engine: chat.completions.create() streams chunks.
  function createOneEngine(entry, progress) {
    var fake = testModule();
    if (fake && fake.createOneEngine) return fake.createOneEngine(entry, progress);

    return new Promise(function (resolve, reject) {
      var w = new Worker('js/one-worker.js');
      var runs = {};
      var nextId = 1;
      var ready = false;

      var oneEngine = {
        kind: 'one',
        interruptGenerate: function () { w.postMessage({ type: 'stop' }); },
        unload: async function () { w.terminate(); },
        chat: {
          completions: {
            create: async function (req) {
              var id = nextId++;
              var queue = [];
              var finished = false;
              var wake = null;
              var sent = 0;
              function push(chunk) { queue.push(chunk); if (wake) { wake(); wake = null; } }
              runs[id] = {
                text: function (t) {
                  if (t.length > sent) { push({ choices: [{ delta: { content: t.slice(sent) } }] }); sent = t.length; }
                },
                done: function (t, stopped, unsure) {
                  if (t.length > sent) push({ choices: [{ delta: { content: t.slice(sent) } }] });
                  push({ choices: [{ delta: {}, finish_reason: unsure ? 'unsure' : (stopped ? 'abort' : 'stop') }] });
                  finished = true;
                  if (wake) { wake(); wake = null; }
                },
                error: function (message) {
                  push({ error: message });
                  finished = true;
                  if (wake) { wake(); wake = null; }
                }
              };
              w.postMessage({ type: 'generate', id: id, prompt: chatPrompt(req.messages, req.assistantName), name: req.assistantName });
              return (async function* () {
                for (;;) {
                  if (queue.length) {
                    var c = queue.shift();
                    if (c.error) throw new Error(c.error);
                    yield c;
                  } else if (finished) {
                    delete runs[id];
                    return;
                  } else {
                    await new Promise(function (r) { wake = r; });
                  }
                }
              })();
            }
          }
        }
      };

      w.onmessage = function (e) {
        var m = e.data || {};
        if (m.type === 'progress') progress({ progress: m.progress, text: 'Downloading' });
        else if (m.type === 'ready') { ready = true; resolve(oneEngine); }
        else if (m.type === 'text' && runs[m.id]) runs[m.id].text(m.text);
        else if (m.type === 'done' && runs[m.id]) runs[m.id].done(m.text, m.stopped, m.unsure);
        else if (m.type === 'error') {
          if (m.id && runs[m.id]) runs[m.id].error(m.message);
          else if (!ready) { w.terminate(); reject(new Error(m.message)); }
        }
      };
      w.onerror = function (e) {
        if (!ready) reject(new Error((e && e.message) || 'The ONE worker could not start.'));
      };
      w.postMessage({ type: 'load', manifestUrl: absolute(entry.manifestUrl) });
    });
  }

  /**
   * Download (first time) and start a model.
   * onProgress(0..1, text) is called while it loads.
   */
  async function load(catalogId, onProgress) {
    var token = ++loadToken;
    setState({ status: 'loading', modelId: catalogId, progress: 0, error: null });

    function progress(report) {
      if (token !== loadToken) return;
      var p = Math.max(0, Math.min(1, Number(report && report.progress) || 0));
      setState({ progress: p });
      if (onProgress) onProgress(p, report && report.text);
    }

    try {
      var own = oneEntry(catalogId);
      if (own) {
        if (engine) { try { await engine.unload(); } catch (e) { /* ignore */ } engine = null; }
        var made = await createOneEngine(own, progress);
        if (token !== loadToken) { try { await made.unload(); } catch (e) { /* ignore */ } return status(); }
        engine = made;
        setState({ status: 'ready', runId: catalogId, progress: 1, error: null });
        return status();
      }
      if (engine && engine.kind === 'one') { try { await engine.unload(); } catch (e) { /* ignore */ } engine = null; }

      var support = await checkSupport();
      if (!support.ok) throw new Error('This device can\'t run on-device AI (WebGPU is not available).');
      var runId = resolveModelId(catalogId, support.f16);
      var mod = await loadModule();

      if (engine) {
        if (engine.setInitProgressCallback) engine.setInitProgressCallback(progress);
        await engine.reload(runId);
      } else {
        worker = makeWorker();
        var workerFailed = null;
        if (worker) {
          workerFailed = new Promise(function (resolve, reject) {
            worker.addEventListener('message', function (e) {
              if (e.data && e.data.kind === 'allinone-worker-error') reject(new Error(e.data.message));
            });
            worker.addEventListener('error', function (e) {
              reject(new Error((e && e.message) || 'The AI worker could not start.'));
            });
          });
        }
        var created = mod.CreateWebWorkerMLCEngine(worker, runId, { initProgressCallback: progress });
        engine = await (workerFailed ? Promise.race([created, workerFailed]) : created);
      }

      if (token !== loadToken) return status();
      setState({ status: 'ready', runId: runId, progress: 1, error: null });
      return status();
    } catch (err) {
      if (token !== loadToken) return status();
      setState({ status: 'error', error: friendlyError(err), progress: 0 });
      throw err;
    }
  }

  function friendlyError(err) {
    var msg = String((err && err.message) || err || '');
    if (/webgpu|adapter|gpu/i.test(msg)) return 'This device can\'t run on-device AI (needs WebGPU).';
    if (/quota|storage|space/i.test(msg)) return 'Not enough storage space to save the AI model.';
    if (/fetch|network|load failed|import/i.test(msg)) return 'The AI model couldn\'t download. Check your internet and try again.';
    if (/memory|oom|device lost|lost/i.test(msg)) return 'The AI ran out of memory. Try a smaller model.';
    return 'The AI model couldn\'t start. Try again, or pick a smaller model.';
  }

  // Some models write hidden "thinking" in <think> tags; never show that.
  function clean(text) {
    return String(text || '')
      .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
      .replace(/^\s+/, '');
  }

  /**
   * Ask the model. onText(fullTextSoFar) is called as words arrive.
   * Resolves { text, stopped }.
   */
  async function chat(messages, onText, opts) {
    if (!engine || state.status !== 'ready') throw new Error('The AI model is not ready.');
    generating = true;
    var stopped = false;
    var unsure = false;
    var text = '';
    try {
      var req = engine.kind === 'one'
        ? { messages: messages, stream: true, assistantName: opts && opts.assistantName }
        : { messages: messages, stream: true, temperature: 0.7, top_p: 0.9, max_tokens: 600 };
      var stream = await engine.chat.completions.create(req);
      for await (var chunk of stream) {
        var choice = chunk && chunk.choices && chunk.choices[0];
        var delta = choice && choice.delta && choice.delta.content;
        if (delta) {
          text += delta;
          if (onText) onText(clean(text));
        }
        if (choice && choice.finish_reason === 'abort') stopped = true;
        if (choice && choice.finish_reason === 'unsure') unsure = true;
      }
    } finally {
      generating = false;
    }
    return { text: unsure ? '' : clean(text).trim(), stopped: stopped, unsure: unsure };
  }

  function stop() {
    if (engine && generating) {
      try { engine.interruptGenerate(); } catch (e) { /* ignore */ }
    }
  }

  async function unload() {
    loadToken++;
    setState({ status: 'off', modelId: null, runId: null, progress: 0, error: null });
    var e = engine;
    engine = null;
    if (e && e.unload) {
      try { await e.unload(); } catch (err) { /* ignore */ }
    }
    if (worker) {
      try { worker.terminate(); } catch (err) { /* ignore */ }
      worker = null;
    }
  }

  /** Delete a downloaded model from this browser to free up space. */
  async function remove(catalogId) {
    var own = oneEntry(catalogId);
    if (own || /^one-/.test(String(catalogId))) {
      if (state.modelId === catalogId) await unload();
      var fake = testModule();
      if (fake && fake.oneRemove) return fake.oneRemove(catalogId);
      try {
        var cache = await caches.open('allinone-one-models');
        var base = own ? oneBase(own) : null;
        var keys = await cache.keys();
        for (var k = 0; k < keys.length; k++) {
          if (!base || keys[k].url.indexOf(base) === 0) await cache.delete(keys[k]);
        }
      } catch (e) { /* nothing saved */ }
      return null;
    }
    var support = await checkSupport();
    var mod = await loadModule();
    if (state.modelId === catalogId) await unload();
    var ids = [resolveModelId(catalogId, true), resolveModelId(catalogId, false)];
    for (var i = 0; i < ids.length; i++) {
      try { await mod.deleteModelAllInfoInCache(ids[i]); } catch (e) { /* not downloaded */ }
    }
    return support;
  }

  /**
   * Build the conversation sent to the model: a system prompt that sets
   * who the assistant is and how to behave, then recent messages.
   */
  function buildMessages(opts) {
    opts = opts || {};
    var name = opts.assistantName || 'Bob';
    var lines = [
      'You are ' + name + ', the AI assistant inside ALLINONE. ALLINONE\'s mascot is Bob the Ball, a squishy red clay ball with googly eyes and a goofy smile.',
      'You run entirely on the user\'s own device with the open AI model "' + (opts.modelName || 'an open model') + '". You have no internet access, so you cannot look things up, browse, or know recent news. If asked about current events, weather, or live info, say you can\'t check that.',
      'If asked which AI or model you are, say you are ' + name + ' in ALLINONE, running ' + (opts.modelName || 'an open model') + ' on this device. Never claim to be ChatGPT, Claude, Gemini, or made by OpenAI, Anthropic, or Google.',
      'Today is ' + (opts.today || new Date().toDateString()) + '.',
      'Personality: ' + (opts.personality || 'Friendly — warm and encouraging') + '.',
      opts.userName ? 'The user\'s name is ' + opts.userName + '.' : '',
      'Keep answers short and clear: a few sentences unless the user asks for more. Use simple words. Format with **bold**, "- " bullet lists, and ``` code blocks when useful.',
      'Be honest. If you are not sure, say so instead of making things up. You are a small model, so double-check math by working it step by step.'
    ];
    if (opts.safeMode !== false) {
      lines.push('Keep everything appropriate for ages 13 and up. No sexual content, graphic violence, hate, swearing, or instructions for anything dangerous or illegal. If asked for that, kindly say no and suggest something else.');
    }
    var system = lines.filter(Boolean).join('\n');

    // Recent messages, newest kept, within a size budget the small models can handle.
    var history = Array.isArray(opts.history) ? opts.history : [];
    var budget = opts.budget || 6000;
    var picked = [];
    var used = 0;
    for (var i = history.length - 1; i >= 0 && picked.length < 12; i--) {
      var m = history[i];
      if (!m || (m.role !== 'user' && m.role !== 'ai')) continue;
      var t = String(m.text || '');
      if (used + t.length > budget) break;
      used += t.length;
      picked.unshift({ role: m.role === 'ai' ? 'assistant' : 'user', content: t });
    }
    // Conversations should start with the user.
    while (picked.length && picked[0].role !== 'user') picked.shift();

    return [{ role: 'system', content: system }]
      .concat(picked)
      .concat([{ role: 'user', content: String(opts.userText || '') }]);
  }

  ALLINONE.ai = {
    WEBLLM_URL: WEBLLM_URL,
    status: status,
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    isReady: function () { return state.status === 'ready' && !!engine; },
    checkSupport: checkSupport,
    resolveModelId: resolveModelId,
    isDownloaded: isDownloaded,
    load: load,
    chat: chat,
    stop: stop,
    unload: unload,
    remove: remove,
    buildMessages: buildMessages,
    clean: clean,
    friendlyError: friendlyError
  };
})(typeof window !== 'undefined' ? window : globalThis);
