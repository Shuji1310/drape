// Scan: a full-screen camera at the phone's highest resolution. Every photo joins a queue that is read in the
// background, so you can keep shooting; when you are done, everything found is reviewed and saved in one go.
// Photos can also arrive from the phone's own camera app, from the photo library, or shared from another app.
import { h, fill, icon, toast, titleRow, swatch } from '../ui.js';
import { save, putPhoto, uid, item, notify, settings, state, today, logWear } from '../db.js';
import { makeCut, withLook, swapPhoto, maskedCut, cutBlob, cutThumb } from '../cutout.js';
import { readWorn, SIZE as GRID } from '../segment.js';
import { classify, about, nameIt } from '../classify.js';
import { onDownload } from '../models.js';
import { inApp, takeShared as fromAndroid } from '../native.js';
import { nameFor } from '../suggest.js';
import { decode, draw, toBlob, thumbURL, dominantColor, padBox, takenOn } from '../image.js';
import { scanPhoto, hasKey, tidy } from '../ai.js';
import { pack, deliver, unpack, forget } from '../sorting.js';
import { CATEGORIES, CAT, COLOR, nearestColor, OCCASIONS, slotOf } from '../taxonomy.js';
import { itemForm, blankItem } from '../form.js';
import { refresh } from '../app.js';
import { drawThumb } from '../draw.js';

export const immersive = true, manual = true;
const AT_ONCE = 2;             // photos read at the same time
export const SHARED = 'drape-shared'; // where the service worker leaves photos shared from other apps

let stream = null, track = null, facing = 'environment';
let mode = 'camera';           // camera | busy | review
let jobs = [], pending = null; // the queue, and what has been found so far: { found: [], looks: [] }
let saving = null, warned = false, paintTray = null;

const open = (j) => j.state === 'waiting' || j.state === 'reading';
const onScan = () => location.hash.startsWith('#/scan');
function reset() { jobs = []; pending = null; saving = null; warned = false; mode = 'camera'; }
export function leave() { stopCamera(); }
function stopCamera() { stream?.getTracks().forEach((t) => t.stop()); stream = track = null; paintTray = null; }

export function render({ query } = {}) {
  if (query?.get('shared')) { history.replaceState(null, '', '#/scan'); mode = 'busy'; takeShared(); }
  if (mode === 'review' && !pending?.found.length) mode = 'camera';
  if (saving || mode === 'busy') { stopCamera(); return busyView(); }
  if (mode === 'review') { document.body.classList.remove('immersive'); stopCamera(); return reviewView(); }
  return cameraView();
}

// ---------- duplicates: a scanned piece may be one you already own, or the same piece seen in another photo
/** What a found piece would be merged with: a closet item, another found piece, or null when it is to be added as new. */
function sameAs(f, ignoreAnswer = false) {
  if (!f.match || (!ignoreAnswer && f.answer === 'new')) return null;
  if (f.match.kind === 'closet') return item(f.match.id) || null;
  const other = pending.found.find((o) => o.key === f.match.key);
  return other && other.include && other !== f ? other : null;
}
const alike = (a, b) => a.category === b.category && (a.type || '').toLowerCase() === (b.type || '').toLowerCase() && a.colors?.[0] === b.colors?.[0] && a.fabric === b.fabric && (a.pattern || 'Solid') === (b.pattern || 'Solid');
/** When Claude names no match, a plain comparison still catches look-alikes: same kind, colour, fabric and pattern. */
function guess(data, look) {
  const own = state.items.find((i) => alike(i, data));
  if (own) return { kind: 'closet', id: own.id };
  const twin = pending.found.find((o) => o.look !== look && !o.byHand && alike(o.data, data));
  return twin ? { kind: 'batch', key: twin.key } : null;
}

// ---------- the queue
/** Adds photos to the queue. With stay, the camera keeps running; otherwise the screen moves on to the review. */
function enqueue(files, { stay = false } = {}) {
  files = files.filter((f) => f && (!f.type || f.type.startsWith('image/')));
  if (!files.length) return;
  pending = pending || { found: [], looks: [] };
  for (const file of files) jobs.push({ file, state: 'waiting', thumb: null, look: pending.looks.push(null) - 1 });
  pump();
  if (stay) paintTray?.(); else finish();
}
function pump() { for (const job of jobs) { if (jobs.filter((j) => j.state === 'reading').length >= AT_ONCE) break; if (job.state === 'waiting') read(job); } }

