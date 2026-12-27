// Today answers one question: what do I wear? The planned outfit if there is one, otherwise the best the closet offers.
import { h, icon, titleRow, board, ribbon, toast, fmt, itemTile, empty, bodyOrder } from '../ui.js';
import { state, plan, outfit, item, itemsOf, logWear, today, wornOf, daysBetween, save, remove, uid, notify } from '../db.js';
import { suggest, judge, nameFor, readiness } from '../suggest.js';
import { weather, weatherLine } from '../weather.js';
import { seasonNow } from '../taxonomy.js';
import { styleOutfits, hasKey } from '../ai.js';
import { loadSample } from '../sample.js';
import { refresh } from '../app.js';
import { waitingCard } from '../sorting.js';
import { inApp } from '../native.js';

let wx, wxAsked = false, ideas = null, ideasKey = '', index = 0, asked = null, asking = false, askText = '';

/** The day's conditions, shared with other screens so every score is judged against the same day. */
export const getDay = () => ({ season: seasonNow(), temp: wx?.temp ?? null, rain: wx?.rain ?? false });

export function render() {
  if (!wxAsked) { wxAsked = true; weather().then((w) => { if (w) { wx = w; ideas = null; refresh(); } }); }
  const ctx = getDay(), day = fmt.long(), line = weatherLine(wx);
  const sub = [day, line].filter(Boolean).join(' · ');
  const icons = [h('a', { class: 'btn icon-only quiet', href: '#/stats', 'aria-label': 'Stats' }, icon('chart')), h('a', { class: 'btn icon-only quiet', href: '#/settings', 'aria-label': 'Settings' }, icon('sliders'))];

  if (!state.items.length) {
    return h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--gap)' } }, titleRow('Today', sub, ...icons), waitingCard(),
      h('div', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '16px' } },
        h('h2', null, 'Your closet is empty'),
        h('p', { class: 'muted' }, 'Photograph your clothes one piece at a time, or a whole outfit at once. Drape names each piece, files it by category, colour and fabric, and from then on suggests what to wear each morning.'),
        h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#/scan' }, icon('camera'), 'Scan your first piece'),
          h('button', { class: 'btn', onclick: async (e) => { const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Loading photos'; try { await loadSample(); toast('Sample closet loaded. Remove it any time in Settings.'); } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = 'Try a sample closet'; } } }, 'Try a sample closet'))));
  }
  const ready = readiness();
  if (!ready.ready) {
    return h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--gap)' } }, titleRow('Today', sub, ...icons), waitingCard(),
      h('div', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '12px' } }, h('h2', null, 'Almost enough for a first outfit'),
        h('p', { class: 'muted' }, `${fmt.plural(state.items.length, 'piece')} so far. An outfit needs these:`),
        h('div', { class: 'row' }, ready.steps.map((s) => h('span', { class: `pill ${s.done ? 'good' : ''}` }, s.done ? icon('check', 12) : null, s.label))),
        h('a', { class: 'btn primary', href: '#/scan', style: { justifySelf: 'start' } }, icon('camera'), 'Scan another piece')));
  }

  // suggestions are kept until the closet, the wear log or the weather changes, so a redraw never reshuffles them
  const key = [today(), state.items.length, state.items.filter((i) => i.status === 'laundry').length, ctx.temp].join('|');
  if (!ideas || ideasKey !== key) { ideas = suggest(ctx, 4); ideasKey = key; index = 0; }

  // first comes what is already decided: what was logged as worn today, else what was planned; then the suggestions
  const planned = outfit(plan(today())?.outfitId), wornNow = state.wears.find((w) => w.date === today());
  const lead = wornNow ? { kind: 'worn', wearId: wornNow.id, outfitId: wornNow.outfitId, items: wornNow.itemIds.map(item).filter(Boolean) }
    : planned ? { kind: 'plan', outfitId: planned.id, items: itemsOf(planned) } : null;
  const count = ideas.length + (lead ? 1 : 0);
  if (index >= count) index = 0;
  const idea = ideas[lead ? index - 1 : index];
  const pick = lead && index === 0 ? { ...lead, name: outfit(lead.outfitId)?.name || null, ...judge(lead.items, ctx) } : idea && { ...idea, kind: 'idea', name: null };
  const waiting = state.items.filter((i) => i.status !== 'laundry').map((i) => ({ i, d: wornOf(i.id).last ? daysBetween(wornOf(i.id).last) : 999 })).filter((x) => x.d >= 45).sort((a, b) => b.d - a.d).slice(0, 10);
  const wash = state.items.filter((i) => i.status === 'laundry');

  return h('div', null, titleRow('Today', sub, ...icons),
    h('div', { class: 'today' },
      pick ? pickCard(pick, count) : h('div', { class: 'card' }, empty('Nothing clean makes a full outfit right now.', h('a', { class: 'btn', href: '#/closet' }, 'Open the closet'))),
      h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--gap)' } },
        waitingCard(),
        !inApp && stylistCard(ctx, line), // the stylist is Claude, which needs a key and the internet
        moreIdeas(Boolean(lead), count),
        waiting.length ? h('div', { class: 'card' }, h('div', { class: 'spread', style: { marginBottom: '10px' } }, h('h2', null, 'Waiting to be worn'), h('span', { class: 'muted small' }, 'Not worn in 45 days or more')),
          h('div', { class: 'strip' }, waiting.map(({ i }) => itemTile(i, { sub: false })))) : null,
        wash.length ? h('div', { class: 'card spread' }, h('div', null, h('h2', null, `${fmt.plural(wash.length, 'piece')} in the wash`), h('p', { class: 'muted small' }, 'Left out of suggestions until marked clean.')),
          h('button', { class: 'btn', onclick: async () => { for (const i of wash) await save('items', { ...i, status: 'clean' }, { silent: true }); notify(); toast('All marked clean'); } }, 'All clean')) : null)));
}

