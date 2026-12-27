// The picture models that run on the phone, and the worker that runs them so the screen stays responsive.
// On the website the two large ones are fetched from Hugging Face the first time and kept on the device; the Android
// app has all of them inside (tools/models.mjs packs them), so there nothing is ever downloaded.
import { inApp } from './native.js';

const HF = 'https://huggingface.co', here = (name) => new URL(`../models/${name}.onnx`, import.meta.url).href;
export const MODELS = {
  // Marqo FashionSigLIP: what a piece is. Apache-2.0
  namer: inApp ? here('namer') : `${HF}/Marqo/marqo-fashionSigLIP/resolve/c56244cc94f92419e8369fa71efdaf403b124ce8/onnx/vision_model_q4.onnx`,
  // YOLOS trained on Fashionpedia: where the pieces are on a person. MIT
  finder: inApp ? here('finder') : `${HF}/onnx-community/yolos-fashionpedia-ONNX/resolve/3a222b407d2d133b20bcab308559223dfb2d706b/onnx/model_int8.onnx`,
  // MediaPipe selfie multiclass: which pixels are clothes, skin or hair. Apache-2.0
  outline: here('selfie'),
  // U²-Net, small version: a single piece against its background. Apache-2.0
  cutter: here('u2netp'),
};

let worker = null, idle = null, turn = 0;
const asked = new Map(), watchers = new Set();
/** Calls back with { got, total } in bytes while a model is being downloaded. Returns a function that stops it. */
export const onDownload = (fn) => { watchers.add(fn); return () => watchers.delete(fn); };

function stop(reason) { worker?.terminate(); worker = null; for (const a of asked.values()) a.reject(new Error(reason)); asked.clear(); }
function engine() {
  clearTimeout(idle);
  if (worker) return worker;
  worker = new Worker(new URL('./models-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.total != null) { for (const fn of watchers) fn(data); return; }
    const a = asked.get(data.id); if (!a) return;
    asked.delete(data.id); data.error ? a.reject(new Error(data.error)) : a.resolve(data.out);
    // the models take a few hundred MB of memory while loaded: let them go when the work is done
    if (!asked.size) idle = setTimeout(() => stop('idle'), 60000);
  };
  worker.onerror = () => stop('worker');
  return worker;
}
/** Runs a model on one input. Resolves to { output name: { data, dims } }. */
export function run(model, input, dims) {
  const id = ++turn;
  return new Promise((resolve, reject) => { asked.set(id, { resolve, reject }); engine().postMessage({ id, url: MODELS[model], keep: MODELS[model].startsWith(HF), input, dims }, [input.buffer]); });
}
