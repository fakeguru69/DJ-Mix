import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
const sweepStart = source.indexOf('const sweep = (deck: ActiveDeckState');
const sweepEnd = source.indexOf('/** Loops a stretch', sweepStart);
assert.ok(sweepStart >= 0 && sweepEnd > sweepStart, 'sweep helper must exist');
const sweep = source.slice(sweepStart, sweepEnd);
assert.doesNotMatch(sweep, /\.type\s*=/, 'sweep helper must not mutate unschedulable BiquadFilterNode.type');
assert.match(sweep, /frequency\.exponentialRampToValueAtTime/, 'sweep frequency must use audio-clock automation');
assert.match(sweep, /sweepDryGain\.gain\.linearRampToValueAtTime/, 'sweep must crossfade out the dry path');
assert.match(sweep, /activeGain\.linearRampToValueAtTime/, 'sweep must crossfade in the selected filter path');
assert.match(source, /filter\.connect\(sweepDryGain\);[\s\S]*filter\.connect\(sweepLow\);[\s\S]*filter\.connect\(sweepHigh\);/,
  'deck filter output must feed stable dry, low-pass and high-pass paths');

console.log('Audio sweep source checks OK: stable parallel filter paths and scheduled AudioParam crossfade.');
