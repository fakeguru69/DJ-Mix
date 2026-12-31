import test from 'node:test';
import assert from 'node:assert/strict';
import { setStage, STAGE_LABELS } from '../../src/audio/transitionEngine.ts';

test('arc set stages follow queue progress for a full-length set', () => {
  const queue = Array.from({ length: 20 }, (_, i) => `track-${i}`);
  assert.equal(setStage(queue, 'track-0', 'arc'), 'warmup');
  assert.equal(setStage(queue, 'track-4', 'arc'), 'build');
  assert.equal(setStage(queue, 'track-11', 'arc'), 'peak');
  assert.equal(setStage(queue, 'track-18', 'arc'), 'closing');
});

test('short queues do not invent warm-up or closing stretches', () => {
  const queue = Array.from({ length: 7 }, (_, i) => `track-${i}`);
  for (const id of queue) assert.equal(setStage(queue, id, 'arc'), 'peak');
});

test('stage is undefined outside arc mode or for an unknown track', () => {
  const queue = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  assert.equal(setStage(queue, 'a', 'ordered'), undefined);
  assert.equal(setStage(queue, 'missing', 'arc'), undefined);
});

test('stage labels describe the actual set stage', () => {
  assert.deepEqual(STAGE_LABELS, {
    warmup: 'Warm-up',
    build: 'Build',
    peak: 'Peak',
    closing: 'Closing',
  });
});
