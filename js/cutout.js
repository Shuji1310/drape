// Clean cut-outs: removes a photo's background on the device, so every piece floats on the same tile like a
// product shot. The model is U²-Net (small version, Apache-2.0) run with onnxruntime-web; nothing is uploaded.
// The runtime and model (about 20 MB) are fetched the first time a cut-out is made, then kept for offline use.
import { draw, decode, toBlob, thumbURL } from './image.js';
import { drawThumb } from './draw.js';
import { getPhoto, putPhoto, save, state, notify, settings, dropPhotos } from './db.js';

const SIZE = 320, MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
export const TILE = '#ecebe8'; // the tile colour thumbnails are set on: the same as --raised in the stylesheet
let loading = null;

function engine(model = 'u2netp') {
  if (loading?.model === model) return loading.p;
  const p = (async () => {
    const ort = await import('./vendor/ort/ort.wasm.min.mjs');
    ort.env.wasm.wasmPaths = new URL('./vendor/ort/', import.meta.url).href;
    // several threads need a cross-origin-isolated page; plain hosting (GitHub Pages) gets one
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    const session = await ort.InferenceSession.create(new URL(`../models/${model}.onnx`, import.meta.url).href, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    return { ort, session };
  })();
  loading = { model, p };
  p.catch(() => { if (loading?.p === p) loading = null; });
  return p;
}

/** The saliency mask of a picture: SIZE x SIZE values from 0 (background) to 1 (the piece). */
async function maskOf(src, model) {
  const { ort, session } = await engine(model);
  const px = draw(src, { width: SIZE, height: SIZE }).getContext('2d').getImageData(0, 0, SIZE, SIZE).data;
  let max = 1; for (let i = 0; i < px.length; i += 4) max = Math.max(max, px[i], px[i + 1], px[i + 2]);
  const n = SIZE * SIZE, input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = (px[i * 4 + c] / max - MEAN[c]) / STD[c];
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) });
  const raw = out[session.outputNames[0]].data;
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { if (raw[i] < lo) lo = raw[i]; if (raw[i] > hi) hi = raw[i]; }
  const mask = new Float32Array(n), span = hi - lo || 1;
  for (let i = 0; i < n; i++) mask[i] = (raw[i] - lo) / span;
  return mask;
}

/**
 * Cuts the piece out of `src` (a canvas or bitmap). Returns { canvas, cover } where canvas is the piece on a
 * transparent ground, trimmed to its own outline, and cover is the share of the picture it took up. Returns null when
 * no clear piece was found (nearly nothing, or nearly everything, was kept): the caller then keeps the original.
 */
export async function cutOut(src, { maxEdge = 1100, model } = {}) {
  const mask = await maskOf(src, model), W = src.width, H = src.height;
  let x0 = SIZE, y0 = SIZE, x1 = -1, y1 = -1, kept = 0;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (mask[y * SIZE + x] > 0.5) { kept++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const cover = kept / (SIZE * SIZE);
  if (cover < 0.012 || cover > 0.96) return null;
  // the outline's box, in the picture's own pixels, with a little air around it
  const pad = 0.02, bx = Math.max(0, (x0 / SIZE - pad) * W), by = Math.max(0, (y0 / SIZE - pad) * H);
  const box = { x: bx, y: by, w: Math.min(W, ((x1 + 1) / SIZE + pad) * W) - bx, h: Math.min(H, ((y1 + 1) / SIZE + pad) * H) - by };
  const canvas = maskedCut(src, mask, SIZE, box, maxEdge);
  return { canvas, cover };
}

/**
 * Cuts the part of `src` inside `box` with a mask: a size x size grid over the whole picture, 0 (drop) to 1 (keep).
 * The mask is enlarged smoothly and then sharpened, so edges are crisp rather than foggy. Returns the canvas.
 */
export function maskedCut(src, mask, size, box, maxEdge = 1100) {
  const W = src.width, H = src.height, canvas = draw(src, { box, maxEdge }), ctx = canvas.getContext('2d');
  const small = document.createElement('canvas'); small.width = small.height = size;
  const md = small.getContext('2d').createImageData(size, size);
  for (let i = 0; i < size * size; i++) md.data[i * 4 + 3] = Math.round(mask[i] * 255);
  small.getContext('2d').putImageData(md, 0, 0);
  const big = document.createElement('canvas'); big.width = canvas.width; big.height = canvas.height;
  const bctx = big.getContext('2d'); bctx.imageSmoothingQuality = 'high';
  bctx.drawImage(small, (box.x / W) * size, (box.y / H) * size, (box.w / W) * size, (box.h / H) * size, 0, 0, big.width, big.height);
  const bd = bctx.getImageData(0, 0, big.width, big.height), al = bd.data;
  for (let i = 3; i < al.length; i += 4) { const t = Math.min(1, Math.max(0, (al[i] / 255 - 0.3) / 0.4)); al[i] = Math.round(t * t * (3 - 2 * t) * 255); }
  bctx.putImageData(bd, 0, 0);
  ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(big, 0, 0);
  return canvas;
}

/** The cut-out as a file: WebP where the browser can write it, PNG otherwise. Both keep the transparency. */
export const cutBlob = (canvas) => new Promise((res) => canvas.toBlob((b) => (b && b.type === 'image/webp' ? res(b) : canvas.toBlob(res, 'image/png')), 'image/webp', 0.9));

/** The small tile picture: the piece centred on the tile colour with a little air. Tiles show it whole (object-fit: contain). */
export function cutThumb(canvas) {
  const W = 288, H = 360, pad = 16, k = Math.min((W - pad * 2) / canvas.width, (H - pad * 2) / canvas.height);
  const t = document.createElement('canvas'); t.width = W; t.height = H;
  const g = t.getContext('2d'); g.fillStyle = TILE; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, (W - canvas.width * k) / 2, (H - canvas.height * k) / 2, canvas.width * k, canvas.height * k);
  return t.toDataURL('image/jpeg', 0.84);
}

