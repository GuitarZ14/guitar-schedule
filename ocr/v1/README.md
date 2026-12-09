# Local OCR assets
- Tesseract.js 6.0.1: https://github.com/naptha/tesseract.js
- Tesseract.js Core 6.0.0: https://github.com/naptha/tesseract.js-core
- Chinese and English models: @tesseract.js-data/chi_sim and @tesseract.js-data/eng, 1.0.0, 4.0.0_best_int variants from https://github.com/naptha/tessdata (Apache 2.0).
Assets are served from the same origin. They are fetched when the feature is used, never at workbench startup; there is no image upload or paid API call.
