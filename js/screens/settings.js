// Settings: recognition (the Claude key), weather, the sample closet, backup, storage.
import { h, backLink, titleRow, toast, confirmSheet, fmt, icon } from '../ui.js';
import { settings, state, exportAll, importAll, wipe, today } from '../db.js';
import { MODELS, testKey } from '../ai.js';
import { loadSample, removeSample, hasSample } from '../sample.js';
import { cutAll, showOriginals } from '../cutout.js';
import { waitingCard } from '../sorting.js';
import { inApp, saveFile } from '../native.js';

export const manual = true;

export async function render() {
  const s = settings.get();
  const section = (title, text, ...panel) => h('section', { class: 'set' }, h('div', null, h('h2', null, title), h('p', { class: 'muted', style: { marginTop: '4px' } }, text)), h('div', { class: 'set-panel' }, panel));
  const row = (title, text, control) => h('div', { class: 'set-row' }, h('div', { class: 'grow' }, h('p', { style: { fontWeight: 500 } }, title), text && h('p', { class: 'muted small' }, text)), control);
  const again = () => import('../app.js').then((m) => m.refresh());

  const key = h('input', { class: 'input', id: 'api-key', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'sk-ant-…', value: s.apiKey });
  const model = h('select', { class: 'input', id: 'model', value: s.model }, MODELS.map((m) => h('option', { value: m.id }, `${m.label} · ${m.note}`)));
  const status = h('p', { class: 'hint', role: 'status' }, s.apiKey ? 'A key is saved on this device.' : 'No key saved: photos are read on this phone.');
  const saveKey = async (test) => {
    settings.set({ apiKey: key.value.trim(), model: model.value });
    if (!key.value.trim()) { status.textContent = 'Key removed. Photos are read on this phone.'; return; }
    if (!test) { status.textContent = 'Saved on this device.'; return; }
    status.textContent = 'Checking the key with Claude';
    try { await testKey(); status.textContent = 'The key works. Scans will now be read automatically.'; } catch (err) { status.textContent = err.message; }
  };

  const cutStatus = h('p', { class: 'hint', role: 'status' }, s.cutouts ? 'On.' : 'Off: photos are shown as taken.');
  const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : false;
  const mb = (b) => `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0)} MB`;
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const r = await importAll(f); toast(`Restored ${fmt.plural(r.items, 'piece')} and ${fmt.plural(r.outfits, 'outfit')}`); again(); } catch (err) { toast(err.message || 'That file could not be read.'); }
  } });

  return h('div', { style: { maxWidth: '980px' } }, backLink('#/today', 'Today'), titleRow('Settings'),
    !inApp && section('Recognition', 'With a Claude API key, Drape reads each photo: it names the piece, files it under the right category and fills in colour, fabric, pattern, season and occasion. It also powers “Ask the stylist”.',
      h('div', { class: 'field' }, h('label', { for: 'api-key' }, 'Claude API key'), key,
        h('p', { class: 'hint' }, 'Create one at platform.claude.com. It is kept only on this device, and photos go straight from here to Anthropic when you scan. Each scan costs about a cent or two on your Anthropic account.')),
      h('div', { class: 'field' }, h('label', { for: 'model' }, 'Model'), model, h('p', { class: 'hint' }, 'Opus reads fabric and fine detail best. Opus 5.6 needs standard 30-day data retention on the Anthropic account.')),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => saveKey(true) }, 'Save and test'), h('button', { class: 'btn', onclick: () => saveKey(false) }, 'Save')), status),
    section(inApp ? 'Reading photos' : 'Without a key', inApp ? 'Drape reads your photos on this phone, and they never leave it: which pieces they show, then the type, colour, fabric and pattern of each.' : 'Drape reads your photos on this phone, free and without uploading them: which pieces they show, then the type, colour, fabric and pattern of each. For a second opinion, send photos to Claude from the scan review: you save one file to OneDrive, Claude sorts it on the computer, and you import the results here.',
      row('Name pieces on this phone', `${inApp ? '' : 'Downloads 61 MB with the first scan, then works offline. '}Off: pieces get rough names, and fabrics stay blank.`,
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: s.naming || null, 'aria-label': 'Name pieces on this phone', onchange: (e) => settings.set({ naming: e.target.checked }) }), h('span'))),
      !inApp && (waitingCard() || row('No photos are waiting', 'Photos you send for sorting are listed here until their results are imported.', null)),
      !inApp && h('p', { class: 'hint' }, 'Taking a worn outfit apart uses another free model (57 MB, downloaded once).')),
    section('Photos', 'A cut-out removes the background of each piece, so everything in your closet sits on the same clean tile. It is done on this device: no photo is uploaded for it. The original is always kept.',
      row('Clean cut-outs', `For new scans and every piece already here.${inApp ? '' : ' The first use downloads about 20 MB, once.'}`,
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: s.cutouts || null, 'aria-label': 'Clean cut-outs', onchange: async (e) => {
          const box = e.target, on = box.checked; settings.set({ cutouts: on }); box.disabled = true;
          try {
            if (!on) { await showOriginals(); cutStatus.textContent = 'Showing the original photos. The cut-outs are kept for when you switch back.'; }
            else { const r = await cutAll((done, total) => { cutStatus.textContent = `Cutting out ${done + 1} of ${total}`; }); cutStatus.textContent = r.missed ? `Done. ${r.missed} ${r.missed === 1 ? 'photo has' : 'photos have'} no clear piece and stay as they are.` : 'Done. Every piece is cut out.'; }
          } catch { cutStatus.textContent = 'Cut-outs need a connection the first time. Try again when online.'; }
          box.disabled = false;
        } }), h('span'))), cutStatus),
    section(inApp ? 'Prices' : 'Suggestions', inApp ? 'What you paid is only used to work out the cost per wear.' : 'What the daily outfit takes into account.',
      !inApp && row('Use today’s weather', 'Asks for your location and looks up the forecast at Open-Meteo. Only a position rounded to about 10 km is sent.',
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: s.weather || null, 'aria-label': 'Use today’s weather', onchange: (e) => { localStorage.removeItem('drape.weather'); settings.set({ weather: e.target.checked }); } }), h('span'))),
      row('Currency', 'For prices and cost per wear.', h('select', { class: 'input', style: { width: '110px' }, 'aria-label': 'Currency', value: s.currency, onchange: (e) => settings.set({ currency: e.target.value }) }, ['EUR', 'USD', 'GBP', 'CHF', 'ALL', 'CAD', 'AUD'].map((c) => h('option', { value: c }, c))))),
    section('Sample closet', 'Twenty-eight photographed pieces, three outfits and two months of wear, to try the app before scanning your own. Photos from Unsplash, credited in sample/CREDITS.md.',
      hasSample()
        ? row('Sample closet is loaded', 'Removing it leaves everything you scanned yourself.', h('button', { class: 'btn', onclick: async () => { await removeSample(); toast('Sample closet removed'); again(); } }, 'Remove'))
        : row('Not loaded', null, h('button', { class: 'btn', onclick: async (e) => { const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Loading'; try { await loadSample(); toast('Sample closet loaded'); } catch (err) { toast(err.message); } again(); } }, 'Load'))),
    section('Backup', 'Your closet lives only on this device. A backup file holds every piece, outfit, wear and photo, and restores on any phone or computer.',
      row('Save a backup file', `${fmt.plural(state.items.length, 'piece')}, ${fmt.plural(state.outfits.length, 'outfit')}`, h('button', { class: 'btn', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true;
        const all = await exportAll(), fileName = `drape-backup-${today()}.json`;
        if (inApp) { const ok = await saveFile(all, fileName); b.disabled = false; toast(ok ? 'Backup saved' : 'The backup was not saved.'); return; }
        const url = URL.createObjectURL(all), a = h('a', { href: url, download: fileName });
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000); b.disabled = false; toast('Backup saved to your downloads');
      } }, 'Save file')),
      row('Restore from a file', 'Adds to what is here; pieces with the same id are replaced.', h('button', { class: 'btn', onclick: () => file.click() }, 'Choose file')), file),
    section('Storage', 'Photos are kept at high quality, so a large closet takes real space.',
      row('Used on this device', est ? `${mb(est.usage || 0)} of about ${mb(est.quota || 0)} available` : 'This browser does not report it.', null),
      !inApp && row('Protect from automatic clean-up', persisted ? 'On: the browser will not clear Drape’s data to free space.' : 'Asks the browser never to clear Drape’s data when the phone runs low on space.',
        persisted ? h('span', { class: 'pill good' }, 'Protected') : h('button', { class: 'btn', onclick: async () => { const ok = await navigator.storage?.persist?.(); toast(ok ? 'Protected' : 'The browser declined. Installing Drape to the home screen usually allows it.'); again(); } }, 'Protect'))),
    section('Delete everything', 'Removes every piece, outfit, photo and log from this device. Your settings stay.',
      row('Start over', 'This cannot be undone. Save a backup first if in doubt.', h('button', { class: 'btn danger', onclick: async () => {
        if (!await confirmSheet({ title: 'Delete your whole closet?', text: `${fmt.plural(state.items.length, 'piece')} and ${fmt.plural(state.outfits.length, 'outfit')} will be deleted from this device, with their photos. This cannot be undone.`, confirm: 'Delete everything' })) return;
        await wipe(); toast('Everything was deleted'); again();
      } }, icon('trash'), 'Delete'))),
    h('p', { class: 'muted small', style: { padding: '8px 0 0' } }, `Drape ${self.DRAPE_VERSION} · `, h('a', { class: 'link', href: 'privacy.html' }, 'Privacy'), ' · ', h('a', { class: 'link', href: 'licences.html' }, 'Licences')));
}
