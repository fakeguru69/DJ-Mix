# Stage 1 — Rendered-PCM acceptance harness: implementation brief

Status: next active engineering increment; design review required before implementation.

## Objective

Move beyond schedule-level assertions and measure the actual audio emitted by the production `DjAudioEngine` during real transitions. The initial tranche covers seven high-priority techniques:

1. `phrase_fade`
2. `phrase_cut`
3. `bass_swap`
4. `filter_blend`
5. `long_eq_blend`
6. `breakdown_swap`
7. `harmonic_fade`

The existing 24/24 schedule probes remain useful, but rendered-PCM technique acceptance remains 0/24. Do not change production DSP simply to satisfy a test.

## Non-negotiable test properties

- Drive the actual `DjAudioEngine.executeTransition()` path.
- Capture output from the real production signal graph. Do not independently recreate a lookalike deck graph and call it production parity.
- Save raw PCM and a synchronized event trace (AudioContext timestamp, deck identity, source position, technique, relevant AudioParam events).
- Distinguish a measured output failure from an instrumentation or fixture failure.
- Keep production sample rate, browser sample rate and requested render sample rate explicit.
- Report sample peak separately from any reconstructed/oversampled true-peak estimate.
- No physical-device claims from desktop Chromium or 4× CPU throttling.

## First architecture decision

Before coding, resolve whether the first tranche should use:
- a real-time browser AudioContext with an explicit PCM tap/capture path; or
- a production graph factory / deterministic render adapter that permits OfflineAudioContext while preserving the exact production topology and scheduling behaviour.

Do not assume OfflineAudioContext is a drop-in replacement: the engine currently relies on AudioContext time, asynchronous preparation, source lifecycle and browser scheduling. Do not use long wall-clock sleeps as a substitute for sample-aligned transition milestones. If a minimal production seam is needed, document its runtime cost and prove that the real-time graph remains unchanged.

## Required deterministic fixtures

At minimum:
- stereo multi-band fixture with stable low, mid and high tones;
- independent left/right content (including a phase-sensitive case);
- broadband transient fixture for discontinuity and peak analysis;
- enough duration before and after transition to prevent track-end truncation;
- fixed seeds for generated noise.

## Required test matrix

Start with a CI-sized representative matrix rather than the full Cartesian product. Across the first tranche, cover both deck directions, 44.1/48 kHz, unity/non-unity trims, and at least two BPM pairings. Explicitly state which dimensions each case covers and add a local extended matrix for all combinations if runtime is too high for CI.

For each technique, record:
- pre-start baseline;
- transition start;
- first audible incoming sample;
- relevant EQ/bass/filter handoff;
- transition completion;
- post-transition steady state;
- abort/cancellation case where applicable.

## Metrics to report

- Programme RMS and short-window envelope, per deck where attribution is possible and for the master sum.
- First audible incoming sample relative to scheduled entry (with threshold calibrated against fixture noise floor).
- Low-band energy handoff for bass swap; mid/high band measurements for EQ/filter techniques.
- Sample peak and adjacent-sample delta, compared with a matched no-transition baseline.
- Oversampled true-peak estimate with its reconstruction method and explicit caveat.
- FX-tail RMS/peak and decay windows where the technique routes FX.
- State/ownership and absence of stale output after abort, pause, seek or replacement.

Avoid treating every adjacent-sample delta as a click: compare against local waveform slope, band-limited fixture baseline and event-aligned discontinuity. Do not invent one universal threshold. Calibrate per fixture and publish the raw measurements.

## Initial acceptance policy

No technique passes solely because:
- the transition callback fired;
- an AudioParam was scheduled;
- a waveform was nonzero;
- an analyser returned finite values;
- a synthetic graph approximation passed.

A technique can be marked:
- `schedule-tested`
- `PCM-captured`
- `PCM-accepted`
- `listening-reviewed`
- `device-verified`

These states are independent evidence levels. A PCM pass does not imply listening or physical-device verification.

## Exit condition for this increment

The first tranche is complete only when all seven techniques have:
1. a production-path capture;
2. raw PCM and event-trace artifacts;
3. technique-specific, justified metrics and thresholds;
4. both deck directions represented;
5. a deterministic failure report on deliberate fixture perturbation;
6. documented limitations and no false claim of full Stage 1 acceptance.

