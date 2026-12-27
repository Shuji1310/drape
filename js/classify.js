// Naming a piece on the phone, with no key and no upload. A picture model trained on fashion photos (Marqo
// FashionSigLIP) turns the picture of one piece into a list of numbers; the same was done ahead of time for a
// description of every type, fabric and pattern Drape knows (models/labels.json, made by tools/labels.mjs). The
// description that lies closest to the picture is the answer. What a picture cannot show (seasons, occasions, how
// warm or dressy a piece is) follows from its type and fabric.
//
// The model (61 MB) is fetched from Hugging Face the first time and kept on the device. It runs in a worker, so the
// screen stays responsive, and is let go again after a minute without work.
import { draw } from './image.js';
import { COLOR, nearestColor } from './taxonomy.js';

export const MODEL = 'https://huggingface.co/Marqo/marqo-fashionSigLIP/resolve/c56244cc94f92419e8369fa71efdaf403b124ce8/onnx/vision_model_q4.onnx';
export const EDGE = 224; // the model looks at pictures of this size

const ALL = ['Spring', 'Summer', 'Autumn', 'Winter'], COOL = ['Autumn', 'Winter'], MILD = ['Spring', 'Autumn', 'Winter'], WARM = ['Spring', 'Summer'], DRY = ['Spring', 'Summer', 'Autumn'];
// type: [fabrics it is made of, the usual one first; formality 1-5; warmth 1-5; seasons; occasions]
const ABOUT = {
  'T-shirt': [['Cotton', 'Linen', 'Viscose', 'Polyester'], 2, 1, ALL, ['Casual', 'Lounge', 'Travel']],
  Shirt: [['Cotton', 'Linen', 'Denim', 'Silk', 'Satin', 'Viscose', 'Polyester', 'Corduroy'], 3, 2, ALL, ['Work', 'Smart', 'Casual']],
  Blouse: [['Viscose', 'Silk', 'Chiffon', 'Cotton', 'Satin', 'Lace', 'Polyester', 'Linen'], 3, 1, DRY, ['Work', 'Smart', 'Party']],
  Polo: [['Cotton', 'Polyester', 'Knit'], 2, 2, DRY, ['Casual', 'Smart']],
  'Tank top': [['Cotton', 'Viscose', 'Silk', 'Satin', 'Lace', 'Polyester', 'Knit', 'Linen'], 2, 1, WARM, ['Casual', 'Travel']],
  Sweater: [['Knit', 'Wool', 'Cashmere', 'Cotton'], 3, 4, COOL, ['Casual', 'Smart', 'Work']],
  Cardigan: [['Knit', 'Wool', 'Cashmere', 'Cotton'], 3, 3, MILD, ['Casual', 'Smart', 'Work']],
  Hoodie: [['Cotton', 'Fleece', 'Polyester'], 1, 3, MILD, ['Casual', 'Lounge', 'Sport']],
  Sweatshirt: [['Cotton', 'Fleece', 'Polyester'], 2, 3, MILD, ['Casual', 'Lounge']],
  Turtleneck: [['Knit', 'Wool', 'Cashmere', 'Cotton', 'Viscose'], 3, 4, COOL, ['Smart', 'Work', 'Casual']],
  Bodysuit: [['Cotton', 'Lace', 'Viscose', 'Polyester', 'Satin'], 2, 1, ALL, ['Casual', 'Party']],
  Jeans: [['Denim'], 2, 3, ALL, ['Casual', 'Travel']],
  Trousers: [['Wool', 'Cotton', 'Polyester', 'Linen', 'Viscose', 'Leather', 'Velvet', 'Corduroy', 'Satin'], 3, 3, ALL, ['Work', 'Smart']],
  Chinos: [['Cotton', 'Linen', 'Corduroy'], 3, 2, ALL, ['Casual', 'Smart', 'Work']],
  Shorts: [['Cotton', 'Denim', 'Linen', 'Polyester', 'Nylon'], 1, 1, ['Summer'], ['Casual', 'Travel']],
  Skirt: [['Cotton', 'Denim', 'Wool', 'Satin', 'Silk', 'Leather', 'Chiffon', 'Lace', 'Velvet', 'Suede', 'Corduroy', 'Polyester', 'Viscose', 'Knit'], 3, 2, DRY, ['Casual', 'Smart', 'Party']],
  Leggings: [['Polyester', 'Nylon', 'Cotton', 'Leather'], 1, 2, ALL, ['Sport', 'Lounge']],
  Joggers: [['Cotton', 'Fleece', 'Polyester', 'Nylon'], 1, 3, ALL, ['Lounge', 'Sport', 'Casual']],
  Dress: [['Cotton', 'Viscose', 'Polyester', 'Silk', 'Satin', 'Chiffon', 'Lace', 'Linen', 'Velvet', 'Knit', 'Denim', 'Leather', 'Wool'], 3, 1, WARM, ['Smart', 'Party', 'Casual']],
  Jumpsuit: [['Viscose', 'Cotton', 'Denim', 'Polyester', 'Linen', 'Satin', 'Silk'], 3, 2, DRY, ['Smart', 'Party', 'Casual']],
  Romper: [['Cotton', 'Denim', 'Viscose', 'Linen', 'Polyester', 'Lace'], 2, 1, WARM, ['Casual', 'Travel']],
  Suit: [['Wool', 'Cotton', 'Linen', 'Polyester', 'Velvet'], 5, 3, ALL, ['Work', 'Formal', 'Smart']],
  'Co-ord set': [['Cotton', 'Linen', 'Viscose', 'Polyester', 'Knit', 'Satin'], 3, 2, DRY, ['Smart', 'Casual']],
  Blazer: [['Wool', 'Cotton', 'Linen', 'Velvet', 'Polyester', 'Corduroy'], 4, 3, MILD, ['Work', 'Smart', 'Formal']],
  Jacket: [['Cotton', 'Polyester', 'Nylon', 'Wool', 'Suede', 'Corduroy', 'Fleece', 'Canvas', 'Velvet'], 2, 3, MILD, ['Casual', 'Travel']],
  Coat: [['Wool', 'Cashmere', 'Polyester', 'Cotton'], 4, 5, COOL, ['Work', 'Smart', 'Casual']],
  'Trench coat': [['Cotton', 'Polyester', 'Leather'], 4, 3, ['Spring', 'Autumn'], ['Work', 'Smart', 'Travel']],
  Puffer: [['Nylon', 'Polyester'], 2, 5, ['Winter'], ['Casual', 'Travel', 'Sport']],
  Gilet: [['Nylon', 'Polyester', 'Wool', 'Knit', 'Fleece', 'Denim', 'Leather'], 2, 3, MILD, ['Casual', 'Travel']],
  Raincoat: [['Nylon', 'Polyester'], 2, 3, MILD, ['Casual', 'Travel']],
  'Denim jacket': [['Denim'], 2, 3, ['Spring', 'Autumn'], ['Casual', 'Travel']],
  'Leather jacket': [['Leather', 'Suede'], 3, 3, MILD, ['Casual', 'Party', 'Smart']],
  Trainers: [['Leather', 'Canvas', 'Suede', 'Polyester', 'Knit'], 2, 2, ALL, ['Casual', 'Travel', 'Sport']],
  Boots: [['Leather', 'Suede'], 3, 3, COOL, ['Smart', 'Casual', 'Work']],
  Loafers: [['Leather', 'Suede', 'Velvet'], 4, 2, DRY, ['Smart', 'Work', 'Formal']],
  Heels: [['Leather', 'Suede', 'Satin', 'Velvet'], 4, 1, ALL, ['Party', 'Formal', 'Smart']],
  Flats: [['Leather', 'Suede', 'Canvas', 'Velvet', 'Satin'], 3, 1, DRY, ['Casual', 'Work', 'Smart']],
  Sandals: [['Leather', 'Suede', 'Canvas', 'Other'], 2, 1, ['Summer'], ['Casual', 'Travel']],
  'Dress shoes': [['Leather', 'Suede'], 5, 2, ALL, ['Formal', 'Work', 'Smart']],
  Slippers: [['Fleece', 'Wool', 'Suede', 'Cotton'], 1, 3, ALL, ['Lounge']],
  Handbag: [['Leather', 'Canvas', 'Suede', 'Nylon', 'Satin'], 3, 3, ALL, ['Smart', 'Work', 'Casual']],
  Tote: [['Canvas', 'Leather', 'Cotton', 'Nylon', 'Suede'], 2, 3, ALL, ['Casual', 'Work', 'Travel']],
  Backpack: [['Nylon', 'Canvas', 'Leather', 'Polyester'], 2, 3, ALL, ['Casual', 'Travel', 'Work']],
  Crossbody: [['Leather', 'Canvas', 'Nylon', 'Suede'], 3, 3, ALL, ['Casual', 'Travel']],
  Clutch: [['Leather', 'Satin', 'Suede', 'Velvet'], 4, 3, ALL, ['Party', 'Formal', 'Smart']],
  Briefcase: [['Leather', 'Canvas', 'Nylon'], 4, 3, ALL, ['Work', 'Smart']],
  Cap: [['Cotton', 'Denim', 'Wool', 'Linen', 'Polyester', 'Corduroy'], 1, 1, WARM, ['Casual', 'Sport', 'Travel']],
  Beanie: [['Knit', 'Wool', 'Cashmere'], 1, 5, COOL, ['Casual', 'Sport']],
  Hat: [['Other', 'Wool', 'Cotton', 'Linen', 'Leather'], 3, 2, ALL, ['Casual', 'Smart', 'Travel']],
  Headscarf: [['Cotton', 'Silk', 'Satin', 'Viscose', 'Chiffon'], 2, 2, ALL, ['Casual', 'Travel']],
  Necklace: [['Metal'], 3, 3, ALL, ['Party', 'Smart', 'Casual']], Earrings: [['Metal'], 3, 3, ALL, ['Party', 'Smart', 'Casual']],
  Bracelet: [['Metal', 'Leather'], 3, 3, ALL, ['Party', 'Smart', 'Casual']], Ring: [['Metal'], 3, 3, ALL, ['Party', 'Smart', 'Casual']],
  Watch: [['Metal', 'Leather'], 3, 3, ALL, ['Casual', 'Work', 'Smart']], Brooch: [['Metal'], 4, 3, ALL, ['Party', 'Formal']],
  Scarf: [['Wool', 'Cashmere', 'Silk', 'Knit', 'Cotton', 'Viscose', 'Satin', 'Chiffon'], 3, 4, COOL, ['Casual', 'Smart', 'Work']],
  Belt: [['Leather', 'Suede', 'Canvas'], 3, 3, ALL, ['Casual', 'Smart', 'Work']],
  Tie: [['Silk', 'Wool', 'Knit', 'Polyester', 'Satin'], 5, 3, ALL, ['Work', 'Formal']],
  Sunglasses: [['Other'], 2, 3, WARM, ['Casual', 'Travel']],
  Gloves: [['Leather', 'Wool', 'Knit', 'Suede', 'Fleece'], 3, 5, ['Winter'], ['Casual', 'Smart']],
  Socks: [['Cotton', 'Wool', 'Knit'], 2, 3, ALL, ['Casual']],
  Tights: [['Nylon', 'Wool', 'Cotton'], 3, 3, COOL, ['Smart', 'Work', 'Party']],
};
const GARMENT = ['tops', 'bottoms', 'onepiece', 'outerwear', 'accessories', 'headwear'];

