// Small building blocks every screen shares: elements, icons, sheets, toasts, tiles.
import { settings, wornOf, daysBetween } from './db.js';
import { COLOR, CAT, slotOf, swatchOf } from './taxonomy.js';

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  let value;
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'value') value = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  const add = (kid) => { if (Array.isArray(kid)) kid.forEach(add); else if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid))); };
  kids.forEach(add);
  if (value !== undefined) el.value = value; // after the children, so a <select> finds its option
  return el;
}

/** Replaces an element's children; like h(), it flattens lists and skips empty values. */
export function fill(el, ...kids) {
  const out = []; const add = (k) => { if (Array.isArray(k)) k.forEach(add); else if (k != null && k !== false) out.push(k.nodeType ? k : document.createTextNode(String(k))); };
  kids.forEach(add); el.replaceChildren(...out); return el;
}

const PATHS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/>',
  hanger: '<path d="M10 6a2 2 0 1 1 2 2v2"/><path d="M12 10l8.6 6.1a1 1 0 0 1-.6 1.9H4a1 1 0 0 1-.6-1.9L12 10z"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3.2"/>',
  layers: '<path d="M12 3 2.5 8 12 13l9.5-5L12 3z"/><path d="m2.5 12.5 9.5 5 9.5-5"/><path d="m2.5 17 9.5 5 9.5-5"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 17v-5M13 17V8M18 17v-7"/>',
  sliders: '<path d="M4 6h8M16 6h4M4 12h2M10 12h10M4 18h8M16 18h4"/><circle cx="14" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="14" cy="18" r="2"/>',
  filter: '<path d="M3 5h18l-7 8.2V19l-4-2v-3.8L3 5z"/>',
  heart: '<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.500c0 2.300 1.500 4 3 5.500l7 7z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.300-4.300"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.600-1.700"/>',
  shuffle: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.500 3.500a2.100 2.100 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  drop: '<path d="M12 3s6 6.500 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  flip: '<path d="M3 12a9 9 0 0 1 15-6.700L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.700L3 16M3 21v-5h5"/>',
  sparkle: '<path d="M11 3l2 5.500L18.500 10.500 13 12.500 11 18l-2-5.500L3.500 10.500 9 8.500z"/><path d="M19 15v5M16.500 17.500h5"/>',
  more: '<circle cx="5" cy="12" r="1.200"/><circle cx="12" cy="12" r="1.200"/><circle cx="19" cy="12" r="1.200"/>',
};
export function icon(name, size = 18) {
  const s = h('span', { class: 'icon', 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${PATHS[name] || ''}</svg>` });
  return s;
}

// ---- words and figures
const lang = 'en-GB';
export const fmt = {
  money: (v) => new Intl.NumberFormat(lang, { style: 'currency', currency: settings.get().currency || 'EUR', minimumFractionDigits: 2 }).format(v),
  int: (v) => new Intl.NumberFormat(lang).format(v),
  day: (iso) => new Date(`${iso}T12:00`).toLocaleDateString(lang, { day: 'numeric', month: 'short' }),
  long: (d = new Date()) => d.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' }),
  ago(iso) {
    if (!iso) return 'Never worn';
    const d = daysBetween(iso);
    return d <= 0 ? 'Worn today' : d === 1 ? 'Worn yesterday' : d < 14 ? `Worn ${d} days ago` : `Worn ${fmt.day(iso)}`;
  },
  times: (n) => (n === 0 ? 'Not worn yet' : n === 1 ? 'Worn once' : `Worn ${n} times`),
  plural: (n, one, many = `${one}s`) => `${fmt.int(n)} ${n === 1 ? one : many}`,
};

// ---- toasts
export function toast(message, { action, onAction } = {}) {
  const el = h('div', { class: 'toast' }, h('span', null, message), action && h('button', { class: 'toast-act', onclick: () => { onAction?.(); el.remove(); } }, action));
  document.getElementById('toasts').append(el);
  setTimeout(() => el.remove(), action ? 6000 : 3200);
}

// ---- sheets: a bottom sheet on the phone, a centred dialog on wider screens
export function sheet({ title, body, actions = [], wide = false, onClose }) {
  const dlg = h('dialog', { class: `sheet${wide ? ' wide' : ''}`, 'aria-label': title });
  const close = () => dlg.close();
  dlg.append(
    h('header', { class: 'sheet-head' }, h('h2', null, title), h('button', { class: 'btn icon-only quiet', 'aria-label': 'Close', onclick: close }, icon('x'))),
    h('div', { class: 'sheet-body' }, body),
    actions.length ? h('footer', { class: 'sheet-foot' }, actions) : null,
  );
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); });
  document.body.append(dlg); dlg.showModal();
  return { el: dlg, close };
}
export function confirmSheet({ title, text, confirm = 'Delete', danger = true }) {
  return new Promise((resolve) => {
    let ok = false;
    const s = sheet({
      title, body: h('p', { class: 'muted' }, text), onClose: () => resolve(ok),
      actions: [h('button', { class: 'btn', onclick: () => s.close() }, 'Cancel'), h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => { ok = true; s.close(); } }, confirm)],
    });
  });
}

// ---- chips: a set of choices where one or several are on
export function chips(options, selected, onChange, { multi = true, swatches = false } = {}) {
  const set = new Set([].concat(selected ?? []));
  const wrap = h('div', { class: 'chips', role: 'group' });
  for (const opt of options) {
    const o = typeof opt === 'string' ? { id: opt, label: opt } : opt;
    const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(set.has(o.id)), onclick: () => {
      if (multi) { set.has(o.id) ? set.delete(o.id) : set.add(o.id); } else { const was = set.has(o.id); set.clear(); if (!was) set.add(o.id); }
      for (const el of wrap.children) el.setAttribute('aria-pressed', String(set.has(el.dataset.id)));
      onChange(multi ? [...set] : [...set][0] ?? null);
    } }, swatches && swatch(o.hex), o.label);
    b.dataset.id = o.id; wrap.append(b);
  }
  return wrap;
}
export const swatch = (hex) => h('span', { class: `swatch${hex ? '' : ' multi'}`, style: hex ? { background: hex } : null });

// ---- the garment tile, used in the closet grid, pickers and boards
export function photo(rec, cls = '') {
  return rec?.thumb ? h('img', { class: `ph ${rec.look === 'cut' || rec.look === 'draw' ? 'cut ' : ''}${cls}`, src: rec.thumb, alt: rec.name || '', loading: 'lazy', draggable: 'false' }) : h('span', { class: `ph empty ${cls}` });
}
export function itemTile(it, { href = `#/item/${it.id}`, sub = true, selected = false, onclick } = {}) {
  const worn = wornOf(it.id);
  const line = [it.fabric && it.fabric !== 'Other' ? it.fabric : null, worn.count ? `worn ${worn.count}×` : 'not worn yet'].filter(Boolean).join(' · ');
  const tag = onclick ? 'button' : 'a';
  return h(tag, { class: `tile${selected ? ' on' : ''}`, href: onclick ? null : href, type: onclick ? 'button' : null, onclick, 'aria-pressed': onclick ? String(selected) : null },
    h('span', { class: 'tile-ph' }, photo(it),
      it.favorite && h('span', { class: 'tile-mark', title: 'Favourite' }, icon('heart', 14)),
      it.status === 'laundry' && h('span', { class: 'tile-flag' }, 'In the wash')),
    h('span', { class: 'tile-name' }, swatch(swatchOf(it)), h('span', { class: 'clip' }, it.name)),
    sub && h('span', { class: 'tile-sub' }, line));
}

const WEIGHT = { top: 3, bottom: 3, onepiece: 6, layer: 3, shoes: 1, bag: 1, head: 1, extra: 1 };
const ORDER = ['head', 'layer', 'top', 'onepiece', 'bottom', 'shoes', 'bag', 'extra'];
export const bodyOrder = (items) => [...items].sort((a, b) => ORDER.indexOf(slotOf(a)) - ORDER.indexOf(slotOf(b)));
/** The outfit's colour ribbon: each piece's real colour, as wide as the piece is on the body. */
export function ribbon(items) {
  return h('span', { class: 'ribbon', role: 'img', 'aria-label': `Colours: ${bodyOrder(items).map((i) => COLOR[i.colors?.[0]]?.label || 'unknown').join(', ')}` },
    bodyOrder(items).map((i) => h('span', { style: { flex: WEIGHT[slotOf(i)] || 1, background: swatchOf(i) }, title: i.name })));
}
const ROWS = { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [3, 4], 8: [4, 4], 9: [4, 5], 10: [5, 5] };
/** The outfit laid out as a board: the main pieces first, in rows that always fill the width (no orphan tiles). */
export function board(items, { link = false } = {}) {
  const main = bodyOrder(items.filter((i) => ['top', 'bottom', 'onepiece', 'layer'].includes(slotOf(i))));
  const all = [...main, ...bodyOrder(items.filter((i) => !main.includes(i)))].slice(0, 10);
  const cell = (i) => h(link ? 'a' : 'span', { class: 'board-cell', href: link ? `#/item/${i.id}` : null, title: i.name }, photo(i));
  let at = 0;
  return h('div', { class: `board n${all.length}` }, (ROWS[all.length] || []).map((n) => h('div', { class: 'board-row' }, all.slice(at, (at += n)).map(cell))));
}

export const catLabel = (it) => [it.type || CAT[it.category]?.one, COLOR[it.colors?.[0]]?.label].filter(Boolean).join(' · ');

/** The title row every screen opens with. */
export function titleRow(title, sub, ...actions) {
  return h('header', { class: 'title-row' },
    h('div', { class: 'title-text' }, h('h1', null, title), sub && h('p', { class: 'sub' }, sub)),
    actions.length ? h('div', { class: 'title-actions' }, actions) : null);
}
export const backLink = (href, label) => h('a', { class: 'back', href }, icon('left', 16), label);
export function empty(text, ...actions) { return h('div', { class: 'empty' }, h('p', null, text), actions.length ? h('div', { class: 'row' }, actions) : null); }
export function field(label, control, hint) {
  const id = control.id || (control.id = `f${Math.random().toString(36).slice(2, 8)}`);
  return h('div', { class: 'field' }, h('label', { for: id }, label), control, hint && h('p', { class: 'hint' }, hint));
}
