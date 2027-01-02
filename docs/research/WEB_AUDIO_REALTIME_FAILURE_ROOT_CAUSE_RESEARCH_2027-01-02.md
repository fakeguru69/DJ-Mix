# Web Audio real-time failure: root-cause research

Date: 2 January 2027
Repository: FakeGuru69/DJ-Mix
Scope: Stage 1 audio-engine validation failures; no production DSP change proposed by this research note.

## Executive conclusion

The repeated CI failures should no longer be treated as a series of isolated fixture-readiness defects. The evidence now shows two separate phenomena:

1. **Observer arming instability.** Immediate PCM capture frequently begins with missing/overlapping frame intervals. The 1 s + 128 contiguous callback gate substantially improves capture arming (10/10 gated trials contiguous in the inspected 20-trial A/B), but delayed attachment alone did not (2/5 delayed controls contiguous).
2. **A later frame-timeline discontinuity.** At 48 kHz, two independent test worklets reported the same 256-frame gap and two duplicate/backward callback positions while AudioContext remained running and the page visible. This is stronger than a single observer's gap, but it still does not prove that the device output contained a dropout.

The correct next step is a controlled experiment that independently measures (a) worklet callback/frame progression, (b) actual AudioContext playback underruns, and (c) captured/output waveform continuity. Do not modify production DSP or weaken zero-drop capture acceptance until those signals are correlated.

## Repository evidence

### Earlier 48 kHz run

Run `53302901171`, tested SHA `0fdfda85a332783d326c4a0ad1db47371720c5ce`, passed typecheck, unit tests, build, browser setup, initial PCM checks, readiness A/B, lifecycle and 44.1 kHz. Its 48 kHz manual-reverb PCM integrity assertion failed with 256 dropped frames. The independent timeline probe and PCM tap agreed on the exact interval `[4608384,4608640)`.

The recorded callback sequence was:

- callback 619: `currentFrame=4608256`, previous end `4608384`, delta `-128`;
- callback 620: `currentFrame=4608256`, previous end `4608384`, delta `-128`;
- callback 621: `currentFrame=4608640`, previous end `4608384`, delta `+256`.

AudioContext reported `running`, page visibility was `visible`. This is a worklet observer timeline anomaly; it is not yet proof of an audible output dropout or a reverb algorithm defect.

The 4x CPU step in that run was marked failed after the 48 kHz failure. No separate 4x CPU defect should be claimed until an independent completed 4x run supplies its own assertion and evidence.

### Readiness experiment

The inspected readiness A/B artifact from run `53302901171` reported:

| Mode | Full contiguous armed capture | Transition window contiguous |
|---|---:|---:|
| Immediate attach/start | 0/5 | 5/5 |
| 1 s warm-up + 128 contiguous callbacks | 10/10 | 10/10 |
| Delayed context/attach control | 2/5 | 5/5 |

All 20 traces had no telemetry overflow. Immediate trials had 384- or 512-frame gaps around the first armed callback. Three of five delayed controls still had later gaps. Therefore, the stronger gate is a good arming policy, but a delay alone is not a reliable cure and neither establishes that the renderer cannot skip/repeat frames later.

### Instrumentation source review

At tested SHA `f45539260816e6e745e8e7c24239a95ea471fe60`:

- `scripts/verification/pcmCaptureTap.ts` attaches a test-only `AudioWorkletNode`, connects it to the observed source, then connects its silent output to `context.destination`.
- `scripts/verification/dj-pcm-capture-worklet.js` preallocates bounded sample/telemetry arrays (good), but each process call still performs callback bookkeeping, fills output channels with zero, and—when enabled—copies interleaved PCM samples in the worklet callback.
- `PcmTimelineProbe` attaches a second worklet node and also connects a silent output to the destination.
- The two observers are independent processor instances, but they execute within the AudioWorklet rendering environment for the same context. They are not an independent measurement of the physical device output.
- The capture code treats a forward frame gap as dropped frames. A negative delta is recorded in telemetry as an overlap/regression; it is not itself counted as dropped PCM frames. A later forward gap can then be counted. This is useful diagnostic behavior, but the capture's packed sample sequence can contain repeated blocks before the gap is detected.

