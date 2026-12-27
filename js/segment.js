// Taking a worn outfit apart on the phone, with no key and no upload. One model finds the pieces on a person (a
// finder trained on 48,000 fashion photos: top, jacket, trousers, dress, shoes, bag, hat, glasses and so on), another
// marks which pixels are clothes, skin or hair. Together they say which pieces the photo shows, where they are, their
// outline without the body, and their colour. What each piece is exactly, js/classify.js works out from its picture.
// Both models only understand clothes on a person: a photo of a single piece never comes here.
import { draw } from './image.js';
import { COLOR, nearestColor } from './taxonomy.js';
import { run } from './models.js';

export const SIZE = 512; // outlines are SIZE x SIZE maps of the whole photo
const EDGE = 512, MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225]; // the finder looks at the photo this large
// what the finder can name, in its own order. The rest of its list are parts of garments (collar, sleeve, pocket).
const FINDS = ['shirt', 'top', 'sweater', 'cardigan', 'jacket', 'vest', 'pants', 'shorts', 'skirt', 'coat', 'dress', 'jumpsuit', 'cape', 'glasses', 'hat', 'headband', 'tie', 'glove', 'watch', 'belt', 'leg warmer', 'tights', 'sock', 'shoe', 'bag', 'scarf'];
// kind: the place on the body, one piece each (two on top: a layer and what is under it). within: what js/classify.js may call it.
const AS = {
  shirt: { kind: 'upper', category: 'tops', type: 'Shirt', noun: 'shirt' }, top: { kind: 'upper', category: 'tops', type: '', noun: 'top' },
  sweater: { kind: 'upper', category: 'tops', type: 'Sweater', noun: 'sweater' }, cardigan: { kind: 'upper', layer: true, category: 'tops', type: 'Cardigan', noun: 'cardigan' },
  jacket: { kind: 'upper', layer: true, category: 'outerwear', type: 'Jacket', noun: 'jacket' }, coat: { kind: 'upper', layer: true, category: 'outerwear', type: 'Coat', noun: 'coat' },
  cape: { kind: 'upper', layer: true, category: 'outerwear', type: 'Coat', noun: 'cape' }, vest: { kind: 'upper', layer: true, category: 'outerwear', type: 'Gilet', noun: 'gilet' },
  pants: { kind: 'lower', category: 'bottoms', type: 'Trousers', noun: 'trousers' }, shorts: { kind: 'lower', category: 'bottoms', type: 'Shorts', noun: 'shorts' }, skirt: { kind: 'lower', category: 'bottoms', type: 'Skirt', noun: 'skirt' },
  dress: { kind: 'whole', category: 'onepiece', type: 'Dress', noun: 'dress' }, jumpsuit: { kind: 'whole', category: 'onepiece', type: 'Jumpsuit', noun: 'jumpsuit' },
  shoe: { kind: 'shoes', category: 'shoes', type: '', noun: 'shoes', within: ['shoes'], min: 0.6, pair: true }, bag: { kind: 'bag', category: 'bags', type: '', noun: 'bag', within: ['bags'], min: 0.6 },
  hat: { kind: 'head', category: 'headwear', type: 'Hat', noun: 'hat', within: ['headwear'], min: 0.6 }, headband: { kind: 'head', category: 'headwear', type: 'Headscarf', noun: 'headscarf', within: ['headwear'], min: 0.8 },
  scarf: { kind: 'scarf', category: 'accessories', type: 'Scarf', noun: 'scarf', min: 0.6 }, belt: { kind: 'belt', category: 'accessories', type: 'Belt', noun: 'belt', min: 0.65 }, tie: { kind: 'tie', category: 'accessories', type: 'Tie', noun: 'tie', min: 0.65 },
  glasses: { kind: 'glasses', category: 'accessories', type: 'Sunglasses', noun: 'sunglasses', min: 0.75 }, watch: { kind: 'watch', category: 'jewellery', type: 'Watch', noun: 'watch', min: 0.75 },
  glove: { kind: 'gloves', category: 'accessories', type: 'Gloves', noun: 'gloves', min: 0.7, pair: true }, tights: { kind: 'tights', category: 'accessories', type: 'Tights', noun: 'tights', min: 0.8 },
};
const GARMENT = ['upper', 'whole', 'lower'];

const inside = (a, b) => { // the share of a that lies in b
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / (a.w * a.h) : 0;
};
const around = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { ...a, x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y, p: Math.max(a.p, b.p) }; };

