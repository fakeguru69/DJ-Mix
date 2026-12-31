import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
const prepareStart = source.indexOf('private prepareKeyLock(');
const prepareEnd = source.indexOf('public removeTrackCache', prepareStart);
assert.ok(prepareStart >= 0 && prepareEnd > prepareStart, 'key-lock preparation must exist');
const prepare = source.slice(prepareStart, prepareEnd);
assert.match(prepare, /rate\.toFixed\(4\)/, 'key-lock key must retain rate precision');
assert.match(prepare, /plan\.mixInSec\.toFixed\(2\)/, 'key-lock key must include precise entry position');
assert.match(prepare, /sourceBpm\.toFixed\(3\)/, 'key-lock key must include source tempo');
assert.match(prepare, /track\.bpm\.toFixed\(3\)/, 'key-lock key must include target tempo');
const useStart = source.indexOf('const expectedKeyLockKey');
const useEnd = source.indexOf('const inPlayBuf', useStart);
assert.ok(useStart >= 0 && useEnd > useStart, 'key-lock use check must exist');
const use = source.slice(useStart, useEnd);
assert.match(use, /job\.key === expectedKeyLockKey/, 'key-lock playback must require exact parameter-key match');
assert.doesNotMatch(use, /startsWith\(/, 'key-lock playback must not accept track-ID-only matches');

console.log('Key-lock cache source checks OK: exact render parameters required.');