This instrumentation changes the graph workload and can itself contribute to missed deadlines. It must be included as an experimental factor, not assumed to be transparent.

## Relevant platform research

### Frame clock and render quantum

MDN documents `AudioWorkletGlobalScope.currentFrame` as an ever-increasing sample-frame index advanced by the render quantum. The current Web Audio 1.1 specification describes `currentFrame` as the current frame of the block being processed and the graph's rendering as fixed-size quanta for a context. The default quantum is 128 frames, while the newer specification permits configurable quantum sizes. Tests must always derive block size from the actual input/output arrays.

Sources:
- https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletGlobalScope/currentFrame
- https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor/process
- https://www.w3.org/TR/2026/WD-webaudio-1.1-20260922/

### Real-time scheduling and graph workload

Chrome's engineering guidance explains that the AudioWorklet thread is not a real-time-priority thread. The 44.1 kHz default quantum budget is approximately 3 ms; at 48 kHz, 128 frames are approximately 2.67 ms. Excessive work, garbage collection, and missed render deadlines can cause glitches. Recommended actions include reducing graph/worklet workload, avoiding allocation in the render callback, profiling with Chrome tracing, and considering a larger AudioContext base latency where the product's latency budget permits.

Sources:
- https://developer.chrome.com/blog/audio-worklet-design-pattern/
- https://web.dev/articles/profiling-web-audio-apps-in-chrome

### Better evidence of actual output underruns

The Web Audio API's `AudioPlaybackStats` exposes underrun duration/events and latency statistics for the playback path through `AudioDestinationNode` and its output device. MDN currently marks this interface experimental; the specification says values update periodically (once per second under specified conditions). It is useful as corroborating evidence, not as a sole acceptance test.

Sources:
- https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/playbackStats
- https://developer.mozilla.org/en-US/docs/Web/API/AudioPlaybackStats
- https://www.w3.org/TR/webaudio-1.1/#AudioPlaybackStats

### Known Chromium timestamp anomaly (related, not identical)

Chromium issue 422449024 documents out-of-order `AudioData.timestamp` values under heavy CPU load while the audio samples themselves were reported to be okay. This is not the same API as AudioWorklet `currentFrame`, and it does not establish that our observed issue is a known Chromium bug. It is a useful caution: timestamp metadata anomalies and audible sample discontinuities must be measured separately.

Source:
- https://issues.chromium.org/issues/422449024

### Shared memory and ring-buffer patterns

Chrome's AudioWorklet design guidance recommends preallocation and, where appropriate, SharedArrayBuffer plus Atomics for high-throughput worker/worklet communication. MessagePort is asynchronous and can create allocation/messaging overhead. Ring buffers reconcile differing block sizes but do not provide extra execution time; a processor must still finish within its render budget.

Sources:
- https://developer.chrome.com/blog/audio-worklet-design-pattern/
- https://googlechromelabs.github.io/web-audio-samples/audio-worklet/design-pattern/shared-buffer/
- https://googlechromelabs.github.io/web-audio-samples/audio-worklet/design-pattern/wasm-ring-buffer/

## Root-cause hypotheses and how to distinguish them

| Hypothesis | Evidence that would support it | Evidence that would weaken it |
|---|---|---|
| Test observer perturbs the renderer | Gap rate increases with one/two taps; no gap without observers; playback underruns rise only with taps | Same event reproduces without observers and is visible in output |
| AudioWorklet scheduling/render deadline problem | Chrome trace shows delayed worklet task, GC, or render work beyond budget; playbackStats underruns rise | Trace has healthy deadlines and output has no discontinuity |
| Browser/device callback jitter | AudioOutputDevice callback lane is irregular; issue correlates with host audio backend/device | Device callback cadence stable while worklet frame anomalies persist |
| Browser frame-clock implementation issue | Same currentFrame regression reproduced in a minimal single-worklet test across otherwise idle graph; browser/version-specific | Regression disappears in minimal case and only occurs with app/test graph load |
| Production graph overload | Render capacity approaches/exceeds budget; failures correlate with FX/oversampling/node count and persist without test observers | Production graph alone remains comfortably under budget |
| PCM observer logic defect | Worklet callback trace and source/output waveform remain continuous while capture metadata says otherwise | Independent output measurement confirms repeated/dropped samples |