async function read(job) {
  job.state = 'reading';
  try {
    const date = await takenOn(job.file), alone = jobs.length === 1;
    const src = draw(await decode(job.file), { maxEdge: 2400 }); // the working copy every crop is cut from
    job.file = null; job.thumb = thumbURL(src); tick();
    let result = null, failed = null, local = null;
    const seen = pending.found.filter((f) => !f.byHand && f.look !== job.look).map((f) => ({ id: `new-${f.key}`, ...f.data }));
    if (hasKey()) { try { result = await scanPhoto(src, seen); } catch (err) { failed = err.message || 'The photo could not be read.'; } }
    // in a batch (old trip photos, say) a photo with no outfit to read is simply left out; a single photo can still be filled in by hand
    if (result && !result.items.length && !alone) { job.state = 'empty'; pump(); tick(); return; }
    if (failed && !warned) { warned = true; toast(failed); }
    // with no key, or when Claude could not be reached, the photo is read on the phone
    if (!result) { try { local = await readHere(src); } catch { if (!warned) { warned = true; toast('Reading on the phone needs a connection the first time, to download the reader.'); } } }
    if (local?.nothing && !alone) { job.state = 'empty'; pump(); tick(); return; }
    // only a compressed copy of the photo is kept until saving, so a long batch does not fill the phone's memory
    const look = { blob: await toBlob(src, 0.9), thumb: job.thumb, date, name: '', on: false, several: false };
    if (result?.items.length) absorb(job.look, look, src, result);
    else if (local?.pieces.length) {
      look.several = local.pieces.length > 1; look.on = local.worn && look.several;
      for (const p of local.pieces) {
        const cut = p.mask && maskedCut(src, p.mask, GRID, p.box), whole = thumbURL(src, p.box);
        const data = { ...blankItem(), name: p.name, category: p.category, type: p.type, colors: p.colors, hex: p.hex, ...p.more };
        pending.found.push({ key: uid(), look: job.look, box: p.box, thumb: cut ? cutThumb(cut) : whole, origThumb: whole, cutBlob: cut ? await cutBlob(cut) : null, include: true, match: guess(data, job.look), answer: null, onPhone: true, named: Boolean(p.more), low: p.low, data });
      }
      if (look.several) look.name = nameFor(local.pieces.map((p) => ({ category: p.category, type: p.type, name: p.name, colors: p.colors })));
    } else {
      if (result && !warned) { warned = true; toast('No clothing was found in one photo. You can still add it by hand.'); }
      const hex = dominantColor(src);
      pending.found.push({ key: uid(), look: job.look, box: { x: 0, y: 0, w: src.width, h: src.height }, thumb: job.thumb, include: alone, match: null, answer: null, byHand: true, data: { ...blankItem(), colors: [nearestColor(hex)], hex } });
    }
    pending.looks[job.look] = look; job.state = 'done';
  } catch (err) { console.warn('photo not read:', err?.name, err?.message); job.state = 'failed'; job.file = null; job.why = 'A photo could not be opened.'; }
  pump(); tick();
}

/**
 * Reads a photo on the phone, for free. First what the whole photo shows (classify.js): a single piece, laid flat or
 * hanging, is named as it is. Clothes on a person are taken apart into pieces (segment.js) and each piece is named:
 * its type from the photo, its colour from inside its own outline where there is one.
 * `nothing` means the photo shows no clothes.
 */
async function readHere(src) {
  if (!settings.get().naming) return readWorn(src);
  let whole = null;
  try { whole = await classify(src); } catch {
    if (!warned) { warned = true; toast('Naming pieces needs a connection the first time, to download it. Names are rough for now.'); }
    return readWorn(src);
  }
  const full = (p, r) => {
    const { category, type, fabric, pattern } = r;
    return { ...p, category, type, name: nameIt({ colors: p.colors, type, fabric, pattern }), more: { fabric, pattern, ...about(category, type, fabric) }, low: r.sure < 0.5 };
  };
  const { worn, several } = whole.scene;
  // a slight chance that someone is wearing it: skin and hair in the photo settle the question
  const body = worn >= 0.2 ? await readWorn(src).catch((e) => { if (worn >= 0.5) throw e; return null; }) : null;
  if (body?.pieces.length && worn + Math.min(0.3, 3 * body.person) >= 0.5) {
    const pieces = [];
    for (const p of body.pieces) {
      if (!p.within) { pieces.push({ ...p, more: { fabric: p.type === 'Belt' ? 'Leather' : 'Other', ...about(p.category, p.type) }, low: p.p < 0.85 }); continue; }
      const r = await classify(src, { box: p.box, within: p.within });
      if (!p.mask && p.p < 0.8 && r.sure < 0.4) continue; // neither model is convinced there is a bag or a hat here
      // a piece that fills its crop has its colour named by the model too; else what is inside its outline decides
      pieces.push(full(p.mask && p.fills < 0.5 ? p : { ...p, colors: [r.color], hex: r.hex }, r));
    }
    return { worn: true, pieces };
  }
  if (whole.no > 0.5) return { worn: false, pieces: [], nothing: true };
  const piece = full({ colors: [whole.color], hex: whole.hex, box: { x: 0, y: 0, w: src.width, h: src.height } }, whole);
  return { worn: false, pieces: [{ ...piece, low: piece.low || several > 0.6 }] };
}

