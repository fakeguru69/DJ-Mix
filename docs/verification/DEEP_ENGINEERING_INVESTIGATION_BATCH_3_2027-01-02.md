# Deep Engineering Investigation — Batch 3: Root-Cause Analysis
Date: 2027-01-02
Repository: FakeGuru69/DJ-Mix

## Scope and decision

This batch rechecks the current diagnostic branch and CI evidence, traces the production MixRecorder path, separates plausible failure domains, and specifies experiments that can distinguish them. It makes no production DSP changes and does not declare the PCM capture gaps to be audible output dropouts.

**Conclusion:** the available evidence does not establish a single root cause. The strongest next experiment is a controlled MixRecorder ON/OFF comparison under the exact 4× CPU/manual-reverb scenario, followed by observer topology comparisons. A physical-output loopback test is still required before claiming audible continuity.

## 1. Current repository state

PRs #18–#23 were rechecked on 2027-01-02. PRs #18, #19, #20, #21, #22 and #23 remain open draft PRs and are not merged. PR #22 is based on #21; PR #23 is based on #22. All were reported mergeable at inspection time.

Relevant links:
- PR #18: https://github.com/FakeGuru69/DJ-Mix/pull/18
- PR #19: https://github.com/FakeGuru69/DJ-Mix/pull/19
- PR #20: https://github.com/FakeGuru69/DJ-Mix/pull/20
- PR #21: https://github.com/FakeGuru69/DJ-Mix/pull/21
- PR #22: https://github.com/FakeGuru69/DJ-Mix/pull/22
- PR #23: https://github.com/FakeGuru69/DJ-Mix/pull/23

Latest inspected CI run for PR #22:
https://github.com/FakeGuru69/DJ-Mix/actions/runs/53309017072

The run's Typecheck/unit/build job:
- Passed typecheck, unit tests, production build, crossover render, PCM calibration.
- Passed the no-test-observer production transition baseline.
- Passed same-context observer comparisons, PCM-copy-disabled topology measurement, readiness-gated phrase-fade capture, readiness A/B, and artifact upload.
- Passed normal lifecycle, 44.1 kHz and 48 kHz lifecycle checks.
- Failed the 4× CPU-throttled lifecycle job in manual-reverb PCM capture.

Exact failure:
`manual reverb PCM capture is contiguous (send=0.7, dropped=128)`

A previous manual-reverb capture at send=0 was contiguous (dropped=0). This makes the combined high-load/high-send case a useful discriminating experiment. It does **not** prove that reverb caused the missing frames: the send value is confounded with test order, CPU throttling, graph state, and time spent in the browser session.

The run uploaded `production-phrase-fade-pcm-and-trace` (artifact ID 18471716423; approximately 79.9 MB). The existence of an artifact is not evidence of an uninterrupted hardware output stream.

## 2. Production signal and observer topology

### 2.1 Master signal path

The inspected `DjAudioEngine.ensureContext()` builds the audible master path as:

Decks / FX returns -> live allpass filter -> headroom gain -> DynamicsCompressorNode -> WaveShaper peak guard -> master gain -> AudioContext.destination.

The recorder is constructed from `masterGain` after the destination path is connected:

`this.recorder = new MixRecorder(ctx, masterGain)`

This is the **production MixRecorder**, not one of the test-only PCM/timeline observers removed by PR #22.

### 2.2 MixRecorder work that remains active in the so-called no-test-observer run

`MixRecorder` constructs:
- One full-band AnalyserNode (FFT size 2048).
- One low-pass BiquadFilterNode at 150 Hz.
- One bass AnalyserNode (FFT size 2048).
- A 2048-float reusable time-domain buffer.

It connects masterGain to the full-band analyser and to the low-pass branch, then low-pass to the bass analyser. These analyser branches are not connected onward to AudioContext.destination, but the Web Audio specification says node processing continues with respect to AudioContext time regardless of whether outputs ultimately reach the destination. Therefore they cannot be assumed to be computationally free simply because they are not audible branches.

While playback is active, `startLoopTicker()` uses a 60 ms setInterval. Each tick calls:
1. `recorder.sample()`
2. `checkAutoTransition()`
3. `emitSnapshot(false)`

