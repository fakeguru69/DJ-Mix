/** Frozen byte-level reference fixtures for the initial bake-off corpus, including five browser tone sweep inputs.
 * Hashes are SHA-256 over the raw Float32Array bytes (little-endian interleaved PCM).
 * Do not change fixture parameters or hashes without versioning the corpus.
 */
export const FROZEN_FIXTURE_REGISTRY = Object.freeze([
  Object.freeze({ id: 'browser-tone-80Hz', kind: 'tone', params: Object.freeze({ frequencyHz: 80, amplitude: 0.08, sampleRate: 48000, durationSec: 2, channels: 2 }), sha256: '026a7bb4d4d629e9c0844dfb3d7b6412b48e46975123b131a5d4bba4faef1d6a' }),
  Object.freeze({ id: 'browser-tone-250Hz', kind: 'tone', params: Object.freeze({ frequencyHz: 250, amplitude: 0.08, sampleRate: 48000, durationSec: 2, channels: 2 }), sha256: '1cc007e1b1bd399c4f489db63b9670269da9791055e8d7853677c32b53786804' }),
  Object.freeze({ id: 'browser-tone-1000Hz', kind: 'tone', params: Object.freeze({ frequencyHz: 1000, amplitude: 0.08, sampleRate: 48000, durationSec: 2, channels: 2 }), sha256: 'e013302823bd91325731c185386e0ba3f9a4bb7d89929faf38aba5acfc278e44' }),
  Object.freeze({ id: 'browser-tone-4000Hz', kind: 'tone', params: Object.freeze({ frequencyHz: 4000, amplitude: 0.08, sampleRate: 48000, durationSec: 2, channels: 2 }), sha256: 'f6202850ba72d238c3ebd86ffa4c0ccca92908362655133f4028363f566f2d31' }),
  Object.freeze({ id: 'browser-tone-10000Hz', kind: 'tone', params: Object.freeze({ frequencyHz: 10000, amplitude: 0.08, sampleRate: 48000, durationSec: 2, channels: 2 }), sha256: '3b13e20793e7716d6f19bbc7474da9bdba1eb37a757208dd777e60b32df0ae46' }),
  Object.freeze({ id: 'runner-tone-1k', kind: 'tone', params: Object.freeze({ frequencyHz: 1000, amplitude: 0.35, sampleRate: 48000, durationSec: 2, channels: 1 }), sha256: '5f1023e87ab8f8ead2499638dfa41461b4d6480cdfb0f60abee13edc228fef60' }),
  Object.freeze({ id: 'impulse', kind: 'impulse', params: Object.freeze({ amplitude: 0.8, sampleRate: 48000, durationSec: 1, channels: 1 }), sha256: 'cb51976b5f5463f49559c9146eb1ed4842054d138b6b40a29b42dff464e894ba' }),
  Object.freeze({ id: 'noise-seeded-1', kind: 'noise', params: Object.freeze({ seed: 0x12345678, amplitude: 0.25, sampleRate: 48000, durationSec: 1, channels: 2 }), sha256: '4b7a3d9f424e888da759c2a3a3d182965c048991e333355f882f86042c5f8afb' }),
  Object.freeze({ id: 'stereo-anti-phase', kind: 'stereo', params: Object.freeze({ mode: 'anti-phase', frequencyHz: 220, amplitude: 0.5, sampleRate: 48000, durationSec: 1 }), sha256: '3b9253984570f3172e493124b90760e11b8f18a0fc04c143b0fc4ac002f2a2b2' }),

  // Version 2: 8-second steady tones leave enough room for three filter/FX
  // state changes plus a full 32768-frame (0.743 s at 44.1 kHz) capture window.
  Object.freeze({ id: 'browser-tone-80Hz-v2', kind: 'tone', params: Object.freeze({ frequencyHz: 80, amplitude: 0.08, sampleRate: 48000, durationSec: 8, channels: 2 }), sha256: '2546ff96cb78c6a25904e07752e5f40cf285b0ebce211a8f53be50a866d2b1f5' }),
  Object.freeze({ id: 'browser-tone-250Hz-v2', kind: 'tone', params: Object.freeze({ frequencyHz: 250, amplitude: 0.08, sampleRate: 48000, durationSec: 8, channels: 2 }), sha256: 'aecd00929aca1f14ecaa1a68be29524b5b74be8362c4d85b23cd6b4902bfb842' }),
  Object.freeze({ id: 'browser-tone-1000Hz-v2', kind: 'tone', params: Object.freeze({ frequencyHz: 1000, amplitude: 0.08, sampleRate: 48000, durationSec: 8, channels: 2 }), sha256: '4a6d19a06f811fb4f24f00600835f17ff4bbac065b251408c4c53490089d5372' }),
  Object.freeze({ id: 'browser-tone-4000Hz-v2', kind: 'tone', params: Object.freeze({ frequencyHz: 4000, amplitude: 0.08, sampleRate: 48000, durationSec: 8, channels: 2 }), sha256: '863f6e4de22ecf572cbef50f7860a34946f18c13b1c9a83578c64dfa26670eef' }),
  Object.freeze({ id: 'browser-tone-10000Hz-v2', kind: 'tone', params: Object.freeze({ frequencyHz: 10000, amplitude: 0.08, sampleRate: 48000, durationSec: 8, channels: 2 }), sha256: 'd909bd5a4a73412376c278e35683d50a36d167b447fbcf266b80ef5a7ae5ed6b' }),
]);