/** What follows from a type and a fabric without looking: seasons, occasions, formality and warmth. */
export function about(category, type, fabric) {
  const [, formality, warmth, seasons, occasions] = ABOUT[type] || [null, 2, 3, ALL, ['Casual']];
  const out = { formality, warmth, seasons: [...seasons], occasions: [...occasions] };
  if (!GARMENT.includes(category)) return out;
  if (fabric === 'Linen') { out.warmth = Math.max(1, warmth - 1); out.seasons = [...WARM]; }
  else if (['Wool', 'Cashmere', 'Fleece', 'Corduroy', 'Velvet'].includes(fabric) && category !== 'headwear' && !['Suit', 'Blazer', 'Trousers', 'Tie'].includes(type)) { out.warmth = Math.max(4, warmth); out.seasons = [...COOL]; }
  if (['Silk', 'Satin', 'Velvet', 'Lace', 'Chiffon'].includes(fabric) && ['tops', 'bottoms', 'onepiece'].includes(category)) { out.formality = Math.max(4, formality); out.occasions = ['Party', 'Smart', 'Formal']; }
  return out;
}

/** The label file holds one byte per number; this turns each entry back into a vector of length 1. */
export function unpackLabels(file) {
  const vector = (b64) => { const v = Float32Array.from(Int8Array.from(atob(b64), (c) => c.charCodeAt(0))), n = Math.hypot(...v); return v.map((x) => x / n); };
  return Object.fromEntries(['types', 'fabrics', 'patterns', 'other', 'scene', 'colours'].map((k) => [k, Object.fromEntries(Object.entries(file[k]).map(([name, b]) => [name, vector(b)]))]));
}

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
/** Turns closeness into chances that add up to 1. `lean` nudges an answer up or down before the picture is counted. */
function chances(vec, set, sharp, lean = () => 0) {
  const list = Object.entries(set).map(([key, v]) => [key, sharp * dot(vec, v) + lean(key)]), top = Math.max(...list.map((x) => x[1]));
  let sum = 0; for (const x of list) sum += x[1] = Math.exp(x[1] - top);
  return list.map(([key, p]) => ({ key, p: p / sum })).sort((a, b) => b.p - a.p);
}

