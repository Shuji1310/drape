// Runs the picture model away from the screen's own thread. Messages in: { id, model, px } where px holds the RGBA
// pixels of one 224 x 224 picture. Messages out: { id, vec } or { id, error }, and { got, total } while the model is
// downloaded the first time.
import * as ort from './vendor/ort/ort.wasm.min.mjs';

ort.env.wasm.wasmPaths = new URL('./vendor/ort/', import.meta.url).href;
// several threads need a cross-origin-isolated page; plain hosting (GitHub Pages) gets one
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
const EDGE = 224;
let loading = null, line = Promise.resolve();

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('download');
  const total = Number(res.headers.get('content-length')) || 0, parts = []; let got = 0, said = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    if (got - said > 1e6) { said = got; self.postMessage({ got, total }); }
  }
  // a download cut short must not be kept as if it were the model
  if (total && got !== total) throw new Error('download');
  return new Blob(parts);
}
function engine(url) {
  return loading ||= (async () => {
    let cache = null, blob = null;
    try { cache = await caches.open('drape-models'); blob = await (await cache.match(url))?.blob(); } catch { /* private browsing: nothing is kept */ }
    if (!blob) {
      blob = await download(url);
      try { await cache?.put(url, new Response(blob, { headers: { 'Content-Type': 'application/octet-stream' } })); } catch { /* no room to keep it: it still works this time */ }
    }
    return ort.InferenceSession.create(await blob.arrayBuffer(), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  })().catch((e) => { loading = null; throw e; });
}
async function look({ id, model, px }) {
  try {
    const session = await engine(model), n = EDGE * EDGE, input = new Float32Array(3 * n), p = new Uint8ClampedArray(px);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = p[i * 4 + c] / 127.5 - 1;
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, EDGE, EDGE]) });
    const v = out[session.outputNames[0]].data; let len = 0; for (const x of v) len += x * x; len = Math.sqrt(len);
    self.postMessage({ id, vec: Float32Array.from(v, (x) => x / len) });
  } catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
}
// one picture after another: the phone has one processor to give
self.onmessage = (e) => { line = line.then(() => look(e.data)); };