After this tranche, expand the remaining 17 techniques and perform representative-track listening and physical target-phone profiling. Detection remains blocked until the wider Stage 1 acceptance gates are met.


## Production-graph inspection — 1 January 2027, 20:45 Singapore

The current browser harness was inspected against the production engine before choosing a PCM-capture implementation.

### Confirmed production topology

- `DjAudioEngine` already accepts an `audioContextFactory?: () => AudioContext` constructor argument. The browser harness uses this seam to create and retain the real engine-owned AudioContext.
- The production master path is `liveFilter → headroom → compressor → peakGuard → masterGain → destination`. Delay and convolution returns feed the shared `liveFilter` bus.
- The current test can reach actual deck nodes and the shared pre-master node through test-only casts. It already uses live production routing for deck/fader and FX probes.
- Existing analyser probes are useful rendered-signal checks, but they are not raw PCM artifacts. The 4096-frame analyser window is approximately 92.9 ms at 44.1 kHz or 85.3 ms at 48 kHz, so it cannot resolve 20 ms fader behaviour with sample-level precision.
- The current browser runner creates a normal browser AudioContext and does not request or guarantee 44.1/48 kHz. The observed `audioContext.sampleRate` is recorded, but the harness does not control the rate.

### Architecture implications

1. The existing context-factory seam is a useful injection point, but it is typed to live `AudioContext`; it does not by itself make `OfflineAudioContext` compatible with the engine's lifecycle, resume, timers and async preparation.
2. A passive capture tap should be attached to the actual production graph, preferably at a documented pre-master or post-master observation point. It must not replace, duplicate or reroute the production destination path.
3. Raw sample capture and event tracing must be separate from the existing analyser assertions. Analyser output should not be relabelled as raw PCM.
4. The initial capture design still needs an explicit sample-rate strategy and an explicit proof that instrumentation does not alter output. A test-only AudioWorklet tap is a candidate, not yet approved; Claude should challenge it against a production graph factory or a narrower adapter.
5. The current test suite has valuable live-graph coverage, but it does not yet execute each of the seven named techniques against a raw-PCM capture fixture. Rendered-PCM acceptance remains 0/24.

### Decision

No production DSP or graph topology change is justified by this inspection. Hold implementation until the capture architecture is reviewed, then implement the smallest passive capture seam and validate instrumentation transparency with matched captured/uncaptured baselines.


## Explicit browser sample-rate selection added — 1 January 2027, 21:20 Singapore

The real-engine Chromium runner now accepts `DJ_ENGINE_SAMPLE_RATE=44100` or `48000`. It passes the request through the page URL to the existing engine-owned AudioContext factory, which constructs `new AudioContext({ sampleRate })`. The browser test fails explicitly if the resulting `AudioContext.sampleRate` differs from the requested value; it does not silently claim that a requested rate was tested. The default remains browser-selected when the environment variable is absent.

Example invocations (after installing the repository's normal dependencies and Playwright):

```sh
DJ_ENGINE_SAMPLE_RATE=44100 node scripts/verification/run-audio-engine-browser.mjs
DJ_ENGINE_SAMPLE_RATE=48000 node scripts/verification/run-audio-engine-browser.mjs
```

This is an enabling harness change only. It does not yet add raw PCM capture, run the complete technique matrix at both rates, or establish that every target browser/device supports both requested rates. Those outcomes must be reported from actual runs. CI has not yet returned a run for these code commits; do not count the sample-rate path as verified until both invocations pass in CI or a recorded local Chromium run.


## Current architecture decision note — 1 January 2027

Before implementing capture, read `docs/STAGE1_PCM_CAPTURE_ARCHITECTURE_DECISION.md`. It records the provisional recommendation for a separate, test-only, parallel post-master AudioWorklet tap and the required matched transparency, bounded-buffer/overflow, frame-continuity and teardown gates. This is not yet an approved or implemented capture path; independent Claude challenge remains outstanding.

Important harness distinction: the existing production transition probes schedule each technique and abort before its future start. They are schedule/cancellation regressions, not completed transition renders. Keep them unchanged and create a separate PCM runner that captures a full production transition plus pre-roll and post-roll.