/** Files a full reading of one photo (Claude's, live or from a results file): its pieces, and whether it is a look. */
function absorb(index, look, src, result) {
  const keys = [];
  look.name = result.outfit_name; look.several = result.items.length > 1; look.on = look.several && (result.photo_kind === 'outfit_worn' || Boolean(result.outfit_name));
  for (const it of result.items) {
    const box = result.items.length === 1 && result.photo_kind === 'single_item' ? padBox(it.box, src.width, src.height, 0.08) : padBox(it.box, src.width, src.height);
    const data = { ...blankItem(), name: it.name, category: it.category, type: it.type, colors: (it.colors || []).slice(0, 3), hex: it.primary_hex || dominantColor(src, box), pattern: it.pattern, fabric: it.fabric,
      seasons: it.seasons || [], occasions: it.occasions || [], formality: it.formality, warmth: it.warmth, brand: it.brand || '' };
    const match = it.existing_id ? (it.existing_id.startsWith('new-') ? { kind: 'batch', key: it.existing_id.slice(4) } : { kind: 'closet', id: it.existing_id }) : guess(data, index);
    const key = uid(); keys.push(key);
    pending.found.push({ key, look: index, box, thumb: thumbURL(src, box), include: true, match, answer: null, low: it.confidence === 'low', worn: result.photo_kind === 'outfit_worn', data });
  }
  return keys;
}

/**
 * Sends the photos now in review to Claude for sorting instead of saving them as read on the phone: they are packed
 * into one file for the shared folder and wait here until the results come back.
 */
async function sendForSorting() {
  const photos = pending.looks.filter(Boolean).map((l) => ({ blob: l.blob, date: l.date }));
  if (!photos.length) return;
  saving = { text: 'Packing the photos', count: '', thumb: pending.looks.find(Boolean)?.thumb }; await refresh();
  const file = await pack(photos), how = await deliver(file);
  reset();
  toast(how === 'downloaded' ? `Saved ${file.name} to your downloads. Put it in the drape-inbox folder on OneDrive.` : how === 'cancelled' ? 'Not sent yet. The photos are waiting: send the file from the Today screen.' : 'Sent. Save it in the drape-inbox folder on OneDrive, then ask Claude to sort your Drape photos.');
  location.hash = '#/today'; notify();
}

/** Opens a results file from Claude: every photo it covers goes to the normal review, with its pieces named and matched. */
export async function importResults(file) {
  const photos = await unpack(file); // throws with a plain message when the file is the wrong one
  reset(); pending = { found: [], looks: [], sorted: [] };
  const made = new Map(); // "photo key:piece number" to the piece's key here, for matches between photos of the batch
  for (const p of photos) {
    const src = draw(await decode(p.blob), { maxEdge: 2400 }), index = pending.looks.push(null) - 1, thumb = thumbURL(src);
    jobs.push({ state: p.result.items.length ? 'done' : 'empty', thumb, look: index });
    pending.sorted.push(p.key);
    if (!p.result.items.length) continue;
    for (const it of p.result.items) if (String(it.existing_id || '').startsWith('batch:')) it.existing_id = made.has(it.existing_id.slice(6)) ? `new-${made.get(it.existing_id.slice(6))}` : '';
    const result = tidy(p.result, p.w, p.h, src, [...made.values()].map((k) => ({ id: `new-${k}` })));
    const look = { blob: p.blob, thumb, date: p.date, name: '', on: false, several: false };
    absorb(index, look, src, result).forEach((k, i) => made.set(`${p.key}:${i}`, k));
    pending.looks[index] = look;
  }
  mode = settle(); location.hash = '#/scan'; refresh();
}

/** Called whenever the queue changes: updates the camera's tray in place, or moves on once the last photo is read. */
/** Every photo has been read: on to the review, or back to the camera with a word on why nothing was found. */
function settle() {
  if (pending?.found.length) return 'review';
  if (jobs.length) toast(jobs.find((j) => j.state === 'failed')?.why || 'No outfit or clothing could be made out in those photos.');
  reset();
  return 'camera';
}
function tick() {
  if (mode === 'camera') return paintTray?.();
  if (mode !== 'busy' || saving) return;
  if (!jobs.some(open)) {
    mode = settle();
    if (!onScan() && mode === 'review') toast(`${pending.found.length === 1 ? 'One piece is' : `${pending.found.length} pieces are`} ready to review`, { action: 'Review', onAction: () => { location.hash = '#/scan'; } });
  }
  if (onScan()) refresh();
}
// the first reading downloads the model: say so, and how far it is
let fetched = null;
onDownload(({ got, total }) => {
  const now = got < total ? `${Math.round(got / 1e6)} of ${Math.round(total / 1e6)} MB, only this once` : null;
  if (now === fetched) return;
  fetched = now; if (mode === 'busy' && onScan()) refresh();
});
function finish() { stopCamera(); mode = jobs.some(open) ? 'busy' : settle(); refresh(); }