/** The other outfits for today, so the choice is visible and not only behind the shuffle button. */
function moreIdeas(planned, count) {
  const rows = ideas.map((o, k) => ({ o, at: planned ? k + 1 : k })).filter((r) => r.at !== index).slice(0, 3);
  if (!rows.length) return null;
  return h('div', { class: 'card' }, h('div', { class: 'spread', style: { marginBottom: '2px' } }, h('h2', null, 'More ideas for today'), h('span', { class: 'muted small' }, `${count} in all`)),
    rows.map(({ o, at }) => { const items = bodyOrder(o.items); return h('button', { class: 'idea', onclick: () => { index = at; refresh(); window.scrollTo(0, 0); } },
      h('span', { class: 'grow' }, h('span', { class: 'clip', style: { display: 'block', fontWeight: 500 } }, nameFor(items)), h('span', { class: 'muted small' }, `${fmt.plural(items.length, 'piece')} · match ${o.score}`)),
      h('span', { class: 'day-thumbs' }, items.slice(0, 4).map((i) => h('span', null, h('img', { class: 'ph', src: i.thumb, alt: '' })))), ribbon(items)); }));
}

function pickCard(pick, count) {
  const items = bodyOrder(pick.items), ids = items.map((i) => i.id);
  const wornToday = state.wears.some((w) => w.date === today() && (pick.outfitId ? w.outfitId === pick.outfitId : ids.every((id) => w.itemIds.includes(id))));
  const name = pick.name || nameFor(items);
  return h('div', { class: 'card pick' },
    h('div', { class: 'spread' }, h('div', { class: 'grow' }, h('h2', null, name), h('p', { class: 'muted small' }, pick.kind === 'worn' ? 'What you are wearing today' : pick.kind === 'plan' ? 'Planned for today' : `Suggested from your closet · match ${pick.score} of 100`)),
      count > 1 && h('button', { class: 'btn icon-only', 'aria-label': 'Show another outfit', onclick: () => { index = (index + 1) % count; refresh(); } }, icon('shuffle'))),
    board(items, { link: true }), ribbon(items),
    h('ul', { class: 'why' }, [...pick.good.slice(0, 3), ...pick.bad.slice(0, 1)].map((t) => h('li', null, t))),
    h('div', { class: 'pick-actions' },
      h('button', { class: 'btn primary big', disabled: wornToday || null, onclick: async () => { await logWear(ids, pick.outfitId || null); toast('Logged. Have a good day.'); } }, wornToday ? 'Wearing this today' : 'Wear this today'),
      h('a', { class: 'btn big', href: pick.outfitId ? `#/build/${pick.outfitId}` : `#/build?items=${ids.join(',')}` }, icon('edit'), 'Change'),
      !pick.outfitId && h('button', { class: 'btn big icon-only', 'aria-label': 'Save as outfit', onclick: async () => {
        await save('outfits', { id: uid(), name, occasion: 'Casual', itemIds: ids, notes: '', favorite: false, source: 'suggested', createdAt: Date.now() }); toast('Saved to your outfits');
      } }, icon('heart'))),
    pick.kind === 'worn' && h('p', { class: 'muted small' }, 'Changed your mind? ', h('button', { class: 'link', onclick: async () => { await remove('wears', pick.wearId); toast('Removed from today'); } }, 'Undo the log')));
}

function stylistCard(ctx, line) {
  const input = h('input', { class: 'input', placeholder: 'Dinner on Friday, smart but warm', 'aria-label': 'Ask the stylist', value: askText, oninput: (e) => { askText = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') go(); } });
  async function go() {
    if (asking) return; asking = true; refresh();
    try { asked = await styleOutfits({ request: askText.trim(), weather: line, season: ctx.season }); if (!asked.outfits.length) toast('The stylist found no full outfit for that.'); }
    catch (err) { toast(err.message); }
    asking = false; refresh();
  }
  const byId = (ids) => ids.map((id) => state.items.find((i) => i.id === id)).filter(Boolean);
  return h('div', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '12px' } },
    h('div', null, h('h2', null, 'Ask the stylist'), h('p', { class: 'muted small' }, 'Say where you are going. Claude styles outfits from your own closet.')),
    hasKey()
      ? h('div', { class: 'ask' }, input, h('button', { class: 'btn primary', disabled: asking || null, onclick: go }, icon('sparkle'), asking ? 'Styling' : 'Style me'))
      : h('p', { class: 'notice' }, 'This needs a Claude API key. ', h('a', { class: 'link', href: '#/settings' }, 'Add one in Settings'), '. The daily suggestion above works without it.'),
    asking ? h('div', { class: 'bar', style: { width: '100%' } }) : null,
    asked?.outfits.length ? h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '10px' } }, asked.outfits.map((o) => {
      const items = bodyOrder(byId(o.item_ids));
      return h('a', { class: 'outfit-card', href: `#/build?items=${o.item_ids.join(',')}&name=${encodeURIComponent(o.name)}&occ=${o.occasion}` },
        h('div', { class: 'day-thumbs' }, items.slice(0, 7).map((i) => h('span', null, h('img', { class: 'ph', src: i.thumb, alt: i.name })))),
        ribbon(items), h('span', { class: 'name' }, o.name), h('span', { class: 'meta' }, o.why));
    })) : null,
    asked?.missing?.length ? h('p', { class: 'muted small' }, `Would open up more outfits: ${asked.missing.join(', ')}.`) : null);
}