export const TUNE = { type: 100, fabric: 90, usual: 0.7, odd: -1.5, pattern: 80, solid: 1 };
/**
 * Reads the numbers of one picture. `within` limits the answer to some categories, when the outline of the piece on
 * a worn photo already says whether it is a top, a shoe or a bag.
 */
export function decide(vec, labels, { within = null } = {}) {
  const types = within ? Object.fromEntries(Object.entries(labels.types).filter(([k]) => within.includes(k.split('/')[0]))) : labels.types;
  const ranked = chances(vec, types, TUNE.type), byCat = {};
  for (const r of ranked) { const c = r.key.split('/')[0]; byCat[c] = (byCat[c] || 0) + r.p; }
  const [category, share] = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  const best = ranked.find((r) => r.key.startsWith(`${category}/`)), type = best.key.slice(category.length + 1);
  const made = ABOUT[type]?.[0] || [];
  const fabric = made.length === 1 ? made[0] : chances(vec, labels.fabrics, TUNE.fabric, (f) => (f === made[0] ? TUNE.usual : made.includes(f) ? 0 : f === 'Metal' ? -99 : TUNE.odd))[0].key;
  // most clothes are plain; stitching and panels on shoes and bags are easily taken for a pattern; and jewellery,
  // belts and glasses have none to speak of
  const plain = ['shoes', 'bags', 'headwear'].includes(category) ? 4 : TUNE.solid;
  const pattern = ['jewellery', 'accessories'].includes(category) && !['Scarf', 'Tie', 'Socks'].includes(type) ? 'Solid' : chances(vec, labels.patterns, TUNE.pattern, (p) => (p === 'Solid' ? plain : 0))[0].key;
  // how much the picture looks like no piece of clothing at all
  const no = labels.other ? chances(vec, { ...labels.types, ...labels.other }, TUNE.type).filter((r) => r.key in labels.other).reduce((s, r) => s + r.p, 0) : 0;
  const scene = labels.scene ? Object.fromEntries(chances(vec, labels.scene, TUNE.type).map((r) => [r.key, r.p])) : null;
  return { category, type, fabric, pattern, scene, sure: best.p, sureCategory: share, no, ranked: ranked.slice(0, 3).map((r) => ({ type: r.key.split('/')[1], p: r.p })) };
}

