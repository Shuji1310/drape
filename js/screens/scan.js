// Scan: a full-screen camera at the phone's highest resolution. Every photo joins a queue that is read in the
// background, so you can keep shooting; when you are done, everything found is reviewed and saved in one go.
// Photos can also arrive from the phone's own camera app, from the photo library, or shared from another app.
import { h, fill, icon, toast, titleRow, swatch } from '../ui.js';
import { save, putPhoto, uid, item, notify, settings, state } from '../db.js';
import { makeCut, withLook } from '../cutout.js';
import { decode, draw, toBlob, thumbURL, dominantColor, padBox } from '../image.js';
import { scanPhoto, hasKey } from '../ai.js';
import { CATEGORIES, CAT, COLOR, nearestColor, OCCASIONS } from '../taxonomy.js';
import { itemForm, blankItem } from '../form.js';
import { refresh } from '../app.js';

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
    const src = draw(await decode(job.file), { maxEdge: 2400 }); // the working copy every crop is cut from
    job.file = null; job.thumb = thumbURL(src); tick();
    let result = null;
    const seen = pending.found.filter((f) => !f.byHand && f.look !== job.look).map((f) => ({ id: `new-${f.key}`, ...f.data }));
    if (hasKey()) { try { result = await scanPhoto(src, seen); } catch (err) { if (!warned) { warned = true; toast(err.message || 'The photo could not be read.'); } } }
    // only a compressed copy of the photo is kept until saving, so a long batch does not fill the phone's memory
    const look = { blob: await toBlob(src, 0.9), name: '', on: false, several: false };
    if (result?.items.length) {
      look.name = result.outfit_name; look.several = result.items.length > 1; look.on = look.several && (result.photo_kind === 'outfit_worn' || Boolean(result.outfit_name));
      for (const it of result.items) {
        const box = result.items.length === 1 && result.photo_kind === 'single_item' ? padBox(it.box, src.width, src.height, 0.08) : padBox(it.box, src.width, src.height);
        const data = { ...blankItem(), name: it.name, category: it.category, type: it.type, colors: it.colors.slice(0, 3), hex: it.primary_hex || dominantColor(src, box), pattern: it.pattern, fabric: it.fabric,
            seasons: it.seasons, occasions: it.occasions, formality: it.formality, warmth: it.warmth, brand: it.brand };
        const match = it.existing_id ? (it.existing_id.startsWith('new-') ? { kind: 'batch', key: it.existing_id.slice(4) } : { kind: 'closet', id: it.existing_id }) : guess(data, job.look);
        pending.found.push({ key: uid(), look: job.look, box, thumb: thumbURL(src, box), include: true, match, answer: null, low: it.confidence === 'low', data });
      }
    } else {
      if (result && !warned) { warned = true; toast('No clothing was found in one photo. You can still add it by hand.'); }
      const hex = dominantColor(src);
      pending.found.push({ key: uid(), look: job.look, box: { x: 0, y: 0, w: src.width, h: src.height }, thumb: job.thumb, include: true, match: null, answer: null, byHand: true, data: { ...blankItem(), colors: [nearestColor(hex)], hex } });
    }
    pending.looks[job.look] = look; job.state = 'done';
  } catch { job.state = 'failed'; job.file = null; if (!warned) { warned = true; toast('One photo could not be opened.'); } }
  pump(); tick();
}

/** Called whenever the queue changes: updates the camera's tray in place, or moves on once the last photo is read. */
function tick() {
  if (mode === 'camera') return paintTray?.();
  if (mode !== 'busy' || saving) return;
  if (!jobs.some(open)) {
    mode = pending?.found.length ? 'review' : 'camera';
    if (!onScan() && mode === 'review') toast(`${pending.found.length === 1 ? 'One piece is' : `${pending.found.length} pieces are`} ready to review`, { action: 'Review', onAction: () => { location.hash = '#/scan'; } });
  }
  if (onScan()) refresh();
}
function finish() { stopCamera(); mode = jobs.some(open) ? 'busy' : pending?.found.length ? 'review' : 'camera'; refresh(); }