// ---- closet items: each keeps its original photo and, once made, its cut-out; `look` says which one is shown

/** Makes (or remakes) an item's cut-out from its original photo. Returns the item with `cut` filled in, or null when no clear piece was found. */
export async function makeCut(it) {
  const orig = it.orig || { photo: it.photo, thumb: it.thumb };
  const r = await cutOut(await decode(await getPhoto(orig.photo)));
  if (!r) return null;
  const id = `${it.id}-cut`;
  await putPhoto(id, await cutBlob(r.canvas));
  return { ...it, orig, cut: { photo: id, thumb: cutThumb(r.canvas) } };
}
/**
 * The item showing its cut-out ('cut'), its original photo ('orig') or a drawing of it ('draw'). Unchanged when that
 * picture does not exist. A drawing is made from the piece's type, colour and pattern; the real photo stays stored.
 */
export function withLook(it, look) {
  if (look === 'draw') { const orig = it.orig || { photo: it.photo, thumb: it.thumb }; return { ...it, orig, look, photo: orig.photo, thumb: drawThumb(it) }; }
  const src = look === 'cut' ? it.cut : it.orig;
  return src ? { ...it, look, photo: src.photo, thumb: src.thumb } : it;
}
/** Cuts out every piece that has no cut-out yet and shows cut-outs everywhere. Reports progress as (done, total). */
export async function cutAll(onProgress = () => {}) {
  const todo = state.items.filter((i) => i.look !== 'cut'); let done = 0, missed = 0;
  for (const it of todo) {
    onProgress(done++, todo.length);
    const made = it.cut ? it : await makeCut(it);
    if (made) await save('items', withLook(made, 'cut'), { silent: true }); else missed++;
  }
  notify();
  return { done: todo.length - missed, missed };
}
/** Shows the original photos everywhere. The cut-outs are kept, so switching back is instant. */
export async function showOriginals() {
  for (const it of state.items.filter((i) => i.look === 'cut' && i.orig)) await save('items', withLook(it, 'orig'), { silent: true });
  notify();
}

/**
 * Replaces a piece's picture with a new one (src is a canvas or bitmap, box the part of it to keep). Everything else
 * about the piece stays: its name, details, wear history and place in outfits. `from` records what kind of picture
 * it now has: 'scan' for a piece photographed on its own, 'worn' for one cropped from a photo of it being worn.
 * Returns { rec, cutFailed }.
 */
export async function swapPhoto(it, src, { box = null, from = 'scan', cut = settings.get().cutouts } = {}) {
  const id = it.orig?.photo || it.photo || it.id, thumb = thumbURL(src, box);
  await putPhoto(id, await toBlob(draw(src, { box, maxEdge: 1400 }), 0.9));
  let rec = { ...it, orig: { photo: id, thumb }, cut: null, look: 'orig', photo: id, thumb, from }, cutFailed = false;
  if (cut) { try { const made = await makeCut(rec); if (made) rec = withLook(made, 'cut'); } catch { cutFailed = true; } }
  if (!rec.cut && it.cut?.photo && it.cut.photo !== id) await dropPhotos([it.cut.photo]); // the old cut-out no longer matches
  await save('items', rec, { silent: true });
  return { rec, cutFailed };
}
