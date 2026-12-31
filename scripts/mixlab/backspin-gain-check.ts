import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
assert.match(source, /fireBackspinBuffer\(buffer: AudioBuffer, fromSec: number, durSec: number, lead = 0, deckLevel = 1\)/,
  'backspin renderer must accept the outgoing deck level');
assert.match(source, /0\.85 \* safeDeckLevel/, 'backspin initial gain must respect deck level');
assert.match(source, /0\.01 \* safeDeckLevel/, 'backspin tail gain must respect deck level');
assert.match(source, /fireBackspinBuffer\(outBuffer, Math\.max\(2, startPos\), hitPoint, lead, outLevel\)/,
  'backspin call must pass the calibrated outgoing deck level');

console.log('Backspin gain source checks OK: effect gain follows outgoing deck calibration.');
