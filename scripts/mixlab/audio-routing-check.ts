import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');

// Loop sources must use the same two-branch routing as normal deck playback.
assert.match(source, /const loopPlay = \([\s\S]*?deck: ActiveDeckState[\s\S]*?src\.connect\(deck\.nodes\.low\);[\s\S]*?src\.connect\(deck\.nodes\.crossover\);/,
  'loop playback must feed both body and bass branches');
assert.match(source, /loopPlay\(outBuffer, outDeck,/,
  'outgoing loop/tighten sources must route through the deck graph');
assert.match(source, /loopPlay\(inBuf, inDeck,/,
  'intro loop sources must route through the deck graph');
assert.match(source, /tease\.connect\(inDeck\.nodes\.low\);\s*tease\.connect\(inDeck\.nodes\.crossover\);/,
  'drop tease must feed both body and bass branches');

// The deck bass branch must preserve stereo; do not force a potentially cancelling mono fold.
assert.match(source, /bassLp\.connect\(bass\)/, 'stereo bass low-pass must feed the bass gain directly');
assert.doesNotMatch(source, /bassMono|bassMerge/, 'deck graph must not force low frequencies to mono');

console.log('Audio routing source checks OK: loop, intro-loop and drop-tease feed both branches.');
