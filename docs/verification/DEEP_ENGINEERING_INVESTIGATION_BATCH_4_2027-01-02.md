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

## Preliminary evidence from the earlier, non-randomized CI run

Run [53317732455](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53317732455) is an earlier harness-validation run on commit `ebe480c1195fff8ed52da7a90bc6c5272d73e497`. It is **not** the 20-trial randomized experiment and must not be used to infer a MixRecorder ON/OFF effect.

- The single no-test-observer baseline with MixRecorder enabled completed the production phrase fade; 40 output timestamp samples, zero timestamp regressions, AudioContext remained running, clock advanced 12.20 s.
- The corresponding single baseline with MixRecorder disabled also completed; 40 output timestamp samples, zero timestamp regressions, AudioContext remained running, clock advanced 12.19 s.
- `AudioPlaybackStats` was unsupported in both captures. Thus these runs do not prove absence of physical output underruns.
- The separate capture-readiness comparison returned 5 immediate, 10 readiness-gated, and 5 delayed trials. All 20 transition windows were contiguous with zero transition-window gap frames. However, full armed-capture integrity passed only 1/5 immediate, 9/10 gated, and 2/5 delayed. The summary records armed-window gap/overlap callbacks. This shows that the wider transition window can be intact while the larger armed capture still fails integrity; it does not identify the production audio path as the cause.
- The earlier run's readiness comparison step concluded failure; lifecycle and sample-rate steps were still running when inspected. Its artifacts were uploaded (about 79.9 MB) and inspected for the figures above.

Interpretation: MixRecorder ON and OFF each passed one no-observer phrase-fade baseline. That is only a smoke comparison, not a controlled repeated result. The capture-readiness data points to a distinct capture-window accounting/readiness issue that must remain separate from physical output continuity and from any MixRecorder causal claim.

## Current CI queue state

Latest randomized experiment commit: `0d23bf0b14e649974b6778e77d2383aca6e17f91`, run [53317966544](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53317966544). At last inspection it remained `pending`, with no jobs or artifacts yet. The earlier run 53317732455 was still active in the same Actions concurrency group, so the latest run appears queued behind it. Do not call this a test failure or a pass; no trial has been observed executing on the latest commit yet.

## Acceptance and interpretation

- All 20 randomized trials must complete successfully for the orchestrator to pass.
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

Implementation is committed to branch `test/mixrecorder-isolation-batch-4`. The latest randomized run is pending behind an earlier run; no randomized trial results are available yet. The earlier run supplies only preliminary single-run smoke evidence and separate capture-readiness results. No production DSP changes were made.

## Next

Wait for the earlier CI run to finish and the latest randomized run to start. Inspect every trial artifact and compare the two distributions. Then extend the same harness to observer topologies and 44.1 kHz only if this first comparison executes reliably and produces interpretable data. Keep all PRs draft/unmerged pending user approval.
