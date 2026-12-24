// Claude does two jobs here: reading a photo into catalogue entries, and styling outfits from the catalogue.
// Requests go straight from this device to the Anthropic API with the key saved in Settings. The SDK is loaded
// only when one of these is first used, so the app starts fast and works without it.
import { settings, state, wornOf } from './db.js';
import { CATEGORIES, COLORS, FABRICS, PATTERNS, SEASONS, OCCASIONS, FORMALITY, WARMTH, CAT } from './taxonomy.js';
import { draw, toBlob, toBase64, resizedSize } from './image.js';

export const MODELS = [
  { id: 'claude-opus-5-6', label: 'Claude Opus 5.6', note: 'Most accurate (default)' },
  { id: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6', note: 'Faster, about half the cost' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'Fastest and cheapest' },
];
export const hasKey = () => Boolean(settings.get().apiKey);

export class AIError extends Error { constructor(kind, message) { super(message); this.kind = kind; } }

const str = { type: 'string' }, int = { type: 'integer' };
const oneOf = (values) => ({ type: 'string', enum: values });
const listOf = (values) => ({ type: 'array', items: oneOf(values) });
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

const ITEM_FIELDS = {
  name: str, category: oneOf(CATEGORIES.map((c) => c.id)), type: str,
  colors: listOf(COLORS.map((c) => c.id)), primary_hex: str,
  pattern: oneOf(PATTERNS), fabric: oneOf(FABRICS), seasons: listOf(SEASONS), occasions: listOf(OCCASIONS),
  formality: int, warmth: int, brand: str,
};
const SCAN_SCHEMA = obj({
  photo_kind: oneOf(['single_item', 'outfit_worn', 'several_items', 'no_clothing']),
  outfit_name: str,
  items: { type: 'array', items: obj({ ...ITEM_FIELDS, box: obj({ x1: int, y1: int, x2: int, y2: int }), existing_id: str, confidence: oneOf(['high', 'medium', 'low']) }) },
});
const STYLE_SCHEMA = obj({
  outfits: { type: 'array', items: obj({ name: str, item_ids: { type: 'array', items: str }, occasion: oneOf(OCCASIONS), why: str }) },
  missing: { type: 'array', items: str },
});

const VOCAB = `Categories and their usual types:
${CATEGORIES.map((c) => `- ${c.id}: ${c.types.join(', ')}`).join('\n')}
Formality is 1 to 5: ${FORMALITY.map((f, i) => `${i + 1} ${f}`).join(', ')}.
Warmth is 1 to 5: ${WARMTH.map((f, i) => `${i + 1} ${f}`).join(', ')}.`;

const SCAN_SYSTEM = `You catalogue clothes for a personal wardrobe app. The owner photographs either one item (laid flat, on a hanger, held up) or a whole outfit being worn, and the app files each piece in their digital closet, where they later filter by colour, fabric, season and occasion and combine pieces into outfits. Accurate, consistent labels are what make those filters useful.

The photo may also be an everyday or travel picture rather than a deliberate scan. When there are people in it, catalogue what the main subject is wearing (the person the photo is clearly of, usually the largest and most central) and leave everyone else out. If nobody's clothing can be made out (a landscape, a meal, a distant crowd, a face-only close-up), return no_clothing. List only pieces you can see enough of to recognise again; a piece that is mostly hidden is better left out than guessed.

For every separate wearable piece you can see (garments, shoes, bags, jewellery, accessories), return one entry. Skip underwear that is not meant to be seen, and anything that is not worn. A pair of shoes, a pair of earrings or a matching suit worn together is one entry.

${VOCAB}

Field notes:
- name: how the owner would refer to it, 2 to 5 words, colour first, sentence case, no brand. For example "Navy wool blazer", "White leather trainers".
- type: prefer one of the usual types for the category; use another short noun only if none fits.
- colors: the main colour first, then at most two more that cover a real share of the piece. Use multi only for prints with no dominant colour.
- primary_hex: the main colour as you see it on the fabric, as #rrggbb, correcting for obvious lighting casts.
- fabric: your best reading of the material from its texture, drape and sheen. Choose Other only when you truly cannot tell.
- seasons and occasions: every one the piece is reasonable for; a plain T-shirt is all four seasons.
- brand: only when a logo or label is legible in the photo; otherwise an empty string.
- box: the piece's bounding box in absolute pixels of the image as given (origin top left), fully containing the piece and tight around it. For a worn outfit, boxes of neighbouring pieces will overlap a little; that is fine.
- existing_id: the owner's current closet is listed with the photo, and after it any pieces already found in other photos taken in this same session. If a piece in the photo is clearly one of those (the same garment: same kind of piece, colour, fabric and details), give its id exactly as listed, so the app asks the owner to confirm instead of filing a duplicate; otherwise an empty string. When unsure, leave it empty.
- confidence: how sure you are of the category and type.

photo_kind says what the photo is. outfit_name is a short name for the whole look when it is an outfit being worn or laid out together, otherwise an empty string. If there is no clothing in the photo, return no_clothing and an empty items list.`;

const STYLE_SYSTEM = `You are the stylist inside a personal wardrobe app. You are given the owner's closet as a list of pieces with ids, what they have worn lately, the day's conditions and what they asked for. Compose outfits only from those pieces.

Each outfit needs a top and a bottom or a one-piece, plus shoes when the closet has suitable ones; add a layer, bag or accessories when they help. Pieces marked "in the wash" are unavailable. Favour pieces that have not been worn lately when the choice is otherwise equal, and match the weather and occasion given. Make the outfits meaningfully different from each other.

For each outfit give a short name, the item ids, the occasion it suits best, and in "why" one or two plain sentences on why it works (colour, proportion, texture, occasion), written to the owner as "you". In "missing", name up to three specific pieces that would make noticeably more outfits possible from this closet, each as a short phrase, or leave it empty if the closet is well rounded.`;

async function run({ system, content, schema, effort = 'medium' }) {
  const s = settings.get();
  if (!s.apiKey) throw new AIError('nokey', 'Add your Claude API key in Settings to use this.');
  if (!navigator.onLine) throw new AIError('offline', 'You are offline. This needs an internet connection.');
  const { Anthropic, jsonSchemaOutputFormat, betaJSONSchemaOutputFormat } = await import('./vendor/anthropic.js');
  const client = new Anthropic({ apiKey: s.apiKey, dangerouslyAllowBrowser: true });
  const base = { model: s.model, max_tokens: 16000, system, messages: [{ role: 'user', content }] };
  let lastStop = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let res;
    try {
      // Haiku has no server-side refusal fallback; Opus and Sonnet opt in, so a declined request is re-run for us.
      res = s.model === 'claude-haiku-5-5'
        ? await client.messages.parse({ ...base, output_config: { effort, format: jsonSchemaOutputFormat(schema) } })
        : await client.beta.messages.parse({ ...base, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', output_config: { effort, format: betaJSONSchemaOutputFormat(schema) } });
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) throw new AIError('auth', 'The API key was not accepted. Check it in Settings.');
      if (err instanceof Anthropic.PermissionDeniedError) throw new AIError('auth', 'This API key may not use the chosen model. Pick another model in Settings.');
      if (err instanceof Anthropic.RateLimitError) throw new AIError('busy', 'Claude is rate limited right now. Try again in a minute.');
      if (err instanceof Anthropic.BadRequestError) throw new AIError('bad', `Claude could not take this request: ${err.message}`);
      if (err instanceof Anthropic.APIConnectionError) throw new AIError('offline', 'Could not reach Claude. Check your connection.');
      if (err instanceof Anthropic.APIError) throw new AIError('api', `Claude returned an error (${err.status}). Try again.`);
      if (attempt === 0) continue; // the reply did not parse against the schema: one more try
      throw new AIError('parse', 'Claude answered in a form the app could not read. Try again.');
    }
    lastStop = res.stop_reason;
    if (res.stop_reason === 'end_turn' && res.parsed_output) return res.parsed_output;
    if (res.stop_reason === 'schema_enforcement_failed' && attempt === 0) continue;
    break;
  }
  throw new AIError(lastStop === 'refusal' ? 'refusal' : 'parse', lastStop === 'refusal' ? 'Claude declined to read this photo.' : 'Claude did not finish its answer. Try again.');
}

const closetLines = (withWear = false) => state.items.map((i) => {
  const w = wornOf(i.id);
  return [i.id, i.name, CAT[i.category]?.id, i.type, (i.colors || []).join('/'), i.fabric, i.pattern !== 'Solid' ? i.pattern : null,
    withWear ? `formality ${i.formality || 3}` : null, withWear ? `warmth ${i.warmth || 3}` : null,
    withWear ? (i.seasons || []).join('/') : null, withWear ? (i.occasions || []).join('/') : null,
    withWear ? (w.last ? `last worn ${w.last}` : 'never worn') : null, withWear && i.status === 'laundry' ? 'in the wash' : null].filter(Boolean).join(' | ');
}).join('\n');

/**
 * Reads a photo. `bitmap` is the decoded picture. Returns the answer with every box converted to the bitmap's own
 * pixels as {x, y, w, h}, whatever size the picture was sent at.
 */
const line = (i) => [i.id, i.name, i.category, i.type, (i.colors || []).join('/'), i.fabric, i.pattern !== 'Solid' ? i.pattern : null].filter(Boolean).join(' | ');

export async function scanPhoto(bitmap, session = []) {
  const [w, h] = resizedSize(bitmap.width, bitmap.height);
  const data = await toBase64(await toBlob(draw(bitmap, { width: w, height: h }), 0.88));
  const out = await run({
    system: SCAN_SYSTEM, schema: SCAN_SCHEMA,
    content: [
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
      { type: 'text', text: `The image is ${w} by ${h} pixels.\n\nThe owner's closet so far (id | name | category | type | colours | fabric):\n${closetLines() || '(empty)'}${session.length ? `\n\nFound in other photos of this session, not saved yet:\n${session.map(line).join('\n')}` : ''}` },
    ],
  });
  return tidy(out, w, h, bitmap, session);
}

/**
 * Makes a reading safe to use: boxes (given in the pixels of a w x h picture) become {x, y, w, h} in the pixels of
 * `bitmap`, numbers are kept in range, and a match that points at nothing is dropped. Used for Claude's live answers
 * and for sorted results that arrive as a file.
 */
export function tidy(out, w, h, bitmap, session = []) {
  const kx = bitmap.width / w, ky = bitmap.height / h, clamp = (v, max) => Math.max(0, Math.min(max, v));
  for (const it of out.items) {
    const x1 = clamp(Math.min(it.box.x1, it.box.x2), w), x2 = clamp(Math.max(it.box.x1, it.box.x2), w);
    const y1 = clamp(Math.min(it.box.y1, it.box.y2), h), y2 = clamp(Math.max(it.box.y1, it.box.y2), h);
    it.box = x2 - x1 < 12 || y2 - y1 < 12 ? { x: 0, y: 0, w: bitmap.width, h: bitmap.height } : { x: x1 * kx, y: y1 * ky, w: (x2 - x1) * kx, h: (y2 - y1) * ky };
    it.formality = clamp(it.formality || 3, 5) || 1; it.warmth = clamp(it.warmth || 3, 5) || 1;
    if (!/^#[0-9a-f]{6}$/i.test(it.primary_hex)) it.primary_hex = null;
    if (it.existing_id && !state.items.some((i) => i.id === it.existing_id) && !session.some((i) => i.id === it.existing_id)) it.existing_id = '';
  }
  return out;
}

/** Asks for outfits from the closet. `ctx` carries the weather, the season and the owner's own words. */
export async function styleOutfits({ request, weather, season, count = 3 }) {
  const out = await run({
    system: STYLE_SYSTEM, schema: STYLE_SCHEMA,
    content: `Closet (id | name | category | type | colours | fabric | pattern | formality | warmth | seasons | occasions | last worn):\n${closetLines(true)}\n\nToday: ${new Date().toDateString()}, ${season}${weather ? `, ${weather}` : ''}.\nThe owner asks: ${request || 'Something good for today.'}\n\nGive ${count} outfits.`,
  });
  const ids = new Set(state.items.map((i) => i.id));
  out.outfits = out.outfits.map((o) => ({ ...o, item_ids: [...new Set(o.item_ids.filter((id) => ids.has(id)))] })).filter((o) => o.item_ids.length >= 2);
  return out;
}

/** A one-token request that proves the key and the model work. */
export async function testKey() {
  const s = settings.get();
  const { Anthropic } = await import('./vendor/anthropic.js');
  const client = new Anthropic({ apiKey: s.apiKey, dangerouslyAllowBrowser: true });
  try { await client.messages.create({ model: s.model, max_tokens: 16, messages: [{ role: 'user', content: 'Reply with the word ready.' }] }); return true; }
  catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new AIError('auth', 'The key was not accepted.');
    if (err instanceof Anthropic.PermissionDeniedError) throw new AIError('auth', 'This key may not use the chosen model.');
    if (err instanceof Anthropic.APIConnectionError) throw new AIError('offline', 'Could not reach Claude. Check your connection.');
    if (err instanceof Anthropic.APIError) throw new AIError('api', `Claude returned an error (${err.status}).`);
    throw err;
  }
}
