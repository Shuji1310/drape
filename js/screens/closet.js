// Closet: every piece, with search, category tabs and filters for colour, fabric, pattern, season and occasion.
import { h, fill, icon, titleRow, itemTile, empty, chips, sheet, toast, confirmSheet, fmt } from '../ui.js';
import { state, save, wornOf, deleteItem, notify } from '../db.js';
import { CATEGORIES, COLORS, COLOR, FABRICS, PATTERNS, SEASONS, OCCASIONS } from '../taxonomy.js';
import { loadSample } from '../sample.js';
import { withLook } from '../cutout.js';

const fresh = () => ({ q: '', cat: 'all', colors: [], fabrics: [], patterns: [], seasons: [], occasions: [], status: null, fav: false, sort: 'new' });
let F = fresh(), picked = null; // picked: a Set of ids while selecting, else null
const SORTS = [{ id: 'new', label: 'Newest' }, { id: 'most', label: 'Most worn' }, { id: 'least', label: 'Least worn' }, { id: 'idle', label: 'Longest unworn' }, { id: 'price', label: 'Price' }, { id: 'name', label: 'Name' }];
const active = () => F.colors.length + F.fabrics.length + F.patterns.length + F.seasons.length + F.occasions.length + (F.status ? 1 : 0) + (F.fav ? 1 : 0);

