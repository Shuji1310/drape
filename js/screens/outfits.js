// Saved outfits: the list, and one outfit with its pieces, its verdict and its wear history.
import { h, icon, titleRow, backLink, board, ribbon, empty, toast, confirmSheet, fmt, bodyOrder, sheet, catLabel, photo } from '../ui.js';
import { state, outfit, itemsOf, outfitWorn, logWear, save, deleteOutfit, photoURL, today } from '../db.js';
import { judge } from '../suggest.js';
import { OCCASIONS } from '../taxonomy.js';
import { getDay } from './today.js';

let occ = 'all';

export function outfitCard(o, attrs = {}) {
  const items = bodyOrder(itemsOf(o)), worn = outfitWorn(o.id);
  return h(attrs.onclick ? 'button' : 'a', { class: 'outfit-card', href: attrs.onclick ? null : `#/outfit/${o.id}`, ...attrs },
    // an outfit that came from a photo of you wearing it shows that photo; one built in the app shows its pieces
    o.thumb ? h('span', { class: 'outfit-photo' }, h('img', { class: 'ph', src: o.thumb, alt: '', loading: 'lazy' })) : board(items), ribbon(items), h('span', { class: 'name clip' }, o.name),
    h('span', { class: 'meta' }, [o.occasion, worn.count ? `worn ${worn.count}×` : 'not worn yet'].filter(Boolean).join(' · ')));
}

export async function render({ params: [id], path }) {
  if (path.startsWith('/outfit/')) return detail(id);
  const all = state.outfits, tabs = ['all', ...OCCASIONS.filter((o) => all.some((x) => x.occasion === o))];
  if (!tabs.includes(occ)) occ = 'all';
  const list = all.filter((o) => occ === 'all' || o.occasion === occ);
  const newBtn = h('a', { class: 'btn primary', href: '#/build' }, icon('plus'), 'New outfit');
  // past photos (trips, events): pick many at once and Drape pulls out what you wore in each
  const picker = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: (e) => { const files = [...e.target.files]; if (files.length) import('./scan.js').then((m) => m.importPhotos(files)); } });
  const fromPhotos = (label) => h('button', { class: label ? 'btn' : 'btn icon-only', 'aria-label': 'Add outfits from photos', title: 'Add outfits from photos you already have', onclick: () => picker.click() }, icon('image'), label);
  if (!all.length) {
    return h('div', null, titleRow('Outfits', 'None saved yet'),
      empty(state.items.length ? 'Combine pieces from your closet into outfits, or pick photos of yourself (past trips, events) and Drape pulls out what you wore.' : 'Outfits are built from the pieces in your closet. Scan a few first.',
        state.items.length ? newBtn : h('a', { class: 'btn primary', href: '#/scan' }, icon('camera'), 'Scan a piece'), fromPhotos('From your photos'), picker));
  }
  return h('div', null, titleRow('Outfits', `${fmt.plural(all.length, 'outfit')} saved`, fromPhotos(null), newBtn), picker,
    tabs.length > 2 ? h('div', { class: 'tabs', style: { marginBottom: '12px' } }, tabs.map((t) => h('a', { class: 'chip', href: '#/outfits', 'aria-pressed': String(occ === t), onclick: (e) => { e.preventDefault(); occ = t; import('../app.js').then((m) => m.refresh()); } },
      t === 'all' ? 'All' : t, h('span', { class: 'count' }, t === 'all' ? all.length : all.filter((o) => o.occasion === t).length)))) : null,
    h('div', { class: 'grid outfits' }, list.map((o) => outfitCard(o))));
}

async function detail(id) {
  const o = outfit(id);
  if (!o) return h('div', null, backLink('#/outfits', 'Outfits'), h('h1', null, 'This outfit was deleted'));
  const items = bodyOrder(itemsOf(o)), worn = outfitWorn(o.id), v = judge(items, getDay()), url = await photoURL(o.photo);
  const wornToday = worn.last === today();
  return h('div', null, backLink('#/outfits', 'Outfits'),
    h('div', { class: 'detail' },
      h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '10px' } }, url ? h('div', { class: 'detail-photo' }, h('img', { src: url, alt: o.name })) : board(items, { link: true }), ribbon(items)),
      h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '16px' } },
        h('div', null, h('h1', null, o.name), h('p', { class: 'sub muted' }, [o.occasion, fmt.times(worn.count).toLowerCase(), worn.last && fmt.ago(worn.last).toLowerCase()].filter(Boolean).join(' · '))),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary grow', disabled: wornToday || null, onclick: async () => { await logWear(o.itemIds, o.id); toast('Logged for today'); } }, wornToday ? 'Wearing this today' : 'Wear this today'),
          h('button', { class: 'btn', onclick: () => planSheet(o) }, icon('calendar'), 'Plan'),
          h('a', { class: 'btn icon-only', href: `#/build/${o.id}`, 'aria-label': 'Edit outfit' }, icon('edit')),
          h('button', { class: 'btn icon-only danger', 'aria-label': 'Delete outfit', onclick: async () => {
            if (!await confirmSheet({ title: `Delete ${o.name}?`, text: 'The outfit is removed from your plans. Its pieces stay in your closet.' })) return;
            location.hash = '#/outfits'; await deleteOutfit(o.id); toast('Outfit deleted');
          } }, icon('trash'))),
        h('div', { class: 'card verdict' }, h('div', { class: 'spread' }, h('h2', null, 'How it works together'), h('span', { class: 'num' }, `${v.score} of 100`)),
          h('div', { class: 'meter' }, h('span', { style: { width: `${v.score}%` } })),
          h('ul', null, [...v.good, ...v.bad].map((t) => h('li', null, t)))),
        o.notes && h('p', { class: 'muted' }, o.notes),
        h('div', { class: 'card' }, h('h2', { style: { marginBottom: '4px' } }, fmt.plural(items.length, 'piece')),
          items.map((i) => h('a', { class: 'list-row', href: `#/item/${i.id}` }, h('span', { class: 'thumb' }, photo(i)), h('span', { class: 'grow' }, h('span', { class: 'clip', style: { display: 'block', fontWeight: 500 } }, i.name), h('span', { class: 'muted small' }, catLabel(i))), icon('right', 16)))))));
}

function planSheet(o) {
  const input = h('input', { class: 'input', type: 'date', value: today(), min: today(), 'aria-label': 'Day' });
  const s = sheet({ title: `Plan ${o.name}`, body: h('div', { class: 'field' }, h('label', { for: 'plan-day' }, 'Which day'), Object.assign(input, { id: 'plan-day' })),
    actions: [h('button', { class: 'btn', onclick: () => s.close() }, 'Cancel'), h('button', { class: 'btn primary', onclick: async () => { if (!input.value) return; await save('plans', { date: input.value, outfitId: o.id }); s.close(); toast(`Planned for ${fmt.day(input.value)}`); } }, 'Plan it')] });
}
