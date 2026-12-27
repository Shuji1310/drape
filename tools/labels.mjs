// Makes models/labels.json: the descriptions of every type, fabric, pattern and colour in js/taxonomy.js, turned into the
// numbers js/classify.js compares a picture with. Only needed after changing the words below or the lists there.
// Run it in an empty folder outside this project, because it needs two packages and a 221 MB download:
//   npm i @huggingface/transformers && node "<path to drape>/tools/labels.mjs"
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO = 'Marqo/marqo-fashionSigLIP', REV = 'c56244cc94f9';
const need = createRequire(join(process.cwd(), 'x.js')), load = (name) => import(pathToFileURL(need.resolve(name)).href);

// several wordings per label, averaged: one wording alone leans towards one look of the thing
const TYPES = {
  tops: { 'T-shirt': ['t-shirt', 'short sleeve crew neck tee', 'graphic t-shirt'], Shirt: ['button-up shirt', 'dress shirt with a collar', 'casual long sleeve shirt with buttons'], Blouse: ['blouse', "elegant women's blouse"], Polo: ['polo shirt', 'polo t-shirt with a collar and short button placket'], 'Tank top': ['tank top', 'sleeveless top', 'camisole'], Sweater: ['sweater', 'knitted pullover jumper'], Cardigan: ['cardigan', 'open front knitted cardigan', 'buttoned knit cardigan'], Hoodie: ['hoodie', 'hooded sweatshirt'], Sweatshirt: ['sweatshirt', 'crew neck sweatshirt without a hood'], Turtleneck: ['turtleneck top', 'roll neck sweater'], Bodysuit: ['bodysuit'] },
  bottoms: { Jeans: ['jeans', 'blue denim jeans', 'black denim jeans'], Trousers: ['trousers', 'formal dress pants', 'tailored trousers'], Chinos: ['chinos', 'casual cotton chino pants'], Shorts: ['shorts', 'denim shorts'], Skirt: ['skirt', 'mini skirt', 'long skirt'], Leggings: ['leggings', 'tight leggings'], Joggers: ['joggers', 'sweatpants', 'track pants'] },
  onepiece: { Dress: ['dress', 'evening dress', 'summer dress'], Jumpsuit: ['jumpsuit', 'full length jumpsuit with trouser legs', 'denim dungarees'], Romper: ['romper', 'short playsuit'], Suit: ['two piece suit with jacket and trousers', 'matching suit jacket and pants worn together'], 'Co-ord set': ['co-ord set', 'matching two piece top and bottom set'] },
  outerwear: { Blazer: ['blazer', 'tailored suit jacket'], Jacket: ['jacket', 'bomber jacket', 'zip-up jacket'], Coat: ['coat', 'long wool overcoat'], 'Trench coat': ['trench coat'], Puffer: ['puffer jacket', 'quilted down jacket'], Gilet: ['gilet', 'sleeveless vest worn as outerwear', 'waistcoat'], Raincoat: ['raincoat', 'waterproof rain jacket'], 'Denim jacket': ['denim jacket', 'jean jacket'], 'Leather jacket': ['leather jacket', 'biker jacket'] },
  shoes: { Trainers: ['sneakers', 'running shoes', 'sports shoes'], Boots: ['boots', 'ankle boots', 'chelsea boots'], Loafers: ['loafers', 'moccasin slip-on shoes', 'penny loafers'], Heels: ['high heels', 'pumps', 'heeled shoes'], Flats: ['ballet flats', 'ballerina shoes'], Sandals: ['sandals', 'flip flops'], 'Dress shoes': ['oxford dress shoes', 'formal leather lace-up shoes'], Slippers: ['house slippers'] },
  bags: { Handbag: ['handbag', 'leather handbag with handles'], Tote: ['tote bag', 'large open shopper tote'], Backpack: ['backpack', 'rucksack'], Crossbody: ['crossbody bag', 'small shoulder bag with a long strap'], Clutch: ['clutch bag', 'evening clutch without a strap'], Briefcase: ['briefcase', 'laptop bag', 'leather satchel'] },
  headwear: { Cap: ['baseball cap', 'cap with a visor'], Beanie: ['beanie', 'knitted winter hat'], Hat: ['hat with a brim', 'fedora hat', 'straw hat'], Headscarf: ['headscarf', 'head wrap'] },
  jewellery: { Necklace: ['necklace', 'chain with a pendant'], Earrings: ['earrings'], Bracelet: ['bracelet', 'bangle'], Ring: ['finger ring'], Watch: ['wrist watch'], Brooch: ['brooch', 'decorative pin'] },
  accessories: { Scarf: ['scarf', 'winter scarf', 'silk scarf'], Belt: ['belt', 'leather belt with a buckle'], Tie: ['necktie', 'bow tie'], Sunglasses: ['sunglasses', 'eyeglasses'], Gloves: ['gloves'], Socks: ['socks'], Tights: ['tights', 'stockings'] },
};
const FABRICS = { Cotton: ['cotton'], Denim: ['denim'], Linen: ['linen'], Wool: ['wool', 'woven wool'], Cashmere: ['cashmere'], Silk: ['silk'], Satin: ['satin', 'shiny satin'], Leather: ['leather'], Suede: ['suede'], Polyester: ['polyester'], Nylon: ['nylon', 'technical nylon'], Viscose: ['viscose', 'rayon'], Knit: ['knit', 'chunky knit'], Fleece: ['fleece', 'soft fleece'], Velvet: ['velvet'], Corduroy: ['corduroy'], Chiffon: ['chiffon', 'sheer chiffon'], Lace: ['lace'], Canvas: ['canvas'], Metal: ['metal', 'steel'] };
const PATTERNS = { Solid: ['plain solid color', 'one plain colour without a pattern'], Striped: ['striped', 'with stripes'], Checked: ['checked', 'plaid', 'tartan'], Floral: ['floral print', 'flower print'], 'Polka dot': ['polka dot'], Graphic: ['with a printed graphic', 'with a logo or text print'], Animal: ['leopard print', 'zebra print', 'animal print'], 'Colour-block': ['colour-block', 'with blocks of different colours'], Textured: ['cable knit', 'quilted', 'textured'] };
const OTHER = { Landscape: ['landscape with mountains', 'beach and sea', 'forest'], Building: ['building', 'city street', 'monument'], Food: ['meal on a plate', 'drink in a glass'], Room: ['room with furniture', 'kitchen'], Animal: ['dog', 'cat'], Vehicle: ['car', 'bicycle'], Screen: ['screenshot of a phone', 'page of text'], Plant: ['potted plant', 'flowers in a vase'], Device: ['laptop computer', 'phone', 'book'] };
const COLOURS = { black: ['black'], white: ['white', 'bright white'], grey: ['grey', 'charcoal grey', 'light grey'], cream: ['cream', 'off-white', 'ivory'], beige: ['beige', 'sand coloured', 'khaki beige'], camel: ['camel', 'tan', 'cognac'], brown: ['brown', 'dark brown'], navy: ['navy blue', 'dark navy'], blue: ['blue', 'royal blue', 'denim blue'], lightblue: ['light blue', 'sky blue', 'pale blue'], teal: ['teal', 'turquoise'], green: ['green'], olive: ['olive green', 'army green'], yellow: ['yellow', 'mustard yellow'], orange: ['orange'], red: ['red'], burgundy: ['burgundy', 'maroon'], pink: ['pink'], purple: ['purple', 'lavender'], gold: ['gold', 'golden metal'], silver: ['silver', 'steel metal'], multi: ['multicolour', 'many different colours'] };
// what kind of photo it is: clothes on a person are taken apart into pieces, a single piece is named as a whole
const SCENE = { worn: ['a person wearing an outfit', 'a full body photo of a person wearing clothes', 'a mirror selfie of an outfit', 'a man wearing clothes', 'a woman wearing clothes'], single: ['a single piece of clothing on a hanger', 'one garment laid flat', 'a product photo of one item without a person', 'one pair of shoes', 'a bag', 'an accessory'], several: ['several clothes laid out next to each other', 'a flat lay of a complete outfit with shoes and accessories', 'a pile of different clothes'] };
const typeText = (w) => [w, `a photo of a ${w}`, `${w}, a fashion product`];
const fabricText = (w) => [`${w} fabric`, `clothing made of ${w}`, `a ${w} garment`];
const patternText = (w) => [`${w} clothing`, `a garment ${/^with/.test(w) ? w : `that is ${w}`}`, w];
const colourText = (w) => [w, `a ${w} garment`, `${w} coloured fashion item`];
const otherText = (w) => [w, `a photo of a ${w}`];

