import test from 'node:test';
import assert from 'node:assert/strict';
import { MixRecorder } from './mixRecorder.ts';

function makeRecorder() {
  const analyserNodes: Array<{ disconnectCount: number }> = [];
  const filterNodes: Array<{ disconnectCount: number }> = [];
  const context = {
    currentTime: 0,
    createAnalyser() {
      const node = {
        fftSize: 0,
        disconnectCount: 0,
        getFloatTimeDomainData(data: Float32Array) { data.fill(0.1); },
        connect() {},
        disconnect() { node.disconnectCount += 1; },
      };
      analyserNodes.push(node);
      return node;
    },
    createBiquadFilter() {
      const node = {
        type: 'lowpass',
        frequency: { value: 0 },
        disconnectCount: 0,
        connect() {},
        disconnect() { node.disconnectCount += 1; },
      };
      filterNodes.push(node);
      return node;
    },
  };
  const source = { connect() {} };
  const recorder = new MixRecorder(context as never, source as never);
  return { context, recorder, analyserNodes, filterNodes };
}

test('MixRecorder does not accumulate duplicate samples while the audio clock is suspended', () => {
  const { context, recorder } = makeRecorder();
  recorder.sample();
  for (let i = 0; i < 10_000; i += 1) recorder.sample();
  assert.equal((recorder as unknown as { samples: unknown[] }).samples.length, 1);
  context.currentTime = 0.06;
  recorder.sample();
  assert.equal((recorder as unknown as { samples: unknown[] }).samples.length, 2);
  recorder.dispose();
});

test('MixRecorder is inert after disposal and disconnects its analysis graph once', () => {
  const { context, recorder, analyserNodes, filterNodes } = makeRecorder();
  recorder.sample();
  recorder.dispose();
  recorder.dispose();
  context.currentTime = 1;
  recorder.sample();
  recorder.start({ from: 'A', to: 'B', move: 'test', outSec: 0, inSec: 0, bars: 1, rate: 1 }, 0, 1);
  assert.equal((recorder as unknown as { samples: unknown[] }).samples.length, 0);
  assert.equal((recorder as unknown as { pending: unknown }).pending, null);
  assert.deepEqual(analyserNodes.map((node) => node.disconnectCount), [1, 1]);
  assert.deepEqual(filterNodes.map((node) => node.disconnectCount), [1]);
});
