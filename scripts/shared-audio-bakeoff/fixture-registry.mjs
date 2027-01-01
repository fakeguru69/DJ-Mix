/** Frozen byte-level reference fixtures for the initial bake-off corpus.
 * Hashes are SHA-256 over the raw Float32Array bytes (little-endian interleaved PCM).
 * Do not change fixture parameters or hashes without versioning the corpus.
 */
export const FROZEN_FIXTURE_REGISTRY = Object.freeze([
  Object.freeze({ id: 'runner-tone-1k', kind: 'tone', params: Object.freeze({ frequencyHz: 1000, amplitude: 0.35, sampleRate: 48000, durationSec: 2, channels: 1 }), sha256: '5f1023e87ab8f8ead2499638dfa41461b4d6480cdfb0f60abee13edc228fef60' }),
  Object.freeze({ id: 'impulse', kind: 'impulse', params: Object.freeze({ amplitude: 0.8, sampleRate: 48000, durationSec: 1, channels: 1 }), sha256: 'cb51976b5f5463f49559c9146eb1ed4842054d138b6b40a29b42dff464e894ba' }),
  Object.freeze({ id: 'noise-seeded-1', kind: 'noise', params: Object.freeze({ seed: 0x12345678, amplitude: 0.25, sampleRate: 48000, durationSec: 1, channels: 2 }), sha256: '4b7a3d9f424e888da759c2a3a3d182965c048991e333355f882f86042c5f8afb' }),
  Object.freeze({ id: 'stereo-anti-phase', kind: 'stereo', params: Object.freeze({ mode: 'anti-phase', frequencyHz: 220, amplitude: 0.5, sampleRate: 48000, durationSec: 1 }), sha256: '3b9253984570f3172e493124b90760e11b8f18a0fc04c143b0fc4ac002f2a2b2' }),
]);
