import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { waitForChildWithWatchdog } from './child-process-watchdog.mjs';

test('watchdog closes pipes retained by a detached descendant', { skip: process.platform === 'win32' }, async () => {
  const grandchildSource = 'setInterval(() => {}, 1000);';
  const parentSource = [
    "const { spawn } = require('node:child_process');",
    `const grandchild = spawn(process.execPath, ['-e', ${JSON.stringify(grandchildSource)}], { detached: true, stdio: 'inherit' });`,
    "process.stdout.write('grandchild=' + grandchild.pid + '\\n');",
    'setInterval(() => {}, 1000);',
  ].join('\n');

  const child = spawn(process.execPath, ['-e', parentSource], {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  let grandchildPid = null;
  let resolveGrandchild;
  const grandchildReady = new Promise(resolve => { resolveGrandchild = resolve; });
  const collect = chunk => {
    output += String(chunk);
    const match = output.match(/grandchild=(\d+)/);
    if (match && grandchildPid === null) {
      grandchildPid = Number(match[1]);
      resolveGrandchild(grandchildPid);
    }
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);

  const startedAt = Date.now();
  try {
    await new Promise((resolve, reject) => {
      const startupTimeout = setTimeout(() => reject(new Error('detached descendant did not start')), 3000);
      grandchildReady.then(pid => {
        clearTimeout(startupTimeout);
        resolve(pid);
      }, reject);
    });
    let terminationCount = 0;
    const exitCode = await waitForChildWithWatchdog(child, {
      timeoutMs: 200,
      terminationGraceMs: 100,
      closeWatchdogMs: 150,
      onTimeout: () => { terminationCount += 1; },
    });

    assert.equal(exitCode, null, 'timed-out child resolves with null');
    assert.equal(terminationCount, 1, 'timeout callback runs exactly once');
    assert.equal(child.stdout.destroyed, true, 'stdout pipe is explicitly destroyed');
    assert.equal(child.stderr.destroyed, true, 'stderr pipe is explicitly destroyed');
    assert.ok(Date.now() - startedAt < 5000, 'watchdog settles promptly after descendant starts');
  } finally {
    if (grandchildPid !== null) {
      try { process.kill(grandchildPid, 'SIGKILL'); } catch {}
    }
    try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    child.stdout.destroy();
    child.stderr.destroy();
  }
});

test('watchdog still terminates and closes inherited pipes when onTimeout throws', { skip: process.platform === 'win32' }, async () => {
  const grandchildSource = 'setInterval(() => {}, 1000);';
  const parentSource = [
    "const { spawn } = require('node:child_process');",
    `const grandchild = spawn(process.execPath, ['-e', ${JSON.stringify(grandchildSource)}], { detached: true, stdio: 'inherit' });`,
    "process.stdout.write('grandchild=' + grandchild.pid + '\\n');",
    'setInterval(() => {}, 1000);',
  ].join('\n');

  const child = spawn(process.execPath, ['-e', parentSource], {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  let grandchildPid = null;
  let resolveGrandchild;
  const grandchildReady = new Promise(resolve => { resolveGrandchild = resolve; });
  const collect = chunk => {
    output += String(chunk);
    const match = output.match(/grandchild=(\d+)/);
    if (match && grandchildPid === null) {
      grandchildPid = Number(match[1]);
      resolveGrandchild(grandchildPid);
    }
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);

  const startedAt = Date.now();
  const callbackError = new Error('diagnostic callback failed');
  try {
    await new Promise((resolve, reject) => {
      const startupTimeout = setTimeout(() => reject(new Error('detached descendant did not start')), 3000);
      grandchildReady.then(pid => {
        clearTimeout(startupTimeout);
        resolve(pid);
      }, reject);
    });
    let terminationCount = 0;
    await assert.rejects(waitForChildWithWatchdog(child, {
      timeoutMs: 200,
      terminationGraceMs: 100,
      closeWatchdogMs: 150,
      onTimeout: () => { terminationCount += 1; throw callbackError; },
    }), error => error === callbackError);

    assert.equal(terminationCount, 1, 'timeout callback runs exactly once');
    assert.equal(child.stdout.destroyed, true, 'stdout pipe is explicitly destroyed');
    assert.equal(child.stderr.destroyed, true, 'stderr pipe is explicitly destroyed');
    assert.ok(Date.now() - startedAt < 5000, 'watchdog settles promptly after descendant starts');
  } finally {
    if (grandchildPid !== null) {
      try { process.kill(grandchildPid, 'SIGKILL'); } catch {}
    }
    try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    child.stdout.destroy();
    child.stderr.destroy();
  }
});
