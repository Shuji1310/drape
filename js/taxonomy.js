// The words Drape uses for clothes. The scanner is asked to answer in exactly these terms, so filters always work.

export const CATEGORIES = [
  { id: 'tops', label: 'Tops', one: 'Top', slot: 'top', types: ['T-shirt', 'Shirt', 'Blouse', 'Polo', 'Tank top', 'Sweater', 'Cardigan', 'Hoodie', 'Sweatshirt', 'Turtleneck', 'Bodysuit'] },
  { id: 'bottoms', label: 'Bottoms', one: 'Bottom', slot: 'bottom', types: ['Jeans', 'Trousers', 'Chinos', 'Shorts', 'Skirt', 'Leggings', 'Joggers'] },
  { id: 'onepiece', label: 'One-pieces', one: 'One-piece', slot: 'onepiece', types: ['Dress', 'Jumpsuit', 'Romper', 'Suit', 'Co-ord set'] },
  { id: 'outerwear', label: 'Outerwear', one: 'Layer', slot: 'layer', types: ['Blazer', 'Jacket', 'Coat', 'Trench coat', 'Puffer', 'Gilet', 'Raincoat', 'Denim jacket', 'Leather jacket'] },
  { id: 'shoes', label: 'Shoes', one: 'Shoes', slot: 'shoes', types: ['Trainers', 'Boots', 'Loafers', 'Heels', 'Flats', 'Sandals', 'Dress shoes', 'Slippers'] },
  { id: 'bags', label: 'Bags', one: 'Bag', slot: 'bag', types: ['Handbag', 'Tote', 'Backpack', 'Crossbody', 'Clutch', 'Briefcase'] },
  { id: 'headwear', label: 'Headwear', one: 'Headwear', slot: 'head', types: ['Cap', 'Beanie', 'Hat', 'Headscarf'] },
  { id: 'jewellery', label: 'Jewellery', one: 'Jewellery', slot: 'extra', types: ['Necklace', 'Earrings', 'Bracelet', 'Ring', 'Watch', 'Brooch'] },
  { id: 'accessories', label: 'Accessories', one: 'Accessory', slot: 'extra', types: ['Scarf', 'Belt', 'Tie', 'Sunglasses', 'Gloves', 'Socks', 'Tights'] },
];
export const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

// Builder slots, top of the body to the bottom. `extra` holds several pieces.
export const SLOTS = [
  { id: 'head', label: 'Headwear' }, { id: 'top', label: 'Top' }, { id: 'layer', label: 'Layer' },
  { id: 'bottom', label: 'Bottom' }, { id: 'onepiece', label: 'One-piece' }, { id: 'shoes', label: 'Shoes' },
  { id: 'bag', label: 'Bag' }, { id: 'extra', label: 'Accessories', multi: true },
];
export const slotOf = (item) => CAT[item.category]?.slot || 'extra';

// hue is set on the colours that count as an accent; the rest are neutrals that go with anything
export const COLORS = [
  { id: 'black', label: 'Black', hex: '#1c1c1c' }, { id: 'white', label: 'White', hex: '#f7f7f5' },
  { id: 'grey', label: 'Grey', hex: '#8d8f92' }, { id: 'cream', label: 'Cream', hex: '#ece3d0' },
  { id: 'beige', label: 'Beige', hex: '#cdb99a' }, { id: 'camel', label: 'Camel', hex: '#b98a52' },
  { id: 'brown', label: 'Brown', hex: '#6a4630' }, { id: 'navy', label: 'Navy', hex: '#1f2c4d' },
  { id: 'blue', label: 'Blue', hex: '#3b73c4', hue: 215 }, { id: 'lightblue', label: 'Light blue', hex: '#a9c8e8', hue: 210 },
  { id: 'teal', label: 'Teal', hex: '#1f7f7a', hue: 177 }, { id: 'green', label: 'Green', hex: '#3f8f4f', hue: 132 },
  { id: 'olive', label: 'Olive', hex: '#6b6b34' }, { id: 'yellow', label: 'Yellow', hex: '#e8c53a', hue: 50 },
  { id: 'orange', label: 'Orange', hex: '#e07b2a', hue: 27 }, { id: 'red', label: 'Red', hex: '#c6312f', hue: 1 },
  { id: 'burgundy', label: 'Burgundy', hex: '#6f1d2d', hue: 348 }, { id: 'pink', label: 'Pink', hex: '#e79ab5', hue: 339 },
  { id: 'purple', label: 'Purple', hex: '#7b4f9d', hue: 274 }, { id: 'gold', label: 'Gold', hex: '#c9a545' },
  { id: 'silver', label: 'Silver', hex: '#c3c6ca' }, { id: 'multi', label: 'Multicolour', hex: null },
];
export const COLOR = Object.fromEntries(COLORS.map((c) => [c.id, c]));

