// The week: what is planned, what was worn, and a packing list drawn from the plan.
import { h, icon, titleRow, sheet, toast, fmt, empty, photo, bodyOrder } from '../ui.js';
import { state, plan, outfit, itemsOf, save, remove, today, logWear } from '../db.js';
import { outfitCard } from './outfits.js';
import { refresh } from '../app.js';

let offset = 0;
const iso = (d) => today(d);
function weekDays(off) {
  const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + off * 7); // Monday first
  return Array.from({ length: 7 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return x; });
}
const thumbs = (items) => h('div', { class: 'day-thumbs' }, bodyOrder(items).slice(0, 5).map((i) => h('span', null, photo(i))));

export function render() {
  const days = weekDays(offset), now = today();
  const range = `${fmt.day(iso(days[0]))} to ${fmt.day(iso(days[6]))}`;
  const planned = days.map((d) => outfit(plan(iso(d))?.outfitId)).filter(Boolean);
  return h('div', null,
    titleRow('Plan', offset === 0 ? `This week, ${range}` : range,
      h('button', { class: 'btn icon-only', 'aria-label': 'Previous week', onclick: () => { offset--; refresh(); } }, icon('left')),
      offset !== 0 && h('button', { class: 'btn', onclick: () => { offset = 0; refresh(); } }, 'Today'),
      h('button', { class: 'btn icon-only', 'aria-label': 'Next week', onclick: () => { offset++; refresh(); } }, icon('right'))),
    h('div', { class: 'card week', style: { paddingTop: '4px', paddingBottom: '4px' } }, days.map((d) => {
      const date = iso(d), o = outfit(plan(date)?.outfitId), wears = state.wears.filter((w) => w.date === date), past = date < now;
      const wornItems = [...new Set(wears.flatMap((w) => w.itemIds))].map((id) => state.items.find((i) => i.id === id)).filter(Boolean);
      const wornPlan = o && wears.some((w) => w.outfitId === o.id);
      let body, action = null;
      if (wornItems.length && (past || !o || wornPlan)) {
        const named = wears.map((w) => outfit(w.outfitId)?.name).filter(Boolean)[0];
        body = [h('span', { class: 'clip', style: { fontWeight: 500 } }, named || fmt.plural(wornItems.length, 'piece')), thumbs(wornItems)];
        action = h('span', { class: 'pill good' }, 'Worn');
      } else if (o) {
        body = [h('a', { class: 'clip', href: `#/outfit/${o.id}`, style: { fontWeight: 500 } }, o.name), thumbs(itemsOf(o))];
        action = h('div', { class: 'row', style: { flexWrap: 'nowrap', gap: '4px' } },
          date === now && h('button', { class: 'btn', onclick: async () => { await logWear(o.itemIds, o.id); toast('Logged for today'); } }, 'Wore it'),
          !past && h('button', { class: 'btn quiet icon-only', 'aria-label': `Change plan for ${fmt.day(date)}`, onclick: () => pick(date) }, icon('edit', 16)));
      } else {
        body = h('span', { class: 'muted' }, past ? 'Nothing logged' : 'Nothing planned');
        action = !past && h('button', { class: 'btn', onclick: () => pick(date) }, 'Plan');
      }
      return h('div', { class: `day${date === now ? ' is-today' : ''}` },
        h('div', { class: 'day-date' }, d.toLocaleDateString('en-GB', { weekday: 'short' }), h('b', null, d.getDate())),
        h('div', { class: 'day-body' }, body), action);
    })),
    h('section', { class: 'section' }, h('div', { class: 'spread' }, h('div', null, h('h2', null, 'Packing list'), h('p', { class: 'muted small' }, 'Every piece in this week’s planned outfits, counted once.')),
      h('button', { class: 'btn', disabled: !planned.length || null, onclick: () => packing(planned) }, 'Make list')),
      !planned.length && h('p', { class: 'muted' }, 'Plan an outfit on any day above and the list builds itself.')));
}

function pick(date) {
  const current = plan(date)?.outfitId;
  if (!state.outfits.length) { const s0 = sheet({ title: `Plan ${fmt.day(date)}`, body: empty('You have no saved outfits yet.', h('a', { class: 'btn primary', href: '#/build', onclick: () => s0.close() }, 'Build one')) }); return; }
  const s = sheet({ title: `Plan ${fmt.day(date)}`, wide: true,
    body: h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' } }, state.outfits.map((o) => {
      const card = outfitCard(o, { type: 'button', onclick: async () => { await save('plans', { date, outfitId: o.id }); s.close(); toast(`${o.name} planned for ${fmt.day(date)}`); } });
      if (o.id === current) card.classList.add('on');
      return card;
    })),
    actions: current ? [h('button', { class: 'btn danger', onclick: async () => { await remove('plans', date); s.close(); } }, 'Clear this day')] : [] });
}

function packing(outfits) {
  const items = bodyOrder([...new Map(outfits.flatMap(itemsOf).map((i) => [i.id, i])).values()]);
  sheet({ title: `Packing list · ${fmt.plural(items.length, 'piece')}`,
    body: h('div', null, items.map((i) => h('label', { class: 'list-row', style: { cursor: 'pointer' } }, h('span', { class: 'thumb' }, photo(i)), h('span', { class: 'clip', style: { fontWeight: 500 } }, i.name), h('input', { type: 'checkbox', style: { width: '20px', height: '20px', accentColor: '#141414' }, 'aria-label': `Packed ${i.name}` })))) });
}