/** The finder's answers as boxes in shares of the photo: [{ what, p, x, y, w, h }], likeliest first. */
async function find(src) {
  const k = EDGE / Math.max(src.width, src.height), w = Math.max(64, Math.round(src.width * k / 16) * 16), h = Math.max(64, Math.round(src.height * k / 16) * 16);
  const px = draw(src, { width: w, height: h }).getContext('2d').getImageData(0, 0, w, h).data, n = w * h, input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = (px[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  const { logits, pred_boxes: boxes } = await run('finder', input, [1, 3, h, w]), [, Q, C] = logits.dims, out = [];
  for (let q = 0; q < Q; q++) {
    const row = logits.data.subarray(q * C, q * C + C); let top = -Infinity, best = 0, sum = 0;
    for (let c = 0; c < C; c++) if (row[c] > top) { top = row[c]; best = c; } // the last answer means "nothing here"
    for (let c = 0; c < C; c++) sum += Math.exp(row[c] - top);
    if (best >= FINDS.length || !AS[FINDS[best]]) continue;
    const [cx, cy, bw, bh] = boxes.data.subarray(q * 4, q * 4 + 4), x = Math.max(0, cx - bw / 2), y = Math.max(0, cy - bh / 2);
    out.push({ what: FINDS[best], p: 1 / sum, x, y, w: Math.min(1, cx + bw / 2) - x, h: Math.min(1, cy + bh / 2) - y });
  }
  return out.filter((b) => b.w > 0 && b.h > 0).sort((a, b) => b.p - a.p);
}

/** From all the boxes, the outfit of one person: the one the photo is mostly of. Exported for tests. */
export function outfitOf(boxes) {
  const all = boxes.map((b) => ({ ...b, ...AS[b.what] })).filter((b) => b.p >= (b.min || 0.45));
  const main = all.filter((b) => GARMENT.includes(b.kind)).sort((a, b) => score(b) - score(a))[0];
  function score(b) { return b.p * Math.sqrt(b.w * b.h) * (1 - Math.abs(b.x + b.w / 2 - 0.5)); }
  if (!main) return [];
  const mine = all.filter((b) => { const c = b.x + b.w / 2, reach = Math.max(main.w * 0.6, 0.08); return c > main.x - reach && c < main.x + main.w + reach; });
  const of = (kind) => mine.filter((b) => b.kind === kind), out = [];
  let [whole] = of('whole'); const [lower] = of('lower'), uppers = of('upper');
  // a dress, or a top with a skirt? Take whichever the finder is surer of
  if (whole && lower && uppers.length && (uppers[0].p + lower.p) / 2 > whole.p) whole = null;
  if (whole) out.push(whole); else if (lower) out.push(lower);
  const layer = uppers.find((b) => b.layer), under = uppers.find((b) => !b.layer);
  if (whole) { if (layer && layer.p >= 0.5) out.push(layer); }
  else if (layer && under && layer.p >= 0.5 && under.p >= 0.5 && under.w < layer.w * 0.9) out.push(layer, { ...under, inner: true }); // the top shows between the sides of the jacket
  else if (uppers.length) out.push(uppers[0]);
  for (const kind of ['shoes', 'bag', 'head', 'scarf', 'belt', 'tie', 'glasses', 'watch', 'gloves', 'tights']) {
    const list = of(kind); if (!list.length) continue;
    const other = list[0].pair && list.slice(1).find((b) => inside(b, list[0]) < 0.6 && inside(list[0], b) < 0.6);
    out.push(other ? around(list[0], other) : list[0]);
  }
  return out;
}

/** Which pixels are worn things (a SIZE x SIZE map), and the share of the photo that is skin or hair. */
async function outline(src) {
  const N = 256, px = draw(src, { width: N, height: N }).getContext('2d').getImageData(0, 0, N, N).data, input = new Float32Array(N * N * 3);
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) input[i * 3 + c] = px[i * 4 + c] / 255;
  const { data } = Object.values(await run('outline', input, [1, N, N, 3]))[0], worn = new Float32Array(N * N); let body = 0;
  for (let i = 0; i < N * N; i++) { // background, hair, skin, face, clothes, other things worn
    const v = data.subarray(i * 6, i * 6 + 6), top = Math.max(...v); let sum = 0; for (const x of v) sum += Math.exp(x - top);
    worn[i] = (Math.exp(v[4] - top) + Math.exp(v[5] - top)) / sum; if (v[1] === top || v[2] === top || v[3] === top) body++;
  }
  // the model answers on a coarser grid: enlarge it smoothly, so edges are not made of steps
  const map = new Uint8Array(SIZE * SIZE), at = (v) => Math.min(N - 1, Math.max(0, v));
  for (let y = 0; y < SIZE; y++) {
    const fy = at((y + 0.5) * N / SIZE - 0.5), y0 = Math.floor(fy), y1 = at(y0 + 1), ty = fy - y0;
    for (let x = 0; x < SIZE; x++) {
      const fx = at((x + 0.5) * N / SIZE - 0.5), x0 = Math.floor(fx), x1 = at(x0 + 1), tx = fx - x0;
      if ((worn[y0 * N + x0] * (1 - tx) + worn[y0 * N + x1] * tx) * (1 - ty) + (worn[y1 * N + x0] * (1 - tx) + worn[y1 * N + x1] * tx) * ty > 0.5) map[y * SIZE + x] = 1;
    }
  }
  return { map, person: body / (N * N) };
}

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
  const keep = Math.max(...sizes) * 0.1; let left = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]) { if (sizes[seen[i]] < keep) mask[i] = 0; else left++; }
  return left;
}
/** The commonest colour among some pixels, as [r, g, b]. */
function common(px, picks) {
  const bins = new Map();
  for (const i of picks) {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], key = (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4), bin = bins.get(key) || { n: 0, sum: [0, 0, 0] };
    bin.n++; bin.sum[0] += r; bin.sum[1] += g; bin.sum[2] += b; bins.set(key, bin);
  }
  let top = null; for (const bin of bins.values()) if (!top || bin.n > top.n) top = bin;
  return top && top.sum.map((v) => v / top.n);
}