/**
 * The main colour of a piece, and the shade to show for it. The model names the colour, because it sees which colour
 * belongs to the piece and not to the wall behind it (measured from the pixels alone, 12 of the 28 sample pieces come
 * out right; asked of the model, 24). The shade is the commonest one in the picture that goes by that name. `px`
 * holds the RGBA pixels of a square picture.
 */
export function colourOf(vec, labels, px) {
  const color = chances(vec, labels.colours, TUNE.type)[0].key, bins = new Map(), edge = Math.sqrt(px.length / 4);
  for (let y = 1; y < edge; y += 3) for (let x = 1; x < edge; x += 3) {
    const o = (y * edge + x) * 4, key = (px[o] >> 4) << 8 | (px[o + 1] >> 4) << 4 | (px[o + 2] >> 4), n = Math.abs(x / edge - 0.5) < 0.3 && Math.abs(y / edge - 0.5) < 0.3 ? 4 : 1;
    const bin = bins.get(key) || { n: 0, sum: [0, 0, 0] };
    bin.n += n; for (let c = 0; c < 3; c++) bin.sum[c] += px[o + c] * n; bins.set(key, bin);
  }
  for (const bin of [...bins.values()].sort((p, q) => q.n - p.n)) {
    const hex = `#${bin.sum.map((v) => Math.round(v / bin.n).toString(16).padStart(2, '0')).join('')}`;
    if (nearestColor(hex) === color) return { color, hex };
  }
  return { color, hex: COLOR[color].hex };
}

