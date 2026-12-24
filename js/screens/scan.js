// Scan: a full-screen camera at the phone's highest resolution, then a review of what was found.
import { h, fill, icon, toast, titleRow, swatch } from '../ui.js';
import { save, putPhoto, uid, item, notify, settings } from '../db.js';
import { makeCut, withLook } from '../cutout.js';
import { decode, draw, toBlob, thumbURL, dominantColor, padBox } from '../image.js';
import { scanPhoto, hasKey } from '../ai.js';
import { CATEGORIES, CAT, COLOR, nearestColor, OCCASIONS } from '../taxonomy.js';
import { itemForm, blankItem } from '../form.js';
import { refresh } from '../app.js';

export const immersive = true, manual = true;
let stream = null, track = null, pending = null, busy = null, facing = 'environment';

export function leave() { stopCamera(); }
function stopCamera() { stream?.getTracks().forEach((t) => t.stop()); stream = track = null; }

export function render() {
  if (busy) return busyView();
  if (pending) { document.body.classList.remove('immersive'); stopCamera(); return reviewView(); }
  return cameraView();
}

// ---------- camera
function cameraView() {
  const video = h('video', { autoplay: true, playsinline: true, muted: true });
  video.muted = true;
  const library = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: (e) => handle([...e.target.files]) });
  const native = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: (e) => handle([...e.target.files]) });
  const torch = h('button', { class: 'cam-btn', 'aria-label': 'Light', hidden: true, onclick: async () => {
    const on = !torch.classList.contains('on');
    try { await track.applyConstraints({ advanced: [{ torch: on }] }); torch.classList.toggle('on', on); } catch { toast('The light is not available on this camera.'); }
  } }, icon('bolt', 20));
  const zoom = h('input', { type: 'range', hidden: true, 'aria-label': 'Zoom', oninput: (e) => track?.applyConstraints({ advanced: [{ zoom: Number(e.target.value) }] }).catch(() => {}) });
  const middle = h('div', { class: 'cam-frame' });
  const shutter = h('button', { class: 'shutter', 'aria-label': 'Take photo', onclick: () => shoot(video) });
  const root = h('div', { class: 'cam' },
    video,
    h('div', { class: 'cam-top' },
      h('button', { class: 'cam-btn', 'aria-label': 'Close', onclick: () => { stopCamera(); history.length > 1 ? history.back() : (location.hash = '#/closet'); } }, icon('x', 20)),
      h('p', { class: 'cam-hint' }, 'One piece, or a whole outfit. Fill the frame, in good light.'),
      h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, torch,
        h('button', { class: 'cam-btn', 'aria-label': 'Switch camera', onclick: () => { facing = facing === 'environment' ? 'user' : 'environment'; stopCamera(); start(); } }, icon('flip', 20)))),
    middle,
    h('div', { class: 'cam-bottom', style: { flexWrap: 'wrap', rowGap: '12px' } },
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
  start();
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
  if (!blob) return toast('Could not take the photo. Try the phone camera button.');
  handle([blob]);
}

// ---------- reading the photos
async function handle(files) {
  files = files.filter((f) => f && (!f.type || f.type.startsWith('image/')));
  if (!files.length) return;
  stopCamera();
  pending = pending || { found: [], looks: [] };
  for (const [n, file] of files.entries()) {
    let bitmap;
    try { bitmap = await decode(file); } catch { toast('One photo could not be opened.'); continue; }
    const src = draw(bitmap, { maxEdge: 2400 }); // the working copy every crop is cut from
    busy = { thumb: thumbURL(src), text: hasKey() ? 'Reading the photo' : 'Preparing the photo', count: files.length > 1 ? `${n + 1} of ${files.length}` : '' };
    await refresh();
    let result = null;
    if (hasKey()) { try { result = await scanPhoto(src); } catch (err) { toast(err.message || 'The photo could not be read.'); } }
    const look = pending.looks.length;
    if (result?.items.length) {
      pending.looks.push({ src, name: result.outfit_name, on: result.photo_kind === 'outfit_worn' && result.items.length > 1, several: result.items.length > 1 });
      for (const it of result.items) {
        const box = result.items.length === 1 && result.photo_kind === 'single_item' ? padBox(it.box, src.width, src.height, 0.08) : padBox(it.box, src.width, src.height);
        pending.found.push({ key: uid(), look, src, box, thumb: thumbURL(src, box), include: true, existing: it.existing_id || null, low: it.confidence === 'low',
          data: { ...blankItem(), name: it.name, category: it.category, type: it.type, colors: it.colors.slice(0, 3), hex: it.primary_hex || dominantColor(src, box), pattern: it.pattern, fabric: it.fabric,
            seasons: it.seasons, occasions: it.occasions, formality: it.formality, warmth: it.warmth, brand: it.brand } });
      }
    } else {
      if (result && !result.items.length) toast('No clothing was found in that photo. You can still add it by hand.');
      const hex = dominantColor(src), box = { x: 0, y: 0, w: src.width, h: src.height };
      pending.looks.push({ src, name: '', on: false, several: false });
      pending.found.push({ key: uid(), look, src, box, thumb: thumbURL(src), include: true, existing: null, byHand: true, data: { ...blankItem(), colors: [nearestColor(hex)], hex } });
    }
  }
  busy = null;
  if (!pending.found.length) pending = null;
  await refresh();
}

