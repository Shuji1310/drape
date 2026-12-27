// Drives the Android app on an emulator (see .github/workflows/android.yml). Needs adb and Node 22+.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

const PKG = 'io.github.shuji1310.closet.test', ACT = `${PKG}/io.github.shuji1310.closet.MainActivity`;
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1e9 });
const sh = (cmd) => { try { return adb('shell', cmd); } catch (e) { return `FAILED ${e.stderr || e.message}`; } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
mkdirSync('shots', { recursive: true });
let n = 0, bad = 0;
const shot = (name) => writeFileSync(`shots/${String(++n).padStart(2, '0')}-${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));
const check = (name, ok, info = '') => { if (!ok) bad += 1; console.log(`${ok ? 'ok   ' : 'FAIL '} ${name} ${typeof info === 'string' ? info : JSON.stringify(info)}`); };

let ws = null, id = 0; const calls = new Map(), errors = [];
async function attach() {
  for (let i = 0; i < 40; i++) {
    try {
      adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${sh(`pidof ${PKG}`).trim()}`);
      const page = (await (await fetch('http://127.0.0.1:9222/json')).json()).find((p) => p.type === 'page' && p.url.includes('appassets'));
      ws = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
      ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) calls.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'warning') console.log('       page says:', m.params.args.map((a) => a.value || a.description).join(' ')); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(JSON.stringify(m.params.args.map((a) => a.value || a.description))); };
      ws.send(JSON.stringify({ id: ++id, method: 'Runtime.enable' }));
      return;
    } catch { await wait(1500); }
  }
  throw new Error('no web view found');
}
const js = (code) => new Promise((resolve, reject) => {
  const k = ++id, late = setTimeout(() => reject(new Error(`no answer: ${code.slice(0, 80)}`)), 120000);
  calls.set(k, (m) => { clearTimeout(late); calls.delete(k); const r = m.result; if (r?.exceptionDetails) reject(new Error(r.exceptionDetails.exception?.description || 'js error')); else resolve(r?.result?.value); });
  ws.send(JSON.stringify({ id: k, method: 'Runtime.evaluate', params: { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true } }));
});
const until = async (cond, seconds) => { for (let i = 0; i < seconds * 2; i++) { if (await js(`return Boolean(${cond})`)) return true; await wait(500); } return false; };
function screenXml() {
  for (let i = 0; ; i++) {
    sh('uiautomator dump /sdcard/u.xml'); const xml = sh('cat /sdcard/u.xml');
    // the emulator's own home screen likes to freeze under load and then covers the app with a question
    const b = /resource-id="android:id\/aerr_(?:wait|close)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(xml); if (!b || i > 4) return xml;
    sh(`input tap ${(+b[1] + +b[3]) / 2} ${(+b[2] + +b[4]) / 2}`); execFileSync('sleep', ['1']);
  }
}
function tapText(re) {
  const node = screenXml().match(/<node [^>]*>/g)?.find((x) => re.test(x)), b = node && /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node);
  if (!b) return false;
  sh(`input tap ${(+b[1] + +b[3]) / 2} ${(+b[2] + +b[4]) / 2}`); return true;
}
const start = async () => { sh(`am start -W -n ${ACT}`); await attach(); await until('document.querySelector("h1")', 40); await wait(800); };
const again = async () => { ws.close(); sh(`am force-stop ${PKG}`); await start(); };
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const part = async (name, fn) => { if (ONLY.length && !ONLY.includes(name)) return; screenXml(); try { await fn(); } catch (e) { check(name, false, e.message); shot(`failed-${name.replace(/\W+/g, '-')}`); } };
const CARDS = `[...document.querySelectorAll('.found-card')].map(c => (c.querySelector('input.input')?.value || c.innerText.split('\\n')[0]) + ' / ' + [...c.querySelectorAll('.chip.static,.pill')].map(e => e.innerText).join(', '))`;
const FILE = `const F = async (f) => new File([await (await fetch('sample/' + f + '.jpg')).blob()], f + '.jpg', { type: 'image/jpeg', lastModified: Date.now() });`;

