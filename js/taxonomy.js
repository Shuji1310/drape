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
/** The named colour closest to a hex value ("redmean" distance, which tracks the eye better than plain RGB). */
export function nearestColor(hex) {
  const [r, g, b] = rgb(hex); let best = 'grey', bd = Infinity;
  for (const c of COLORS) {
    if (!c.hex) continue;
    const [R, G, B] = rgb(c.hex), rm = (r + R) / 2;
    const d = (2 + rm / 256) * (r - R) ** 2 + 4 * (g - G) ** 2 + (2 + (255 - rm) / 256) * (b - B) ** 2;
    if (d < bd) { bd = d; best = c.id; }
  }
  return best;
}
/** The swatch to draw for an item: its measured colour when known, else its named colour. */
export const swatchOf = (item) => item.hex || COLOR[item.colors?.[0]]?.hex || '#bdbdbd';
