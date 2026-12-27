// What the Android app adds to the web version (android/ has the other half, MainActivity.java). On the website
// every one of these answers "not here".
const app = window.DrapeAndroid;
export const inApp = Boolean(app);

const waiting = new Map();
if (inApp) window.addEventListener('drape-android', ({ detail: { type, value } }) => { waiting.get(type)?.(value); waiting.delete(type); });
const answer = (type) => new Promise((res) => { waiting.set(type, res); });
const base64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });

/** Asks where to save a file and writes it there, in parts: a closet with photos is far too big for one message. */
export async function saveFile(blob, name) {
  const ready = answer('save-ready'); app.startSave(name, blob.type || 'application/octet-stream');
  if (!await ready) return false;
  const PART = 3 * 256 * 1024; // divisible by 3, so every part is whole base64
  for (let at = 0; at < blob.size; at += PART) if (!app.savePart(await base64(blob.slice(at, at + PART)))) { app.endSave(false); return false; }
  return app.endSave(true);
}
/** Photos shared into the app from another app, as blobs. They are handed out once. */
export async function takeShared() {
  if (!inApp) return [];
  const out = [];
  for (const url of JSON.parse(app.takeShared())) { try { const r = await fetch(url); if (r.ok) out.push(await r.blob()); } catch { /* the other app took it back */ } }
  return out;
}
