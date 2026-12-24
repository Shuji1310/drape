// Draws the Drape mark (a hanger) as PNG icons without any dependency.  node tools/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');

// the mark, in a 512 box: hook, neck, two shoulders and the bar
const hook = []; for (let a = 180; a <= 450; a += 15) hook.push([256 + 40 * Math.cos(a * Math.PI / 180), 142 + 40 * Math.sin(a * Math.PI / 180)]);
const lines = [hook, [[256, 182], [256, 218]], [[256, 218], [92, 338], [420, 338], [256, 218]]];
export const svgPath = lines.map((l) => l.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')).join(' ');

function dist(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function png(size, scale, bg = [20, 20, 20], fg = [255, 255, 255]) {
  const k = size / 512, half = 13 * scale, raw = Buffer.alloc((size * 4 + 1) * size);
  const segs = lines.flatMap((l) => l.slice(1).map((p, i) => [l[i], p]));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    // map the pixel back into the 512 box, shrunk around the centre by `scale` (maskable icons need a safe zone)
    const ux = (x / k - 256) / scale + 256, uy = (y / k - 256) / scale + 256 + 12;
    const d = Math.min(...segs.map(([a, b]) => dist(ux, uy, a, b))) * scale * k;
    const a = Math.max(0, Math.min(1, half * k - d + 0.5)), o = y * (size * 4 + 1) + 1 + x * 4;
    for (let c = 0; c < 3; c++) raw[o + c] = Math.round(bg[c] + (fg[c] - bg[c]) * a);
    raw[o + 3] = 255;
  }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = ~0; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
writeFileSync(join(out, 'icon-192.png'), png(192, 0.86));
writeFileSync(join(out, 'icon-512.png'), png(512, 0.86));
writeFileSync(join(out, 'icon-maskable-512.png'), png(512, 0.62));
writeFileSync(join(out, 'apple-touch-icon.png'), png(180, 0.8));
writeFileSync(join(out, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#141414"/><path transform="translate(35.8 23.8) scale(0.86)" d="${svgPath}" fill="none" stroke="#fff" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/></svg>\n`);
console.log('icons written; mark path:', svgPath);
