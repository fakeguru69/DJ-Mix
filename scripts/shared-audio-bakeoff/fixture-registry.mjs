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
]);
