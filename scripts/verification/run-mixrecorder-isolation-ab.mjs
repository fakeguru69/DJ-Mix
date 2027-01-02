#!/usr/bin/env node
/** Randomized paired MixRecorder ON/OFF baseline under a fixed browser workload. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { waitForChildWithWatchdog } from './child-process-watchdog.mjs';

const repetitions = Number(process.env.DJ_MIXRECORDER_REPETITIONS || 10);
const sampleRate = Number(process.env.DJ_TRANSITION_SAMPLE_RATE || 48000);
const cpuThrottleRate = Number(process.env.DJ_TRANSITION_CPU_THROTTLE_RATE || 4);
const configuredBasePort = process.env.DJ_TRANSITION_PCM_TEST_PORT === undefined
  ? null
  : Number(process.env.DJ_TRANSITION_PCM_TEST_PORT);
if (configuredBasePort !== null) {
  assert.ok(Number.isInteger(configuredBasePort) && configuredBasePort >= 1 && configuredBasePort <= 65535, 'configured base port must be 1..65535');
  assert.ok(configuredBasePort + repetitions * 2 - 1 <= 65535, 'configured trial port range must not exceed 65535');
}

async function findAvailableLoopbackPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    throw new Error('OS did not return an IPv4 loopback port');
  }
  const port = address.port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}
const root = process.env.DJ_MIXRECORDER_ARTIFACT_DIR || 'artifacts/dj-mixrecorder-ab';
const runner = 'scripts/verification/run-production-transition-pcm-browser.mjs';
const trialTimeoutMs = Number(process.env.DJ_MIXRECORDER_TRIAL_TIMEOUT_MS || 110000);
const totalBudgetMs = Number(process.env.DJ_MIXRECORDER_TOTAL_BUDGET_MS || 15 * 60 * 1000);
assert.ok(Number.isInteger(trialTimeoutMs) && trialTimeoutMs >= 5000, 'trial timeout must be >= 5000 ms');
assert.ok(Number.isInteger(totalBudgetMs) && totalBudgetMs >= trialTimeoutMs, 'total budget must be >= one trial timeout');
assert.ok(Number.isInteger(repetitions) && repetitions >= 2 && repetitions <= 20, 'repetitions must be 2..20');
await mkdir(root, { recursive: true });

// Fixed-seed Fisher-Yates shuffle: randomized but exactly reproducible.
let seed = 20270102;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x100000000; };
const trials = Array.from({ length: repetitions }, (_, i) => [
  { id: `pair-${String(i + 1).padStart(2, '0')}-recorder-on`, enabled: true },
  { id: `pair-${String(i + 1).padStart(2, '0')}-recorder-off`, enabled: false },
]).flat();
for (let i = trials.length - 1; i > 0; i--) {
  const j = Math.floor(random() * (i + 1));
  [trials[i], trials[j]] = [trials[j], trials[i]];
}
const summary = [];
const experimentStartedAt = Date.now();
for (let i = 0; i < trials.length; i++) {
  const trial = trials[i];
  const artifactDir = join(root, trial.id);
  await mkdir(artifactDir, { recursive: true });
  // CI's fixed first port (4190) repeatedly announced Vite readiness but refused
  // HTTP connections. Ask the OS for a fresh loopback port per trial by default;
  // retain an explicit base-port override for controlled reproductions.
  const trialPort = configuredBasePort === null
    ? await findAvailableLoopbackPort()
    : configuredBasePort + i;
  const env = {
    ...process.env,
    DJ_TRANSITION_NO_OBSERVER: '1',
    DJ_TRANSITION_MIX_RECORDER: trial.enabled ? '1' : '0',
    DJ_TRANSITION_SAMPLE_RATE: String(sampleRate),
    DJ_TRANSITION_CPU_THROTTLE_RATE: String(cpuThrottleRate),
    DJ_TRANSITION_PCM_TEST_PORT: String(trialPort),
    DJ_PCM_ARTIFACT_DIR: artifactDir,
  };
  const remainingBudgetMs = totalBudgetMs - (Date.now() - experimentStartedAt);
  if (remainingBudgetMs <= 0) {
    summary.push({ order: i + 1, id: trial.id, mixRecorder: trial.enabled ? 'enabled' : 'disabled', exitCode: null, termination: 'total-budget-exhausted', durationMs: 0 });
    process.exitCode = 1;
    break;
  }
  const startedAt = Date.now();
  const child = spawn(process.execPath, [runner], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
  let output = '';
  let termination = null;
  child.stdout.on('data', chunk => { output += String(chunk); });
  child.stderr.on('data', chunk => { output += String(chunk); });
  const timeoutMs = Math.min(trialTimeoutMs, remainingBudgetMs);
  const code = await waitForChildWithWatchdog(child, {
    timeoutMs,
    terminationGraceMs: 1500,
    closeWatchdogMs: 5000,
    onTimeout: () => {
      termination = timeoutMs < trialTimeoutMs ? 'total-budget-timeout' : 'trial-timeout';
    },
  });
  const durationMs = Date.now() - startedAt;
  await writeFile(join(artifactDir, 'runner.log'), output);
  summary.push({ order: i + 1, id: trial.id, mixRecorder: trial.enabled ? 'enabled' : 'disabled', exitCode: code, termination, durationMs });
  console.log(`[${i + 1}/${trials.length}] ${trial.id}: exit=${code} termination=${termination ?? 'none'} durationMs=${durationMs}`);
  if (code !== 0) {
    await writeFile(join(root, 'summary.json'), JSON.stringify({ repetitions, sampleRate, cpuThrottleRate, trialTimeoutMs, totalBudgetMs, randomizedOrder: trials, results: summary }, null, 2) + '\n');
    process.exitCode = 1;
    // Continue the randomized schedule so one transient failure cannot censor later pairs.
  }
}
await writeFile(join(root, 'summary.json'), JSON.stringify({ repetitions, sampleRate, cpuThrottleRate, trialTimeoutMs, totalBudgetMs, seed: 20270102, randomizedOrder: trials, results: summary }, null, 2) + '\n');
assert.equal(summary.length, trials.length, 'all randomized trials must complete within the experiment budget');
if (summary.every(item => item.exitCode === 0)) {
  console.log(`PASS: ${summary.length} randomized no-test-observer trials; MixRecorder enabled/disabled balanced ${repetitions} each.`);
} else {
  console.error(`FAIL: ${summary.filter(item => item.exitCode !== 0).length}/${summary.length} randomized trials failed; all results retained for diagnosis.`);
  process.exitCode = 1;
}