/** Adds photos chosen elsewhere in the app ("From photos" on the Outfits screen) and opens the scan screen to follow them. */
export function importPhotos(files) { enqueue(files); location.hash = '#/scan'; }

/** Photos shared into Drape from another app wait in a cache the service worker fills; pick them up and queue them. */
async function takeShared() {
  let files = await fromAndroid();
  if (!inApp) try {
    const cache = await caches.open(SHARED);
    for (const req of await cache.keys()) { const res = await cache.match(req); if (res) files.push(await res.blob()); await cache.delete(req); }
  } catch { /* no cache support: nothing to pick up */ }
  if (!files.length) { mode = pending?.found.length ? 'review' : 'camera'; toast('No photo arrived. Share a picture or a screenshot, not a link.'); return refresh(); }
  enqueue(files);
}

// ---------- camera
function cameraView() {
  const video = h('video', { autoplay: true, playsinline: true, muted: true });
  video.muted = true;
  const library = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: (e) => enqueue([...e.target.files]) });
  const native = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: (e) => enqueue([...e.target.files]) });
  const torch = h('button', { class: 'cam-btn', 'aria-label': 'Light', hidden: true, onclick: async () => {
    const on = !torch.classList.contains('on');
    try { await track.applyConstraints({ advanced: [{ torch: on }] }); torch.classList.toggle('on', on); } catch { toast('The light is not available on this camera.'); }
  } }, icon('bolt', 20));
  const zoom = h('input', { type: 'range', hidden: true, 'aria-label': 'Zoom', oninput: (e) => track?.applyConstraints({ advanced: [{ zoom: Number(e.target.value) }] }).catch(() => {}) });
  const middle = h('div', { class: 'cam-frame' });
  const shutter = h('button', { class: 'shutter', 'aria-label': 'Take photo', onclick: async () => {
    shutter.disabled = true; root.classList.add('flash'); setTimeout(() => root.classList.remove('flash'), 140); navigator.vibrate?.(12);
    const blob = await shoot(video); shutter.disabled = false;
    if (blob) enqueue([blob], { stay: true }); else toast('Could not take the photo. Try the phone camera button.');
  } });
  const tray = h('div', { class: 'cam-tray', hidden: true });
  paintTray = () => {
    if (!tray.isConnected && tray.parentNode == null) return;
    const total = jobs.length, read = jobs.filter((j) => !open(j)).length, pieces = pending?.found.length || 0;
    tray.hidden = !total;
    fill(tray,
      h('div', { class: 'cam-thumbs' }, jobs.slice(-4).map((j) => h('span', { class: `cam-thumb ${j.state}` }, j.thumb ? h('img', { src: j.thumb, alt: '' }) : null))),
      h('p', { class: 'cam-count', role: 'status' }, read < total ? `${total} ${total === 1 ? 'photo' : 'photos'}, reading ${Math.min(read + 1, total)}` : `${pieces} ${pieces === 1 ? 'piece' : 'pieces'} found`),
      h('button', { class: 'btn', onclick: finish }, read < total ? 'Done' : 'Review'));
  };
  const root = h('div', { class: 'cam' },
    video,
    h('div', { class: 'cam-top' },
      h('button', { class: 'cam-btn', 'aria-label': 'Close', onclick: () => { stopCamera(); if (jobs.length) return finish(); history.length > 1 ? history.back() : (location.hash = '#/closet'); } }, icon('x', 20)),
      h('p', { class: 'cam-hint' }, 'One piece, or a whole outfit. Keep shooting: photos are read while you go.'),
      h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, torch,
        h('button', { class: 'cam-btn', 'aria-label': 'Switch camera', onclick: () => { facing = facing === 'environment' ? 'user' : 'environment'; stream?.getTracks().forEach((t) => t.stop()); start(); } }, icon('flip', 20)))),
    middle,
    h('div', { class: 'cam-bottom', style: { flexWrap: 'wrap', rowGap: '12px' } },
      tray,
      h('div', { style: { flexBasis: '100%' } }, zoom),
      h('button', { class: 'cam-side', onclick: () => library.click() }, icon('image', 24), 'Photos'),
      shutter,
      h('button', { class: 'cam-side', onclick: () => native.click(), title: 'Opens the phone’s own camera app, with HDR and night mode' }, icon('camera', 24), 'Phone camera'),
      library, native));

  async function start(again = false) {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
      // ask for the largest picture the sensor gives; the browser settles on the nearest size it has
      const got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 4096 }, height: { ideal: 3072 } } });
      if (!root.isConnected) return got.getTracks().forEach((t) => t.stop()); // the screen was left before the camera came
      stream = got; track = stream.getVideoTracks()[0]; video.srcObject = stream;
      // some phones hand over a camera that never sends a picture: ask for it once more
      const mine = stream; if (!again) setTimeout(() => { if (stream === mine && root.isConnected && !video.videoWidth) { mine.getTracks().forEach((t) => t.stop()); start(true); } }, 4000);
      const caps = track.getCapabilities?.() || {};
      torch.hidden = !caps.torch;
      if (caps.zoom && caps.zoom.max > caps.zoom.min) { zoom.hidden = false; zoom.min = caps.zoom.min; zoom.max = Math.min(caps.zoom.max, 5); zoom.step = caps.zoom.step || 0.1; zoom.value = track.getSettings().zoom || caps.zoom.min; }
    } catch (err) {
      shutter.disabled = true; shutter.style.opacity = '.35';
      middle.replaceWith(h('div', { class: 'cam-msg' },
        h('p', null, err?.name === 'NotAllowedError' ? 'Drape has no permission to use the camera here.' : 'The live camera is not available here.'),
        h('p', { style: { color: '#cfcfcf', fontSize: '13px' } }, 'You can still take a photo with the phone’s camera app, or pick photos you already have.'),
        h('button', { class: 'btn', onclick: () => native.click() }, icon('camera'), 'Open phone camera'),
        h('button', { class: 'btn', onclick: () => library.click() }, icon('image'), 'Choose photos')));
    }
  }
  start(); paintTray();
  return root;
}

