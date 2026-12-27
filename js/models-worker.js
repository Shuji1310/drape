// Runs the picture models away from the screen's own thread. Messages in: { id, url, keep, input, dims }.
// Messages out: { id, out } or { id, error }, and { got, total } while a model is downloaded the first time.
import * as ort from './vendor/ort/ort.wasm.min.mjs';

ort.env.wasm.wasmPaths = new URL('./vendor/ort/', import.meta.url).href;
// several threads need a cross-origin-isolated page; plain hosting (GitHub Pages) gets one
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
ort.env.logLevel = 'error';
const sessions = new Map();
let line = Promise.resolve();

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('download');
  const total = Number(res.headers.get('content-length')) || 0, parts = []; let got = 0, said = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    if (got - said > 1e6 || got === total) { said = got; self.postMessage({ got, total }); }
  }
  // a download cut short must not be kept as if it were the model
  if (total && got !== total) throw new Error('download');
  return new Blob(parts);
}
async function open(url, keep) {
  let bytes;
  if (!keep) { const res = await fetch(url); if (!res.ok) throw new Error('missing'); bytes = await res.arrayBuffer(); } // part of the app itself
  else {
    let cache = null, blob = null;
    try { cache = await caches.open('drape-models'); blob = await (await cache.match(url))?.blob(); } catch { /* private browsing: nothing is kept */ }
    if (!blob) {
      blob = await download(url);
      try { await cache?.put(url, new Response(blob, { headers: { 'Content-Type': 'application/octet-stream' } })); } catch { /* no room to keep it: it still works this time */ }
    }
    bytes = await blob.arrayBuffer();
  }
  return ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
}
async function work({ id, url, keep, input, dims }) {
  try {
    if (!sessions.has(url)) sessions.set(url, open(url, keep));
    const session = await sessions.get(url).catch((e) => { sessions.delete(url); throw e; });
    const res = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, dims) });
    self.postMessage({ id, out: Object.fromEntries(session.outputNames.map((n) => [n, { data: Float32Array.from(res[n].data), dims: [...res[n].dims] }])) });
  } catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
}
// one picture after another: the phone has one processor to give
self.onmessage = (e) => { line = line.then(() => work(e.data)); };
