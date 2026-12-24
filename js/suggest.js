// The on-device stylist: builds outfits from the closet and says why they work. No network needed.
import { state, wornOf, daysBetween } from './db.js';
import { COLOR, FORMALITY, slotOf, seasonNow } from './taxonomy.js';

const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const BOLD = (i) => i.pattern && !['Solid', 'Textured'].includes(i.pattern);
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

/** How warm an outfit should be for the day: 1 (very light) to 5 (very warm). */
export function targetWarmth(ctx) {
  if (ctx.temp != null) return ctx.temp < 4 ? 5 : ctx.temp < 11 ? 4 : ctx.temp < 17 ? 3 : ctx.temp < 23 ? 2 : 1;
  return { Winter: 4, Autumn: 3, Spring: 3, Summer: 1 }[ctx.season || seasonNow()];
}

/** Scores a set of pieces from 0 to 100 and explains the score in plain sentences (good news first). */
export function judge(items, ctx = {}) {
  const good = [], bad = []; let score = 60;
  const by = (slot) => items.filter((i) => slotOf(i) === slot);
  const main = items.filter((i) => ['top', 'bottom', 'onepiece', 'layer'].includes(slotOf(i)));

  // what is missing
  const hasBody = by('onepiece').length || (by('top').length && by('bottom').length);
  if (!hasBody) { bad.push(by('top').length ? 'Needs a bottom' : by('bottom').length ? 'Needs a top' : 'Start with a top and a bottom, or a one-piece'); score -= 25; }
  if (hasBody && !by('shoes').length) { bad.push('No shoes yet'); score -= 6; }

  // colour: neutrals go with anything; accents should be one, or two that sit together or opposite
  const names = [...new Set(items.map((i) => i.colors?.[0]).filter(Boolean))];
  const accents = names.map((n) => COLOR[n]).filter((c) => c && c.hue != null);
  const groups = []; for (const c of accents) if (!groups.some((g) => hueGap(g.hue, c.hue) < 25)) groups.push(c);
  if (names.includes('multi')) { /* a print carries its own palette */ }
  else if (items.length < 2) { /* one piece is not a palette yet */ }
  else if (names.length && !groups.length) { good.push(names.length === 1 ? `All ${lower(COLOR[names[0]].label)}: one colour head to toe` : 'A neutral palette, easy to wear'); score += 12; }
  else if (groups.length === 1) { good.push(`${groups[0].label} is the one accent against neutrals`); score += 16; }
  else if (groups.length === 2) {
    const gap = hueGap(groups[0].hue, groups[1].hue);
    if (gap <= 60) { good.push(`${groups[0].label} and ${lower(groups[1].label)} sit side by side on the colour wheel`); score += 10; }
    else if (gap >= 150) { good.push(`${groups[0].label} and ${lower(groups[1].label)} are opposites, a bold pairing`); score += 6; }
    else { bad.push(`${groups[0].label} and ${lower(groups[1].label)} compete; swap one for a neutral`); score -= 12; }
  } else if (groups.length > 2) { bad.push(`${groups.length} accent colours at once is busy`); score -= 18; }

  // pattern
  const bold = main.filter(BOLD);
  if (bold.length >= 2) { bad.push(`${bold[0].pattern} with ${lower(bold[1].pattern)}: two patterns fight`); score -= 10; }
  else if (bold.length === 1 && main.length > 1) { good.push(`The ${lower(bold[0].pattern)} piece stands out against plain ones`); score += 4; }

  // formality: pieces within one step of each other read as one outfit
  const f = items.filter((i) => i.formality && slotOf(i) !== 'extra').map((i) => i.formality);
  if (f.length > 1) {
    const lo = Math.min(...f), hi = Math.max(...f);
    if (hi - lo <= 1) { good.push(`Consistently ${lower(FORMALITY[Math.round((lo + hi) / 2) - 1])}`); score += 10; }
    else if (hi - lo >= 3) { bad.push(`${FORMALITY[hi - 1]} pieces with ${lower(FORMALITY[lo - 1])} ones do not match`); score -= 14; }
  }

  // warmth against the day
  if (hasBody) {
    const want = targetWarmth(ctx), core = Math.max(...main.map((i) => i.warmth || 3)), layer = by('layer').length ? 1 : 0;
    const have = Math.min(5, core + (layer && core < 5 ? 0.5 : 0)), diff = have - want;
    const day = ctx.temp != null ? `${ctx.temp}°` : lower(ctx.season || seasonNow());
    if (Math.abs(diff) <= 1) { good.push(`Right weight for ${day}`); score += 8; }
    else if (diff < 0) { bad.push(`Too light for ${day}${by('layer').length ? '' : ': add a layer'}`); score -= 8 * Math.abs(diff); }
    else { bad.push(`Too warm for ${day}`); score -= 6 * diff; }
    if (ctx.rain && items.some((i) => ['Suede', 'Silk', 'Satin', 'Velvet'].includes(i.fabric))) { bad.push('Rain is likely: suede and silk will suffer'); score -= 6; }
  }
  const season = ctx.season || seasonNow(), off = main.filter((i) => i.seasons?.length && !i.seasons.includes(season));
  if (off.length) score -= 5 * off.length;

  if (ctx.occasion) {
    const fit = items.filter((i) => i.occasions?.includes(ctx.occasion)).length;
    if (fit >= Math.ceil(items.length * 0.6)) { good.push(`Suited to ${lower(ctx.occasion)}`); score += 8; } else score -= 8;
  }

  // rotation: reward what has been waiting, hold back what was just worn
  const rest = items.map((i) => wornOf(i.id).last).map((d) => (d ? daysBetween(d) : 60));
  if (rest.some((d) => d <= 1)) score -= 10;
  else if (rest.length && Math.min(...rest) >= 21) { good.push('None of this has been worn in three weeks'); score += 6; }
  if (items.some((i) => i.status === 'laundry')) { bad.push('One piece is in the wash'); score -= 20; }

  return { score: Math.max(0, Math.min(100, Math.round(score))), good, bad };
}

