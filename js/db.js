// Everything Drape knows lives on this device: records and photos in IndexedDB, preferences in localStorage.
const NAME = 'drape', STORES = ['items', 'outfits', 'wears', 'plans', 'photos'];
let dbp;
function open() {
  return dbp ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: s === 'plans' ? 'date' : 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode), req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = t.onabort = () => reject(t.error);
  });
}

export const state = { items: [], outfits: [], wears: [], plans: [], ready: false };
const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
let statsCache = null;
function emit() { statsCache = null; for (const fn of listeners) fn(); }

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`).slice(0, 13);
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const daysBetween = (a, b = today()) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / 864e5);

export async function load() {
  for (const s of ['items', 'outfits', 'wears', 'plans']) state[s] = await tx(s, 'readonly', (os) => os.getAll());
  state.items.sort((a, b) => b.createdAt - a.createdAt);
  state.outfits.sort((a, b) => b.createdAt - a.createdAt);
  state.ready = true; emit();
}
const keyOf = (store, rec) => (store === 'plans' ? rec.date : rec.id);
export async function save(store, rec, { silent } = {}) {
  await tx(store, 'readwrite', (os) => os.put(rec));
  const list = state[store], i = list.findIndex((r) => keyOf(store, r) === keyOf(store, rec));
  if (i >= 0) list[i] = rec; else list.unshift(rec);
  if (!silent) emit();
  return rec;
}
export async function remove(store, key, { silent } = {}) {
  await tx(store, 'readwrite', (os) => os.delete(key));
  state[store] = state[store].filter((r) => keyOf(store, r) !== key);
  if (!silent) emit();
}
export const notify = emit;

// ---- photos: blobs by id, handed out as object URLs that are made once
const urls = new Map();
export async function putPhoto(id, blob) { await tx('photos', 'readwrite', (os) => os.put({ id, blob })); urls.delete(id); }
export async function getPhoto(id) { return (await tx('photos', 'readonly', (os) => os.get(id)))?.blob || null; }
export async function photoURL(id) {
  if (!id) return null;
  if (!urls.has(id)) { const blob = await getPhoto(id); if (!blob) return null; urls.set(id, URL.createObjectURL(blob)); }
  return urls.get(id);
}
async function dropPhoto(id) { if (!id) return; await tx('photos', 'readwrite', (os) => os.delete(id)); if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); } }

/** Every stored picture a record owns: the one shown, plus an item's original and its cut-out. */
export const photosOf = (rec) => [...new Set([rec.photo, rec.orig?.photo, rec.cut?.photo].filter(Boolean))];

/** Deletes stored pictures by id (used when a piece's photo is replaced). */
export async function dropPhotos(ids) { for (const id of ids) await dropPhoto(id); }

// ---- lookups
export const item = (id) => state.items.find((i) => i.id === id);
export const outfit = (id) => state.outfits.find((o) => o.id === id);
export const itemsOf = (o) => (o?.itemIds || []).map(item).filter(Boolean);
export const plan = (date) => state.plans.find((p) => p.date === date);

/** Wear counts and last-worn dates, per item and per outfit, built once per change. */
export function wearStats() {
  if (statsCache) return statsCache;
  const items = new Map(), outfits = new Map();
  const bump = (map, id, date) => { const s = map.get(id) || { count: 0, last: null }; s.count++; if (!s.last || date > s.last) s.last = date; map.set(id, s); };
  for (const w of state.wears) { for (const id of w.itemIds) bump(items, id, w.date); if (w.outfitId) bump(outfits, w.outfitId, w.date); }
  return (statsCache = { items, outfits });
}
export const wornOf = (id) => wearStats().items.get(id) || { count: 0, last: null };
export const outfitWorn = (id) => wearStats().outfits.get(id) || { count: 0, last: null };

export async function logWear(itemIds, outfitId = null, date = today()) {
  // one entry per outfit (or per single item) per day: tapping twice does not count twice
  const dup = state.wears.find((w) => w.date === date && (outfitId ? w.outfitId === outfitId : !w.outfitId && w.itemIds.join() === itemIds.join()));
  if (dup) return dup;
  return save('wears', { id: uid(), date, outfitId, itemIds: [...itemIds] });
}

export async function deleteItem(id) {
  const it = item(id); if (!it) return;
  for (const p of photosOf(it)) await dropPhoto(p);
  for (const o of state.outfits.filter((o) => o.itemIds.includes(id))) {
    const left = o.itemIds.filter((x) => x !== id);
    if (left.length < 2) await deleteOutfit(o.id, true); else await save('outfits', { ...o, itemIds: left }, { silent: true });
  }
  for (const w of state.wears.filter((w) => w.itemIds.includes(id))) {
    const left = w.itemIds.filter((x) => x !== id);
    if (left.length) await save('wears', { ...w, itemIds: left }, { silent: true }); else await remove('wears', w.id, { silent: true });
  }
  await remove('items', id);
}
export async function deleteOutfit(id, silent = false) {
  const o = outfit(id); if (!o) return;
  await dropPhoto(o.photo);
  for (const p of state.plans.filter((p) => p.outfitId === id)) await remove('plans', p.date, { silent: true });
  for (const w of state.wears.filter((w) => w.outfitId === id)) await save('wears', { ...w, outfitId: null }, { silent: true });
  await remove('outfits', id, { silent });
}

// ---- preferences
const KEY = 'drape.settings';
const DEFAULTS = { apiKey: '', model: 'claude-opus-5-6', weather: false, currency: 'EUR', place: null, cutouts: true, naming: true };
export const settings = {
  get() { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; } },
  set(patch) { localStorage.setItem(KEY, JSON.stringify({ ...this.get(), ...patch })); emit(); },
};

// ---- backup: one JSON file with the photos inside, written in parts so a big closet never becomes one giant string
const toDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
export async function exportAll() {
  const { items, outfits, wears, plans } = state;
  const parts = [JSON.stringify({ app: 'drape', format: 1, exportedAt: new Date().toISOString(), items, outfits, wears, plans }).slice(0, -1), ',"photos":{'];
  const ids = [...items, ...outfits].flatMap(photosOf);
  let first = true;
  for (const id of ids) {
    const blob = await getPhoto(id); if (!blob) continue;
    parts.push(`${first ? '' : ','}${JSON.stringify(id)}:${JSON.stringify(await toDataURL(blob))}`); first = false;
  }
  parts.push('}}');
  return new Blob(parts, { type: 'application/json' });
}
export async function importAll(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'drape' || !Array.isArray(data.items)) throw new Error('This is not a Drape backup file.');
  for (const [id, url] of Object.entries(data.photos || {})) await putPhoto(id, await (await fetch(url)).blob());
  for (const s of ['items', 'outfits', 'wears', 'plans']) for (const rec of data[s] || []) await tx(s, 'readwrite', (os) => os.put(rec));
  await load();
  return { items: data.items.length, outfits: (data.outfits || []).length };
}
export async function wipe() {
  for (const s of STORES) await tx(s, 'readwrite', (os) => os.clear());
  for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear();
  await load();
}
