import test from 'node:test';
import assert from 'node:assert/strict';
import {
  integratePlaybackRate,
  playbackRateAt,
  remainingPlaybackRateSegments,
  replacePlaybackRateSegments,
} from '../../src/audio/playbackRateCurve.ts';

test('integrates constant playback rate over elapsed AudioContext time', () => {
  assert.equal(integratePlaybackRate(1.25, [], 2, 6), 5);
});

test('integrates a linear rate ramp exactly', () => {
  const segments = [{ startAt: 0, endAt: 2, startRate: 1, endRate: 2, curve: 'linear' }];
  assert.equal(integratePlaybackRate(1, segments, 0, 2), 3);
  assert.equal(playbackRateAt(1, segments, 1), 1.5);
});

test('integrates an exponential vinyl-brake ramp and release exactly', () => {
  const segments = [
    { startAt: 10, endAt: 10.65, startRate: 1, endRate: 0.08, curve: 'exponential' },
    { startAt: 10.65, endAt: 11.1, startRate: 0.08, endRate: 1, curve: 'exponential' },
  ];
  const expectedDip = 0.65 * (0.08 - 1) / Math.log(0.08);
  const expectedRelease = 0.45 * (1 - 0.08) / Math.log(1 / 0.08);
  assert.ok(Math.abs(integratePlaybackRate(1, segments, 10, 11.1) - expectedDip - expectedRelease) < 1e-12);
  assert.ok(Math.abs(playbackRateAt(1, segments, 10.325) - Math.sqrt(0.08)) < 1e-12);
  assert.equal(playbackRateAt(1, segments, 11.1), 1);
});

test('integrates constant sections before, between and after rate segments', () => {
  const segments = [
    { startAt: 2, endAt: 3, startRate: 1, endRate: 0.5, curve: 'linear' },
    { startAt: 5, endAt: 7, startRate: 0.5, endRate: 1.5, curve: 'linear' },
  ];
  assert.equal(integratePlaybackRate(1, segments, 0, 8), 7.25);
});

test('replaces only future automation while preserving a truncated current segment', () => {
  const original = [{ startAt: 0, endAt: 4, startRate: 1, endRate: 2, curve: 'linear' }];
  const replacement = [{ startAt: 2, endAt: 3, startRate: 1.5, endRate: 0.75, curve: 'exponential' }];
  const result = replacePlaybackRateSegments(original, 2, replacement);
  assert.equal(result.length, 2);
  assert.equal(result[0].endAt, 2);
  assert.equal(result[0].endRate, 1.5);
  assert.deepEqual(remainingPlaybackRateSegments(result, 2), [replacement[0]]);
});

test('rejects overlapping replacement segments', () => {
  const segments = [{ startAt: 1, endAt: 3, startRate: 1, endRate: 0.5, curve: 'linear' }];
  assert.throws(() => replacePlaybackRateSegments([], 0, [
    ...segments,
    { startAt: 2, endAt: 4, startRate: 0.5, endRate: 1, curve: 'linear' },
  ]), /must not overlap/);
});
