import test from 'node:test';
import assert from 'node:assert/strict';
import type { Track } from '../types/dj';
import { nextDifferent } from './trackQueue';

const track = (id: string, title: string, bpm = 120): Track => ({
  id,
  title,
  artist: 'Test',
  genre: 'House',
  source: 'demo',
  demoKey: 'deephouse',
  duration: 180,
  bpm,
  musicalKey: '8A',
  energyScore: 0.5,
  cueInSec: 0,
  dropSec: 30,
  breakdownSec: 60,
  outroStartSec: 150,
  waveformPeaks: [],
  createdAt: 1,
});

test('unavailable next song is skipped in favour of the next playable queue entry', () => {
  const a = track('a', 'A');
  const b = track('b', 'B');
  const c = track('c', 'C');
  const map = { a, b, c };
  assert.equal(nextDifferent(['a', 'b', 'c'], map, a, new Set(), new Set(['b']))?.id, 'c');
});

test('returns null rather than retrying when every other song is unavailable', () => {
  const a = track('a', 'A');
  const b = track('b', 'B');
  const c = track('c', 'C');
  const map = { a, b, c };
  assert.equal(nextDifferent(['a', 'b', 'c'], map, a, new Set(), new Set(['b', 'c'])), null);
});

test('played tracks remain eligible only after fresh playable tracks are exhausted', () => {
  const a = track('a', 'A');
  const b = track('b', 'B');
  const c = track('c', 'C');
  const map = { a, b, c };
  assert.equal(nextDifferent(['a', 'b', 'c'], map, a, new Set(['b']), new Set())?.id, 'c');
  assert.equal(nextDifferent(['a', 'b', 'c'], map, a, new Set(['b', 'c']), new Set(['c']))?.id, 'b');
});

test('duplicate recording and current track are never selected', () => {
  const a = track('a', 'Same');
  const duplicate = track('b', ' same ');
  const c = track('c', 'Other');
  const map = { a, b: duplicate, c };
  assert.equal(nextDifferent(['a', 'b', 'c'], map, a)?.id, 'c');
});