sh('settings put global hide_error_dialogs 1'); // the emulator's own apps like to freeze
adb('install', '-r', process.argv[2]);
await start(); shot('first-start');
await part('start', async () => {
  check('starts empty', /empty/.test(await js('return document.querySelector("#screen").innerText')), await js('return [self.DRAPE_VERSION, navigator.userAgent.match(/Chrome\\/[\\d.]+/)[0], innerWidth, innerHeight].join(" ")'));
  check('bridge there, no service worker', await js('return !!window.DrapeAndroid && (await navigator.serviceWorker?.getRegistrations?.() ?? []).length === 0'));
  check('no internet permission', !/android\.permission\.INTERNET/.test(sh(`dumpsys package ${PKG}`)));
  check('nothing about keys, weather or Claude', !/claude|api key|weather|onedrive|hugging/i.test(await js('location.hash = "#/settings"; await new Promise(r => setTimeout(r, 900)); return document.querySelector("#screen").innerText')));
  shot('settings');
});
await part('speed', async () => {
  console.log('      ', JSON.stringify(await js(`const M = await import('./js/models.js'); const t = [performance.now()]; const mark = () => t.push(performance.now()); const r = await fetch(M.MODELS.namer); const b = await r.arrayBuffer(); mark(); const go = async (m, d) => { await M.run(m, new Float32Array(d.reduce((a, x) => a * x)), d); mark(); }; await go('namer', [1, 3, 224, 224]); await go('namer', [1, 3, 224, 224]); await go('cutter', [1, 3, 320, 320]); await go('cutter', [1, 3, 320, 320]); await go('outline', [1, 256, 256, 3]); await go('finder', [1, 3, 512, 336]); await go('finder', [1, 3, 512, 336]); const names = ['reading the 61 MB file (' + b.byteLength + ')', 'namer, first', 'namer', 'cutter, first', 'cutter', 'outline, first', 'finder, first', 'finder']; return { ...Object.fromEntries(names.map((n, i) => [n, Math.round(t[i + 1] - t[i]) + ' ms'])) };`)));
});
await part('single piece', async () => {
  await js(`${FILE} window.t0 = performance.now(); const s = await import('./js/screens/scan.js'); s.importPhotos([await F('sweater-brown'), await F('handbag-yellow')]);`);
  check('two single pieces are read', await until('document.querySelector(".found-card")', 110), `after ${await js('return Math.round((performance.now() - t0) / 1000)')} s`);
  const cards = await js(`return ${CARDS}`); check('and named', /Brown knit sweater/.test(cards[0]) && /Yellow leather handbag/.test(cards[1]), cards); shot('review');
  await js(`[...document.querySelectorAll('button')].find(b => /^Save \\d/.test(b.textContent)).click()`);
  check('saved', await until('location.hash === "#/closet" && document.querySelectorAll(".tile, .item, a[href^=\\"#/item\\"]").length >= 2', 90));
  const looks = await js(`const d = await import('./js/db.js'); return d.state.items.map(i => i.name + ' ' + i.look)`); check('with cut-outs', looks.every((l) => / cut$/.test(l)), looks); shot('closet');
});
await part('worn', async () => {
  const r = await js(`${FILE} const I = await import('./js/image.js'), S = await import('./js/segment.js'); const src = I.draw(await I.decode(await F('hoodie-white')), { maxEdge: 1600 }); const t = performance.now(), a = await S.readWorn(src); return { ms: Math.round(performance.now() - t), worn: a.worn, body: a.person, pieces: a.pieces.map(p => p.name + (p.mask ? ' outline' : ' crop')) }`);
  check('outfit models run', r.pieces.length > 0, r);
});
await part('restart', async () => { await again(); check('closet survives a restart', (await js(`const d = await import('./js/db.js'); return d.state.items.length`)) === 2); });
await part('shared photo', async () => {
  adb('push', 'sample/tee-navy.jpg', '/sdcard/Pictures/tee.jpg'); adb('push', 'sample/boots-black.jpg', '/sdcard/Pictures/boots.jpg');
  for (const f of ['tee', 'boots']) sh(`content call --uri content://media --method scan_file --arg /sdcard/Pictures/${f}.jpg`); await wait(2500);
  const row = sh('content query --uri content://media/external/images/media --projection _id:_display_name'), pic = /_id=(\d+), _display_name=tee\.jpg/.exec(row)?.[1];
  sh(`pm grant ${PKG} android.permission.READ_MEDIA_IMAGES`);
  sh(`am start -a android.intent.action.SEND -t image/jpeg --eu android.intent.extra.STREAM content://media/external/images/media/${pic} --grant-read-uri-permission -n ${ACT}`);
  console.log('      ', sh('logcat -d -s Closet').split('\n').slice(-6).join('\n       '));
  check('a photo shared from another app is read', await until('document.querySelector(".found-card")', 60), [pic, ...await js(`return ${CARDS}`)]); shot('shared');
  // the test build's extra permission goes again: the store version does not have it, and a permission can change how photos open
  ws.close(); sh(`pm revoke ${PKG} android.permission.READ_MEDIA_IMAGES`); await start();
});
await part('choose photos', async () => {
  await js(`location.hash = '#/closet'; await new Promise(r => setTimeout(r, 500)); location.hash = '#/scan'; await new Promise(r => setTimeout(r, 1200));`);
  await wait(1500); shot('camera-permission');
  check('camera permission asked', tapText(/permission_allow_foreground_only_button"/)); await wait(3500); shot('camera');
  console.log('      ', await js(`const v = document.querySelector('video'), t = v?.srcObject?.getVideoTracks()[0]; return JSON.stringify({ stream: !!v?.srcObject, state: t?.readyState, muted: t?.muted, size: t?.getSettings?.().width, text: document.querySelector('.cam-msg')?.innerText })`));
  check('live camera runs', await until('document.querySelector("video")?.videoWidth > 0', 15), await js('const v = document.querySelector("video"); return v ? v.videoWidth + "x" + v.videoHeight + " still photos: " + ("ImageCapture" in window) : "no video"'));
  await js(`document.querySelector('.shutter').click()`); check('shutter takes a photo', await until('document.querySelector(".cam-tray:not([hidden])") || document.querySelector(".found-card")', 20)); await wait(500); shot('camera-photo');
  await js(`(await import('./js/screens/scan.js')).leave(); location.hash = '#/closet';`); await again(); sh('logcat -c');
  await js(`location.hash = '#/scan'; await new Promise(r => setTimeout(r, 1500)); [...document.querySelectorAll('.cam-side')].find(b => /Photos/.test(b.innerText)).click();`); await wait(5000); shot('picker');
  await js(`window.said = []; new MutationObserver(() => { const t = document.querySelector('#toasts').innerText; if (t) said.push(t); }).observe(document.querySelector('#toasts'), { childList: true, subtree: true });`);
  const some = tapText(/Photo taken|icon_thumbnail"|content-desc="[^"]*(boots|tee)/i); await wait(1500); shot('picker-chosen');
  if (!tapText(/resource-id="[^"]*button_add"/)) tapText(/text="(Add|Done|Select|Open)[^"]*"/i);
  check('a photo picked from the library is read', some && await until('document.querySelector(".found-card")', 60), await js(`return ${CARDS}.concat(window.said || [])`)); shot('picked');
  if (!await js('return !!document.querySelector(".found-card")')) console.log(sh('logcat -d').split('\n').filter((l) => /chromium|MediaProvider|PhotoPicker|SecurityEx|FileNotFound|cr_/i.test(l)).slice(-25).join('\n'));
  await js(`document.querySelector('[aria-label="Discard this scan"]')?.click()`);
});
await part('phone camera', async () => {
  await js(`location.hash = '#/closet'; await new Promise(r => setTimeout(r, 500)); location.hash = '#/scan'; await new Promise(r => setTimeout(r, 1500)); [...document.querySelectorAll('.cam-side')].find(b => /Phone camera/.test(b.innerText)).click();`); await wait(6000); shot('phone-camera');
  check('the phone camera opens', !new RegExp(PKG.replace(/\./g, '\\.')).test(sh('dumpsys activity activities | grep -m1 topResumedActivity')), sh('dumpsys activity activities | grep -m1 topResumedActivity').trim());
  sh('input keyevent BACK'); await wait(1500); if (!sh('dumpsys activity activities | grep -m1 topResumedActivity').includes(PKG)) { sh('input keyevent BACK'); await wait(1500); }
});
await part('backup', async () => {
  await again(); await js(`(await import('./js/sample.js')).loadSample();`); await until('document.querySelectorAll("a[href^=\\"#/item\\"]").length > 5 || true', 5); await wait(12000);
  await js(`location.hash = '#/closet'; await new Promise(r => setTimeout(r, 900));`); shot('closet-sample'); await js(`location.hash = '#/today'; await new Promise(r => setTimeout(r, 1200));`); shot('today');
  await js(`location.hash = '#/settings'; await new Promise(r => setTimeout(r, 900)); [...document.querySelectorAll('button')].find(b => b.innerText === 'Save file').click();`); await wait(6000); shot('backup-where');
  check('asks where to save', tapText(/resource-id="android:id\/button1"/) || tapText(/text="save"/i)); await wait(9000); shot('backup-saved');
  const name = sh('ls /sdcard/Download').trim(); adb('pull', `/sdcard/Download/${name.split('\n')[0]}`, 'backup.json');
  const b = JSON.parse(readFileSync('backup.json', 'utf8')); check('the backup is whole', b.items.length === 30 && Object.keys(b.photos).length >= 60, [name, b.items.length, Object.keys(b.photos).length, `${(readFileSync('backup.json').length / 1e6).toFixed(1)} MB`]);
});
await part('back button', async () => { await js(`location.hash = '#/closet'; await new Promise(r => setTimeout(r, 600)); document.querySelector('a[href^="#/item"]').click(); await new Promise(r => setTimeout(r, 900));`); shot('item'); sh('input keyevent BACK'); await wait(900); check('back goes back', (await js('return location.hash')) === '#/closet'); });
check('no page errors', errors.length === 0, errors.slice(0, 4));
const crash = sh('logcat -d -b crash').split('\n').filter((l) => l.includes(PKG)); check('no crash', !crash.length, crash.slice(0, 5));
console.log('app log:', sh('logcat -d -s Closet').split('\n').slice(0, 30).join('\n'));
console.log(sh(`dumpsys meminfo ${PKG} | grep -E "TOTAL PSS|TOTAL:"`).trim());
console.log(bad ? `${bad} FAILED` : 'all good'); process.exit(bad ? 1 : 0);
