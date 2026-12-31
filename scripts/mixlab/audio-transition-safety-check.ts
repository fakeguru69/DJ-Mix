import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');

// Echo-out owns a complete feedback envelope; generic transition feedback must not override it.
const echoStart = source.indexOf("} else if (tech === 'echo_out')");
const echoEnd = source.indexOf("} else if (tech === 'double_drop')", echoStart);
assert.ok(echoStart >= 0 && echoEnd > echoStart, 'echo_out block must exist');
const echo = source.slice(echoStart, echoEnd);
assert.match(echo, /delayFeedback!\.gain\.cancelScheduledValues\(ctxNow\)/, 'echo-out must clear prior feedback automation');
assert.match(echo, /delayFeedback!\.gain\.setValueAtTime\(0\.62, now\)/, 'echo-out must set its throw feedback at transition start');
assert.match(echo, /delayFeedback!\.gain\.linearRampToValueAtTime\(0\.05, now \+ tail\)/, 'echo-out must decay feedback over the tail');
assert.doesNotMatch(echo, /setValueAtTime\(0\.62, now \+ newBeat \* 2\)/, 'echo-out must not reassert a competing feedback step');

// Slip-roll should duck the dry deck as repeated slices fade in.
const rollStart = source.indexOf("} else if (tech === 'slip_roll')");
const rollEnd = source.indexOf("} else if (tech === 'fakeout_drop')", rollStart);
assert.ok(rollStart >= 0 && rollEnd > rollStart, 'slip_roll block must exist');
const roll = source.slice(rollStart, rollEnd);
assert.match(roll, /outDeck\.nodes\.gain\.gain\.linearRampToValueAtTime\(0\.0001, rollFrom \+ 0\.03\)/,
  'slip-roll must duck the dry deck as the roll begins');
assert.match(roll, /g\.gain\.linearRampToValueAtTime\(0\.85 \* outLevel, sliceStart \+ 0\.03\)/,
  'slip-roll slices must fade in to avoid a hard level step');

console.log('Audio transition source checks OK: slip-roll dry path ducking and echo feedback ownership.');
