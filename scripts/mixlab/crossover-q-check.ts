import assert from 'node:assert/strict';
import { CROSSOVER_Q_DB } from '../../src/audio/djAudioEngine';

// Web Audio uses dB for Q on lowpass/highpass BiquadFilterNodes.
// The linear Butterworth Q is 1/sqrt(2), which must be converted to dB.
const expectedDb = 20 * Math.log10(Math.SQRT1_2);
assert.ok(Number.isFinite(CROSSOVER_Q_DB), 'crossover Q must be finite');
assert.ok(CROSSOVER_Q_DB < 0, 'Butterworth lowpass/highpass Q must be negative dB');
assert.ok(Math.abs(CROSSOVER_Q_DB - expectedDb) < 1e-12, 'crossover Q must encode a linear Butterworth Q of 1/sqrt(2)');

console.log(`Crossover Q OK: ${CROSSOVER_Q_DB.toFixed(9)} dB (Butterworth)`);
