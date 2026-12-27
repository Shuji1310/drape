# Third-party parts in Drape

- **Background removal model** — `models/u2netp.onnx`: U²-Net (small), by Xuebin Qin and others, Apache License 2.0. The ONNX file is the one published with the rembg project (github.com/danielgatis/rembg).
- **Clothes-finding model** — not stored in this repository; downloaded by the app from Hugging Face (`onnx-community/yolos-fashionpedia-ONNX`, a conversion of `valentinafevu/yolos-fashionpedia`). MIT License.
- **Clothes-outline model** — `models/selfie.onnx`: MediaPipe Selfie Multiclass (256x256) by Google, converted to ONNX. Apache License 2.0.
- **Clothes-naming model** — not stored in this repository; downloaded by the app from Hugging Face (`Marqo/marqo-fashionSigLIP`, by Marqo). Apache License 2.0. `models/labels.json` holds the descriptions in `tools/labels.mjs` as that model encodes them.
- **ONNX Runtime Web** — `js/vendor/ort/`: Microsoft, MIT License. Runs the models on the device.
- **Anthropic SDK** — `js/vendor/anthropic.js`: bundled copy of `@anthropic-ai/sdk`, MIT License.
- **Geist typeface** — `fonts/`: Vercel, SIL Open Font License 1.1.
- **Sample photos** — `sample/`: Unsplash License; photographers listed in `sample/CREDITS.md`.