async function shoot(video) {
  let blob = null;
  if (track && 'ImageCapture' in window) {
    // a real still from the sensor at its full size, not a frame of the preview
    try {
      const ic = new ImageCapture(track); let opts;
      try { const c = await ic.getPhotoCapabilities(); if (c.imageWidth?.max) opts = { imageWidth: c.imageWidth.max, imageHeight: c.imageHeight.max }; } catch { /* use defaults */ }
      try { blob = await ic.takePhoto(opts); } catch { blob = await ic.takePhoto(); }
    } catch { blob = null; }
  }
  if (!blob && video.videoWidth) blob = await toBlob(draw(video, { width: video.videoWidth, height: video.videoHeight }), 0.95);
  return blob;
}

function busyView() {
  const total = jobs.length, read = jobs.filter((j) => !open(j)).length, last = [...jobs].reverse().find((j) => j.thumb);
  const text = saving ? saving.text : !total ? 'Opening the shared photos' : fetched ? 'Getting the clothes reader' : 'Reading your photos';
  const count = saving ? saving.count : fetched || (total > 1 ? `${Math.min(read + 1, total)} of ${total}` : '');
  const thumb = saving?.thumb || last?.thumb;
  return h('div', { class: 'busy', style: { minHeight: '100dvh', alignContent: 'center' } },
    thumb ? h('img', { src: thumb, alt: '' }) : null, h('div', { class: 'bar' }), h('h1', { style: { fontSize: '16px' } }, text), count && h('p', { class: 'muted' }, count));
}

// ---------- review
const lowerFirst = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);