`sample()` obtains time-domain data from both analysers, computes two 2048-sample mean-square values, maintains a rolling sample list, and may build/save mix-log data. This is modest work on a desktop in isolation, but it is an additional always-on graph plus main-thread work under the 4× throttled browser test. Its contribution to the observed 128-frame gap has not yet been measured.

**Correction to PR #22 terminology:** its baseline is “no test-only observer; production MixRecorder active”, not “no observer of any kind”.

### 2.3 Test-only observers

The test harness can add:
- PCM capture AudioWorkletNode with sample copying enabled or disabled.
- PCM timeline probe.
- Analyser-based measurements in selected fixtures.
- Main-thread telemetry and output timestamp polling.

PR #21 makes the PCM tap reject armed backwards frame movement as overlap as well as positive gaps, telemetry overflow, and inconsistent captured frame spans. This improves integrity classification; it does not eliminate rendering or scheduling load caused by a test observer.

## 3. Root-cause fault tree

The observed symptom is a **128-frame discontinuity in the PCM capture's reported timeline**. At 44.1 kHz this is about 2.90 ms; at 48 kHz about 2.67 ms. The symptom alone does not tell us whether audio delivered to a physical output was interrupted.

### A. Production audio-render deadline miss
Possible mechanism: the rendering thread cannot complete a graph quantum before the system audio callback deadline, so the output device receives underrun frames.

Evidence for:
- Failure occurs in the 4× CPU-throttled lifecycle path.
- High-send manual reverb increases processing in the same scenario.
- Web Audio rendering is deadline-driven; an overloaded graph can underrun.

Evidence against / missing:
- No AudioPlaybackStats underrun measurement was available in the recorded no-observer run.
- No hardware loopback waveform or output-device underrun log was captured.
- A PCM capture gap is not itself proof of a physical output underrun.

Assessment: plausible, high impact, unconfirmed.

### B. Production MixRecorder overhead
Possible mechanism: the analyser/filter branch and 60 ms main-thread sampling compete for CPU or contribute graph processing load, especially when throttled and reverb is active.

Evidence for:
- It remains enabled in PR #22's no-test-observer path.
- It adds two analysers, one filter, two time-domain data copies, and JS RMS calculations on a recurring timer.
- The AudioContext graph continues processing analyser nodes even when their outputs are not connected to destination.

Evidence against / missing:
- No paired run with MixRecorder disabled exists.
- No direct profile or CPU attribution ties its work to the 128-frame gap.
- It may be a negligible cost on the tested browser/device.

Assessment: concrete confounder and first isolation target; contribution unproven.

### C. Test-only observer overhead
Possible mechanism: AudioWorklet PCM/timeline observers and/or analyser probes alter the graph topology and add work, or observer message handling/copying adds main-thread pressure.

Evidence for:
- Earlier runs showed different results between observer configurations and readiness-gated captures.
- PR #22 separates a no-test-observer baseline from observer tests.
- PR #21 explicitly addresses overlap and capture integrity.

Evidence against / missing:
- The 4× manual-reverb failure occurred in the lifecycle test fixture, not in the baseline no-test-observer phrase-fade step.
- The current failing fixture uses a PCM observer by design; there is no corresponding identical fixture without it.

Assessment: plausible; isolate independently from MixRecorder.

### D. Capture readiness, frame accounting, or AudioWorklet telemetry
Possible mechanism: worklet startup, callback scheduling, a backwards currentFrame step, callback batching, telemetry overflow, or packing/copying behavior yields a discontinuity in the captured sequence.

Evidence for:
- Earlier failures were intermittent; later readiness-gated captures passed.
- PR #21 added explicit armed-overlap accounting because negative frame deltas can invalidate an apparently zero-gap packed buffer.
- The current test's assertion is based on capture timeline continuity.

Evidence against / missing:
- Current failure reports 128 dropped frames, rather than merely a malformed buffer or a false assertion.
- The run has readiness gating and stable callbacks in earlier tests, but the failing manual-reverb fixture's precise callback trace must be inspected before deciding if the same mechanism occurred.

Assessment: plausible; require raw per-callback trace from the failing fixture.

### E. Headless Chromium / host scheduling
Possible mechanism: CI host scheduling, background timer clamping, CPU contention, or Chromium process scheduling delays cause the capture observer to miss expected work or delay main-thread control.

Evidence for:
- The failure is in headless Chromium on a shared hosted runner with CPU throttling.
- MixRecorder's 60 ms timer and test orchestration execute on the main thread.
- The failure is intermittent across earlier runs.