function matches(i, skipCat = false) {
  if (!skipCat && F.cat !== 'all' && i.category !== F.cat) return false;
  if (F.q) { const hay = [i.name, i.type, i.brand, i.fabric, i.notes, ...(i.colors || []).map((c) => COLOR[c]?.label)].join(' ').toLowerCase(); if (!F.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false; }
  if (F.colors.length && !F.colors.some((c) => i.colors?.includes(c))) return false;
  if (F.fabrics.length && !F.fabrics.includes(i.fabric)) return false;
  if (F.patterns.length && !F.patterns.includes(i.pattern)) return false;
  if (F.seasons.length && !F.seasons.some((s) => i.seasons?.includes(s))) return false;
  if (F.occasions.length && !F.occasions.some((s) => i.occasions?.includes(s))) return false;
  if (F.status === 'laundry' && i.status !== 'laundry') return false;
  if (F.status === 'clean' && i.status === 'laundry') return false;
  if (F.status === 'unworn' && wornOf(i.id).count) return false;
  if (F.fav && !i.favorite) return false;
  return true;
}
function sorted(list) {
  const w = (i) => wornOf(i.id);
  const by = { new: (a, b) => b.createdAt - a.createdAt, most: (a, b) => w(b).count - w(a).count, least: (a, b) => w(a).count - w(b).count,
    idle: (a, b) => (w(a).last || '0').localeCompare(w(b).last || '0'), price: (a, b) => (b.price || 0) - (a.price || 0), name: (a, b) => a.name.localeCompare(b.name) };
  return [...list].sort(by[F.sort]);
}

export function render() {
  const total = state.items.length;
  if (!total) {
    return h('div', null, titleRow('Closet', 'Nothing here yet'),
      empty('Scan a piece with the camera, or a whole outfit, and Drape files each piece here with its colour, fabric and season.',
        h('a', { class: 'btn primary', href: '#/scan' }, icon('camera'), 'Scan your first piece'),
        h('button', { class: 'btn', onclick: async (e) => { const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Loading photos'; try { await loadSample(); toast('Sample closet loaded. Remove it any time in Settings.'); } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = 'Try a sample closet'; } } }, 'Try a sample closet')));
  }
  const body = h('div');
  const paint = () => {
    const base = state.items.filter((i) => matches(i, true)), list = sorted(base.filter((i) => F.cat === 'all' || i.category === F.cat));
    const tabs = [{ id: 'all', label: 'All', n: base.length }, ...CATEGORIES.map((c) => ({ id: c.id, label: c.label, n: base.filter((i) => i.category === c.id).length })).filter((c) => c.n || c.id === F.cat)];
    const on = [...F.colors.map((c) => ['colors', c, COLOR[c].label]), ...F.fabrics.map((v) => ['fabrics', v, v]), ...F.patterns.map((v) => ['patterns', v, v]), ...F.seasons.map((v) => ['seasons', v, v]), ...F.occasions.map((v) => ['occasions', v, v])];
    fill(body,
      h('div', { class: 'tabs', style: { margin: '12px calc(var(--pad) * -1)' } }, tabs.map((t) => h('button', { class: 'chip', 'aria-pressed': String(F.cat === t.id), onclick: () => { F.cat = t.id; paint(); } }, t.label, h('span', { class: 'count' }, t.n)))),
      (on.length || F.status || F.fav) ? h('div', { class: 'row', style: { marginBottom: '12px' } },
        on.map(([key, v, label]) => h('button', { class: 'chip static', 'aria-label': `Remove filter ${label}`, onclick: () => { F[key] = F[key].filter((x) => x !== v); paint(); } }, label, icon('x', 12))),
        F.status && h('button', { class: 'chip static', onclick: () => { F.status = null; paint(); } }, { laundry: 'In the wash', clean: 'Clean', unworn: 'Never worn' }[F.status], icon('x', 12)),
        F.fav && h('button', { class: 'chip static', onclick: () => { F.fav = false; paint(); } }, 'Favourites', icon('x', 12)),
        h('button', { class: 'link', onclick: () => { const q = F.q, cat = F.cat; F = { ...fresh(), q, cat }; paint(); } }, 'Clear')) : null,
      list.length
        ? h('div', { class: 'grid' }, list.map((i) => (picked ? itemTile(i, { selected: picked.has(i.id), onclick: () => { picked.has(i.id) ? picked.delete(i.id) : picked.add(i.id); paint(); } }) : itemTile(i))))
        : empty('Nothing in your closet matches.', h('button', { class: 'btn', onclick: () => { F = fresh(); search.value = ''; paint(); } }, 'Clear search and filters')),
      picked ? bulkBar(paint) : null);
    filterBtn.lastChild.textContent = active() ? `Filter · ${active()}` : 'Filter';
    selectBtn.textContent = picked ? 'Done' : 'Select';
    sub.textContent = list.length === total ? fmt.plural(total, 'piece') : `${list.length} of ${fmt.plural(total, 'piece')}`;
  };
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Search name, colour, fabric, brand', 'aria-label': 'Search your closet', value: F.q, oninput: (e) => { F.q = e.target.value; paint(); } });
  const filterBtn = h('button', { class: 'btn', onclick: () => filterSheet(paint) }, icon('filter'), h('span', null, 'Filter'));
  const selectBtn = h('button', { class: 'btn quiet', onclick: () => { picked = picked ? null : new Set(); paint(); } }, 'Select');
  const head = titleRow('Closet', ' ', selectBtn, filterBtn), sub = head.querySelector('.sub');
  paint();
  return h('div', null, head, roughQuestion(), h('div', { class: 'search' }, icon('search'), search), body);
}

/** Pieces whose pictures were cut from worn photos and that have not been asked about yet: offer drawings, once. */
function roughQuestion() {
  const rough = state.items.filter((i) => i.from === 'worn' && i.look !== 'draw' && !i.drawAsked), n = rough.length;
  if (!n) return null;
  const answer = async (yes) => { for (const i of rough) await save('items', yes ? withLook({ ...i, drawAsked: true }, 'draw') : { ...i, drawAsked: true }, { silent: true }); notify(); toast(yes ? `${fmt.plural(n, 'drawing')} created. Each piece still has its real photo.` : 'Kept the photos'); };
  return h('div', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '10px', marginBottom: '12px' } },
    h('div', null, h('p', { style: { fontWeight: 500 } }, `${n === 1 ? 'One piece has a rough picture' : `${n} pieces have rough pictures`}. Create clean drawings?`),
      h('p', { class: 'muted small' }, 'These pictures were cut from photos of you wearing the pieces. A drawing shows the type and colour; the real photo stays one tap away on each piece.')),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => answer(true) }, 'Create drawings'), h('button', { class: 'btn', onclick: () => answer(false) }, 'Keep the photos')));
}

function bulkBar(paint) {
  const ids = [...picked], n = ids.length, items = ids.map((id) => state.items.find((i) => i.id === id)).filter(Boolean);
  const allWash = n && items.every((i) => i.status === 'laundry');
  return h('div', { class: 'sticky-bar', style: { marginTop: '16px' } },
    h('a', { class: 'btn primary', href: n >= 1 ? `#/build?items=${ids.join(',')}` : null, 'aria-disabled': n ? null : 'true', onclick: () => { if (n) picked = null; } }, n ? `Outfit from ${n}` : 'Pick pieces'),
    h('button', { class: 'btn', disabled: !n || null, onclick: async () => { for (const i of items) await save('items', { ...i, status: allWash ? 'clean' : 'laundry' }, { silent: true }); picked = null; notify(); toast(allWash ? 'Marked clean' : 'Marked as in the wash'); } }, icon('drop'), allWash ? 'Clean' : 'Wash'),
    h('button', { class: 'btn danger icon-only', style: { flex: 'none' }, 'aria-label': 'Delete selected', disabled: !n || null, onclick: async () => {
      if (!await confirmSheet({ title: `Delete ${fmt.plural(n, 'piece')}?`, text: 'Their photos, wear history and place in any outfit go with them. This cannot be undone.' })) return;
      for (const id of ids) await deleteItem(id); picked = null; paint(); toast('Deleted');
    } }, icon('trash')));
}

function filterSheet(paint) {
  const have = (key) => new Set(state.items.flatMap((i) => [].concat(i[key] ?? [])));
  const colors = COLORS.filter((c) => have('colors').has(c.id)), fabrics = FABRICS.filter((f) => have('fabric').has(f)), patterns = PATTERNS.filter((f) => have('pattern').has(f));
  const show = h('button', { class: 'btn primary', onclick: () => s.close() });
  const upd = () => { show.textContent = `Show ${fmt.plural(state.items.filter((i) => matches(i)).length, 'piece')}`; paint(); };
  const sec = (label, el) => h('div', { class: 'field', role: 'group', 'aria-label': label }, h('span', { class: 'label' }, label), el);
  const body = h('div', null,
    sec('Sort by', chips(SORTS, F.sort, (v) => { F.sort = v || 'new'; upd(); }, { multi: false })),
    sec('Colour', chips(colors, F.colors, (v) => { F.colors = v; upd(); }, { swatches: true })),
    sec('Fabric', chips(fabrics, F.fabrics, (v) => { F.fabrics = v; upd(); })),
    patterns.length > 1 ? sec('Pattern', chips(patterns, F.patterns, (v) => { F.patterns = v; upd(); })) : null,
    sec('Season', chips(SEASONS, F.seasons, (v) => { F.seasons = v; upd(); })),
    sec('Occasion', chips(OCCASIONS, F.occasions, (v) => { F.occasions = v; upd(); })),
    sec('Show only', chips([{ id: 'fav', label: 'Favourites' }, { id: 'clean', label: 'Clean' }, { id: 'laundry', label: 'In the wash' }, { id: 'unworn', label: 'Never worn' }],
      [F.fav && 'fav', F.status].filter(Boolean), (v) => { F.fav = v.includes('fav'); F.status = v.filter((x) => x !== 'fav').pop() || null; upd(); s.el.querySelectorAll('[data-id]').forEach((b) => { if (['clean', 'laundry', 'unworn'].includes(b.dataset.id)) b.setAttribute('aria-pressed', String(F.status === b.dataset.id)); }); })));
  const s = sheet({ title: 'Filter and sort', body, actions: [h('button', { class: 'btn', onclick: () => { const q = F.q, cat = F.cat; F = { ...fresh(), q, cat }; s.close(); paint(); } }, 'Clear all'), show] });
  upd();
}
