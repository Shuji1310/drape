// A sample closet of real photographs, so the app can be tried before anything is scanned.
// The photos are in sample/ (free to use, credited in sample/CREDITS.md). Their labels were written by hand to match
// what the scanner would file. Every record carries sample: true and Settings can remove them all in one go.
import { save, putPhoto, uid, today, state, remove, deleteItem, deleteOutfit, notify, settings } from './db.js';
import { cutThumb } from './cutout.js';
import { decode, draw, toBlob, thumbURL, dominantColor } from './image.js';
import { COLOR, nearestColor } from './taxonomy.js';

const ALL = ['Spring', 'Summer', 'Autumn', 'Winter'], COOL = ['Autumn', 'Winter'], MILD = ['Spring', 'Autumn', 'Winter'], WARM = ['Spring', 'Summer'];
// file, name, category, type, colour, fabric, seasons, occasions, formality, warmth, price, extra
// extra.crop = [x, y, w, h] as fractions of the photo, for pictures that show more than the one piece
const ITEMS = [
  ['tee-white', 'White cotton T-shirt', 'tops', 'T-shirt', 'white', 'Cotton', ALL, ['Casual', 'Lounge', 'Travel'], 2, 1, 25],
  ['tee-navy', 'Navy cotton T-shirt', 'tops', 'T-shirt', 'navy', 'Cotton', ALL, ['Casual', 'Lounge', 'Travel'], 2, 1, 29],
  ['shirt-blue', 'Light blue cotton shirt', 'tops', 'Shirt', 'lightblue', 'Cotton', ALL, ['Work', 'Smart', 'Casual'], 3, 2, 69],
  ['sweater-brown', 'Brown knit sweater', 'tops', 'Sweater', 'brown', 'Knit', COOL, ['Casual', 'Smart'], 3, 4, 95, { pattern: 'Textured', favorite: true }],
  ['hoodie-white', 'White cotton hoodie', 'tops', 'Hoodie', 'white', 'Cotton', MILD, ['Casual', 'Lounge', 'Sport'], 1, 3, 55, { crop: [0.3, 0.12, 0.4, 0.88], status: 'laundry' }],
  ['top-black', 'Black sleeveless top', 'tops', 'Tank top', 'black', 'Viscose', WARM, ['Smart', 'Party', 'Work'], 3, 1, 39],
  ['jeans-blue', 'Blue denim jeans', 'bottoms', 'Jeans', 'blue', 'Denim', ALL, ['Casual', 'Travel'], 2, 3, 95],
  ['jeans-black', 'Black denim jeans', 'bottoms', 'Jeans', 'black', 'Denim', ALL, ['Casual', 'Smart', 'Party'], 3, 3, 89],
  ['shorts-denim', 'Light denim shorts', 'bottoms', 'Shorts', 'lightblue', 'Denim', ['Summer'], ['Casual', 'Travel'], 1, 1, 45],
  ['dress-white', 'White strapless dress', 'onepiece', 'Dress', 'white', 'Cotton', WARM, ['Party', 'Formal', 'Smart'], 4, 1, 160],
  ['jacket-leather', 'Black leather jacket', 'outerwear', 'Leather jacket', 'black', 'Leather', MILD, ['Casual', 'Party', 'Smart'], 3, 3, 280, { crop: [0.12, 0.06, 0.88, 0.94] }],
  ['blazer-navy', 'Navy wool blazer', 'outerwear', 'Blazer', 'navy', 'Wool', MILD, ['Work', 'Smart', 'Formal'], 4, 3, 190],
  ['trainers-white', 'White leather trainers', 'shoes', 'Trainers', 'white', 'Leather', ALL, ['Casual', 'Travel', 'Sport'], 2, 2, 90],
  ['boots-black', 'Black Chelsea boots', 'shoes', 'Boots', 'black', 'Leather', COOL, ['Smart', 'Work', 'Casual', 'Party'], 3, 3, 150],
  ['boots-brown', 'Brown brogue boots', 'shoes', 'Boots', 'brown', 'Leather', MILD, ['Smart', 'Work', 'Casual'], 3, 3, 185],
  ['loafers-brown', 'Brown leather loafers', 'shoes', 'Loafers', 'brown', 'Leather', ['Spring', 'Summer', 'Autumn'], ['Smart', 'Work', 'Formal'], 4, 2, 140],
  ['handbag-yellow', 'Yellow leather handbag', 'bags', 'Handbag', 'yellow', 'Leather', ALL, ['Smart', 'Party', 'Casual'], 3, 3, 120],
  ['crossbody-pink', 'Pink quilted crossbody', 'bags', 'Crossbody', 'pink', 'Leather', ALL, ['Casual', 'Party'], 3, 3, 75, { pattern: 'Textured' }],
  ['backpack-navy', 'Navy canvas backpack', 'bags', 'Backpack', 'navy', 'Canvas', ALL, ['Casual', 'Travel', 'Work'], 2, 3, 85],
  ['satchel-grey', 'Grey leather satchel', 'bags', 'Briefcase', 'grey', 'Leather', ALL, ['Work', 'Smart'], 4, 3, 210],
  ['cap-yellow', 'Yellow baseball cap', 'headwear', 'Cap', 'yellow', 'Cotton', WARM, ['Casual', 'Sport', 'Travel'], 1, 1, 22],
  ['cap-beige', 'Beige linen cap', 'headwear', 'Cap', 'cream', 'Linen', WARM, ['Casual', 'Travel'], 2, 1, 35],
  ['beanie-black', 'Black knit beanie', 'headwear', 'Beanie', 'black', 'Knit', COOL, ['Casual', 'Sport'], 1, 5, 20],
  ['beanie-yellow', 'Yellow cable-knit beanie', 'headwear', 'Beanie', 'yellow', 'Knit', ['Winter'], ['Casual'], 1, 5, 24, { pattern: 'Textured' }],
  ['watch-steel', 'Steel chronograph watch', 'jewellery', 'Watch', 'silver', 'Metal', ALL, ['Casual', 'Work', 'Smart'], 3, 3, 149, { brand: 'Fossil' }],
  ['necklace-gold', 'Gold layered necklace', 'jewellery', 'Necklace', 'gold', 'Metal', ALL, ['Party', 'Smart', 'Formal'], 4, 3, 60],
  ['sunglasses-black', 'Black wayfarer sunglasses', 'accessories', 'Sunglasses', 'black', 'Other', WARM, ['Casual', 'Travel'], 2, 3, 135, { brand: 'Ray-Ban' }],
  ['belt-brown', 'Brown braided belt', 'accessories', 'Belt', 'brown', 'Leather', ALL, ['Casual', 'Smart', 'Work'], 3, 3, 45, { pattern: 'Textured' }],
];
const OUTFITS = [
  ['Blazer and black jeans', 'Smart', ['shirt-blue', 'jeans-black', 'blazer-navy', 'loafers-brown', 'satchel-grey', 'watch-steel']],
  ['Weekend denim', 'Casual', ['tee-white', 'jeans-blue', 'trainers-white', 'backpack-navy', 'cap-beige']],
  ['Sweater and boots', 'Casual', ['sweater-brown', 'jeans-blue', 'boots-brown', 'beanie-black', 'belt-brown']],
];
const dayAgo = (n) => today(new Date(Date.now() - n * 864e5));

