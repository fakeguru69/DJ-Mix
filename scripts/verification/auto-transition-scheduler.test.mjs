import test from 'node:test';
import assert from 'node:assert/strict';
import { hasTransitionStarted, isWithinTransitionLookahead } from '../../src/audio/autoTransitionScheduler.ts';

test('scheduled transition becomes active only when the audio clock reaches its start', () => {
  assert.equal(hasTransitionStarted(true, 12, 11.999), false);
  assert.equal(hasTransitionStarted(true, 12, 12), true);
  assert.equal(hasTransitionStarted(false, 12, 20), false);
  assert.equal(hasTransitionStarted(true, Number.NaN, 20), false);
  assert.equal(hasTransitionStarted(true, 12, Number.NaN), false);
});

test('automatic transition enters scheduling window at the configured lead time', () => {
  assert.equal(isWithinTransitionLookahead(88, 100, 12), true);
  assert.equal(isWithinTransitionLookahead(87.999, 100, 12), false);
  assert.equal(isWithinTransitionLookahead(100, 100, 12), true);
  assert.equal(isWithinTransitionLookahead(104, 100, 12), true);
});

test('lookahead rejects invalid clock values and negative windows', () => {
  assert.equal(isWithinTransitionLookahead(Number.NaN, 100, 12), false);
  assert.equal(isWithinTransitionLookahead(88, Number.POSITIVE_INFINITY, 12), false);
  assert.equal(isWithinTransitionLookahead(88, 100, Number.NaN), false);
  assert.equal(isWithinTransitionLookahead(88, 100, -1), false);
  assert.equal(isWithinTransitionLookahead(88, 100, 0), false);
});