const sample = (list, n) => (list.length <= n ? list : [...list].sort(() => Math.random() - 0.5).slice(0, n));
const pickBest = (pool, base, ctx) => pool.map((p) => ({ p, s: judge([...base, p], ctx).score + Math.random() * 3 })).sort((a, b) => b.s - a.s)[0]?.p;

/** Up to `n` outfits for the day, best first. `must` pins pieces that have to be in every outfit; `locked` likewise. */
export function suggest(ctx = {}, n = 3, must = []) {
  const clean = state.items.filter((i) => i.status !== 'laundry' && !must.includes(i));
  const pool = (slot) => clean.filter((i) => slotOf(i) === slot);
  const fixed = (slot) => must.filter((i) => slotOf(i) === slot);
  const tops = fixed('top').length ? fixed('top') : sample(pool('top'), 10), bottoms = fixed('bottom').length ? fixed('bottom') : sample(pool('bottom'), 10);
  const ones = fixed('onepiece').length ? fixed('onepiece') : sample(pool('onepiece'), 6);
  const bases = [];
  if (!fixed('onepiece').length) for (const t of tops) for (const b of bottoms) bases.push([t, b]);
  if (!fixed('top').length && !fixed('bottom').length) for (const o of ones) bases.push([o]);
  const want = targetWarmth(ctx), out = [];
  for (const base of bases) {
    let set = [...base, ...must.filter((m) => !base.includes(m))];
    for (const slot of ['shoes', 'layer', 'bag', 'head']) {
      if (set.some((i) => slotOf(i) === slot)) continue;
      if (slot === 'layer' && Math.max(...set.map((i) => i.warmth || 3)) >= want) continue;
      if (slot === 'head' && want < 5) continue;
      const best = pickBest(pool(slot), set, ctx);
      if (best && (slot === 'shoes' || judge([...set, best], ctx).score >= judge(set, ctx).score)) set.push(best);
    }
    if (want >= 4 && !set.some((i) => i.type === 'Scarf')) { const scarf = pool('extra').find((i) => i.type === 'Scarf'); if (scarf && judge([...set, scarf], ctx).score >= judge(set, ctx).score - 2) set.push(scarf); }
    const verdict = judge(set, ctx);
    out.push({ itemIds: set.map((i) => i.id), items: set, ...verdict });
  }
  out.sort((a, b) => b.score - a.score);
  // variety: do not show the same top or one-piece twice, nor an outfit that is already on the list
  const seen = new Set(), picked = [];
  for (const o of out) {
    const lead = o.items.find((i) => ['top', 'onepiece'].includes(slotOf(i)))?.id, key = [...o.itemIds].sort().join();
    if (seen.has(key) || (seen.has(lead) && !must.some((m) => m.id === lead))) continue;
    seen.add(key); seen.add(lead); picked.push(o);
    if (picked.length >= n) break;
  }
  return picked;
}

/** A short name from the two pieces that define the outfit. */
export function nameFor(items) {
  const lead = items.find((i) => slotOf(i) === 'onepiece') || items.find((i) => slotOf(i) === 'top') || items.find((i) => slotOf(i) === 'layer') || items[0];
  const second = items.find((i) => i !== lead && ['bottom', 'shoes'].includes(slotOf(i)));
  // a piece with no type is called by its name, which already starts with its colour ("Brown top")
  const short = (i) => { const noun = (i.type || i.name || 'piece').toLowerCase(), colour = COLOR[i.colors?.[0]]?.label; return colour && !noun.startsWith(colour.toLowerCase()) ? `${colour} ${noun}` : noun.charAt(0).toUpperCase() + noun.slice(1); };
  return lead ? [short(lead), second && short(second).toLowerCase()].filter(Boolean).join(' with ') : 'New outfit';
}
/** What the closet needs before outfits can be suggested. */
export function readiness() {
  const has = (slot) => state.items.some((i) => slotOf(i) === slot);
  const steps = [{ label: 'A top', done: has('top') || has('onepiece') }, { label: 'A bottom', done: has('bottom') || has('onepiece') }, { label: 'Shoes', done: has('shoes') }];
  return { steps, ready: steps[0].done && steps[1].done };
}
