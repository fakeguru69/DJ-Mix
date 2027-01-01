import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');

test('Web Audio Butterworth sections use dimensionless linear Q', () => {
  assert.match(source, /BiquadFilterNode\.Q is the dimensionless quality factor \(not dB\)/);
  assert.match(source, /const FLAT_Q = Math\.SQRT1_2;/);
  assert.doesNotMatch(source, /const FLAT_Q = 20 \* Math\.log10\(Math\.SQRT1_2\);/);
  assert.ok(Math.abs(Math.SQRT1_2 - 0.7071067811865476) < 1e-15);
});
