// The builder: one row per part of the body. Pick a piece in each, lock the ones you like, shuffle the rest.
import { h, fill, icon, backLink, board, ribbon, toast, itemTile, empty, fmt, photo, bodyOrder } from '../ui.js';
import { state, outfit, save, uid, item } from '../db.js';
import { SLOTS, slotOf, OCCASIONS } from '../taxonomy.js';
import { judge, suggest, nameFor } from '../suggest.js';
import { getDay } from './today.js';

export const manual = true;
let B = null;

function init(id, query) {
  const key = `${id || ''}?${query}`;
  if (B && B.key === key) return;
  const o = id ? outfit(id) : null, ids = o ? o.itemIds : (query.get('items') || '').split(',').filter(Boolean);
  B = { key, id: o?.id || null, picks: {}, extra: [], locks: new Set(), name: o?.name || query.get('name') || '', occasion: o?.occasion || query.get('occ') || 'Casual', named: Boolean(o?.name || query.get('name')) };
  for (const it of ids.map(item).filter(Boolean)) { const s = slotOf(it); if (s === 'extra') B.extra.push(it.id); else B.picks[s] = it.id; B.locks.add(s); }
  if (!o && ids.length > 1) B.locks.clear();
}
export function leave() { B = null; }
const chosen = () => [...Object.values(B.picks), ...B.extra].map(item).filter(Boolean);

export function render({ params: [id], query }) {
  init(id, query.toString() ? query : new URLSearchParams());
  if (!state.items.length) return h('div', null, backLink('#/outfits', 'Outfits'), h('h1', { style: { marginBottom: '16px' } }, 'New outfit'), empty('Outfits are built from your closet. Scan a few pieces first.', h('a', { class: 'btn primary', href: '#/scan' }, icon('camera'), 'Scan a piece')));
  const root = h('div');
  const paint = () => {
    const items = chosen(), v = judge(items, getDay());
    if (!B.named) B.name = items.length ? nameFor(items) : '';
    const nameInput = h('input', { class: 'input', value: B.name, placeholder: 'Name this outfit', 'aria-label': 'Outfit name', oninput: (e) => { B.name = e.target.value; B.named = true; } });
    const slots = SLOTS.map((slot) => {
      const pool = state.items.filter((i) => slotOf(i) === slot.id);
      if (!pool.length) return null;
      const isOn = (i) => (slot.multi ? B.extra.includes(i.id) : B.picks[slot.id] === i.id), locked = B.locks.has(slot.id);
      const ordered = [...pool].sort((a, b) => Number(isOn(b)) - Number(isOn(a)));
      return h('div', { class: 'slot' },
        h('div', { class: 'slot-head' }, h('h3', null, slot.label, ' ', h('span', { class: 'muted', style: { fontWeight: 400 } }, pool.length)),
          !slot.multi && h('button', { class: `btn quiet icon-only${locked ? ' on' : ''}`, 'aria-label': `${locked ? 'Unlock' : 'Lock'} ${slot.label}`, 'aria-pressed': String(locked), title: 'Locked rows stay put when you shuffle', onclick: () => { locked ? B.locks.delete(slot.id) : B.locks.add(slot.id); paint(); } }, icon(locked ? 'lock' : 'unlock', 16))),
        h('div', { class: 'strip' }, ordered.map((i) => itemTile(i, { sub: false, selected: isOn(i), onclick: () => {
          if (slot.multi) B.extra = isOn(i) ? B.extra.filter((x) => x !== i.id) : [...B.extra, i.id];
          else if (isOn(i)) { delete B.picks[slot.id]; B.locks.delete(slot.id); }
          else { B.picks[slot.id] = i.id; if (slot.id === 'onepiece') { delete B.picks.top; delete B.picks.bottom; } if (['top', 'bottom'].includes(slot.id)) delete B.picks.onepiece; }
          paint();
        } }))));
    });
    fill(root, backLink(B.id ? `#/outfit/${B.id}` : '#/outfits', B.id ? 'Back to outfit' : 'Outfits'),
      h('header', { class: 'title-row' }, h('div', { class: 'title-text' }, h('h1', null, B.id ? 'Edit outfit' : 'New outfit'), h('p', { class: 'sub' }, 'Tap a piece in each row. Lock what you like, then shuffle the rest.')),
        h('div', { class: 'title-actions' }, h('button', { class: 'btn', onclick: shuffle }, icon('shuffle'), 'Shuffle'))),
      h('div', { class: 'builder-live' }, items.length ? h('div', { class: 'day-thumbs grow' }, bodyOrder(items).slice(0, 6).map((i) => h('span', null, photo(i)))) : h('p', { class: 'muted grow' }, 'Nothing picked yet'), h('span', { class: 'num' }, `Match ${v.score}`)),
      h('div', { class: 'builder' },
        h('div', { class: 'builder-side' },
          items.length ? h('div', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '10px' } }, board(items), ribbon(items)) : empty('Your outfit appears here as you pick pieces.'),
          h('div', { class: 'card verdict' }, h('div', { class: 'spread' }, h('h2', null, 'Match'), h('span', { class: 'num' }, `${v.score} of 100`)),
            h('div', { class: 'meter' }, h('span', { style: { width: `${v.score}%` } })),
            h('ul', null, [...v.bad, ...v.good].slice(0, 5).map((t) => h('li', null, t)))),
          h('div', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '12px' } }, nameInput,
            h('select', { class: 'input', 'aria-label': 'Occasion', value: B.occasion, onchange: (e) => { B.occasion = e.target.value; } }, OCCASIONS.map((o) => h('option', { value: o }, o))))),
        h('div', null, h('div', { class: 'card', style: { paddingTop: '6px', paddingBottom: '6px' } }, slots),
          h('div', { class: 'sticky-bar', style: { marginTop: '16px' } },
            h('button', { class: 'btn primary', disabled: items.length < 2 || null, onclick: commit }, items.length < 2 ? 'Pick at least two pieces' : B.id ? 'Save changes' : `Save outfit · ${fmt.plural(items.length, 'piece')}`)))));
  };
  function shuffle() {
    const must = SLOTS.filter((s) => B.locks.has(s.id) && B.picks[s.id]).map((s) => item(B.picks[s.id])).filter(Boolean);
    const now = [...chosen().map((i) => i.id)].sort().join();
    const options = suggest(getDay(), 6, must).filter((o) => [...o.itemIds].sort().join() !== now);
    if (!options.length) return toast(must.length ? 'Nothing else fits with the locked pieces. Unlock one.' : 'Add more pieces to shuffle between.');
    const next = options[Math.floor(Math.random() * Math.min(3, options.length))];
    B.picks = {}; const keepExtra = B.extra; B.extra = [];
    for (const it of next.items) { const s = slotOf(it); if (s === 'extra') B.extra.push(it.id); else B.picks[s] = it.id; }
    for (const id of keepExtra) if (!B.extra.includes(id)) B.extra.push(id);
    paint();
  }
  async function commit() {
    const items = chosen(), prev = B.id ? outfit(B.id) : null, id = B.id || uid();
    await save('outfits', { ...(prev || { notes: '', favorite: false, source: 'manual', createdAt: Date.now() }), id, name: B.name.trim() || nameFor(items), occasion: B.occasion, itemIds: items.map((i) => i.id) });
    toast(prev ? 'Outfit updated' : 'Outfit saved'); B = null; location.hash = `#/outfit/${id}`;
  }
  paint();
  return root;
}
