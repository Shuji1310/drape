// Reading a worn outfit on the phone, with no key and no upload: a clothes-parsing model (SegFormer-B2 trained on
// people wearing clothes) marks every pixel as hat, top, trousers, skirt, dress, shoe, bag, scarf, belt, sunglasses,
// skin or background. From that Drape knows which pieces are in the photo, where they are, their exact outline
// (so each is cut out as the garment alone, without the body) and their colour. It cannot tell a shirt from a
// sweater, or name a fabric: those stay for you to fill in, or for a fuller reading by Claude.
//
// The model (about 29 MB) is fetched from Hugging Face the first time and kept on the device. Its licence
// (NVIDIA SegFormer) allows non-commercial use only.
import { draw } from './image.js';
import { COLOR, nearestColor } from './taxonomy.js';

const MODEL = 'https://huggingface.co/Xenova/segformer_b2_clothes/resolve/main/onnx/model_quantized.onnx';
export const SIZE = 512;
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
// label numbers: 0 background, 1 hat, 2 hair, 3 sunglasses, 4 upper clothes, 5 skirt, 6 trousers, 7 dress, 8 belt,
// 9 and 10 shoes, 11 face, 12 and 13 legs, 14 and 15 arms, 16 bag, 17 scarf
const BODY = [2, 11, 12, 13, 14, 15];
const PIECES = [ // min is the smallest share of the photo that counts, so stray pixels do not become pieces
  { ids: [7], category: 'onepiece', type: 'Dress', noun: 'dress', min: 0.02 },
  { ids: [4], category: 'tops', type: '', noun: 'top', min: 0.015 },
  { ids: [6], category: 'bottoms', type: 'Trousers', noun: 'trousers', min: 0.015 },
  { ids: [5], category: 'bottoms', type: 'Skirt', noun: 'skirt', min: 0.012 },
  { ids: [9, 10], category: 'shoes', type: '', noun: 'shoes', min: 0.0025 },
  { ids: [16], category: 'bags', type: '', noun: 'bag', min: 0.005 },
  { ids: [1], category: 'headwear', type: 'Hat', noun: 'hat', min: 0.004 },
  { ids: [17], category: 'accessories', type: 'Scarf', noun: 'scarf', min: 0.005 },
  { ids: [3], category: 'accessories', type: 'Sunglasses', noun: 'sunglasses', min: 0.0008 },
  { ids: [8], category: 'accessories', type: 'Belt', noun: 'belt', min: 0.001 },
];

let loading = null, line = Promise.resolve();
function engine() {
  return loading ||= (async () => {
    const ort = await import('./vendor/ort/ort.wasm.min.mjs');
    ort.env.wasm.wasmPaths = new URL('./vendor/ort/', import.meta.url).href;
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    // keep the model on the device after the first download, so later readings work offline
    let bytes = null;
    try {
      const cache = await caches.open('drape-models'), hit = await cache.match(MODEL);
      if (hit) bytes = await hit.arrayBuffer();
      else { const res = await fetch(MODEL); if (!res.ok) throw new Error('download'); await cache.put(MODEL, res.clone()); bytes = await res.arrayBuffer(); }
    } catch { bytes = await (await fetch(MODEL)).arrayBuffer(); }
    return { ort, session: await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }) };
  })().catch((e) => { loading = null; throw e; });
}

/** Reads one photo. Photos are read one after another: the phone has one processor to give. */
export function readWorn(src) { const next = line.then(() => parse(src), () => parse(src)); line = next.catch(() => {}); return next; }