/** Photos shared into Drape from another app wait in a cache the service worker fills; pick them up and queue them. */
async function takeShared() {
  let files = [];
  try {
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

  async function start() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
      // ask for the largest picture the sensor gives; the browser settles on the nearest size it has
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 4096 }, height: { ideal: 3072 } } });
      track = stream.getVideoTracks()[0]; video.srcObject = stream;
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
  const text = saving ? saving.text : !total ? 'Opening the shared photos' : hasKey() ? 'Reading your photos' : 'Preparing your photos';
  const count = saving ? saving.count : total > 1 ? `${Math.min(read + 1, total)} of ${total}` : '';
  const thumb = saving?.thumb || last?.thumb;
  return h('div', { class: 'busy', style: { minHeight: '100dvh', alignContent: 'center' } },
    thumb ? h('img', { src: thumb, alt: '' }) : null, h('div', { class: 'bar' }), h('h1', { style: { fontSize: '16px' } }, text), count && h('p', { class: 'muted' }, count));
}

// ---------- review
const lowerFirst = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);

function reviewView() {
  const found = pending.found, list = h('div', { class: 'found' });
  const saveBtn = h('button', { class: 'btn primary', onclick: commit });
  const count = () => { const n = found.filter((f) => f.include && !sameAs(f)).length, links = found.filter((f) => f.include && sameAs(f)).length;
    saveBtn.textContent = n ? `Save ${n} to closet` : links ? 'Save' : 'Nothing to save'; saveBtn.disabled = !n && !links; };

  for (const f of found) {
    const card = h('div', { class: 'card found-card' });
    const paint = () => {
      const d = f.data, same = sameAs(f), could = sameAs(f, true), owned = same && f.match.kind === 'closet';
      card.className = `card found-card${f.include ? '' : ' off'}`;
      fill(card,
        h('span', { class: 'tile-ph' }, h('img', { class: 'ph', src: f.thumb, alt: '' })),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '8px', minWidth: 0 } },
          same
            ? [h('div', null, h('p', { style: { fontWeight: 500 } }, `Same as your ${lowerFirst(owned ? same.name : same.data.name) || 'other piece'}?`),
                h('p', { class: 'muted small' }, owned ? 'It looks like a piece already in your closet. Unless you say otherwise, it is not added again.' : 'It looks like the same piece as in another photo. Unless you say otherwise, it is saved once.')),
              h('div', { class: 'row' }, h('span', { class: 'match-thumb' }, h('img', { class: 'ph', src: same.thumb, alt: '' })),
                h('button', { class: 'chip', 'aria-pressed': String(f.answer === 'same'), onclick: () => { f.answer = 'same'; paint(); count(); } }, 'Yes, same piece'),
                h('button', { class: 'chip', 'aria-pressed': 'false', onclick: () => { f.answer = 'new'; paint(); count(); } }, 'No, add as new'))]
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
    f.paint = paint; paint(); list.append(card);
  }
  // skipping one piece can change what another is compared with, so every card is drawn again
  function repaint() { for (const f of found) f.paint(); count(); }

  const looks = pending.looks.map((look, i) => ({ look, i })).filter(({ look }) => look.several);
  const lookRows = looks.map(({ look, i }) => {
    const name = h('input', { class: 'input', value: look.name || '', placeholder: 'Name this outfit', 'aria-label': 'Outfit name', oninput: (e) => { look.name = e.target.value; }, hidden: !look.on });
    return h('div', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '12px' } },
      h('div', { class: 'set-row' }, h('div', null, h('p', { style: { fontWeight: 500 } }, 'Save this look as an outfit too'), h('p', { class: 'muted small' }, `The ${found.filter((f) => f.look === i).length} pieces from this photo, with the photo itself.`)),
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: look.on || null, 'aria-label': 'Save as outfit', onchange: (e) => { look.on = e.target.checked; name.hidden = !look.on; } }), h('span'))),
      name);
  });

  count();
  const n = found.length, asked = found.filter((f) => sameAs(f)).length;
  return h('div', null,
    titleRow('Review', `${n === 1 ? 'One piece' : `${n} pieces`} found. ${asked ? `${asked === 1 ? 'One looks' : `${asked} look`} like something you already have: please check.` : 'Check the names, then save.'}`),
    !hasKey() && h('p', { class: 'notice', style: { marginBottom: '12px' } }, 'Automatic recognition is off, so fill these in by hand. ', h('a', { class: 'link', href: '#/settings' }, 'Add a Claude API key'), ' and Drape names and sorts each piece for you.'),
    list, lookRows.length ? h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '12px', marginTop: '12px' } }, lookRows) : null,
    h('div', { class: 'sticky-bar', style: { marginTop: '16px' } },
      h('button', { class: 'btn icon-only', 'aria-label': 'Discard this scan', title: 'Discard', onclick: () => { reset(); refresh(); } }, icon('trash')),
      h('button', { class: 'btn', onclick: () => { mode = 'camera'; refresh(); } }, icon('plus'), 'Add photo'),
      saveBtn));
}

