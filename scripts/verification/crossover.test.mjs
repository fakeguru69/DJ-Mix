import test from 'node:test';
import assert from 'node:assert/strict';
import { createBassCrossover } from '../../src/audio/crossover.ts';

function parameter(value = 0) {
  return { value };
}

function node(type = 'node') {
  return {
    type,
    frequency: parameter(),
    Q: parameter(),
    offset: parameter(),
    connections: [],
    connect(target) { this.connections.push(target); },
    start() { this.started = true; },
  };
}

function context(sampleRate = 48000) {
  const created = [];
  return {
    sampleRate,
    created,
    createBiquadFilter() { const n = node('biquad'); created.push(n); return n; },
    createConstantSource() { const n = node('constant'); created.push(n); return n; },
  };
}

test('LR4 crossover uses Web Audio's dB Butterworth Q for all four sections', () => {
  const ctx = context();
  const input = node('input');
  const graph = createBassCrossover(ctx, input, 150);
  const expected = 20 * Math.log10(Math.SQRT1_2);

  for (const filter of [graph.body, graph.body2, graph.crossover, graph.bassLp]) {
    assert.equal(filter.Q.value, expected);
    assert.ok(filter.Q.value < 0 && filter.Q.value > -4);
  }
});

test('LR4 crossover connects complementary high/low branches and preserves channel topology', () => {
  const ctx = context();
  const input = node('stereo-input');
  const graph = createBassCrossover(ctx, input, 150);

  assert.deepEqual(input.connections, [graph.body, graph.crossover]);
  assert.deepEqual(graph.body.connections, [graph.body2]);
  assert.deepEqual(graph.crossover.connections, [graph.bassLp]);
  assert.equal(graph.lowCut.offset.value, 150);
  assert.deepEqual(graph.lowCut.connections, [graph.body.frequency, graph.body2.frequency]);
  assert.equal(graph.lowCut.started, true);
  for (const filter of [graph.body, graph.body2, graph.crossover, graph.bassLp]) {
    assert.equal(filter.channelCount, undefined, 'crossover must not force mono channel conversion');
  }
});

test('LR4 crossover rejects invalid split frequencies', () => {
  for (const splitHz of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 24000]) {
    const ctx = context(48000);
    assert.throws(() => createBassCrossover(ctx, node('input'), splitHz), RangeError);
  }
});
