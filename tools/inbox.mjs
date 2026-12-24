// Sorting photos sent from the phone. Run from the drape folder:
//
//   node tools/inbox.mjs unpack            every "drape-to-sort-*" file in ../drape-inbox becomes a folder of pictures
//   node tools/inbox.mjs pack <batch>      <batch>/labels.json becomes ../drape-inbox/drape-sorted-<batch>.json
//
// Between the two, whoever sorts (Claude, in a session) looks at each photo-N.jpg and writes labels.json.
// The format of labels.json, the allowed words and the steps are in tools/SORTING.md.
// The inbox is outside this repository on purpose: the photos are personal and must never be committed.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), inbox = resolve(here, '..', '..', 'drape-inbox');
const T = await import(pathToFileURL(join(here, '..', 'js', 'taxonomy.js')).href);
const [cmd, arg] = process.argv.slice(2);

if (cmd === 'unpack') {
  if (!existsSync(inbox)) { mkdirSync(inbox, { recursive: true }); console.log('Made', inbox, '(empty: save a to-sort file from the phone here)'); process.exit(0); }
  const files = readdirSync(inbox).filter((f) => /^drape-to-sort.*\.(json|txt)$/i.test(f));
  if (!files.length) console.log('No to-sort files in', inbox);
  for (const f of files) {
    let data; try { data = JSON.parse(readFileSync(join(inbox, f), 'utf8')); } catch { console.log('Skipped (not readable):', f); continue; }
    if (data.app !== 'drape' || data.kind !== 'to-sort') { console.log('Skipped (not a to-sort file):', f); continue; }
    const dir = join(inbox, data.batch); mkdirSync(dir, { recursive: true });
    data.photos.forEach((p, i) => writeFileSync(join(dir, `photo-${i + 1}.jpg`), Buffer.from(p.jpeg.split(',')[1], 'base64')));
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ batch: data.batch, source: f, photos: data.photos.map((p, i) => ({ photo: i + 1, key: p.key, date: p.date, width: p.width, height: p.height })) }, null, 1));
    writeFileSync(join(dir, 'closet.txt'), (data.closet || []).map((c) => [c.id, c.name, c.category, c.type, (c.colors || []).join('/'), c.fabric, c.pattern].join(' | ')).join('\n') || '(the closet is empty)');
    const done = existsSync(join(dir, 'labels.json')), sorted = existsSync(join(inbox, `drape-sorted-${data.batch}.json`));
    console.log(`${data.batch}: ${data.photos.length} photos, ${(data.closet || []).length} pieces in the closet -> ${dir}${sorted ? '  [already sorted]' : done ? '  [labels written, not packed]' : '  [to do]'}`);
  }
} else if (cmd === 'pack' && arg) {
  const dir = join(inbox, arg), manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')), labels = JSON.parse(readFileSync(join(dir, 'labels.json'), 'utf8'));
  const closetIds = new Set(readFileSync(join(dir, 'closet.txt'), 'utf8').split('\n').map((l) => l.split(' | ')[0]));
  const cats = T.CATEGORIES.map((c) => c.id), colors = T.COLORS.map((c) => c.id), problems = [], out = [];
  const within = (v, list, what, where) => { if (!list.includes(v)) problems.push(`${where}: ${what} "${v}" is not one of ${list.join(', ')}`); return v; };
  for (const m of manifest.photos) {
    const l = labels.find((x) => x.photo === m.photo);
    if (!l) { problems.push(`photo ${m.photo}: no entry in labels.json (use kind "no_clothing" and no items when there is nothing to file)`); continue; }
    const items = (l.items || []).map((it, i) => {
      const where = `photo ${m.photo} item ${i + 1}`, b = it.box || [];
      if (b.length !== 4 || b.some((v) => typeof v !== 'number' || v < 0 || v > 1) || b[2] <= b[0] || b[3] <= b[1]) problems.push(`${where}: box must be [x1, y1, x2, y2] as fractions of the photo, 0 to 1`);
      if (!it.name) problems.push(`${where}: no name`);
      let existing = '';
      if (it.same_as) {
        const ref = String(it.same_as).match(/^(\d+)\/(\d+)$/); // "photo/item", both counted from 1, pointing at an earlier photo
        if (ref) { const pm = manifest.photos.find((x) => x.photo === Number(ref[1])); if (!pm || pm.photo >= m.photo) problems.push(`${where}: same_as "${it.same_as}" must point at an earlier photo`); else existing = `batch:${pm.key}:${Number(ref[2]) - 1}`; }
        else if (closetIds.has(it.same_as)) existing = it.same_as;
        else problems.push(`${where}: same_as "${it.same_as}" is neither a closet id nor "photo/item"`);
      }
      return { name: it.name, category: within(it.category, cats, 'category', where), type: it.type || '', colors: (it.colors || []).map((c) => within(c, colors, 'colour', where)),
        primary_hex: /^#[0-9a-f]{6}$/i.test(it.hex || '') ? it.hex : '', pattern: within(it.pattern || 'Solid', T.PATTERNS, 'pattern', where), fabric: within(it.fabric || 'Other', T.FABRICS, 'fabric', where),
        seasons: (it.seasons || []).map((v) => within(v, T.SEASONS, 'season', where)), occasions: (it.occasions || []).map((v) => within(v, T.OCCASIONS, 'occasion', where)),
        formality: Math.min(5, Math.max(1, it.formality || 3)), warmth: Math.min(5, Math.max(1, it.warmth || 3)), brand: it.brand || '',
        box: { x1: Math.round(b[0] * m.width), y1: Math.round(b[1] * m.height), x2: Math.round(b[2] * m.width), y2: Math.round(b[3] * m.height) }, existing_id: existing, confidence: it.confidence || 'high' };
    });
    out.push({ key: m.key, photo_kind: within(l.kind || (items.length ? 'single_item' : 'no_clothing'), ['single_item', 'outfit_worn', 'several_items', 'no_clothing'], 'kind', `photo ${m.photo}`), outfit_name: l.outfit || '', items });
  }
  if (problems.length) { console.log('Not packed. Fix these in labels.json:\n- ' + problems.join('\n- ')); process.exit(1); }
  const file = join(inbox, `drape-sorted-${manifest.batch}.json`);
  writeFileSync(file, JSON.stringify({ app: 'drape', kind: 'sorted', format: 1, batch: manifest.batch, sortedAt: new Date().toISOString(), photos: out }));
  console.log(`Packed ${out.length} photos, ${out.reduce((s, p) => s + p.items.length, 0)} pieces -> ${file}`);
} else {
  console.log('Usage: node tools/inbox.mjs unpack | pack <batch>');
}