function busyView() {
  return h('div', { class: 'busy', style: { minHeight: '100dvh', alignContent: 'center' } },
    h('img', { src: busy.thumb, alt: '' }), h('div', { class: 'bar' }), h('h1', { style: { fontSize: '16px' } }, busy.text), busy.count && h('p', { class: 'muted' }, busy.count));
}

// ---------- review
function reviewView() {
  const found = pending.found, list = h('div', { class: 'found' });
  const saveBtn = h('button', { class: 'btn primary', onclick: commit });
  const count = () => { const n = found.filter((f) => f.include && !f.existing).length, links = found.filter((f) => f.include && f.existing).length;
    saveBtn.textContent = n ? `Save ${n} to closet` : links ? 'Save' : 'Nothing to save'; saveBtn.disabled = !n && !links; };

  for (const f of found) {
    const known = f.existing && item(f.existing);
    const card = h('div', { class: `card found-card${f.include ? '' : ' off'}` });
    const paint = () => {
      const d = f.data, linked = f.existing && known;
      card.className = `card found-card${f.include ? '' : ' off'}`;
      fill(card,
        h('span', { class: 'tile-ph' }, h('img', { class: 'ph', src: f.thumb, alt: '' })),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '8px', minWidth: 0 } },
          linked
            ? h('div', null, h('p', { style: { fontWeight: 500 } }, `Already in your closet: ${known.name}`), h('p', { class: 'muted small' }, 'It will be linked, not added twice.'))
            : [h('input', { class: 'input', value: d.name, placeholder: 'Name this piece', 'aria-label': 'Name', oninput: (e) => { d.name = e.target.value; } }),
              h('select', { class: 'input', 'aria-label': 'Category', value: d.category, onchange: (e) => { d.category = e.target.value; } }, CATEGORIES.map((c) => h('option', { value: c.id }, c.label))),
              !f.byHand && h('div', { class: 'row' },
                d.type && h('span', { class: 'chip static' }, d.type),
                d.colors[0] && h('span', { class: 'chip static' }, swatch(d.hex || COLOR[d.colors[0]].hex), COLOR[d.colors[0]].label),
                d.fabric !== 'Other' && h('span', { class: 'chip static' }, d.fabric),
                f.low && h('span', { class: 'pill warn' }, 'Check this one'))],
          h('div', { class: 'row' },
            h('button', { class: 'link', onclick: () => { f.include = !f.include; paint(); count(); } }, f.include ? 'Skip' : 'Include'),
            known && h('button', { class: 'link', onclick: () => { f.existing = f.existing ? null : known.id; paint(); count(); } }, f.existing ? 'Add as new instead' : 'Link to existing'))),
        !linked && h('details', { open: f.byHand || null }, h('summary', null, 'All details'), itemForm(d, { compact: true })));
    };
    paint(); list.append(card);
  }

  const looks = pending.looks.map((look, i) => ({ look, i })).filter(({ look }) => look.several);
  const lookRows = looks.map(({ look, i }) => {
    const name = h('input', { class: 'input', value: look.name || '', placeholder: 'Name this outfit', 'aria-label': 'Outfit name', oninput: (e) => { look.name = e.target.value; }, hidden: !look.on });
    return h('div', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '12px' } },
      h('div', { class: 'set-row' }, h('div', null, h('p', { style: { fontWeight: 500 } }, 'Save this look as an outfit too'), h('p', { class: 'muted small' }, `The ${found.filter((f) => f.look === i).length} pieces from this photo, with the photo itself.`)),
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: look.on || null, 'aria-label': 'Save as outfit', onchange: (e) => { look.on = e.target.checked; name.hidden = !look.on; } }), h('span'))),
      name);
  });

  count();
  const n = found.length;
  return h('div', null,
    titleRow('Review', `${n === 1 ? 'One piece' : `${n} pieces`} found. Check the names, then save.`),
    !hasKey() && h('p', { class: 'notice', style: { marginBottom: '12px' } }, 'Automatic recognition is off, so fill these in by hand. ', h('a', { class: 'link', href: '#/settings' }, 'Add a Claude API key'), ' and Drape names and sorts each piece for you.'),
    list, lookRows.length ? h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '12px', marginTop: '12px' } }, lookRows) : null,
    h('div', { class: 'sticky-bar', style: { marginTop: '16px' } },
      h('button', { class: 'btn icon-only', 'aria-label': 'Discard this scan', title: 'Discard', onclick: () => { pending = null; refresh(); } }, icon('trash')),
      h('button', { class: 'btn', onclick: () => { const keep = pending; pending = null; refresh().then(() => { pending = keep; }); } }, icon('plus'), 'Add photo'),
      saveBtn));
}

