// One piece: its photo, what Drape knows about it, how often it is worn and what it goes with.
import { h, icon, backLink, toast, confirmSheet, fmt, swatch, board, ribbon, catLabel, bodyOrder } from '../ui.js';
import { item, state, save, wornOf, photoURL, logWear, deleteItem, itemsOf, getPhoto, today, notify } from '../db.js';
import { COLOR, FORMALITY, WARMTH, swatchOf } from '../taxonomy.js';
import { itemForm } from '../form.js';
import { suggest, nameFor } from '../suggest.js';
import { scanPhoto, hasKey } from '../ai.js';
import { decode } from '../image.js';
import { makeCut, withLook, swapPhoto } from '../cutout.js';
import { drawPiece, drawThumb } from '../draw.js';
import { getDay } from './today.js';
import { outfitCard } from './outfits.js';

export async function render({ params: [id, edit] }) {
  const it = item(id);
  if (!it) return h('div', null, backLink('#/closet', 'Closet'), h('h1', null, 'This piece is no longer in your closet'));
  return edit ? editView(it) : detailView(it);
}

/** Under the photo: switch between the cut-out and the original, or make the cut-out if there is none yet. */
/** A piece whose picture was cut from a worn photo: ask once whether to show a clean drawing of it instead. */
function drawQuestion(it) {
  if (it.from !== 'worn' || it.look === 'draw' || it.drawAsked) return null;
  return h('div', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '10px', width: '100%' } },
    h('p', null, 'This picture was cut from a photo of you wearing the piece, so it is rough. Create a clean drawing of it instead? The real photo stays one tap away.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => save('items', withLook({ ...it, drawAsked: true }, 'draw')) }, 'Create a drawing'),
      h('button', { class: 'btn', onclick: () => save('items', { ...it, drawAsked: true }) }, 'Keep the photo')));
}

function lookSwitch(it) {
  if (it.look === 'draw') return h('button', { class: 'link', onclick: () => save('items', withLook(it, 'orig')) }, 'Show the real photo');
  if (it.from === 'worn' && it.drawAsked) return h('span', { class: 'row', style: { gap: '16px' } },
    h('button', { class: 'link', onclick: () => save('items', withLook(it, 'draw')) }, 'Show the drawing'),
    it.cut && it.orig ? h('button', { class: 'link', onclick: () => save('items', withLook(it, it.look === 'cut' ? 'orig' : 'cut')) }, it.look === 'cut' ? 'Show the original photo' : 'Show the cut-out') : null);
  if (it.cut && it.orig) return h('button', { class: 'link', onclick: () => save('items', withLook(it, it.look === 'cut' ? 'orig' : 'cut')) }, it.look === 'cut' ? 'Show the original photo' : 'Show the cut-out');
  return h('button', { class: 'link', onclick: async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Cutting out';
    try { const made = await makeCut(it); if (made) return save('items', withLook(made, 'cut')); toast('No clear piece was found in this photo, so it stays as it is.'); }
    catch { toast('Cut-outs need a connection the first time. Try again when online.'); }
    btn.disabled = false; btn.textContent = 'Cut out the background';
  } }, 'Cut out the background');
}

/** Under the photo: take or pick a new picture for this piece. Its details, wear history and outfits stay as they are. */
function replaceLink(it) {
  const btn = h('button', { class: 'link', onclick: () => input.click() }, 'Replace the photo');
  const input = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async (e) => {
    const file = e.target.files[0]; if (!file) return;
    btn.disabled = true; btn.textContent = 'Replacing the photo';
    try {
      const r = await swapPhoto(it, await decode(file));
      notify(); toast(r.cutFailed ? 'Photo replaced. The cut-out could not be made just now.' : 'Photo replaced');
    } catch { toast('That photo could not be opened.'); btn.disabled = false; btn.textContent = 'Replace the photo'; }
  } });
  return h('span', null, btn, input);
}