export const FABRICS = ['Cotton', 'Denim', 'Linen', 'Wool', 'Cashmere', 'Silk', 'Satin', 'Leather', 'Suede', 'Polyester', 'Nylon', 'Viscose', 'Knit', 'Fleece', 'Velvet', 'Corduroy', 'Chiffon', 'Lace', 'Canvas', 'Metal', 'Other'];
export const PATTERNS = ['Solid', 'Striped', 'Checked', 'Floral', 'Polka dot', 'Graphic', 'Animal', 'Colour-block', 'Textured'];
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const OCCASIONS = ['Casual', 'Work', 'Smart', 'Formal', 'Party', 'Sport', 'Lounge', 'Travel'];
export const FORMALITY = ['Lounge', 'Casual', 'Smart casual', 'Business', 'Formal']; // 1..5
export const WARMTH = ['Very light', 'Light', 'Medium', 'Warm', 'Very warm'];        // 1..5

export function seasonNow(d = new Date()) {
  const m = d.getMonth(); // northern hemisphere
  return m <= 1 || m === 11 ? 'Winter' : m <= 4 ? 'Spring' : m <= 7 ? 'Summer' : 'Autumn';
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
// CIELAB: distances in it match how different two colours look, which plain RGB distances do not
function lab(hex) {
  const [r, g, b] = rgb(hex).map((v) => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; });
  const f = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
// several real-world shades for each name: a "grey" can be slate or dove, a "brown" can be chocolate, rust or taupe
const SHADES = {
  black: ['#0d0d0d', '#1c1c1c', '#242428', '#011419', '#1a1410'], white: ['#ffffff', '#f7f7f5', '#ededeb'],
  grey: ['#8d8f92', '#5b5a65', '#6e7074', '#a6a8b8', '#b9bbbf', '#46474d', '#3a3b40'], cream: ['#ece3d0', '#f3ecdc', '#e7dcc6'],
  beige: ['#cdb99a', '#d8c9b0', '#b5a089', '#b59886', '#c2b39c'], camel: ['#b98a52', '#c49a64', '#a97c50'],
  brown: ['#6a4630', '#866857', '#5a3c2a', '#7a5640', '#873919', '#4a3226'], navy: ['#1f2c4d', '#162038', '#2a3352', '#1c2a48'],
  blue: ['#3b73c4', '#2f5fa8', '#4f86d6', '#3a5f8f'], lightblue: ['#a9c8e8', '#9ab5d6', '#c5d9ee', '#9aa5c5'], teal: ['#1f7f7a', '#2a9d98', '#176660'],
  green: ['#3f8f4f', '#2f6b4a', '#5aa469', '#9fc79a', '#8fbf88'], olive: ['#6b6b34', '#77783c', '#5a5d32'], yellow: ['#e8c53a', '#f3d250', '#f4bb25'],
  orange: ['#e07b2a', '#d2691e', '#e8903c'], red: ['#c6312f', '#a82020', '#d64541'], burgundy: ['#6f1d2d', '#5a1826', '#7a2436'],
  pink: ['#e79ab5', '#f2c4d0', '#d98aa0', '#c9a0a0', '#e7b8b0', '#fb6786', '#ee4f8b', '#ff69b4'], purple: ['#7b4f9d', '#5e3d7a', '#a98cc4'],
};
const SHADE_LAB = Object.entries(SHADES).flatMap(([id, list]) => list.map((h) => [id, lab(h)]));
/** The named colour a measured colour looks most like. Gold and silver are never guessed: they are for you to pick. */
export function nearestColor(hex) {
  const [L, A, B] = lab(hex); let best = 'grey', bd = Infinity;
  for (const [id, [l, a2, b2]] of SHADE_LAB) { const d = (L - l) ** 2 + (A - a2) ** 2 + (B - b2) ** 2; if (d < bd) { bd = d; best = id; } }
  return best;
}
/** The swatch to draw for an item: its measured colour when known, else its named colour. */
export const swatchOf = (item) => item.hex || COLOR[item.colors?.[0]]?.hex || '#bdbdbd';