## Recommended investigation sequence

### 1. Establish a no-observer baseline

Run the production transition with **no PCM tap and no timeline probe**. Record:
- AudioContext sample rate, state, baseLatency and outputLatency;
- `getOutputTimestamp()` at regular intervals;
- `playbackStats` availability and before/after underrunDuration/underrunEvents/totalDuration;
- Chrome trace with categories `audio`, `blink_gc`, `media`, `v8.execute`, `webaudio`, and disabled-by-default `audio-worklet` and `webaudio.audionode`;
- browser version, OS, audio backend/device, CPU profile, visibility/focus and thermal/load context.

Use Chrome's documented `about://tracing` procedure. Headless CI cannot replace physical output verification, but can still expose browser render-thread scheduling.

### 2. Run a randomized observer perturbation matrix

Keep the exact same deterministic production scenario and randomize trial order across:
- A: no observer;
- B: timeline-only observer;
- C: one PCM capture tap, sample copy disabled;
- D: one PCM capture tap, sample copy enabled;
- E: capture tap + timeline probe.

Run enough repeated trials per arm at default, 44.1 kHz and 48 kHz. Report the incidence of negative frame deltas, positive gaps, playback underruns, and output waveform discontinuities separately. Do not call a tap-induced failure a production-only defect.

### 3. Add output-path corroboration

Use `AudioPlaybackStats` where supported and compare before/after values. For a reliable waveform verdict, record the final output through a separate capture path or physical loopback and correlate a known test signal. A PCM tap upstream of destination is not proof of what reached the device.

### 4. Use the correct test type for each claim

- Use `OfflineAudioContext` and deterministic sample-level tests for EQ coefficients, gain curves, delay/reverb impulse response, loop boundaries and DSP correctness.
- Use real-time `AudioContext` tests for scheduling, lifecycle, callback deadlines, latency and underruns.
- Use physical-device tests (especially Android Chrome on target phones) for actual device behavior, thermal throttling and output continuity.
- Keep the zero-gap condition for any PCM capture used to make a sample-level claim. If the capture is invalid, mark the measurement invalid; do not count it as either a DSP pass or DSP failure.

### 5. Only then decide the production fix

If traces show deadline misses or render capacity near 100%, profile and reduce production graph cost (node count, oversampling, expensive processing, allocation). If only diagnostic arms fail, redesign the measurement harness to minimize observer effect. If output underruns occur only on a particular browser/backend, document supported configurations and consider a user-selectable latency profile. If a minimal reproduction shows non-monotonic currentFrame in a supported browser, prepare a Chromium bug report with the trace and minimal reproduction.

## Changes deliberately not recommended yet

- Do not simply increase readiness delay again.
- Do not relax contiguous/zero-drop PCM acceptance.
- Do not change Echo Out, reverb, EQ or transition DSP based only on capture timeline gaps.
- Do not claim the 4x CPU profile independently failed until its own executed assertion is available.
- Do not treat `AudioContext.state === 'running'` as proof of uninterrupted output.
- Do not treat a worklet observer gap as proof of an audible glitch.

## Stage 1 gate remains

Audio engine acceptance remains ahead of detection-engine work and DJ-technique work. After the timeline/output cause is isolated, continue the existing combined scenarios (C2 Echo Out + fade; C3 reverb + loop), loop transient thresholds correlated with listening-reviewed fixtures, full sample-rate/CPU matrix, and physical-device verification.


## Follow-up evidence: run 53304233260 (2 January 2027)

The new artifact `production-phrase-fade-pcm-and-trace` was downloaded and its 20 per-trial trace JSON files were inspected. This is a separate run from 53302901171; do not merge the trial counts.

| Mode | Whole armed capture contiguous | Armed gaps / overlaps | Transition window contiguous |
|---|---:|---|---:|
| Immediate attach/start | 0/5 | 384–512 missing frames; one trial also has one backwards overlap | 5/5 |
| 1 s warm-up + 128 contiguous callbacks before arming | 9/10 | One trial has a 128-frame gap and one backwards overlap | 10/10 |
| 3 s delay before attaching observer, then immediate start | 0/5 | 384–512 missing frames; no backwards overlap | 5/5 |

