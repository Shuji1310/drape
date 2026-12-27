// Photo handling: decode with the right rotation, resize, crop, make thumbnails, read a garment's colour.

export async function decode(blob) {
  try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
  catch {
    const url = URL.createObjectURL(blob);
    try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
  }
}
const dims = (src) => [src.videoWidth || src.width || src.naturalWidth, src.videoHeight || src.height || src.naturalHeight];

/** Draws `src` (or the part of it given by box = {x, y, w, h}) onto a canvas no larger than maxEdge on its long side. */
export function draw(src, { maxEdge = Infinity, box = null, width = null, height = null } = {}) {
  const [sw, sh] = dims(src), b = box || { x: 0, y: 0, w: sw, h: sh };
  const k = Math.min(1, maxEdge / Math.max(b.w, b.h));
  const canvas = document.createElement('canvas');
  canvas.width = width || Math.max(1, Math.round(b.w * k)); canvas.height = height || Math.max(1, Math.round(b.h * k));
  // shrink a lot, and some browsers skip pixels: a knit turns into spots. Halving step by step gives everyone the same picture
  if (b.w > canvas.width * 2 && b.h > canvas.height * 2) {
    const half = draw(src, { box: b, width: Math.max(canvas.width, Math.round(b.w / 2)), height: Math.max(canvas.height, Math.round(b.h / 2)) });
    return draw(half, { width: canvas.width, height: canvas.height });
  }
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); // a transparent PNG becomes white, not black, as JPEG
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, b.x, b.y, b.w, b.h, 0, 0, canvas.width, canvas.height);
  return canvas;
}
export const toBlob = (canvas, quality = 0.9) => new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
export const thumbURL = (src, box = null) => draw(src, { maxEdge: 360, box }).toDataURL('image/jpeg', 0.78);
export const toBase64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });

// Python's round(): exact halves go to the even neighbour, as the API's own resize does.
const pyRound = (v) => { const f = Math.floor(v), d = v - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : f % 2 === 0 ? f : f + 1; };
/** The size Claude would resize an image to. Sending the image at exactly this size makes its pixel coordinates ours. */
export function resizedSize(width, height, maxEdge = 2576, maxTokens = 4784) {
  const fits = (w, h) => Math.ceil(w / 28) * 28 <= maxEdge && Math.ceil(h / 28) * 28 <= maxEdge && Math.ceil(w / 28) * Math.ceil(h / 28) <= maxTokens;
  if (fits(width, height)) return [width, height];
  if (height > width) { const [h, w] = resizedSize(height, width, maxEdge, maxTokens); return [w, h]; }
  const aspect = width / height; let lo = 1, hi = width;
  while (lo + 1 < hi) { const mid = Math.floor((lo + hi) / 2); if (fits(mid, Math.max(pyRound(mid / aspect), 1))) lo = mid; else hi = mid; }
  return [lo, Math.max(pyRound(lo / aspect), 1)];
}

const hex = (r, g, b) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
/**
 * The garment's main colour: the commonest colour in the middle of the picture that is not the backdrop.
 * The backdrop is guessed from the border pixels. Used when no AI key is set, and as the swatch next to an AI answer.
 */
export function dominantColor(src, box = null) {
  const c = draw(src, { box, width: 48, height: 48 }), px = c.getContext('2d').getImageData(0, 0, 48, 48).data;
  const at = (x, y) => { const o = (y * 48 + x) * 4; return [px[o], px[o + 1], px[o + 2]]; };
  let bg = [0, 0, 0], n = 0;
  for (let i = 0; i < 48; i++) for (const p of [at(i, 0), at(i, 47), at(0, i), at(47, i)]) { bg = bg.map((v, k) => v + p[k]); n++; }
  bg = bg.map((v) => v / n);
  const bins = new Map();
  for (let y = 10; y < 38; y++) for (let x = 10; x < 38; x++) {
    const p = at(x, y), far = Math.hypot(p[0] - bg[0], p[1] - bg[1], p[2] - bg[2]) > 42;
    const key = (p[0] >> 4) << 8 | (p[1] >> 4) << 4 | (p[2] >> 4), bin = bins.get(key) || { w: 0, sum: [0, 0, 0] };
    const w = far ? 3 : 1; bin.w += w; bin.sum = bin.sum.map((v, k) => v + p[k] * w); bins.set(key, bin);
  }
  const top = [...bins.values()].sort((a, b) => b.w - a.w)[0];
  return hex(...top.sum.map((v) => v / top.w));
}

/** Clamp a box to the picture and grow it by a small margin, so a tight crop keeps the garment's edges. */
export function padBox(box, sw, sh, pad = 0.04) {
  const px = box.w * pad, py = box.h * pad;
  const x = Math.max(0, box.x - px), y = Math.max(0, box.y - py);
  return { x, y, w: Math.max(8, Math.min(sw, box.x + box.w + px) - x), h: Math.max(8, Math.min(sh, box.y + box.h + py) - y) };
}

/**
 * The day a photo was taken, as 'YYYY-MM-DD': from the camera's own record inside a JPEG (EXIF "date taken"),
 * else from the file's date. Null when neither is known (a frame grabbed from the live camera, for one).
 */
export async function takenOn(file) {
  try {
    const v = new DataView(await file.slice(0, 262144).arrayBuffer());
    for (let o = 2; v.getUint16(0) === 0xffd8 && o + 4 < v.byteLength;) {
      const marker = v.getUint16(o), size = v.getUint16(o + 2);
      if ((marker & 0xff00) !== 0xff00) break;
      if (marker === 0xffe1 && v.getUint32(o + 4) === 0x45786966) { // an "Exif" block
        const t = o + 10, le = v.getUint16(t) === 0x4949, u16 = (p) => v.getUint16(p, le), u32 = (p) => v.getUint32(p, le);
        const find = (dir, tag) => { for (let i = 0, n = u16(dir); i < n; i++) if (u16(dir + 2 + i * 12) === tag) return dir + 2 + i * 12; return 0; };
        const text = (e) => { const len = u32(e + 4), p = len > 4 ? t + u32(e + 8) : e + 8; let s = ''; for (let i = 0; i < len - 1; i++) s += String.fromCharCode(v.getUint8(p + i)); return s; };
        const ifd0 = t + u32(t + 4), sub = find(ifd0, 0x8769);
        const entry = (sub && find(t + u32(sub + 8), 0x9003)) || find(ifd0, 0x0132); // date taken, else date changed
        const m = entry && text(entry).match(/^(\d{4}):(\d{2}):(\d{2})/);
        if (m && m[1] > '1990') return `${m[1]}-${m[2]}-${m[3]}`;
        break;
      }
      o += 2 + size;
    }
  } catch { /* not a JPEG, or cut short */ }
  if (!file.lastModified) return null;
  const d = new Date(file.lastModified);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