/** How the owner would refer to it: "Navy wool blazer", "White striped shirt". */
export function nameIt({ colors, type, fabric, pattern }) {
  const said = type.toLowerCase(), words = [COLOR[colors?.[0]]?.label];
  if (!['Solid', 'Textured'].includes(pattern)) words.push(pattern.toLowerCase());
  else if (!['Other', 'Metal'].includes(fabric) && !said.includes(fabric.toLowerCase()) && !['Jeans', 'Sunglasses'].includes(type)) words.push(fabric.toLowerCase());
  return [...words, /^T-shirt$/.test(type) ? 'T-shirt' : said].filter(Boolean).join(' ');
}

// ---------- running the model
let worker = null, idle = null, labels = null, turn = 0;
const asked = new Map(), watchers = new Set();
/** Calls back with { got, total } in bytes while the model is being downloaded. Returns a function that stops it. */
export const onDownload = (fn) => { watchers.add(fn); return () => watchers.delete(fn); };

function stop(reason) { worker?.terminate(); worker = null; for (const a of asked.values()) a.reject(new Error(reason)); asked.clear(); }
function engine() {
  clearTimeout(idle);
  if (worker) return worker;
  worker = new Worker(new URL('./classify-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.total != null) { for (const fn of watchers) fn(data); return; }
    const a = asked.get(data.id); if (!a) return;
    asked.delete(data.id); data.error ? a.reject(new Error(data.error)) : a.resolve(data.vec);
    // the model takes a few hundred MB of memory while loaded: let it go when the work is done
    if (!asked.size) idle = setTimeout(() => stop('idle'), 60000);
  };
  worker.onerror = () => stop('worker');
  return worker;
}
function vectorOf(pixels) {
  const px = pixels.buffer, id = ++turn;
  return new Promise((resolve, reject) => { asked.set(id, { resolve, reject }); engine().postMessage({ id, model: MODEL, px }, [px]); });
}
/** The piece on a white square, in its own proportions: the way shops photograph clothes, which the model knows best. */
function square(src, box) {
  const b = box || { x: 0, y: 0, w: src.width, h: src.height }, k = EDGE / Math.max(b.w, b.h), small = draw(src, { box: b, width: Math.max(1, Math.round(b.w * k)), height: Math.max(1, Math.round(b.h * k)) });
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = EDGE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, EDGE, EDGE); ctx.drawImage(small, Math.round((EDGE - small.width) / 2), Math.round((EDGE - small.height) / 2));
  return canvas;
}
/** Names the piece in `src` (or in the part of it given by box). Throws when the model cannot be had: offline on first use. */
export async function classify(src, { box = null, within = null } = {}) {
  labels ||= unpackLabels(await (await fetch(new URL('../models/labels.json', import.meta.url))).json());
  const picture = square(src, box), px = picture.getContext('2d').getImageData(0, 0, EDGE, EDGE).data, vec = await vectorOf(px.slice());
  return { ...decide(vec, labels, { within }), ...colourOf(vec, labels, px) };
}