async function detailView(it) {
  const worn = wornOf(it.id), url = await photoURL(it.photo);
  const cpw = it.price && worn.count ? fmt.money(it.price / worn.count) : null;
  const wornToday = worn.last === today();
  const chip = (text, sw) => h('span', { class: 'chip static' }, sw && swatch(sw), text);
  const ctx = getDay();
  const ideas = suggest(ctx, 3, [it]), saved = state.outfits.filter((o) => o.itemIds.includes(it.id));
  const outfitLink = (items, name, href) => h('a', { class: 'outfit-card', href }, board(items), ribbon(items), h('span', { class: 'name clip' }, name));

  return h('div', null, backLink('#/closet', 'Closet'),
    h('div', { class: 'detail' },
      h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '8px', justifyItems: 'start' } },
        h('div', { class: 'detail-photo', style: { width: '100%' } }, it.look === 'draw' ? drawPiece(it) : url ? h('img', { src: url, alt: it.name }) : null),
        drawQuestion(it),
        h('div', { class: 'row', style: { gap: '16px' } }, lookSwitch(it), replaceLink(it))),
      h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '16px' } },
        h('div', null, h('h1', null, it.name), h('p', { class: 'sub muted' }, catLabel(it), it.status === 'laundry' ? ' · in the wash' : '')),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary grow', disabled: wornToday || null, onclick: async () => { await logWear([it.id]); toast('Logged for today'); } }, wornToday ? 'Worn today' : 'I wore this today'),
          h('button', { class: `btn icon-only${it.favorite ? ' on' : ''}`, 'aria-label': 'Favourite', 'aria-pressed': String(Boolean(it.favorite)), onclick: () => save('items', { ...it, favorite: !it.favorite }) }, icon('heart')),
          h('button', { class: `btn icon-only${it.status === 'laundry' ? ' on' : ''}`, 'aria-label': 'In the wash', 'aria-pressed': String(it.status === 'laundry'), onclick: () => { save('items', { ...it, status: it.status === 'laundry' ? 'clean' : 'laundry' }); toast(it.status === 'laundry' ? 'Back in the closet' : 'In the wash: left out of suggestions'); } }, icon('drop')),
          h('a', { class: 'btn icon-only', href: `#/item/${it.id}/edit`, 'aria-label': 'Edit' }, icon('edit'))),
        h('div', { class: 'facts' },
          h('div', null, h('div', { class: 'v' }, fmt.int(worn.count)), h('div', { class: 'l' }, worn.count === 1 ? 'wear' : 'wears')),
          h('div', null, h('div', { class: 'v' }, worn.last ? fmt.day(worn.last) : h('span', { class: 'muted' }, '–')), h('div', { class: 'l' }, 'last worn')),
          h('div', null, h('div', { class: 'v' }, cpw || h('span', { class: 'muted' }, '–')), h('div', { class: 'l' }, it.price ? 'per wear' : 'per wear, add a price'))),
        h('div', { class: 'row' },
          (it.colors || []).map((c) => chip(COLOR[c]?.label, c === it.colors[0] ? swatchOf(it) : COLOR[c]?.hex)),
          it.fabric && it.fabric !== 'Other' && chip(it.fabric), it.pattern && it.pattern !== 'Solid' && chip(it.pattern),
          chip(FORMALITY[(it.formality || 3) - 1]), chip(WARMTH[(it.warmth || 3) - 1]),
          (it.seasons || []).length === 4 ? chip('All seasons') : (it.seasons || []).map((s) => chip(s)),
          (it.occasions || []).map((s) => chip(s)), it.brand && chip(it.brand), it.size && chip(`Size ${it.size}`), it.price ? chip(fmt.money(it.price)) : null),
        it.notes && h('p', { class: 'muted' }, it.notes),
        h('a', { class: 'btn', href: `#/build?items=${it.id}` }, icon('layers'), 'Build an outfit around this'))),
    h('section', { class: 'section' }, h('div', { class: 'spread' }, h('h2', null, 'Goes with')),
      ideas.length ? h('div', { class: 'grid outfits' }, ideas.map((o) => outfitLink(bodyOrder(o.items), nameFor(o.items), `#/build?items=${o.itemIds.join(',')}`)))
        : h('p', { class: 'muted' }, 'Add a few more pieces and Drape will pair this for you.')),
    saved.length ? h('section', { class: 'section' }, h('div', { class: 'spread' }, h('h2', null, `In ${fmt.plural(saved.length, 'saved outfit')}`)),
      h('div', { class: 'grid outfits' }, saved.map((o) => outfitCard(o)))) : null);
}

function editView(it) {
  const data = structuredClone(it);
  const reread = hasKey() && h('button', { class: 'btn', onclick: async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.lastChild.textContent = 'Reading the photo';
    try {
      const res = await scanPhoto(await decode(await getPhoto(it.photo))), r = res.items[0];
      if (!r) throw new Error('No clothing was found in the photo.');
      Object.assign(data, { name: r.name, category: r.category, type: r.type, colors: r.colors.slice(0, 3), hex: r.primary_hex || data.hex, pattern: r.pattern, fabric: r.fabric, seasons: r.seasons, occasions: r.occasions, formality: r.formality, warmth: r.warmth, brand: r.brand || data.brand });
      form.replaceWith(form = itemForm(data)); toast('Filled in from the photo. Check it, then save.');
    } catch (err) { toast(err.message); }
    btn.disabled = false; btn.lastChild.textContent = 'Read the photo again';
  } }, icon('sparkle'), h('span', null, 'Read the photo again'));
  let form = itemForm(data);
  return h('div', { style: { maxWidth: '640px' } }, backLink(`#/item/${it.id}`, it.name),
    h('header', { class: 'title-row' }, h('h1', null, 'Edit piece'), reread || null),
    form,
    h('div', { class: 'sticky-bar' },
      h('button', { class: 'btn danger', style: { flex: 'none' }, onclick: async () => {
        if (!await confirmSheet({ title: `Delete ${it.name}?`, text: 'Its photo and wear history go with it, and it is taken out of every outfit. This cannot be undone.' })) return;
        location.hash = '#/closet'; await deleteItem(it.id); toast('Deleted');
      } }, icon('trash'), 'Delete'),
      h('button', { class: 'btn primary', onclick: async () => {
        if (!data.name.trim()) return toast('Give it a name first');
        if (data.colors[0] !== it.colors?.[0]) data.hex = COLOR[data.colors[0]]?.hex || data.hex; // a corrected colour replaces the measured one
        location.hash = `#/item/${it.id}`; const rec = { ...data, name: data.name.trim() };
        if (rec.look === 'draw') rec.thumb = drawThumb(rec); // the drawing follows the type, colour and pattern just edited
        await save('items', rec); toast('Saved');
      } }, 'Save')));
}