const longDay = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function reviewView() {
  const found = pending.found;
  const saveBtn = h('button', { class: 'btn primary', onclick: commit });
  const count = () => { const n = found.filter((f) => f.include && !sameAs(f)).length, links = found.filter((f) => f.include && sameAs(f)).length;
    saveBtn.textContent = n ? `Save ${n} to closet` : links ? 'Save' : 'Nothing to save'; saveBtn.disabled = !n && !links; };

  for (const f of found) {
    const card = h('div', { class: 'card found-card' });
    const paint = () => {
      const d = f.data, same = sameAs(f), could = sameAs(f, true), owned = same && f.match.kind === 'closet';
      // a clean scan of a piece whose picture was cropped from a worn photo is the better picture: offer it, switched on
      const rough = owned && same.from === 'worn' && !f.worn;
      if (owned && f.swap == null) f.swap = rough;
      card.className = `card found-card${f.include ? '' : ' off'}`;
      fill(card,
        // once you have said yes to drawings, a worn-photo piece shows the drawing it will get
        h('span', { class: 'tile-ph' }, h('img', { class: `ph${pending.draw && f.worn && !same ? ' cut' : ''}`, src: pending.draw && f.worn && !same ? drawThumb(d) : f.thumb, alt: '' })),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '8px', minWidth: 0 } },
          same
            ? [h('div', null, h('p', { style: { fontWeight: 500 } }, `Same as your ${lowerFirst(owned ? same.name : same.data.name) || 'other piece'}?`),
                h('p', { class: 'muted small' }, owned ? 'It looks like a piece already in your closet. Unless you say otherwise, it is not added again.' : 'It looks like the same piece as in another photo. Unless you say otherwise, it is saved once.')),
              h('div', { class: 'row' }, h('span', { class: 'match-thumb' }, h('img', { class: 'ph', src: same.thumb, alt: '' })),
                h('button', { class: 'chip', 'aria-pressed': String(f.answer === 'same'), onclick: () => { f.answer = 'same'; paint(); count(); } }, 'Yes, same piece'),
                h('button', { class: 'chip', 'aria-pressed': 'false', onclick: () => { f.answer = 'new'; paint(); count(); } }, 'No, add as new')),
              owned && h('label', { class: 'swap' }, h('span', { class: 'switch' }, h('input', { type: 'checkbox', checked: f.swap || null, onchange: (e) => { f.swap = e.target.checked; } }), h('span')),
                h('span', null, h('span', { style: { fontWeight: 500, display: 'block' } }, rough ? 'Use this cleaner photo for it' : 'Use this photo for it'),
                  h('span', { class: 'muted small' }, rough ? 'Its current picture was cut from a photo of you wearing it.' : 'Replaces its current picture. Its details and history stay.')))]
            : [h('input', { class: 'input', value: d.name, placeholder: 'Name this piece', 'aria-label': 'Name', oninput: (e) => { d.name = e.target.value; } }),
              h('select', { class: 'input', 'aria-label': 'Category', value: d.category, onchange: (e) => { d.category = e.target.value; } }, CATEGORIES.map((c) => h('option', { value: c.id }, c.label))),
              !f.byHand && h('div', { class: 'row' },
                d.type && h('span', { class: 'chip static' }, d.type),
                d.colors[0] && h('span', { class: 'chip static' }, swatch(d.hex || COLOR[d.colors[0]].hex), COLOR[d.colors[0]].label),
                d.fabric !== 'Other' && h('span', { class: 'chip static' }, d.fabric),
                f.low && h('span', { class: 'pill warn' }, 'Check this one'))],
          h('div', { class: 'row' },
            h('button', { class: 'link', onclick: () => { f.include = !f.include; repaint(); } }, f.include ? 'Skip' : 'Include'),
            !same && could && h('button', { class: 'link', onclick: () => { f.answer = 'same'; paint(); count(); } }, 'It is the same piece after all'))),
        !same && h('details', { open: f.byHand || null }, h('summary', null, 'All details'), itemForm(d, { compact: true })));
    };
    f.paint = paint; f.card = card; paint();
  }
  // skipping one piece can change what another is compared with, so every card is drawn again
  function repaint() { for (const f of found) f.paint(); count(); paintAsk(); }

  // one block per photo: a photo with several pieces is a look, with a header for its name and whether to keep it as an outfit
  const groups = h('div', { class: 'looks' }); let loose = null, outfitsFound = 0;
  pending.looks.forEach((look, i) => {
    const mine = found.filter((f) => f.look === i);
    if (!look || !mine.length) return;
    if (!look.several) { if (!loose) groups.append(loose = h('div', { class: 'found' })); loose.append(...mine.map((f) => f.card)); return; }
    loose = null; outfitsFound++;
    const past = look.date && look.date < today();
    const name = h('input', { class: 'input', value: look.name || '', placeholder: 'Name this outfit', 'aria-label': 'Outfit name', oninput: (e) => { look.name = e.target.value; }, hidden: !look.on });
    const note = h('p', { class: 'muted small' });
    const say = () => { note.textContent = !look.on ? `Only the ${mine.length} pieces are saved, not the outfit.` : past ? `Kept as an outfit and logged as worn on ${longDay(look.date)}.` : 'Kept as an outfit, with this photo.'; };
    say();
    groups.append(h('section', { class: 'look' },
      h('div', { class: 'card look-head' }, h('span', { class: 'look-photo' }, h('img', { class: 'ph', src: look.thumb, alt: '' })),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '10px', minWidth: 0 } },
          h('div', { class: 'set-row' }, h('div', null, h('p', { style: { fontWeight: 500 } }, 'Outfit from this photo'), note),
            h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: look.on || null, 'aria-label': 'Keep as an outfit', onchange: (e) => { look.on = e.target.checked; name.hidden = !look.on; say(); } }), h('span'))),
          name)),
      h('div', { class: 'found' }, mine.map((f) => f.card))));
  });
  const left = jobs.filter((j) => j.state === 'empty').length, broke = jobs.filter((j) => j.state === 'failed');
  // pieces cropped from photos of you wearing them have rough pictures: ask, never assume, whether to draw them instead
  const ask = h('div', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '10px', marginBottom: '12px' } });
  const paintAsk = () => {
    const rough = found.filter((f) => f.worn && f.include && !sameAs(f)).length;
    ask.style.display = rough ? 'grid' : 'none';
    fill(ask, h('div', null, h('p', { style: { fontWeight: 500 } }, `Create clean drawings for the ${rough === 1 ? 'piece' : `${rough} pieces`} from worn photos?`),
        h('p', { class: 'muted small' }, 'Their pictures are cut from photos of you wearing them, so they are rough. A drawing shows the type and colour of the piece; its real photo stays one tap away.')),
      h('div', { class: 'row' },
        h('button', { class: 'chip', 'aria-pressed': String(pending.draw === true), onclick: () => { pending.draw = true; repaint(); paintAsk(); } }, 'Yes, draw them'),
        h('button', { class: 'chip', 'aria-pressed': String(pending.draw === false), onclick: () => { pending.draw = false; repaint(); paintAsk(); } }, 'No, keep the photos')));
  };
  paintAsk();

  count();
  const n = found.length, asked = found.filter((f) => sameAs(f)).length, from = outfitsFound ? ` in ${outfitsFound === 1 ? 'one outfit' : `${outfitsFound} outfits`}` : '';
  return h('div', null,
    titleRow('Review', `${n === 1 ? 'One piece' : `${n} pieces`}${from} found. ${asked ? `${asked === 1 ? 'One looks' : `${asked} look`} like something you already have: please check.` : 'Check the names, then save.'}`),
    !hasKey() && !pending.sorted && h('div', { class: 'notice', style: { marginBottom: '12px', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '8px' } },
      h('span', null, found.some((f) => f.named) ? `Named on this phone. Types are usually right; fabrics are a good guess, so give them a look.${inApp ? '' : ' For a second opinion, Claude can sort these photos.'}` : found.some((f) => f.onPhone) ? `Read on this phone: the pieces and colours are found, but names and types are rough and fabrics are unknown.${inApp ? ' Please check them.' : ' Check them, or have Claude sort these photos for full details.'}` : `These could not be read on the phone, so fill them in by hand${inApp ? '' : ', or have Claude sort the photos'}.`),
      !inApp && h('button', { class: 'btn', style: { justifySelf: 'start' }, onclick: sendForSorting }, 'Send to Claude for sorting')),
    (left || broke.length) ? h('p', { class: 'notice', style: { marginBottom: '12px' } }, [left && `${left === 1 ? 'One photo had' : `${left} photos had`} no outfit to read and ${left === 1 ? 'was' : 'were'} left out.`, broke.length && `${broke.length === 1 ? 'One photo' : `${broke.length} photos`} could not be read${broke[0].why ? `: ${broke[0].why}` : '.'}`].filter(Boolean).join(' ')) : null,
    ask, groups,
    h('div', { class: 'sticky-bar', style: { marginTop: '16px' } },
      h('button', { class: 'btn icon-only', 'aria-label': 'Discard this scan', title: 'Discard', onclick: () => { reset(); refresh(); } }, icon('trash')),
      h('button', { class: 'btn', onclick: () => { mode = 'camera'; refresh(); } }, icon('plus'), 'Add photo'),
      saveBtn));
}