All 20 traces report `workletReady=true` by the end of the run. That field is not evidence that the observer was ready before capture began: in the immediate and delayed arms, the capture was started before the ready event was awaited. Only the gated arm awaited the readiness signal before arming.

### Revised interpretation

The delayed arm is a particularly useful control. It waits three seconds after production playback begins **before creating the observer**, but it still starts capture immediately after attaching the new worklet. Its 0/5 whole-capture result shows that waiting for the AudioContext/production track to run before attaching the observer does not remove the first-callback capture discontinuity. The more plausible explanation is that the newly attached observer is not yet receiving a stable callback sequence when it is armed. The current experiment supports an observer-attachment/arming-boundary problem; it does not establish why the callback sequence is discontinuous internally.

The transition windows are contiguous in all 20 trials. Thus the strict whole-capture gate is rejecting captures with startup/pre-roll integrity defects even though the selected transition region is contiguous in these trials. Keep both results: the full capture is invalid for whole-file sample claims, while the transition-window extract is separately usable for the narrow transition-window measurement if its own frame bounds and sample checks pass.

The gated arm is improved, not perfect: 9/10 is not a stable enough basis for calling the observer reliable. Do not reduce the acceptance standard or conceal the outlier.

### Output-path telemetry availability

The artifact records `playbackStatsSupported=false` in every inspected trace. This headless Chromium run therefore provides no AudioPlaybackStats underrun corroboration. Its output-path snapshots do include context time/state, performance time, base/output latency and output timestamps where available, but these do not substitute for playback underrun statistics or physical loopback.

### Code-level detail that matters

In `production-transition-pcm-browser-entry.ts`, the immediate and delayed arms both call `tap.start()` without first awaiting `tap.waitUntilReady()`. The delayed arm only postpones observer construction; it does not warm the newly attached observer. The gated arm explicitly awaits readiness first. This explains the experimental contrast without requiring a production DSP defect.

The worklet readiness detector itself measures a warm-up duration and consecutive callbacks with zero frame delta. It should be reviewed carefully: a robust gate must verify the expected monotonic contiguous progression for the active render quantum, not just count callbacks that happen to have zero computed delta. The current readiness implementation's counter resets on nonzero delta, which is useful, but the experiment's remaining gated outlier shows that the gate should also validate the first armed callback and the complete armed capture. Readiness is a precondition, not a replacement for capture-integrity assertions.

### Additional platform research: lifecycle anomalies are real, but not yet our cause

Recent Chromium reports include AudioWorklet clock/timeline problems after BFCache restoration and after AudioContext suspend/resume. These reports reinforce two safeguards: a running context state and nominal sample-rate value do not prove healthy real-time playback; and lifecycle transitions deserve explicit browser regression tests. They do **not** match the current A/B setup, which does not intentionally navigate through BFCache or suspend/resume during the capture, so they are not a root-cause explanation for this run.

Sources:
- https://issues.chromium.org/issues/575891839
- https://issues.chromium.org/issues/560233271
- https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletGlobalScope/performance

### Revised next experiment

1. Keep the observer attached, but do not arm capture until it has demonstrated at least 1 second and 128 consecutive callbacks with the expected positive frame progression (each callback's start must equal the previous callback's end; derive block size from the actual output array).
2. After arming, continue enforcing zero forward gaps, zero backwards overlaps, no telemetry overflow, and valid sample count through the entire capture.
3. Repeat the gated condition at least 30 times per sample rate and randomize trial order. Report the complete distribution, not just the pass count.
4. Add a truly no-observer production-transition arm. In headless CI, playbackStats is unavailable, so label the output-path result as uncorroborated. Use Chrome tracing or a separate OS/device loopback capture where available.
5. If the gated observer still fails, compare a minimal one-worklet graph and a production graph, then test browser versions. Do not change production DSP unless a no-observer/output-path signal corroborates the defect.

Run 53304233260 was still in progress at the time of this update: TypeScript, unit tests, build, browser setup, baseline capture, observer comparisons, no-copy topology, and the first stable-readiness phrase-fade capture had passed; the 20-trial A/B diagnostic step failed its strict assertion; lifecycle had passed; 44.1 kHz was running and 48 kHz/4x CPU had not yet started. This is a snapshot, not a final workflow conclusion.