const { AutoTokenizer, env } = await load('@huggingface/transformers'), ort = await load('onnxruntime-node');
env.cacheDir = './cache';
await mkdir('cache', { recursive: true });
let bytes; try { bytes = await readFile('cache/text.onnx'); } catch { bytes = Buffer.from(await (await fetch(`https://huggingface.co/${REPO}/resolve/${REV}/onnx/text_model_fp16.onnx`)).arrayBuffer()); await writeFile('cache/text.onnx', bytes); }
// "basic" on purpose: the fuller optimisation crashes on this half-precision file
const session = await ort.InferenceSession.create('cache/text.onnx', { graphOptimizationLevel: 'basic' }), tokens = await AutoTokenizer.from_pretrained(REPO);
async function vector(texts) {
  const sum = new Float64Array(768);
  for (const text of texts) {
    const ids = BigInt64Array.from((await tokens([text], { padding: 'max_length', max_length: 64, truncation: true })).input_ids.data, BigInt);
    const v = (await session.run({ input_ids: new ort.Tensor('int64', ids, [1, ids.length]) })).text_embeds.data, n = Math.hypot(...v);
    for (let i = 0; i < 768; i++) sum[i] += v[i] / n;
  }
  // one byte per number is precise enough here, and makes the file eight times smaller
  const top = Math.max(...sum.map(Math.abs));
  return Buffer.from(Int8Array.from(sum, (x) => Math.round(x / top * 127)).buffer).toString('base64');
}
const out = { model: `${REPO}@${REV}`, types: {}, fabrics: {}, patterns: {}, other: {}, scene: {}, colours: {} };
for (const [cat, list] of Object.entries(TYPES)) for (const [type, words] of Object.entries(list)) out.types[`${cat}/${type}`] = await vector(words.flatMap(typeText));
for (const [k, words] of Object.entries(FABRICS)) out.fabrics[k] = await vector(words.flatMap(fabricText));
for (const [k, words] of Object.entries(PATTERNS)) out.patterns[k] = await vector(words.flatMap(patternText));
for (const [k, words] of Object.entries(OTHER)) out.other[k] = await vector(words.flatMap(otherText));
for (const [k, words] of Object.entries(SCENE)) out.scene[k] = await vector(words);
for (const [k, words] of Object.entries(COLOURS)) out.colours[k] = await vector(words.flatMap(colourText));

// every type, fabric, pattern and colour the app knows must have a description, and the other way round
const tax = await import(new URL('../js/taxonomy.js', import.meta.url).href);
const want = tax.CATEGORIES.flatMap((c) => c.types.map((t) => `${c.id}/${t}`)), have = Object.keys(out.types);
const gaps = [...want.filter((t) => !have.includes(t)), ...have.filter((t) => !want.includes(t)), ...tax.FABRICS.filter((f) => f !== 'Other' && !out.fabrics[f]), ...tax.PATTERNS.filter((p) => !out.patterns[p]), ...tax.COLORS.filter((c) => !out.colours[c.id]).map((c) => c.id)];
if (gaps.length) throw new Error(`Descriptions and js/taxonomy.js do not match: ${gaps.join(', ')}`);
await writeFile(new URL('../models/labels.json', import.meta.url), JSON.stringify(out));
console.log(`${have.length} types, ${Object.keys(out.fabrics).length} fabrics, ${Object.keys(out.patterns).length} patterns written to models/labels.json`);