async function commit() {
  const { found, looks } = pending, ids = new Map(), outfits = []; let added = 0, held = 0, swapped = 0, t = Date.now(), outfitId = null;
  const swaps = (f) => f.include && f.swap && f.match?.kind === 'closet' && sameAs(f);
  const isNew = (f) => f.include && !sameAs(f), fresh = found.filter(isNew).length;
  let cutting = settings.get().cutouts, cutFailed = false;
  saving = { text: 'Saving to your closet', count: '', thumb: found.find((f) => f.include)?.thumb }; await refresh();
  // 1. photo by photo: the stored copy is opened once, its new pieces are cropped from it, then it is let go
  for (const [i, look] of looks.entries()) {
    const mine = found.filter((f) => f.look === i && f.include);
    if (!look || !mine.length) continue;
    const src = mine.some(isNew) || mine.some(swaps) || look.on ? await decode(look.blob) : null;
    for (const f of mine.filter(isNew)) {
      const d = f.data, id = uid();
      if (!d.name.trim()) d.name = [COLOR[d.colors[0]]?.label, (d.type || CAT[d.category].one).toLowerCase()].filter(Boolean).join(' ');
      await putPhoto(id, await toBlob(draw(src, { box: f.box, maxEdge: 1400 }), 0.9));
      const origThumb = f.origThumb || f.thumb;
      let rec = { ...d, name: d.name.trim(), id, photo: id, thumb: origThumb, orig: { photo: id, thumb: origThumb }, cut: null, look: 'orig', from: f.worn ? 'worn' : f.onPhone ? 'phone' : 'scan', favorite: false, status: 'clean', createdAt: t-- };
      if (f.worn && pending.draw != null) rec.drawAsked = true; // the question was answered here, so the closet does not ask again
      if (f.cutBlob) { await putPhoto(`${id}-cut`, f.cutBlob); rec = withLook({ ...rec, cut: { photo: `${id}-cut`, thumb: f.thumb } }, 'cut'); }
      else if (f.worn && pending.draw) rec = withLook(rec, 'draw');
      else if (cutting) {
        saving = { thumb: f.thumb, text: 'Cutting out the piece', count: fresh > 1 ? `${added + 1} of ${fresh}` : '' }; await refresh();
        // the first cut-out downloads the model; if that fails (offline), the originals are kept and nothing is lost
        try { const made = await makeCut(rec); if (made) rec = withLook(made, 'cut'); } catch { cutting = false; cutFailed = true; }
      }
      await save('items', rec, { silent: true });
      ids.set(f.key, id); added++;
    }
    // a piece you already own, photographed again: its picture is replaced, nothing else about it changes
    for (const f of mine.filter(swaps)) {
      saving = { thumb: f.thumb, text: 'Replacing the photo', count: '' }; await refresh();
      const r = await swapPhoto(sameAs(f), src, { box: f.box, from: f.worn ? 'worn' : 'scan', cut: cutting });
      if (r.cutFailed) { cutting = false; cutFailed = true; }
      swapped++;
    }
    if (look.on) outfits.push({ i, look, photo: await toBlob(draw(src, { maxEdge: 1600 }), 0.88), thumb: thumbURL(src) });
  }
  // 2. duplicates point at the piece they match: one in the closet, or one just saved from another photo
  for (let pass = 0; pass < 3; pass++) for (const f of found.filter((f) => f.include && !ids.has(f.key))) {
    const same = sameAs(f); if (!same) continue;
    const id = f.match.kind === 'closet' ? same.id : ids.get(same.key);
    if (id) { ids.set(f.key, id); held++; }
  }
  // 3. the looks kept as outfits, made of the pieces as they now exist in the closet. Photos of one outfit are merged:
  //    the very same pieces, or two or more of the same main pieces on the same day (one photo shows the shoes, another
  //    the watch). A photo from an earlier day also records the day the outfit was worn.
  const mainOf = (list) => list.filter((id) => ['top', 'bottom', 'onepiece', 'layer'].includes(slotOf(item(id) || {})));
  const sets = [];
  for (const o of outfits) {
    const itemIds = [...new Set(found.filter((f) => f.look === o.i && ids.has(f.key)).map((f) => ids.get(f.key)))];
    if (itemIds.length < 2) continue;
    const date = o.look.date || null;
    const same = sets.find((g) => (g.ids.size === itemIds.length && itemIds.every((id) => g.ids.has(id))) || (date && g.dates.has(date) && mainOf(itemIds).filter((id) => g.ids.has(id)).length >= 2));
    if (same) { itemIds.forEach((id) => same.ids.add(id)); if (date) same.dates.add(date); continue; }
    sets.push({ ids: new Set(itemIds), dates: new Set(date ? [date] : []), name: o.look.name, photo: o.photo, thumb: o.thumb });
  }
  const known = new Map(state.outfits.map((x) => [[...x.itemIds].sort().join(), x.id])); let kept = 0, lastOutfit = null;
  for (const g of sets) {
    const itemIds = [...g.ids], set = [...itemIds].sort().join(); let id = known.get(set);
    if (!id) {
      id = uid(); known.set(set, id); kept++; lastOutfit = id;
      await putPhoto(id, g.photo);
      const occ = OCCASIONS.find((x) => itemIds.every((p) => item(p)?.occasions?.includes(x))) || 'Casual';
      await save('outfits', { id, name: (g.name || '').trim() || nameFor(itemIds.map(item).filter(Boolean)) || 'Scanned outfit', occasion: occ, itemIds, notes: '', favorite: false, source: 'scan', photo: id, thumb: g.thumb, createdAt: t-- }, { silent: true });
    }
    for (const day of g.dates) if (day < today()) await logWear(itemIds, id, day);
  }
  outfitId = kept === 1 ? lastOutfit : null;
  if (pending.sorted) await forget(pending.sorted);
  reset();
  if (cutFailed) toast('Cut-outs could not be made just now, so the original photos were kept.');
  toast(`${added ? `${added === 1 ? 'One piece' : `${added} pieces`} added` : 'No new pieces'}${held ? `, ${held} already owned` : ''}${kept ? `, ${kept === 1 ? 'one outfit' : `${kept} outfits`} saved` : ''}${swapped ? `, ${swapped === 1 ? 'one photo' : `${swapped} photos`} replaced` : ''}`);
  location.hash = outfitId ? `#/outfit/${outfitId}` : kept > 1 ? '#/outfits' : '#/closet';
  notify();
}
