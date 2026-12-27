// Makes the Play Store pictures from the real app, as it looks inside Android:  node tools/store-images.mjs
// Needs Chrome, and the models from  node tools/models.mjs. The name comes from android/gradle.properties.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', OUT = resolve('store'), APP = 'http://localhost:5198/';
const NAME = readFileSync('android/gradle.properties', 'utf8').match(/^appTitle=(.+)$/m)[1].trim();
const server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: '5198' } });
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9334', '--no-first-run', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'closet-'))}`, 'about:blank']);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); }), stop = (code) => { server.kill(); chrome.kill(); process.exit(code); };
setTimeout(() => { console.log('took too long'); stop(1); }, 100000);

async function open(url, w, h, dpr, inApp) {
  let t;
  for (let i = 0; !t && i < 40; i++) { try { t = await (await fetch('http://127.0.0.1:9334/json/new?about:blank', { method: 'PUT' })).json(); } catch { await wait(250); } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const calls = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { calls.get(m.id)(m); calls.delete(m.id); } };
  const send = (method, params = {}) => new Promise((r) => { calls.set(++id, (m) => { if (m.error) console.log(method, m.error.message); r(m.result); }); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable');
  if (inApp) await send('Page.addScriptToEvaluateOnNewDocument', { source: "window.DrapeAndroid = { hasShared: () => false, takeShared: () => '[]' };" });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: dpr > 1 });
  await send('Emulation.setScrollbarsHidden', { hidden: true });
  await send('Page.navigate', { url }); await wait(1500);
  const js = async (code) => { const r = await send('Runtime.evaluate', { expression: `(async()=>{const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) console.log('page error', r.exceptionDetails.exception?.description); return r.result?.value; };
  // the app's texts say "Drape"; the Android build swaps in the store name, so the pictures do too
  const rename = () => (NAME === 'Drape' ? null : js(`const w = document.createTreeWalker(document.body, 4); while (w.nextNode()) w.currentNode.data = w.currentNode.data.replace(/\\bDrape\\b/g, ${JSON.stringify(NAME)});`));
  const shot = async (name, clear) => { await rename(); if (clear) await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }); writeFileSync(join(OUT, name), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); console.log(name); };
  return { js, shot, send };
}
const extras = Promise.all([
  open(`${APP}store/banner.html?name=${encodeURIComponent(NAME)}`, 1024, 500, 1).then((p) => p.shot('banner.png')),
  open(`${APP}store/icon.html`, 512, 512, 1).then((p) => p.shot('icon.png', true)),
]);
const p = await open(APP, 405, 720, 8 / 3, true);
// the sample closet, without the pieces that show another company's name
await p.js(`await (await import('./js/sample.js')).loadSample(); const d = await import('./js/db.js'); for (const f of ['watch-steel', 'trainers-white', 'sunglasses-black']) await d.deleteItem(d.state.items.find(i => i.sample === f).id); (await import('./js/app.js')).refresh();`);
const go = (hash, code = '') => p.js(`location.hash = '${hash}'; await sleep(900); ${code} await sleep(600);`);
await go('#/today'); await p.shot('1-today.png');
await go('#/closet'); await p.shot('2-closet.png');
await go('#/outfits'); await p.shot('4-outfits.png');
await go('#/build', `const d = await import('./js/db.js'); const id = (f) => d.state.items.find(i => i.sample === f).id; location.hash = '#/build?items=' + ['shirt-blue', 'jeans-black', 'blazer-navy', 'loafers-brown', 'satchel-grey'].map(id).join(','); await sleep(900);`); await p.shot('5-build.png');
await go('#/plan', `const d = await import('./js/db.js'); const o = d.state.outfits; for (let i = 0; i < 5; i++) await d.save('plans', { date: d.today(new Date(Date.now() + i * 864e5)), outfitId: o[i % o.length].id }, { silent: true }); d.notify(); location.hash = '#/closet'; await sleep(500); location.hash = '#/plan'; await sleep(700);`); await p.shot('6-plan.png');
await go('#/stats'); await p.shot('7-stats.png');
await p.js(`const d = await import('./js/db.js'); await d.wipe(); const F = async (f) => new File([await (await fetch('sample/' + f + '.jpg')).blob()], f + '.jpg', { type: 'image/jpeg', lastModified: Date.now() }); (await import('./js/screens/scan.js')).importPhotos([await F('sweater-brown'), await F('handbag-yellow'), await F('boots-brown')]); for (let i = 0; i < 80 && !document.querySelector('.found-card'); i++) await sleep(500); window.scrollTo(0, 0); await sleep(700);`);
await p.shot('3-scan.png');
await extras; stop(0);
