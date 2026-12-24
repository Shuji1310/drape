// Drawn pictures: a clean drawing of a piece made on the device from what Drape knows about it: its type (the
// shape), its measured colour, and its pattern when that is a simple one (stripes, checks, dots, florals, blocks).
// Nothing is sent anywhere and it costs nothing. A drawing shows the kind of piece, not its real details: the real
// photo always stays with the piece.
import { COLOR } from './taxonomy.js';

export const TILE = '#ecebe8'; // the tile colour thumbnails sit on (the same as --raised in the stylesheet)
const O = (cx, cy, r, ry = r) => `M${cx - r} ${cy} a${r} ${ry} 0 1 0 ${r * 2} 0 a${r} ${ry} 0 1 0 ${-r * 2} 0 Z`; // a circle or ellipse

// Every shape is drawn in a box 200 wide and 250 tall.
//   body   the main outline, filled with the piece's colour (and pattern)
//   under  parts drawn behind the body; over: parts drawn on top. fill is base | shade | dark | light | sole | metal
//   lines  seams and details; clip: lines kept inside the body (quilting); ink: fine dark lines (watch hands)
//   dots   buttons; strokes: thick open lines (chains, straps, hoops)
const SLEEVES = 'M68 54 L86 46 Q100 60 114 46 L132 54 L164 76 L178 192 L158 198 L144 108 L142 212 L58 212 L56 108 L42 198 L22 192 L36 76 Z';
const KNIT = 'M82 48 Q100 70 118 48 M58 202 L142 202 M24 182 L45 188 M176 182 L155 188';
const TEE = 'M70 58 L88 50 Q100 64 112 50 L130 58 L170 86 L154 114 L136 102 L136 210 L64 210 L64 102 L46 114 L30 86 Z';
const JACKET = 'M70 52 L86 44 L100 52 L114 44 L130 52 L164 74 L176 186 L156 192 L144 106 L142 194 L58 194 L56 106 L44 192 L24 186 L36 74 Z';
const COAT = 'M70 42 L88 34 L100 48 L112 34 L130 42 L162 64 L176 192 L156 196 L144 98 L148 230 L52 230 L56 98 L44 196 L24 192 L38 64 Z';
const LEGS = 'M64 28 L136 28 L140 56 L148 226 L110 226 L100 88 L90 226 L52 226 L60 56 Z';
const WAIST = 'M63 40 L137 40 M100 40 L100 80 M66 42 Q70 62 84 64 M134 42 Q130 62 116 64';
const SLIM = 'M74 28 L126 28 L128 56 L126 226 L106 226 L100 86 L94 226 L74 226 L72 56 Z';
const LOW = 'M30 142 Q30 124 50 122 L98 122 Q114 126 128 138 Q158 144 172 154 Q178 160 176 166 L30 166 Z';
const POUCH = 'M50 122 L150 122 Q158 122 158 130 L158 198 Q158 206 150 206 L50 206 Q42 206 42 198 L42 130 Q42 122 50 122 Z';

