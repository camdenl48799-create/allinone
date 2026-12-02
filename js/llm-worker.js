/*
 * ALLINONE — on-device AI worker.
 *
 * Runs the WebLLM engine in the background so the page stays smooth while
 * the AI model thinks. The model runs on this device's GPU (WebGPU).
 * Nothing you type is sent anywhere.
 *
 * Loaded as a module worker by js/ai-engine.js.
 */

const PINNED = 'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.87/+esm';

// Tests may point at a copy of the library on this same site; nothing else is allowed.
const asked = new URL(self.location.href).searchParams.get('lib');
const lib = asked && (asked === PINNED || /^\/[\w./@+-]+$/.test(asked)) ? asked : PINNED;

const ready = import(lib).then((webllm) => {
  const handler = new webllm.WebWorkerMLCEngineHandler();
  return (msg) => handler.onmessage(msg);
});

const queue = [];
let handle = null;

self.onmessage = (msg) => {
  if (handle) handle(msg);
  else queue.push(msg);
};

ready.then((h) => {
  handle = h;
  while (queue.length) handle(queue.shift());
}).catch((err) => {
  self.postMessage({ kind: 'allinone-worker-error', message: String(err && err.message || err) });
});
