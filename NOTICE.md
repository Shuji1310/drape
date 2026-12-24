# Third-party parts in Drape

- **Background removal model** — `models/u2netp.onnx`: U²-Net (small), by Xuebin Qin and others, Apache License 2.0. The ONNX file is the one published with the rembg project (github.com/danielgatis/rembg).
- **Clothes-parsing model** — not stored in this repository; downloaded by the app from Hugging Face (`Xenova/segformer_b2_clothes`, a conversion of `mattmdjaga/segformer_b2_clothes`). NVIDIA SegFormer licence: non-commercial use only.
- **ONNX Runtime Web** — `js/vendor/ort/`: Microsoft, MIT License. Runs the model on the device.
- **Anthropic SDK** — `js/vendor/anthropic.js`: bundled copy of `@anthropic-ai/sdk`, MIT License.
- **Geist typeface** — `fonts/`: Vercel, SIL Open Font License 1.1.
- **Sample photos** — `sample/`: Unsplash License; photographers listed in `sample/CREDITS.md`.