export async function loadSample() {
  const ids = {};
  let t = Date.now();
  // every picture is requested at once; they are then filed one by one, in order
  const get = (url) => fetch(url).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
  const files = new Map(ITEMS.map(([file]) => [file, { photo: get(`sample/${file}.jpg`), cut: get(`sample/cut/${file}.webp`) }]));
  for (const [file, name, category, type, color, fabric, seasons, occasions, formality, warmth, price, extra = {}] of ITEMS) {
    const photo = await files.get(file).photo;
    if (!photo) throw new Error('The sample photos could not be loaded. Check your connection and try again.');
    const bitmap = await decode(photo), [fx, fy, fw, fh] = extra.crop || [0, 0, 1, 1];
    const box = { x: fx * bitmap.width, y: fy * bitmap.height, w: fw * bitmap.width, h: fh * bitmap.height };
    // the swatch is the colour measured in the photo when it agrees with the label, else the label's own colour
    const seen = dominantColor(bitmap, box), hex = nearestColor(seen) === color ? seen : COLOR[color].hex;
    const id = uid(), orig = { photo: id, thumb: thumbURL(bitmap, box) };
    await putPhoto(id, await toBlob(draw(bitmap, { box, maxEdge: 1400 }), 0.9));
    // the cut-out was made ahead of time with the same on-device model, so the sample loads at once
    let cut = null; const blob = await files.get(file).cut;
    if (blob) { const pic = await decode(blob); await putPhoto(`${id}-cut`, blob); cut = { photo: `${id}-cut`, thumb: cutThumb(pic) }; }
    const shown = cut && settings.get().cutouts ? cut : orig;
    await save('items', { id, name, category, type, colors: [color], hex, pattern: extra.pattern || 'Solid', fabric, seasons, occasions, formality, warmth, brand: extra.brand || '', size: '', price, notes: '',
      favorite: Boolean(extra.favorite), status: extra.status || 'clean', orig, cut, look: shown === cut ? 'cut' : 'orig', from: 'scan', photo: shown.photo, thumb: shown.thumb, createdAt: t--, sample: file }, { silent: true });
    ids[file] = id;
  }
  const oid = [];
  for (const [name, occasion, files] of OUTFITS) { const id = uid(); oid.push(id); await save('outfits', { id, name, occasion, itemIds: files.map((f) => ids[f]), notes: '', favorite: false, source: 'manual', createdAt: t--, sample: true }, { silent: true }); }
  const wears = [[2, 0], [5, 1], [8, 2], [12, 0], [16, 1], [23, 0], [30, 2], [37, 1], [44, 0], [58, 1], [65, 0]];
  for (const [ago, o] of wears) await save('wears', { id: uid(), date: dayAgo(ago), outfitId: oid[o], itemIds: OUTFITS[o][2].map((f) => ids[f]), sample: true }, { silent: true });
  await save('wears', { id: uid(), date: dayAgo(3), outfitId: null, itemIds: ['tee-navy', 'jeans-black', 'boots-black', 'jacket-leather'].map((f) => ids[f]), sample: true }, { silent: true });
  notify();
}
export const hasSample = () => state.items.some((i) => i.sample) || state.outfits.some((o) => o.sample);
export async function removeSample() {
  for (const w of state.wears.filter((w) => w.sample)) await remove('wears', w.id, { silent: true });
  for (const o of state.outfits.filter((o) => o.sample)) await deleteOutfit(o.id, true);
  for (const i of state.items.filter((i) => i.sample)) await deleteItem(i.id);
  notify();
}
