import assert from 'node:assert/strict';
import { CROSSOVER_Q } from '../../src/audio/djAudioEngine';

// Web Audio BiquadFilterNode.Q is linear and dimensionless.
// A 2nd-order Butterworth section uses Q = 1 / sqrt(2).
const expected = Math.SQRT1_2;
assert.ok(Number.isFinite(CROSSOVER_Q), 'crossover Q must be finite');
assert.ok(CROSSOVER_Q > 0, 'crossover Q must be positive');
assert.ok(CROSSOVER_Q < 10, 'crossover Q must be linear, not a dB value');
assert.ok(Math.abs(CROSSOVER_Q - expected) < 1e-12, 'crossover Q must equal the Butterworth value');

console.log(`Crossover Q OK: ${CROSSOVER_Q.toFixed(12)} (linear Butterworth Q)`);
