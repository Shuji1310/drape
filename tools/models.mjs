// Fetches the two large picture models for the Android app into android/models (not kept in git), and checks that they
// are exactly the files the website uses.  node tools/models.mjs
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const out = new URL('../android/models/', import.meta.url), src = await readFile(new URL('../js/models.js', import.meta.url), 'utf8');
const SHA = { namer: 'a864016eff2d8829ec6088b1593c3c9e75a70e0413e0f02d4a4bbfddc3ef89d3', finder: 'a31edadaa76784867bd832608a7fd19730cf88aed2d5e0fef12888c799159629' };
await mkdir(out, { recursive: true });
await Promise.all(Object.entries(SHA).map(async ([name, want]) => {
  const file = new URL(`${name}.onnx`, out), sum = (b) => createHash('sha256').update(b).digest('hex');
  try { if (sum(await readFile(file)) === want) return console.log(`${name}: already here`); } catch { /* not yet */ }
  const url = `https://huggingface.co${src.match(new RegExp(`${name}: inApp \\? here\\('${name}'\\) : \`\\$\\{HF\\}([^\`]+)\``))[1]}`, res = await fetch(url);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (sum(bytes) !== want) throw new Error(`${name}: this is not the expected file`);
  await writeFile(file, bytes); console.log(`${name}: ${(bytes.length / 1e6).toFixed(1)} MB`);
}));