Evidence against / missing:
- No independent runner-repeat or non-throttled control paired with the same fixture has yet isolated this.
- AudioWorklet rendering is not identical to main-thread timer scheduling, so a delayed timer alone should not be equated with a dropped audio quantum.

Assessment: plausible environmental contributor; unproven.

### F. Physical output underrun / audible glitch
Possible mechanism: the browser or OS fails to deliver audio frames to the selected output device on time.

Evidence:
- No direct evidence in the inspected run.

Missing:
- Supported AudioPlaybackStats underrunEvents/underrunDuration where available.
- Hardware output loopback or calibrated external recording with a common timebase.
- Repeated device/browser tests.

Assessment: unknown. Do not claim the app audibly glitches based solely on PCM observer gaps; equally, do not claim the app is clean based on AudioContext running state or monotonic output timestamps.

## 4. Ranked investigation priorities

| Priority | Candidate | Why now | Evidence needed |
|---|---|---|---|
| 1 | MixRecorder overhead | Always present in PR #22 baseline and not yet isolated | Paired ON/OFF runs under identical workload |
| 2 | PCM/timeline observer overhead | Prior observer/readiness differences; capture itself can perturb | Paired observer topology matrix |
| 3 | High-send reverb graph load under 4× CPU | Exact failing fixture; send=0 control passed earlier in same run | Randomized send=0 / 0.7 / max-supported paired trials |
| 4 | Headless runner scheduling | 4× emulation and main-thread timer involved | Repeat same matrix across fresh browser contexts/runs |
| 5 | Capture frame-accounting defect | 128-frame gap needs raw trace classification | Callback trace including currentFrame, callback index, flags, readiness and arm point |
| 6 | Physical output underrun | Highest user impact, but no direct evidence | PlaybackStats plus physical loopback |

This is a ranking of investigation order, not a claim that item 1 is the root cause.

## 5. Controlled experiment plan (next batch)

Use one fixed build and one fixed deterministic audio fixture. Each trial should create a fresh AudioContext and reset all counters. Randomize condition order; do not always run the expensive condition last. Repeat each condition at least 10 times before treating a difference as meaningful.

### Factor A — Production MixRecorder
- A0: MixRecorder disabled by a verification-only injection seam.
- A1: MixRecorder enabled (current production behavior).

Do not permanently remove product MixRecorder in this experiment. The seam must default to enabled and must not alter production behavior.

### Factor B — Test observer topology
- B0: no test-only observer; retain context/output timestamp telemetry only.
- B1: timeline probe only.
- B2: PCM tap, sample copying disabled.
- B3: PCM tap, sample copying enabled.
- B4: timeline + PCM tap.

### Factor C — DSP workload
- C0: dry / reverb send 0.
- C1: manual reverb send 0.7.
- C2: highest supported manual reverb send, if distinct from 0.7.

### Factor D — Runtime
- D0: normal Chromium.
- D1: 4× CPU throttling.
- Sample rates: 44.1 kHz and 48 kHz.

Full factorial is large. Run a staged design:
1. At 4× CPU, 48 kHz, compare A0/A1 with B0 and C0/C1, randomized 10 trials each.
2. At the condition with the largest measured effect, compare B0–B4.
3. Repeat the discriminating conditions at 44.1 kHz.
4. Repeat the same conditions at normal CPU to measure interaction with throttling.

For every trial save:
- Build SHA, browser version, OS/runner, sample rate, throttle factor, trial order.
- MixRecorder state, observer topology, send value.
- AudioContext state/currentTime and getOutputTimestamp contextTime/performanceTime samples.
- playbackStats support status and all available counters; unsupported must be recorded as unavailable, never treated as zero underruns.
- AudioWorklet callback index/currentFrame/frame count/flags, armed and readiness positions, positive gaps, backwards overlaps, telemetry overflow.
- PCM artifact and test exit status.
- Main-thread timer drift and long-task information if available.

