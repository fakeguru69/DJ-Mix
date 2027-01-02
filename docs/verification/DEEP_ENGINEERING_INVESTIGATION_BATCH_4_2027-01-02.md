# Deep Engineering Investigation — Batch 4: Controlled Experiment Implementation
Date: 2027-01-02
Repository: FakeGuru69/DJ-Mix

## Scope

Implement a verification-only MixRecorder ON/OFF isolation seam and a reproducible randomized paired baseline. This batch does not alter production DSP, remove MixRecorder from normal use, or claim a root cause before repeated measurements.

## Changes

1. `DjAudioEngine` accepts an optional third constructor argument `{ enableMixRecorder?: boolean }`.
2. The default is `true`; existing call sites and production behavior remain unchanged.
3. The production-transition browser fixture can set the option to false through a test-only window flag.
4. The fixture reports whether MixRecorder was enabled or disabled. The runner asserts the reported condition in no-test-observer mode.
5. The runner accepts explicit sample-rate and CPU-throttling environment variables. The browser context uses Chromium's CDP CPU throttling; the fixture creates an AudioContext at the requested sample rate.
6. `run-mixrecorder-isolation-ab.mjs` performs a deterministic-seed Fisher-Yates randomized order of 10 ON and 10 OFF trials. Each trial starts a fresh Chromium browser process, uses a fresh AudioContext, uses no test-only audio observers, and writes a separate artifact directory and runner log.
7. CI runs the paired experiment at 48 kHz and 4× CPU emulation. It preserves each trial's no-observer JSON and log, plus a summary with randomized order and exit status.

## What this experiment does and does not establish

The paired experiment isolates the production MixRecorder branch from test-only audio observers under one controlled workload: production phrase_fade, 48 kHz requested AudioContext, 4× Chromium CPU throttling. The repeated trials are balanced and randomized to reduce systematic order bias.

It is not the full factorial experiment. It does not yet compare timeline-only, PCM-copy-off, PCM-copy-on, and combined observer topologies under the same randomized protocol. It also does not test 44.1 kHz in this first staged comparison. Those are subsequent conditions if this first experiment executes reliably and produces interpretable data.

The experiment is a browser-rendering and context/output-telemetry baseline. It does not by itself prove physical output continuity. AudioPlaybackStats may be unavailable; unavailable remains unavailable, not zero underruns. No hardware loopback is included.

## Acceptance and interpretation

- All 20 trials must complete successfully for the orchestrator to pass.
- Each trial must report the expected MixRecorder state.
- Each trial must report zero test-only diagnostic observers and zero diagnostic AudioWorkletNodes.
- Each trial must demonstrate an advancing AudioContext clock.
- Per-trial JSON and logs are retained so the ON/OFF distributions can be compared; do not infer a causal effect from only one run or from CI pass/fail alone.
- Compare output timestamp regression, context-time progression, available PlaybackStats, and any runner-level timing metrics. Report effect sizes and missing telemetry explicitly.
- If all trials pass, that demonstrates no detected failure in this particular baseline condition. It does not prove the entire app or physical output path is glitch-free.
- If OFF improves outcomes, investigate whether the difference is due to analyser graph work, the 60 ms main-thread sample work, or their combination before considering product changes.

## Files changed

- `src/audio/djAudioEngine.ts`
- `scripts/verification/production-transition-pcm-browser-entry.ts`
- `scripts/verification/run-production-transition-pcm-browser.mjs`
- `scripts/verification/run-mixrecorder-isolation-ab.mjs`
- `.github/workflows/ci.yml`

## Verification status

Implementation is committed to branch `test/mixrecorder-isolation-batch-4`. GitHub Actions results must be inspected before treating the experiment as validated. No local build or browser test is claimed in this report. No production DSP changes were made.

## Next

After the randomized ON/OFF experiment completes, inspect every trial artifact and compare the two distributions. Then extend the same harness to observer topologies and 44.1 kHz only if the current evidence supports doing so. Keep all PRs draft/unmerged pending user approval.
