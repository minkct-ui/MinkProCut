# web-noise-suppressor 0.4.2 (vendored)

From https://github.com/sapphi-red/web-noise-suppressor (MIT, see LICENSE).
Models: RNNoise (Xiph, BSD-3-Clause) and GTCRN (Xiaobin-Rong/gtcrn, MIT, via sapphi-red/gtcrn-wasm, MIT;
its FFT is pffft under the FFTPACK/UCAR license).

Local patch: each `*/workletProcessor.js` posts `"ready"` on its port once the WASM
module is loaded, so MinkProCut can wait for it before starting an OfflineAudioContext
render (otherwise offline rendering finishes before the model exists and outputs silence).