async function commit() {
  const { found, looks } = pending, ids = new Map(), outfits = []; let added = 0, held = 0, t = Date.now(), outfitId = null;
  const isNew = (f) => f.include && !sameAs(f), fresh = found.filter(isNew).length;
  let cutting = settings.get().cutouts, cutFailed = false;
  saving = { text: 'Saving to your closet', count: '', thumb: found.find((f) => f.include)?.thumb }; await refresh();
  // 1. photo by photo: the stored copy is opened once, its new pieces are cropped from it, then it is let go
  for (const [i, look] of looks.entries()) {
    const mine = found.filter((f) => f.look === i && f.include);
    if (!look || !mine.length) continue;
    const src = mine.some(isNew) || look.on ? await decode(look.blob) : null;
    for (const f of mine.filter(isNew)) {
      const d = f.data, id = uid();
      if (!d.name.trim()) d.name = [COLOR[d.colors[0]]?.label, (d.type || CAT[d.category].one).toLowerCase()].filter(Boolean).join(' ');
      await putPhoto(id, await toBlob(draw(src, { box: f.box, maxEdge: 1400 }), 0.9));
      let rec = { ...d, name: d.name.trim(), id, photo: id, thumb: f.thumb, orig: { photo: id, thumb: f.thumb }, cut: null, look: 'orig', favorite: false, status: 'clean', createdAt: t-- };
      if (cutting) {
        saving = { thumb: f.thumb, text: 'Cutting out the piece', count: fresh > 1 ? `${added + 1} of ${fresh}` : '' }; await refresh();
        // the first cut-out downloads the model; if that fails (offline), the originals are kept and nothing is lost
        try { const made = await makeCut(rec); if (made) rec = withLook(made, 'cut'); } catch { cutting = false; cutFailed = true; }
      }
      await save('items', rec, { silent: true });
      ids.set(f.key, id); added++;
    }
    if (look.on) outfits.push({ i, look, photo: await toBlob(draw(src, { maxEdge: 1600 }), 0.88), thumb: thumbURL(src) });
  }
  // 2. duplicates point at the piece they match: one in the closet, or one just saved from another photo
  for (let pass = 0; pass < 3; pass++) for (const f of found.filter((f) => f.include && !ids.has(f.key))) {
    const same = sameAs(f); if (!same) continue;
    const id = f.match.kind === 'closet' ? same.id : ids.get(same.key);
    if (id) { ids.set(f.key, id); held++; }
  }
  // 3. the looks kept as outfits, made of the pieces as they now exist in the closet
  for (const o of outfits) {
    const itemIds = [...new Set(found.filter((f) => f.look === o.i && ids.has(f.key)).map((f) => ids.get(f.key)))];
    if (itemIds.length < 2) continue;
    outfitId = uid();
    await putPhoto(outfitId, o.photo);
    const occ = OCCASIONS.find((x) => itemIds.every((id) => item(id)?.occasions?.includes(x))) || 'Casual';
    await save('outfits', { id: outfitId, name: (o.look.name || '').trim() || 'Scanned outfit', occasion: occ, itemIds, notes: '', favorite: false, source: 'scan', photo: outfitId, thumb: o.thumb, createdAt: Date.now() }, { silent: true });
  }
  reset();
  if (cutFailed) toast('Cut-outs could not be made just now, so the original photos were kept.');
  toast(`${added ? `${added === 1 ? 'One piece' : `${added} pieces`} added` : 'Nothing new added'}${held ? `, ${held} already owned` : ''}`);
  location.hash = outfitId ? `#/outfit/${outfitId}` : '#/closet';
  notify();
}