/**
 * Gives every garment its own pixels. Where two boxes overlap (a shirt hanging over trousers, a jacket around a top)
 * a pixel goes to the garment whose colour it has, judged by the parts where each is alone.
 */
function share(garments, map, px) {
  const cells = garments.map((g) => ({ x0: Math.floor(g.x * SIZE), x1: Math.ceil((g.x + g.w) * SIZE), y0: Math.floor(g.y * SIZE), y1: Math.ceil((g.y + g.h) * SIZE) }));
  const has = (c, x, y) => x >= c.x0 && x < c.x1 && y >= c.y0 && y < c.y1, alone = garments.map(() => []), both = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = y * SIZE + x; if (!map[i]) continue;
    const who = []; for (let g = 0; g < cells.length; g++) if (has(cells[g], x, y)) who.push(g);
    if (who.length === 1) alone[who[0]].push(i); else if (who.length > 1) both.push([i, who]);
  }
  const tone = garments.map((g, n) => {
    if (alone[n].length > 0.05 * (cells[n].x1 - cells[n].x0) * (cells[n].y1 - cells[n].y0)) return common(px, alone[n]);
    const c = cells[n], mx = (c.x1 - c.x0) * 0.35, my = (c.y1 - c.y0) * 0.2, core = both.filter(([i]) => { const x = i % SIZE, y = (i - x) / SIZE; return x > c.x0 + mx && x < c.x1 - mx && y > c.y0 + my && y < c.y1 - my; }).map(([i]) => i);
    return common(px, core); // never alone (a top inside a jacket): its middle speaks for it
  });
  const masks = garments.map((g, n) => { const m = new Uint8Array(SIZE * SIZE); for (const i of alone[n]) m[i] = 1; return m; });
  for (const [i, who] of both) {
    let best = who[0], bd = Infinity;
    for (const g of who) { if (!tone[g]) continue; const d = Math.hypot(px[i * 4] - tone[g][0], px[i * 4 + 1] - tone[g][1], px[i * 4 + 2] - tone[g][2]); if (d < bd) { bd = d; best = g; } }
    masks[best][i] = 1;
  }
  return masks;
}

/**
 * Clothes in the outline that no found piece accounts for: the finder now and then misses an unusual coat or a top seen
 * from the back. The largest such patch becomes a piece too, when it is a real share of what is worn.
 */