const SHAPES = {
  // tops
  tee: { body: TEE, lines: 'M84 52 Q100 74 116 52 M64 202 L136 202 M36 83 L52 111 M164 83 L148 111' },
  polo: { body: TEE, lines: 'M88 50 L80 66 L100 58 L120 66 L112 50 M100 58 L100 92 M64 202 L136 202 M36 83 L52 111 M164 83 L148 111', dots: [[100, 70], [100, 82]] },
  shirt: { body: 'M70 54 L86 46 L100 56 L114 46 L130 54 L162 74 L178 196 L158 200 L142 104 L140 214 L60 214 L58 104 L42 200 L22 196 L38 74 Z',
    lines: 'M86 46 L78 64 L100 56 L122 64 L114 46 M100 56 L100 214 M24 186 L44 190 M176 186 L156 190 M112 92 L128 92 L128 108 L112 108 Z', dots: [[100, 80], [100, 106], [100, 132], [100, 158], [100, 184]] },
  tank: { body: 'M78 50 L90 50 Q100 76 110 50 L122 50 L126 90 Q128 104 138 110 L138 210 L62 210 L62 110 Q72 104 74 90 Z', lines: 'M62 202 L138 202' },
  bodysuit: { body: 'M78 50 L90 50 Q100 76 110 50 L122 50 L126 90 Q128 104 138 110 L136 180 Q118 190 108 214 L92 214 Q82 190 64 180 L62 110 Q72 104 74 90 Z' },
  sweater: { body: SLEEVES, lines: KNIT },
  turtleneck: { body: SLEEVES, lines: `${KNIT} M84 38 L116 38`, over: [{ d: 'M84 28 L116 28 L118 50 Q100 58 82 50 Z', fill: 'base' }] },
  cardigan: { body: SLEEVES, lines: 'M86 46 L100 88 L114 46 M100 88 L100 212 M58 202 L142 202 M24 182 L45 188 M176 182 L155 188', dots: [[105, 108], [105, 134], [105, 160], [105, 186]] },
  hoodie: { body: SLEEVES, under: [{ d: 'M76 52 Q72 18 100 18 Q128 18 124 52 Q100 66 76 52 Z', fill: 'shade' }], lines: `${KNIT} M74 152 L126 152 L134 190 L66 190 Z M94 62 L94 92 M106 62 L106 92` },
  // bottoms
  trousers: { body: LEGS, lines: WAIST },
  jeans: { body: LEGS, lines: `${WAIST} M53 218 L90 218 M110 218 L147 218 M118 46 L130 46 L129 58 L119 58 Z` },
  joggers: { body: LEGS, lines: `${WAIST} M53 214 L90 214 M110 214 L147 214 M96 40 L94 60 M104 40 L106 60` },
  leggings: { body: SLIM, lines: 'M73 38 L127 38' },
  shorts: { body: 'M60 76 L140 76 L144 100 L152 172 L108 172 L100 124 L92 172 L48 172 L56 100 Z', lines: 'M59 88 L141 88 M100 88 L100 118 M62 90 Q66 106 78 108 M138 90 Q134 106 122 108' },
  skirt: { body: 'M70 62 L130 62 L134 78 L164 196 L36 196 L66 78 Z', lines: 'M68 74 L132 74 M86 82 L74 194 M114 82 L126 194 M100 82 L100 195' },
  // one-pieces
  dress: { body: 'M80 28 L90 28 Q100 48 110 28 L120 28 L130 70 L122 98 L162 226 L38 226 L78 98 L70 70 Z', lines: 'M79 98 L121 98 M92 112 L82 224 M108 112 L118 224' },
  jumpsuit: { body: 'M80 26 L90 26 Q100 44 110 26 L120 26 L128 68 L136 100 L146 228 L110 228 L100 122 L90 228 L54 228 L64 100 L72 68 Z', lines: 'M66 100 L134 100' },
  romper: { body: 'M80 40 L90 40 Q100 58 110 40 L120 40 L128 82 L136 112 L148 190 L108 190 L100 150 L92 190 L52 190 L64 112 L72 82 Z', lines: 'M66 112 L134 112' },
  suit: { under: [{ d: 'M66 132 L134 132 L142 230 L108 230 L100 160 L92 230 L58 230 Z', fill: 'base' }],
    body: 'M70 30 L88 22 L100 36 L112 22 L130 30 L158 50 L168 136 L150 140 L140 76 L140 140 L60 140 L60 76 L50 140 L32 136 L42 50 Z', lines: 'M88 22 L80 46 L100 84 L120 46 L112 22 M100 84 L100 140', dots: [[105, 104], [105, 124]] },
  // outerwear
  blazer: { body: 'M70 48 L88 40 L100 56 L112 40 L130 48 L162 70 L178 198 L158 202 L144 104 L144 214 L56 214 L56 104 L42 202 L22 198 L38 70 Z',
    lines: 'M88 40 L78 72 L100 120 L122 72 L112 40 M100 120 L100 214 M64 164 L88 164 M112 164 L136 164 M118 96 L132 96', dots: [[105, 142], [105, 166]] },
  jacket: { body: JACKET, lines: 'M86 44 L76 64 L100 52 L124 64 L114 44 M100 52 L100 194 M58 184 L142 184 M26 176 L46 182 M174 176 L154 182' },
  denim: { body: JACKET, lines: 'M86 44 L76 64 L100 52 L124 64 L114 44 M100 52 L100 194 M58 184 L142 184 M26 176 L46 182 M174 176 L154 182 M66 96 L88 96 L88 114 L66 114 Z M112 96 L134 96 L134 114 L112 114 Z', dots: [[105, 72], [105, 98], [105, 124], [105, 150], [105, 174]] },
  leather: { body: JACKET, lines: 'M86 44 L72 72 L92 102 M114 44 L128 72 L108 94 M92 102 L112 194 M58 184 L142 184 M26 176 L46 182 M174 176 L154 182 M66 152 L84 146 M134 152 L118 146' },
  coat: { body: COAT, lines: 'M88 34 L80 64 L100 104 L120 64 L112 34 M100 104 L100 230 M62 172 L84 172 M116 172 L138 172', dots: [[105, 126], [105, 152], [105, 178]] },
  trench: { body: COAT, lines: 'M88 34 L80 64 L100 104 L120 64 L112 34 M100 104 L100 230 M54 132 L146 132 M54 144 L146 144 M93 128 L109 128 L109 148 L93 148 Z', dots: [[90, 116], [110, 116], [90, 164], [110, 164]] },
  raincoat: { body: COAT, under: [{ d: 'M78 44 Q74 12 100 12 Q126 12 122 44 Q100 56 78 44 Z', fill: 'shade' }], lines: 'M86 36 Q100 56 114 36 M100 50 L100 230 M62 172 L84 172 M116 172 L138 172', dots: [[105, 80], [105, 110], [105, 140]] },
  puffer: { body: JACKET, clip: 'M10 86 L190 86 M10 112 L190 112 M10 138 L190 138 M10 164 L190 164', lines: 'M86 44 L76 60 L100 52 L124 60 L114 44 M100 52 L100 194' },
  gilet: { body: 'M72 48 L88 44 L100 54 L112 44 L128 48 L134 88 Q136 102 146 108 L144 204 L56 204 L54 108 Q64 102 66 88 Z', clip: 'M10 104 L190 104 M10 134 L190 134 M10 164 L190 164', lines: 'M100 54 L100 204' },
  // shoes, seen from the side
  trainers: { body: 'M28 126 Q28 108 46 106 L86 104 Q100 104 110 114 L134 134 Q160 140 174 150 Q180 156 178 164 L28 164 Z',
    over: [{ d: 'M26 164 L180 164 Q180 178 168 178 L38 178 Q26 178 26 164 Z', fill: 'sole' }, { d: 'M46 106 Q66 116 86 104 Q66 100 46 106 Z', fill: 'dark' }],
    lines: 'M92 110 L106 104 M100 118 L114 111 M108 126 L122 118 M152 142 Q147 154 151 164 M28 128 L46 124' },
  boots: { body: 'M62 56 L114 56 L114 122 Q118 134 136 140 Q166 146 174 160 L174 172 L62 172 Z', over: [{ d: 'M60 172 L176 172 L176 184 L60 184 Z', fill: 'dark' }], lines: 'M62 70 L114 70 M84 72 L80 122 M94 72 L98 122 M150 146 Q146 160 150 172' },
  loafers: { body: LOW, over: [{ d: 'M28 166 L178 166 L178 175 L28 175 Z', fill: 'dark' }, { d: 'M48 123 Q72 134 98 122 Q72 117 48 123 Z', fill: 'dark' }], lines: 'M98 122 Q106 136 126 140' },
  heels: { body: 'M34 110 Q46 152 104 164 L168 168 Q176 172 170 180 L100 180 Q64 176 50 146 L50 206 L42 206 L32 114 Z' },
  sandals: { body: 'M28 164 Q28 152 42 152 L162 152 Q178 154 178 166 Q178 176 164 176 L40 176 Q28 176 28 164 Z', over: [{ d: 'M54 152 Q78 110 110 152 L98 152 Q80 128 66 152 Z', fill: 'base' }, { d: 'M118 152 Q136 120 158 152 L148 152 Q136 136 128 152 Z', fill: 'base' }] },
  // bags
  tote: { under: [{ d: 'M70 104 Q70 44 100 44 Q130 44 130 104 L121 104 Q121 53 100 53 Q79 53 79 104 Z', fill: 'base' }], body: 'M44 104 L156 104 L166 210 L34 210 Z', lines: 'M42 120 L158 120' },
  handbag: { under: [{ d: 'M74 108 Q74 58 100 58 Q126 58 126 108 L118 108 Q118 66 100 66 Q82 66 82 108 Z', fill: 'base' }],
    body: 'M40 108 L160 108 Q166 108 166 116 L170 198 Q170 208 160 208 L40 208 Q30 208 30 198 L34 116 Q34 108 40 108 Z', lines: 'M33 132 Q100 176 167 132', over: [{ d: 'M93 146 L107 146 L107 162 L93 162 Z', fill: 'metal' }] },
  backpack: { under: [{ d: 'M86 48 Q86 28 100 28 Q114 28 114 48 L107 48 Q107 35 100 35 Q93 35 93 48 Z', fill: 'base' }],
    body: 'M58 74 Q58 46 100 46 Q142 46 142 74 L148 198 Q148 212 134 212 L66 212 Q52 212 52 198 Z', lines: 'M70 142 L130 142 L132 198 L68 198 Z M68 98 Q100 86 132 98' },
  crossbody: { strokes: [{ d: 'M52 124 Q100 14 148 124', w: 4, color: 'shade' }], body: POUCH, lines: 'M42 132 Q100 186 158 132', over: [{ d: O(100, 160, 6), fill: 'metal' }] },
  clutch: { body: POUCH, lines: 'M42 132 Q100 186 158 132', over: [{ d: O(100, 160, 6), fill: 'metal' }] },
  briefcase: { under: [{ d: 'M78 98 L78 80 Q78 70 88 70 L112 70 Q122 70 122 80 L122 98 L113 98 L113 80 L87 80 L87 98 Z', fill: 'base' }],
    body: 'M34 98 L166 98 Q172 98 172 104 L172 198 Q172 204 166 204 L34 204 Q28 204 28 198 L28 104 Q28 98 34 98 Z', lines: 'M28 134 L172 134 M66 98 L66 148 M134 98 L134 148',
    over: [{ d: 'M60 146 L72 146 L72 158 L60 158 Z', fill: 'metal' }, { d: 'M128 146 L140 146 L140 158 L128 158 Z', fill: 'metal' }] },
  // headwear
  cap: { body: 'M48 156 Q46 88 102 86 Q150 88 152 156 Z', over: [{ d: 'M150 140 Q188 142 194 160 Q172 166 150 158 Z', fill: 'shade' }], lines: 'M102 86 Q94 122 94 156 M102 86 Q126 110 132 156', dots: [[102, 86]] },
  beanie: { body: 'M54 176 Q50 72 100 70 Q150 72 146 176 Z', over: [{ d: 'M50 152 L150 152 L150 188 L50 188 Z', fill: 'base' }], lines: 'M62 152 L62 188 M74 152 L74 188 M86 152 L86 188 M98 152 L98 188 M110 152 L110 188 M122 152 L122 188 M134 152 L134 188' },
  hat: { under: [{ d: 'M20 156 Q100 126 180 156 Q100 190 20 156 Z', fill: 'shade' }], body: 'M70 154 Q68 92 100 90 Q132 92 130 154 Q100 164 70 154 Z', over: [{ d: 'M70 138 Q100 148 130 138 L130 152 Q100 162 70 152 Z', fill: 'dark' }] },
  headscarf: { body: 'M36 92 Q100 76 164 92 L100 196 Z', lines: 'M60 100 L100 196 M140 100 L100 196' },
  // jewellery
  necklace: { strokes: [{ d: 'M58 56 Q100 200 142 56', w: 3.5, color: 'base' }], body: O(100, 142, 11) },
  earrings: { strokes: [{ d: O(70, 125, 24), w: 6, color: 'base' }, { d: O(130, 125, 24), w: 6, color: 'base' }] },
  bracelet: { strokes: [{ d: O(100, 125, 46, 30), w: 9, color: 'base' }] },
  ring: { strokes: [{ d: O(100, 142, 30), w: 9, color: 'base' }], over: [{ d: 'M100 88 L115 103 L100 120 L85 103 Z', fill: 'light' }] },
  watch: { under: [{ d: 'M84 34 L116 34 L118 216 L82 216 Z', fill: 'shade' }], body: O(100, 125, 36), over: [{ d: O(100, 125, 27), fill: 'light' }], ink: 'M100 125 L100 106 M100 125 L114 131' },
  brooch: { body: 'M100 85 L110 112 L139 112 L116 130 L125 158 L100 141 L75 158 L84 130 L61 112 L90 112 Z' },
  // accessories
  scarf: { under: [{ d: 'M100 62 L140 62 L140 214 L100 214 Z', fill: 'shade' }], body: 'M62 36 L108 36 L108 200 L62 200 Z', lines: 'M62 186 L108 186 M100 200 L140 200 M70 186 L70 200 M80 186 L80 200 M90 186 L90 200 M100 186 L100 200 M112 200 L112 214 M122 200 L122 214 M132 200 L132 214' },
  belt: { body: 'M18 112 L168 112 L168 138 L18 138 Z', over: [{ d: 'M150 102 L186 102 L186 148 L150 148 Z M158 110 L158 140 L178 140 L178 110 Z', fill: 'metal', evenodd: true }], dots: [[40, 125], [56, 125], [72, 125]] },
  tie: { body: 'M90 28 L110 28 L114 46 L106 58 L122 190 L100 220 L78 190 L94 58 L86 46 Z', lines: 'M92 58 L108 58' },
  sunglasses: { body: 'M30 104 Q30 96 40 96 L82 96 Q90 96 90 106 L86 140 Q84 152 70 152 L50 152 Q36 152 34 140 Z M110 106 Q110 96 118 96 L160 96 Q170 96 170 104 L166 140 Q164 152 150 152 L130 152 Q116 152 114 140 Z', lines: 'M90 108 Q100 98 110 108 M30 104 L16 100 M170 104 L184 100' },
  gloves: { body: 'M70 212 L70 124 Q60 114 56 100 Q54 88 64 90 Q70 92 74 104 L76 62 Q78 44 100 44 Q124 44 126 64 L130 124 L130 212 Z', lines: 'M70 192 L130 192 M92 46 L92 96 M110 46 L110 96' },
  socks: { body: 'M80 30 L120 30 L120 132 Q122 152 142 168 Q160 182 152 198 Q144 212 124 206 L92 186 Q78 176 80 152 Z', lines: 'M80 48 L120 48 M96 160 Q108 150 120 132' },
};