### Interpretation rules
- If MixRecorder OFF materially reduces gaps while all other factors are held constant, MixRecorder is a causal contributor in that tested environment; quantify effect and then profile whether the graph, JS sampling, or both are responsible.
- If observer-free and observed runs differ, quantify observer perturbation separately from production behavior.
- If high reverb send alone changes the failure rate, profile the master FX path and verify the actual audio render deadline; do not jump directly to replacing the reverb algorithm.
- If capture gaps persist without test observers and with MixRecorder disabled, focus on production graph load, AudioWorklet/Chromium behavior, and host scheduling.
- If PCM capture is clean but playbackStats reports underruns, capture integrity is not the issue; physical output is.
- If both are clean, the test has not demonstrated a failure under that condition; it has not proved all devices safe.

## 6. Separate deterministic DSP issue: compressor makeup gain

The inspected production code sets threshold, knee, ratio, attack and release on DynamicsCompressorNode but does not set an explicit makeupGain override. The current Web Audio API 1.1 specification describes automatic makeup gain as the default behavior.

This is a real gain-staging variable, separate from the capture-gap investigation. It is not enough to read compressor.reduction: gain reduction and automatic makeup gain are different quantities. Nor is it enough to assume a fixed +1.5 dB across browsers.

Required measurement:
1. Render the same deterministic signal through the exact production chain.
2. Capture pre-compressor, post-compressor, post-peak-guard, and final master output.
3. Measure RMS and sample peak after settling, across several input levels and crest factors.
4. Record compressor parameters, makeupGain mode/value where exposed, reduction, browser/version and sample rate.
5. Include correlated two-deck summing and combined echo/reverb sends.
6. Add oversampled true-peak measurement offline to detect inter-sample overs.

Do not change compressor configuration or master headroom in this batch. First determine whether the automatic makeup behavior is measurably contributing to output gain in supported target browsers and whether the peak guard meets an explicit ceiling.

## 7. Separate latency risk: global 8 ms declick delay

Claude's PR #6 introduces a shared output delay of 8 ms (384 samples at 48 kHz; 352.8 samples at 44.1 kHz, so implementation rounding/latency must be checked per sample rate) before the gate. This is a separate design decision from the capture-gap investigation.

Risks to measure before accepting it:
- Audible monitoring latency for all playback, not only transport events.
- Alignment between master output, recording capture and any external monitoring path.
- Whether timestamps and recording start/stop include the delay consistently.
- Whether delay/gate automation avoids clicks at all sample rates and during simultaneous FX tails.
- Whether a deck-local or event-local fade can solve the transport discontinuity without delaying the entire mix.

No latency or recording-alignment conclusion is made here; the existing CI tone tests do not replace device/loopback measurements.

## 8. Batch 3 conclusions

### Confirmed
- PR #22's “no-observer” mode removes test-only observers but leaves production MixRecorder active.
- MixRecorder is called every 60 ms while the engine ticker runs.
- MixRecorder adds two analyser nodes and a 150 Hz low-pass analysis branch, plus main-thread time-domain sampling and RMS calculations.
- In run #53309017072, the 4× CPU-throttled lifecycle test failed at manual reverb send=0.7 with 128 dropped capture frames.
- A preceding manual-reverb capture at send=0 in the same run was contiguous.
- PlaybackStats was unavailable in the previously captured no-test-observer telemetry, so no output underrun conclusion can be drawn.
- Web Audio's specification states that node processing occurs continuously regardless of whether outputs ultimately reach the destination.

### Not confirmed
- MixRecorder causes the gap.
- Reverb send=0.7 causes the gap.
- Test observers cause the gap.
- The CI capture gap corresponds to a physical output underrun or audible glitch.
- The compressor adds a constant +1.5 dB in all supported browsers.
- The global 8 ms delay is acceptable for monitoring/recording alignment.

### Decision
Do not change production DSP or remove MixRecorder based on current evidence. The next step is Batch 4: implement the smallest verification-only MixRecorder ON/OFF seam and randomized controlled matrix, preserve all raw artifacts, then measure the resulting effect sizes. No PR is to be merged without explicit approval.

## External technical references
- Web Audio API 1.1 rendering model and node processing semantics: https://webaudio.github.io/web-audio-api/
- W3C Web Audio API AudioPlaybackStats description: https://www.w3.org/TR/webaudio-1.1/
- MDN AudioPlaybackStats (experimental; availability varies): https://developer.mozilla.org/en-US/docs/Web/API/AudioPlaybackStats
- MDN AudioContext.getOutputTimestamp(): https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/getOutputTimestamp
- MDN AnalyserNode (works even if output is unconnected): https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode
