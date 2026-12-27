# Third-party parts in Drape

- **Background removal model** — `models/u2netp.onnx`: U²-Net (small), by Xuebin Qin and others, Apache License 2.0. The ONNX file is the one published with the rembg project (github.com/danielgatis/rembg).
- **Clothes-parsing model** — not stored in this repository; downloaded by the app from Hugging Face (`Xenova/segformer_b2_clothes`, a conversion of `mattmdjaga/segformer_b2_clothes`). NVIDIA SegFormer licence: non-commercial use only.
- **Clothes-naming model** — not stored in this repository; downloaded by the app from Hugging Face (`Marqo/marqo-fashionSigLIP`, by Marqo). Apache License 2.0. `models/labels.json` holds the descriptions in `tools/labels.mjs` as that model encodes them.
- **ONNX Runtime Web** — `js/vendor/ort/`: Microsoft, MIT License. Runs the models on the device.
- **Anthropic SDK** — `js/vendor/anthropic.js`: bundled copy of `@anthropic-ai/sdk`, MIT License.
- **Geist typeface** — `fonts/`: Vercel, SIL Open Font License 1.1.
- **Sample photos** — `sample/`: Unsplash License; photographers listed in `sample/CREDITS.md`.
