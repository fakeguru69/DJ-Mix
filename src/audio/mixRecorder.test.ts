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


test('MixRecorder persists a completed mix log and dispatches its event', () => {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const values = new Map<string, string>();
  let dispatched = 0;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem(key: string) { return values.get(key) ?? null; },
      setItem(key: string, value: string) { values.set(key, value); },
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { dispatchEvent() { dispatched += 1; return true; } },
  });
  try {
    const { context, recorder } = makeRecorder();
    const meta = { from: 'A', to: 'B', move: 'phrase-cut', outSec: 2, inSec: 1, bars: 1, rate: 1 };
    for (let t = 0; t <= 2; t += 0.25) {
      context.currentTime = t;
      recorder.sample();
    }
    recorder.start(meta, 2, 4);
    for (let t = 2.25; t <= 12.25; t += 0.25) {
      context.currentTime = t;
      recorder.sample();
    }
    const entries = JSON.parse(values.get('cueflow_mixlog') ?? '[]');
    assert.equal(entries.length, 1);
    assert.equal(entries[0].from, 'A');
    assert.equal(entries[0].to, 'B');
    assert.equal(entries[0].move, 'phrase-cut');
    assert.equal(entries[0].start, 8);
    assert.equal(entries[0].end, 10);
    assert.equal(entries[0].all.length, 18);
    assert.equal(entries[0].bass.length, 18);
    assert.equal(dispatched, 1);
    recorder.dispose();
  } finally {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('MixRecorder discards an interrupted mix instead of saving it', () => {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const values = new Map<string, string>();
  let dispatched = 0;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem(key: string) { return values.get(key) ?? null; },
      setItem(key: string, value: string) { values.set(key, value); },
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { dispatchEvent() { dispatched += 1; return true; } },
  });
  try {
    const { context, recorder } = makeRecorder();
    recorder.start({ from: 'A', to: 'B', move: 'aborted', outSec: 2, inSec: 1, bars: 1, rate: 1 }, 2, 4);
    context.currentTime = 3;
    recorder.cancel();
    context.currentTime = 12.25;
    recorder.sample();
    assert.equal(values.has('cueflow_mixlog'), false);
    assert.equal(dispatched, 0);
    recorder.dispose();
  } finally {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});


test('MixRecorder treats malformed or unavailable storage as non-fatal', () => {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let dispatched = 0;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem() { return '{not-json'; },
      setItem() { throw new Error('storage denied'); },
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { dispatchEvent() { dispatched += 1; return true; } },
  });
  try {
    const { context, recorder } = makeRecorder();
    recorder.start({ from: 'A', to: 'B', move: 'storage-failure', outSec: 1, inSec: 1, bars: 1, rate: 1 }, 0, 1);
    context.currentTime = 9.1;
    assert.doesNotThrow(() => recorder.sample());
    assert.equal((recorder as unknown as { pending: unknown }).pending, null);
    assert.equal(dispatched, 0);
    recorder.dispose();
  } finally {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});


test('MixRecorder disposal discards a pending mix and never persists it', () => {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const values = new Map<string, string>();
  let dispatched = 0;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem(key: string) { return values.get(key) ?? null; },
      setItem(key: string, value: string) { values.set(key, value); },
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { dispatchEvent() { dispatched += 1; return true; } },
  });
  try {
    const { context, recorder, analyserNodes, filterNodes } = makeRecorder();
    recorder.start({ from: 'A', to: 'B', move: 'disposed-pending', outSec: 1, inSec: 1, bars: 1, rate: 1 }, 0, 1);
    recorder.dispose();
    context.currentTime = 20;
    recorder.sample();
    assert.equal(values.has('cueflow_mixlog'), false);
    assert.equal(dispatched, 0);
    assert.equal((recorder as unknown as { pending: unknown }).pending, null);
    assert.deepEqual(analyserNodes.map((node) => node.disconnectCount), [1, 1]);
    assert.deepEqual(filterNodes.map((node) => node.disconnectCount), [1]);
  } finally {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('MixRecorder bounds retained history across repeated completed mixes', () => {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem(key: string) { return values.get(key) ?? null; },
      setItem(key: string, value: string) { values.set(key, value); },
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { dispatchEvent() { return true; } },
  });
  try {
    const { context, recorder } = makeRecorder();
    for (let i = 0; i < 45; i += 1) {
      const from = i * 10;
      recorder.start({ from: 'A', to: 'B', move: 'soak-' + i, outSec: 1, inSec: 1, bars: 1, rate: 1 }, from, from + 1);
      for (let t = from + 0.25; t <= from + 9.25; t += 0.25) {
        context.currentTime = t;
        recorder.sample();
      }
    }
    const entries = JSON.parse(values.get('cueflow_mixlog') ?? '[]');
    assert.equal(entries.length, 40);
    assert.equal(entries[0].move, 'soak-5');
    assert.equal(entries[39].move, 'soak-44');
    assert.equal((recorder as unknown as { pending: unknown }).pending, null);
    recorder.dispose();
  } finally {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