/** Removes stray specks from a mask: only patches at least a tenth the size of the largest one are kept. */
function specks(mask) {
  const seen = new Int32Array(mask.length), sizes = [0], stack = []; let id = 0;
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue;
    let count = 0; id++; stack.push(s); seen[s] = id;
    while (stack.length) {
      const i = stack.pop(), x = i % SIZE; count++;
      for (const j of [i - SIZE, i + SIZE, x > 0 ? i - 1 : -1, x < SIZE - 1 ? i + 1 : -1]) if (j >= 0 && j < mask.length && mask[j] && !seen[j]) { seen[j] = id; stack.push(j); }
    }
    sizes.push(count);
  }
  const keep = Math.max(...sizes) * 0.1;
  for (let i = 0; i < mask.length; i++) if (mask[i] && sizes[seen[i]] < keep) mask[i] = 0;
}

async function parse(src) {
  const { ort, session } = await engine();
  const px = draw(src, { width: SIZE, height: SIZE }).getContext('2d').getImageData(0, 0, SIZE, SIZE).data, n = SIZE * SIZE;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = (px[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) });
  const logits = out[session.outputNames[0]], [, C, h, w] = logits.dims, L = logits.data;
  // the model answers on a coarser grid: enlarge its scores smoothly, then take the likeliest label for every pixel
  const label = new Uint8Array(n), share = new Float64Array(C);
  for (let y = 0; y < SIZE; y++) {
    const fy = Math.min(h - 1, Math.max(0, (y + 0.5) * h / SIZE - 0.5)), y0 = Math.floor(fy), y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < SIZE; x++) {
      const fx = Math.min(w - 1, Math.max(0, (x + 0.5) * w / SIZE - 0.5)), x0 = Math.floor(fx), x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
      let best = 0, top = -Infinity;
      for (let c = 0; c < C; c++) {
        const o = c * h * w, v = (L[o + y0 * w + x0] * (1 - tx) + L[o + y0 * w + x1] * tx) * (1 - ty) + (L[o + y1 * w + x0] * (1 - tx) + L[o + y1 * w + x1] * tx) * ty;
        if (v > top) { top = v; best = c; }
      }
      label[y * SIZE + x] = best; share[best]++;
    }
  }
  const person = BODY.reduce((s, c) => s + share[c], 0) / n, kx = src.width / SIZE, ky = src.height / SIZE, pieces = [];
  for (const def of PIECES) {
    const area = def.ids.reduce((s, c) => s + share[c], 0) / n;
    if (area < def.min) continue;
    const mask = new Uint8Array(n); let x0 = SIZE, y0 = SIZE, x1 = -1, y1 = -1; const bins = new Map();
    for (let i = 0; i < n; i++) if (def.ids.includes(label[i])) mask[i] = 1;
    specks(mask);
    for (let i = 0; i < n; i++) {
      if (!mask[i]) continue;
      const x = i % SIZE, y = (i - x) / SIZE;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      // the piece's colour is the commonest colour inside its own outline: nothing of the background or the body gets in
      const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], key = (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4), bin = bins.get(key) || { n: 0, sum: [0, 0, 0] };
      bin.n++; bin.sum[0] += r; bin.sum[1] += g; bin.sum[2] += b; bins.set(key, bin);
    }
    if (x1 < 0) continue;
    const top = [...bins.values()].sort((p, q) => q.n - p.n)[0];
    const hex = `#${top.sum.map((v) => Math.round(v / top.n).toString(16).padStart(2, '0')).join('')}`, color = nearestColor(hex);
    const pad = 0.012 * SIZE, bx = Math.max(0, x0 - pad), by = Math.max(0, y0 - pad);
    pieces.push({ category: def.category, type: def.type, name: `${COLOR[color].label} ${def.noun}`, colors: [color], hex, area, mask,
      box: { x: bx * kx, y: by * ky, w: (Math.min(SIZE, x1 + 1 + pad) - bx) * kx, h: (Math.min(SIZE, y1 + 1 + pad) - by) * ky } });
  }
  // a photo counts as "someone wearing an outfit" when skin or hair shows beside a garment, or two main garments are found
  const main = pieces.filter((p) => ['tops', 'bottoms', 'onepiece'].includes(p.category)).length;
  return { worn: pieces.length > 0 && (person > 0.004 || main >= 2), pieces };
}
