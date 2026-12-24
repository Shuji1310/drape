// Sorting without a key: the app packs photos into one file, you save it to the shared folder, Claude (in a
// session on the computer) reads each photo and writes a results file, and the app imports that. Until the results
// arrive, the photos wait here on the phone, so each piece can be cropped from the full picture afterwards.
import { state, putPhoto, getPhoto, dropPhotos, uid, today } from './db.js';
import { decode, draw, toBlob } from './image.js';
import { h, toast, fmt, confirmSheet } from './ui.js';

const KEY = 'drape.waiting';
export const waiting = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const keep = (list) => localStorage.setItem(KEY, JSON.stringify(list));
const dataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });

/** Packs photos ({ blob, date }) into a "to sort" file and keeps them waiting. Returns the file. */
export async function pack(photos) {
  const batch = uid().replace(/-/g, '').slice(0, 8), list = waiting(), out = [];
  for (const [n, p] of photos.entries()) {
    const key = `${batch}-${n + 1}`, full = await decode(p.blob), small = draw(full, { maxEdge: 1568 }); // small enough to send, large enough to read
    await putPhoto(`wait-${key}`, p.blob);
    list.push({ key, batch, date: p.date || null, w: small.width, h: small.height, sentAt: today() });
    out.push({ key, date: p.date || null, width: small.width, height: small.height, jpeg: await dataURL(await toBlob(small, 0.85)) });
  }
  keep(list);
  const closet = state.items.map((i) => ({ id: i.id, name: i.name, category: i.category, type: i.type, colors: i.colors, fabric: i.fabric, pattern: i.pattern }));
  const text = JSON.stringify({ app: 'drape', kind: 'to-sort', format: 1, batch, createdAt: new Date().toISOString(), closet, photos: out });
  return fileFor(text, `drape-to-sort-${batch}`);
}
/** The same file again, for photos that are still waiting (if the first one got lost on the way). */
export async function repack() {
  const list = waiting(), out = [];
  for (const w of list) { const blob = await getPhoto(`wait-${w.key}`); if (blob) out.push({ key: w.key, date: w.date, width: w.w, height: w.h, jpeg: await dataURL(await toBlob(draw(await decode(blob), { width: w.w, height: w.h }), 0.85)) }); }
  const closet = state.items.map((i) => ({ id: i.id, name: i.name, category: i.category, type: i.type, colors: i.colors, fabric: i.fabric, pattern: i.pattern }));
  return fileFor(JSON.stringify({ app: 'drape', kind: 'to-sort', format: 1, batch: list[0]?.batch || 'again', createdAt: new Date().toISOString(), closet, photos: out }), `drape-to-sort-${list[0]?.batch || 'again'}`);
}
// phones share JSON files unevenly: offer it as JSON when the share sheet takes that, else as plain text
function fileFor(text, name) {
  const json = new File([text], `${name}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [json] })) return json;
  const txt = new File([text], `${name}.txt`, { type: 'text/plain' });
  return navigator.canShare?.({ files: [txt] }) ? txt : json;
}
/** Hands the file over: the phone's share sheet (pick OneDrive there) where there is one, a download otherwise. */
export async function deliver(file) {
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Drape photos to sort' }); return 'shared'; } catch (err) { if (err?.name === 'AbortError') return 'cancelled'; } }
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}
/** Reads a results file. Returns the photos it covers that are still waiting here: [{ key, blob, date, w, h, result }]. */
export async function unpack(file) {
  let data; try { data = JSON.parse(await file.text()); } catch { throw new Error('That file could not be read. Pick the file that starts with "drape-sorted".'); }
  if (data.app !== 'drape' || data.kind !== 'sorted') throw new Error(data.kind === 'to-sort' ? 'That is the file you sent, not the results. Pick the one that starts with "drape-sorted".' : 'That is not a Drape results file.');
  const list = waiting(), out = [];
  for (const p of data.photos || []) {
    const w = list.find((x) => x.key === p.key), blob = w && await getPhoto(`wait-${w.key}`);
    if (blob) out.push({ key: w.key, blob, date: w.date, w: w.w, h: w.h, result: { photo_kind: p.photo_kind || 'no_clothing', outfit_name: p.outfit_name || '', items: p.items || [] } });
  }
  if (!out.length) throw new Error('None of the photos in that file are waiting on this phone. They may have been imported already.');
  return out;
}
/** Lets go of waiting photos (after they were imported, or when you no longer want them sorted). */
export async function forget(keys) {
  await dropPhotos(keys.map((k) => `wait-${k}`));
  keep(waiting().filter((w) => !keys.includes(w.key)));
}

// ---- the card that shows photos are waiting, with the three things you can do about it
export function waitingCard() {
  const list = waiting(); if (!list.length) return null;
  const input = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', hidden: true, onchange: async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { await (await import('./screens/scan.js')).importResults(file); } catch (err) { toast(err.message || 'That file could not be opened.'); }
  } });
  return h('div', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '10px' } },
    h('div', null, h('h2', null, `${fmt.plural(list.length, 'photo')} waiting for Claude`),
      h('p', { class: 'muted small' }, 'Save the file in the drape-inbox folder on OneDrive and ask Claude to sort your Drape photos. Then open the results file here.')),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => input.click() }, 'Import results'),
      h('button', { class: 'btn', onclick: async () => { const how = await deliver(await repack()); if (how !== 'cancelled') toast(how === 'downloaded' ? 'Saved to your downloads' : 'Sent'); } }, 'Send the file again'),
      h('button', { class: 'btn quiet', onclick: async () => {
        if (!await confirmSheet({ title: `Forget ${fmt.plural(list.length, 'waiting photo')}?`, text: 'They will no longer wait for results. Photos you already saved to your closet are not affected.', confirm: 'Forget them' })) return;
        await forget(list.map((w) => w.key)); (await import('./db.js')).notify();
      } }, 'Forget them')), input);
}