async function commit() {
  const { found, looks } = pending, ids = new Map(); let added = 0, t = Date.now();
  const fresh = found.filter((f) => f.include && !(f.existing && item(f.existing))).length;
  let cutting = settings.get().cutouts, cutFailed = false;
  for (const f of found.filter((f) => f.include)) {
    if (f.existing && item(f.existing)) { ids.set(f.key, f.existing); continue; }
    const d = f.data, id = uid();
    if (!d.name.trim()) d.name = [COLOR[d.colors[0]]?.label, (d.type || CAT[d.category].one).toLowerCase()].filter(Boolean).join(' ');
    await putPhoto(id, await toBlob(draw(f.src, { box: f.box, maxEdge: 1400 }), 0.9));
    let rec = { ...d, name: d.name.trim(), id, photo: id, thumb: f.thumb, orig: { photo: id, thumb: f.thumb }, cut: null, look: 'orig', favorite: false, status: 'clean', createdAt: t-- };
    if (cutting) {
      busy = { thumb: f.thumb, text: 'Cutting out the piece', count: fresh > 1 ? `${added + 1} of ${fresh}` : '' }; await refresh();
      // the first cut-out downloads the model; if that fails (offline), the originals are kept and nothing is lost
      try { const made = await makeCut(rec); if (made) rec = withLook(made, 'cut'); } catch { cutting = false; cutFailed = true; }
    }
    await save('items', rec, { silent: true });
    ids.set(f.key, id); added++;
  }
  let outfitId = null;
  for (const [i, look] of looks.entries()) {
    const itemIds = [...new Set(found.filter((f) => f.look === i && ids.has(f.key)).map((f) => ids.get(f.key)))];
    if (!look.on || itemIds.length < 2) continue;
    outfitId = uid();
    await putPhoto(outfitId, await toBlob(draw(look.src, { maxEdge: 1600 }), 0.88));
    const occ = OCCASIONS.find((o) => itemIds.every((id) => item(id)?.occasions?.includes(o))) || 'Casual';
    await save('outfits', { id: outfitId, name: (look.name || '').trim() || 'Scanned outfit', occasion: occ, itemIds, notes: '', favorite: false, source: 'scan', photo: outfitId, thumb: thumbURL(look.src), createdAt: Date.now() }, { silent: true });
  }
  pending = null; busy = null;
  if (cutFailed) toast('Cut-outs could not be made just now, so the original photos were kept.');
  toast(added ? `${added === 1 ? 'One piece' : `${added} pieces`} added to your closet` : 'Saved');
  location.hash = outfitId ? `#/outfit/${outfitId}` : '#/closet';
  notify();
}
