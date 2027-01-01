import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldAppendMixSample } from './mixRecorderSchedule.js';

test('accepts the first finite audio-clock sample', () => {
  assert.equal(shouldAppendMixSample(null, 0), true);
  assert.equal(shouldAppendMixSample(null, 12.5), true);
});

test('accepts only strictly advancing audio-clock timestamps', () => {
  assert.equal(shouldAppendMixSample(1, 1.001), true);
  assert.equal(shouldAppendMixSample(1, 1), false);
  assert.equal(shouldAppendMixSample(1, 0.999), false);
});

test('rejects non-finite audio-clock timestamps', () => {
  assert.equal(shouldAppendMixSample(null, Number.NaN), false);
  assert.equal(shouldAppendMixSample(1, Number.POSITIVE_INFINITY), false);
  assert.equal(shouldAppendMixSample(1, Number.NEGATIVE_INFINITY), false);
});
