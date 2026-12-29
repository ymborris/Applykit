# Local OCR runtime notices

The runtime binaries and English model are unmodified assets copied from pinned npm packages so OCR does not depend on a third-party CDN. License and attribution texts are included alongside them.

- Tesseract.js 7.0.0 — Apache-2.0; see `LICENSE-tesseract-js.md`.
- tesseract.js-core 7.0.0 — Apache-2.0; see `LICENSE-tesseract-core.txt`.
- @tesseract.js-data/eng 1.0.0 — npm package metadata declares MIT. Its `4.0.0_best_int/eng.traineddata.gz` is the integerized English LSTM data from the Tesseract tessdata_best lineage. The upstream `tessdata_best` README explicitly licenses all data under Apache-2.0; that upstream terms file, not the npm packaging metadata, is reproduced in `LICENSE-tessdata.txt`. Verified 2026-12-28 against https://github.com/tesseract-ocr/tessdata_best/blob/main/README.md and its `LICENSE` (SHA-256 `a6cba85bc92e0cff7a450b1d873c0eaa2e9fc96bf472df0247a26bec77bf3ff9`).

Only the three LSTM core variants used by `OEM.LSTM_ONLY` are included: standard, SIMD, and relaxed-SIMD. The worker and language data are served from ApplyKit's own origin. Source images and recognized text are not sent to these asset hosts.

Sources:
- https://github.com/naptha/tesseract.js
- https://github.com/naptha/tesseract.js-core
- https://github.com/naptha/tessdata
- https://github.com/tesseract-ocr/tessdata_best

SHA-256 (for asset verification):
- worker.min.js: 576b7df7e3393e137e51849357c9adb53fe7ac1bb69bfa06cf3d61520f182c6d
- core/tesseract-core-lstm.wasm.js: eef5f8b2f8e20e150680b20adaec4a60babafee3adbe8a94583c81fee46e8680
- core/tesseract-core-relaxedsimd-lstm.wasm.js: 861a536cf9ef8e63cb644d57bab39c388f37f7d6b6f60024b741c5f6b39a59b3
- core/tesseract-core-simd-lstm.wasm.js: c58b46a4c796c0b8afccf77591d5b875b6896b45d402bbce8caa6f5362447b38
- lang/eng.traineddata.gz: 45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91
