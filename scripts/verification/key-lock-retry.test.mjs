import test from 'node:test';
import assert from 'node:assert/strict';
import { isKeyLockRetryBlocked, startKeyLockCopyJob } from '../../src/audio/keyLockRetry.ts';

const request = {
  trackId: 'track-7', rate: 1.06, mixInSec: 24, bars: 8, holdSec: 16, glideSec: 16,
};

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const flushPromises = () => new Promise(resolve => setImmediate(resolve));

test('worker rejection clears the current job and permits a successful retry after cooldown', async () => {
  let currentJob = null;
  let failure = null;
  let now = 1000;
  const first = deferred();
  const failedJob = { ...request, buffer: null };
  startKeyLockCopyJob(
    failedJob, request, first.promise,
    () => currentJob, job => { currentJob = job; }, value => { failure = value; },
    () => now, 5000, () => undefined,
  );
  assert.equal(currentJob, failedJob);
  first.reject(new Error('synthetic time-stretch worker failure'));
  await flushPromises();
  assert.equal(currentJob, null);
  assert.equal(failure.retryAt, 6000);
  assert.equal(isKeyLockRetryBlocked(failure, request, 5999), true);
  assert.equal(isKeyLockRetryBlocked(failure, request, 6000), false);

  now = 6000;
  const output = { decoded: true };
  const retryJob = { ...request, buffer: null };
  startKeyLockCopyJob(
    retryJob, request, Promise.resolve(output),
    () => currentJob, job => { currentJob = job; }, value => { failure = value; },
    () => now, 5000, () => undefined,
  );
  await flushPromises();
  assert.equal(currentJob, retryJob);
  assert.equal(retryJob.buffer, output);
  assert.equal(failure, null);
});

test('a stale worker rejection cannot clear or poison a newer preparation', async () => {
  let currentJob = null;
  let failure = null;
  const stale = deferred();
  const current = deferred();
  const staleJob = { ...request, mixInSec: 24, buffer: null };
  const currentRequest = { ...request, mixInSec: 32 };
  const currentJobEntry = { ...currentRequest, buffer: null };

  startKeyLockCopyJob(
    staleJob, request, stale.promise,
    () => currentJob, job => { currentJob = job; }, value => { failure = value; },
    () => 1000, 5000, () => undefined,
  );
  startKeyLockCopyJob(
    currentJobEntry, currentRequest, current.promise,
    () => currentJob, job => { currentJob = job; }, value => { failure = value; },
    () => 1000, 5000, () => undefined,
  );
  stale.reject(new Error('late failure from superseded request'));
  await flushPromises();
  assert.equal(currentJob, currentJobEntry);
  assert.equal(failure, null);

  const output = { current: true };
  current.resolve(output);
  await flushPromises();
  assert.equal(currentJobEntry.buffer, output);
  assert.equal(currentJob, currentJobEntry);
  assert.equal(failure, null);
});
