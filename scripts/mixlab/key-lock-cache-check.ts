import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
const prepareStart = source.indexOf('private prepareKeyLock(');
const prepareEnd = source.indexOf('public removeTrackCache', prepareStart);
assert.ok(prepareStart >= 0 && prepareEnd > prepareStart, 'key-lock preparation must exist');
const prepare = source.slice(prepareStart, prepareEnd);
assert.match(prepare, /rate\.toFixed\(4\)/, 'key-lock key must retain rate precision');
assert.match(prepare, /entrySec\.toFixed\(2\)/, 'key-lock key must include the final precise entry position');
assert.match(prepare, /sourceBpm\.toFixed\(3\)/, 'key-lock key must include source tempo');
assert.match(prepare, /track\.bpm\.toFixed\(3\)/, 'key-lock key must include target tempo');
const useStart = source.indexOf('const expectedKeyLockKey');
const useEnd = source.indexOf('const inPlayBuf', useStart);
assert.ok(useStart >= 0 && useEnd > useStart, 'key-lock use check must exist');
const use = source.slice(useStart, useEnd);
assert.match(use, /job\.key === expectedKeyLockKey/, 'key-lock playback must require exact parameter-key match');
assert.doesNotMatch(use, /startsWith\(/, 'key-lock playback must not accept track-ID-only matches');


const helperStart = source.indexOf('private prepareKeyLock(');
const helperEnd = source.indexOf('public removeTrackCache', helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, 'key-lock helper range must exist');
const helper = source.slice(helperStart, helperEnd);
assert.match(helper, /promise: Promise<AudioBuffer \| null>/, 'key-lock job must retain its in-flight render promise');
assert.match(helper, /return this\.keyLocked\.promise/, 'prewarm and execution must share the same render promise');
assert.match(helper, /entrySec,\s*rate,/, 'render must use the final fitted entry and playback rate');

const transitionStart = source.indexOf('public async executeTransition(');
const transitionEnd = source.indexOf('private ', transitionStart + 1);
assert.ok(transitionStart >= 0 && transitionEnd > transitionStart, 'transition method range must exist');
const transition = source.slice(transitionStart, transitionEnd);
assert.match(transition, /await this\.prepareKeyLock\(outDeck, toTrack/, 'transition must await the exact key-lock render');
assert.match(transition, /ctxNow = ctx\.currentTime/, 'audio-clock reference must refresh after asynchronous preparation');

console.log('Key-lock cache source checks OK: exact render parameters, shared promise and awaited transition readiness.');