// which drawing a type of piece gets; anything not listed falls back to its category's usual shape
const BY_TYPE = { 't-shirt': 'tee', blouse: 'shirt', 'tank top': 'tank', sweatshirt: 'sweater', chinos: 'trousers', 'co-ord set': 'suit', 'trench coat': 'trench',
  'denim jacket': 'denim', 'leather jacket': 'leather', flats: 'loafers', 'dress shoes': 'loafers', slippers: 'loafers', tights: 'leggings' };
const BY_CATEGORY = { tops: 'tee', bottoms: 'trousers', onepiece: 'dress', outerwear: 'jacket', shoes: 'trainers', bags: 'handbag', headwear: 'cap', jewellery: 'necklace', accessories: 'scarf' };
export function shapeOf(it) {
  const type = (it.type || '').toLowerCase().trim();
  if (SHAPES[type]) return type;
  if (BY_TYPE[type]) return BY_TYPE[type];
  const inside = Object.keys(BY_TYPE).find((k) => type.includes(k)) || Object.keys(SHAPES).find((k) => type.includes(k));
  return inside ? BY_TYPE[inside] || inside : BY_CATEGORY[it.category] || 'tee';
}

// ---- colour
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (hex, to, t) => `#${rgb(hex).map((v, i) => Math.round(v + (rgb(to)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
const light = (hex) => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
function palette(it) {
  const base = /^#[0-9a-f]{6}$/i.test(it.hex || '') ? it.hex : COLOR[it.colors?.[0]]?.hex || '#9a9a9a', l = light(base);
  const named = COLOR[it.colors?.[1]]?.hex;
  return {
    base,
    line: l < 0.25 ? mix(base, '#ffffff', 0.34) : mix(base, '#000000', l > 0.8 ? 0.24 : 0.32), // seams: lighter on dark pieces, darker on light ones
    shade: l < 0.25 ? mix(base, '#ffffff', 0.13) : mix(base, '#000000', 0.13),
    dark: l < 0.3 ? mix(base, '#ffffff', 0.2) : mix(base, '#000000', 0.5),
    light: '#f4f3ef', sole: l > 0.8 ? mix(base, '#000000', 0.1) : '#f1efea', metal: '#bdb49d',
    second: named && named !== base ? named : l < 0.5 ? mix(base, '#ffffff', 0.55) : mix(base, '#000000', 0.42),
  };
}

// ---- pattern, kept inside the body's outline
function pattern(g, body, c, kind) {
  if (!['Striped', 'Checked', 'Polka dot', 'Floral', 'Animal', 'Colour-block'].includes(kind)) return;
  g.save(); g.clip(body); g.fillStyle = g.strokeStyle = c.second;
  if (kind === 'Striped') for (let y = 8; y < 250; y += 16) g.fillRect(0, y, 200, 6);
  if (kind === 'Checked') {
    g.globalAlpha = 0.55; for (let y = 6; y < 250; y += 22) g.fillRect(0, y, 200, 7); for (let x = 6; x < 200; x += 22) g.fillRect(x, 0, 7, 250);
    g.globalAlpha = 0.9; g.lineWidth = 0.8; g.beginPath(); for (let y = 20; y < 250; y += 22) { g.moveTo(0, y); g.lineTo(200, y); } for (let x = 20; x < 200; x += 22) { g.moveTo(x, 0); g.lineTo(x, 250); } g.stroke();
  }
  if (kind === 'Polka dot') for (let y = 8, r = 0; y < 250; y += 14, r++) for (let x = r % 2 ? 14 : 6; x < 200; x += 16) { g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }
  if (kind === 'Floral') for (let y = 12, r = 0; y < 250; y += 22, r++) for (let x = r % 2 ? 22 : 10; x < 200; x += 26) for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + 3.4 * Math.cos(k * 1.257), y + 3.4 * Math.sin(k * 1.257), 2.3, 0, 7); g.fill(); }
  if (kind === 'Animal') for (let y = 10, r = 0; y < 250; y += 17, r++) for (let x = r % 2 ? 18 : 8; x < 200; x += 21) { g.beginPath(); g.ellipse(x, y, 5.5, 3.2, (x * 7 + y * 3) % 3, 0, 7); g.fill(); }
  if (kind === 'Colour-block') g.fillRect(0, 128, 200, 130);
  g.restore();
}

function paint(g, it) {
  const def = SHAPES[shapeOf(it)], c = palette(it), P = (d) => new Path2D(d);
  g.lineJoin = g.lineCap = 'round';
  const part = (p) => { const path = P(p.d); g.fillStyle = c[p.fill] || p.fill; g.fill(path, p.evenodd ? 'evenodd' : 'nonzero'); g.strokeStyle = c.line; g.lineWidth = 1.5; g.stroke(path); };
  (def.under || []).forEach(part);
  for (const s of def.strokes || []) { const path = P(s.d); g.strokeStyle = c.line; g.lineWidth = s.w + 1.8; g.stroke(path); g.strokeStyle = c[s.color]; g.lineWidth = s.w; g.stroke(path); }
  if (def.body) {
    const body = P(def.body);
    g.fillStyle = c.base; g.fill(body);
    pattern(g, body, c, it.pattern);
    if (def.clip) { g.save(); g.clip(body); g.strokeStyle = c.line; g.lineWidth = 1.3; g.stroke(P(def.clip)); g.restore(); }
    g.strokeStyle = c.line; g.lineWidth = 1.7; g.stroke(body);
  }
  (def.over || []).forEach(part);
  if (def.lines) { g.strokeStyle = c.line; g.lineWidth = 1.3; g.stroke(P(def.lines)); }
  if (def.ink) { g.strokeStyle = '#2b2b2b'; g.lineWidth = 2; g.stroke(P(def.ink)); }
  for (const [x, y] of def.dots || []) { g.fillStyle = c.line; g.beginPath(); g.arc(x, y, 2.1, 0, 7); g.fill(); }
}

/** Draws the piece centred in a W x H picture, sized to fill it: small pieces (a ring, a belt) are enlarged, up to a limit. */
function fitted(it, W, H, pad, ground) {
  const raw = document.createElement('canvas'); raw.width = 400; raw.height = 500;
  const r = raw.getContext('2d'); r.scale(2, 2); paint(r, it);
  const px = r.getImageData(0, 0, 400, 500).data; let x0 = 400, y0 = 500, x1 = -1, y1 = -1;
  for (let y = 0; y < 500; y += 2) for (let x = 0; x < 400; x += 2) if (px[(y * 400 + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  if (ground) { g.fillStyle = ground; g.fillRect(0, 0, W, H); }
  if (x1 < 0) return canvas;
  const bw = (x1 - x0 + 6) / 2, bh = (y1 - y0 + 6) / 2; // the drawing's own size, in the 200 x 250 box
  const k = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh, (W / 200) * 1.7);
  g.translate((W - bw * k) / 2 - ((x0 - 3) / 2) * k, (H - bh * k) / 2 - ((y0 - 3) / 2) * k); g.scale(k, k); paint(g, it); // drawn again as lines, so it stays crisp
  return canvas;
}
/** The drawing of a piece on a clear ground, `width` pixels wide (its height is a quarter more). */
export const drawPiece = (it, width = 640) => fitted(it, width, Math.round(width * 1.25), width * 0.07, null);
/** The small tile picture of the drawing, on the tile colour. */
export const drawThumb = (it) => fitted(it, 288, 360, 22, TILE).toDataURL('image/png');
export const SHAPE_NAMES = Object.keys(SHAPES);