function missed(found, map) {
  const left = new Uint8Array(map), M = 0.01; let all = 0;
  for (let i = 0; i < map.length; i++) {
    if (!map[i]) continue;
    all++; const x = (i % SIZE) / SIZE, y = Math.floor(i / SIZE) / SIZE;
    if (found.some((b) => x > b.x - M && x < b.x + b.w + M && y > b.y - M && y < b.y + b.h + M)) left[i] = 0;
  }
  // the largest patch only
  const seen = new Uint8Array(left.length), stack = []; let best = null;
  for (let s = 0; s < left.length; s++) {
    if (!left[s] || seen[s]) continue;
    const c = { n: 0, x0: SIZE, y0: SIZE, x1: 0, y1: 0 }; stack.push(s); seen[s] = 1;
    while (stack.length) {
      const i = stack.pop(), x = i % SIZE, y = (i - x) / SIZE; c.n++; c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x + 1); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y + 1);
      for (const j of [i - SIZE, i + SIZE, x > 0 ? i - 1 : -1, x < SIZE - 1 ? i + 1 : -1]) if (j >= 0 && j < left.length && left[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
    }
    if (!best || c.n > best.n) best = c;
  }
  if (!best || best.n < 0.3 * all || best.n < 0.03 * SIZE * SIZE) return null;
  const main = found.find((b) => GARMENT.includes(b.kind)), lower = main && (best.y0 + best.y1) / 2 / SIZE > main.y + main.h / 2;
  if (main && lower && found.some((b) => b.kind === 'lower' || b.kind === 'whole')) return null; // below the trousers there is only floor
  return { ...(lower ? AS.pants : AS.top), type: '', p: 0.4, x: best.x0 / SIZE, y: best.y0 / SIZE, w: (best.x1 - best.x0) / SIZE, h: (best.y1 - best.y0) / SIZE, unsure: true };
}

/** Reads one photo of somebody wearing clothes. */
export async function readWorn(src) {
  const { map, person } = await outline(src), found = outfitOf(await find(src)), more = missed(found, map);
  if (more) found.push(more);
  const px = draw(src, { width: SIZE, height: SIZE }).getContext('2d').getImageData(0, 0, SIZE, SIZE).data;
  const garments = found.filter((b) => GARMENT.includes(b.kind)), masks = share(garments, map, px), pieces = [];
  for (const b of found) {
    const mask = masks[garments.indexOf(b)] || null, kept = mask ? specks(mask) : 0, area = b.w * b.h, pad = 0.012;
    let box = { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h };
    // the outline only counts when it covers a fair part of where the piece was found; else the plain crop is used
    const good = mask && kept > 0.2 * area * SIZE * SIZE;
    if (good) { const e = { x0: SIZE, y0: SIZE, x1: 0, y1: 0 }; for (let i = 0; i < mask.length; i++) if (mask[i]) { const x = i % SIZE, y = (i - x) / SIZE; e.x0 = Math.min(e.x0, x); e.x1 = Math.max(e.x1, x + 1); e.y0 = Math.min(e.y0, y); e.y1 = Math.max(e.y1, y + 1); } box = Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v / SIZE])); }
    const x = Math.max(0, box.x0 - pad), y = Math.max(0, box.y0 - pad), w = Math.min(1, box.x1 + pad) - x, h = Math.min(1, box.y1 + pad) - y;
    // small things are measured in the middle of their box, garments inside their own outline
    const picks = []; if (good) { for (let i = 0; i < mask.length; i++) if (mask[i]) picks.push(i); } else for (let r = Math.floor((b.y + b.h * 0.25) * SIZE); r < (b.y + b.h * 0.75) * SIZE; r++) for (let c = Math.floor((b.x + b.w * 0.25) * SIZE); c < (b.x + b.w * 0.75) * SIZE; c++) picks.push(r * SIZE + c);
    const rgb = common(px, picks) || [128, 128, 128], hex = `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`, color = nearestColor(hex);
    const within = b.within || (b.unsure && b.noun === 'top' ? ['tops', 'outerwear', 'onepiece'] : b.kind === 'upper' ? (b.inner ? ['tops'] : ['tops', 'outerwear']) : b.kind === 'whole' ? ['onepiece', 'outerwear'] : b.kind === 'lower' ? ['bottoms'] : null);
    pieces.push({ category: b.category, type: b.type, noun: b.noun, name: `${COLOR[color].label} ${b.noun}`, colors: [color], hex, fills: good ? kept / (w * h * SIZE * SIZE) : 0, area, p: b.p, mask: good ? mask : null, within,
      box: { x: x * src.width, y: y * src.height, w: w * src.width, h: h * src.height } });
  }
  return { worn: pieces.length > 0 && (person > 0.004 || garments.length >= 2), person, pieces };
}
