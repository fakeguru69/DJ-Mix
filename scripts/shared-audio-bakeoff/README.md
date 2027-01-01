# Shared Audio Engine Bake-off Harness

Candidate-neutral verification for Claude, ChatGPT and the live app. Each candidate uses an adapter; the adapter translates public operations but must not implement DSP, repair behaviour, change fixtures or weaken assertions.

## Layers
1. Deterministic offline render: EQ, crossover, stereo, gain, echo/reverb decay, peak, DC and clicks.
2. Real browser integration: transport, transition, cancellation, load failures and interruption.
3. Lifecycle: source/graph cleanup, recorder, wake-lock, repeated cycles and 60-minute soak.
4. Device/listening: physical phone, screen-off, calls/audio focus, real songs and blind listening. CI cannot replace this.

## Run pure metrics
~~~sh
node --test scripts/shared-audio-bakeoff/audio-metrics.test.mjs
~~~

Pin candidate SHA, harness SHA, browser, OS and sample rate. Use identical fixture bytes, scenario order, timeouts and thresholds. Run each scenario at least three times and report every result. Status values are PASS, FAIL, UNSUPPORTED or INCONCLUSIVE. Never turn unsupported into pass or infrastructure failure into candidate failure.

Thresholds are frozen in the shared contract before the bake-off. Publish raw JSON and dimension-level scorecards; do not hide trade-offs in one aggregate number.

## Deterministic fixtures

`fixtures.mjs` provides candidate-neutral generators for steady tones, impulses, seeded broadband noise and stereo modes (mono, correlated, anti-phase and right-only). All fixture PCM is Float32 interleaved and includes ID, labels, sample rate, channel count, frame count and duration. The generators are deterministic; use the returned samples to compute and publish SHA-256 before a bake-off. Do not regenerate fixtures with different parameters between candidate runs.

Run all pure harness tests:
```sh
npm run test:shared-audio
```


## Portable runner (initial transport smoke contract)

The initial runner dynamically loads a candidate adapter by module path and exercises create/dispose plus load/play/pause/resume/seek. It writes a versioned JSON report to stdout and can also write the same report to a file:

```sh
node scripts/shared-audio-bakeoff/run-scenarios.mjs ./adapters/my-engine.mjs --json ./results/my-engine.json
```

The adapter module exports a default adapter object (or `adapter`) with candidate metadata and `create(options)`, or exports an async `createAdapter()` factory. The runner imports no candidate-private production helpers. The current runner is a transport plus optional PCM-render smoke layer; render results are structurally validated and measured but not yet graded against DSP thresholds. It is not yet the full scenario matrix, browser audio capture, or lifecycle/FX/fault-injection suite. A candidate adapter must report missing operations as UNSUPPORTED in later scenario expansions rather than emulate them.


## Outcome classification

When a scenario cannot be executed, adapters must throw an error with a stable `code`:
- `error.code = 'UNSUPPORTED'`: the candidate does not expose or support the operation. This is not a candidate failure.
- `error.code = 'INCONCLUSIVE'`: the operation could not be judged because of an environmental, measurement or fixture limitation. This is not a candidate failure.
- Any other thrown error is recorded as FAIL.

The runner preserves these statuses independently in each result row and in the summary. Unsupported and inconclusive outcomes do not make the process exit non-zero; genuine FAIL outcomes do. Do not use either non-failure code to hide a known defect or an adapter bug.


The synthetic runner tests also verify that an ordinary adapter error is recorded as FAIL and returns a non-zero process exit code. This prevents a broken candidate or adapter from being silently treated as a non-failure status.


## Frozen PCM fixture registry v1

`fixture-registry.mjs` freezes nine byte-level reference fixtures: five browser sweep tones (80, 250, 1,000, 4,000 and 10,000 Hz), plus the original 1 kHz tone, impulse, seeded broadband noise and anti-phase stereo tone. The SHA-256 is calculated over the raw Float32Array bytes in interleaved PCM order (little-endian on supported Node/browser platforms). `fixtures.test.mjs` regenerates each fixture and checks the exact hash; changing any parameter or sample generation algorithm therefore fails the test until a deliberate corpus version change is made.

The hashes identify generated PCM bytes, not only fixture labels or metadata. Candidate adapters must consume the same bytes rather than synthesising their own approximations.


## Candidate PCM isolation

The canonical fixture buffers are the frozen reference corpus. Typed arrays cannot be made immutable portably, so the runner gives each candidate adapter a fresh `Float32Array` copy via `cloneFixture()`. Adapter-side mutation therefore cannot alter the canonical samples or contaminate another candidate's run. The isolation test mutates one copy and verifies the canonical fixture and a second copy retain the original byte hash.


## Reproducible candidate and harness pins

The portable runner requires both:
- `candidate.commit`: a full 40-character Git commit SHA in adapter metadata;
- `--harness-sha`: the full 40-character commit SHA of the harness revision being executed.

Example:

~~~sh
node scripts/shared-audio-bakeoff/run-scenarios.mjs ./adapters/my-engine.mjs --harness-sha 0123456789abcdef0123456789abcdef01234567 --json ./results/my-engine.json
~~~

The version 1.1 report includes `candidate.commit` and `harness.commit`. A branch name or short SHA is not a substitute for either pin. Runs without a valid harness SHA or candidate SHA are rejected before engine creation.


## PCM render smoke

When an adapter exposes `render({ fixture })`, the runner validates the returned PCM shape and reports candidate-neutral RMS, peak, DC, stereo correlation and adjacent-sample metrics. Missing render support is UNSUPPORTED, not PASS. This smoke check does not assert sound-quality thresholds or replace the later shared frequency-response, loudness, true-peak, decay and click suite.


## Tone response measurement primitive

The metrics module now exports `measureToneAmplitude(audio, frequencyHz)`, a Hann-windowed single-frequency projection that returns per-channel fundamental amplitude and dBFS, plus `measureResponseErrorDb(measured, reference)` for relative gain error. Tests include non-bin-centred frequencies, independent stereo channel amplitudes, exact 0 dB and -6.02 dB ratios, and invalid inputs.

This is a measurement primitive, not a calibrated or standards-certified frequency-response analyser. It does not yet provide a complete sweep, octave/third-octave aggregation, uncertainty bounds, phase/group-delay analysis or BS.1770 true-peak/loudness. Do not use it alone to declare an engine transparent or compliant.


## Lossless browser fixture transport and response metric validation — 1 January 2027

- Added `encodeFloat32Wav()`: writes little-endian IEEE-float WAV (format code 3, 32-bit) from frozen interleaved PCM without sample quantisation.
- Tests verify RIFF/WAVE/fmt/data headers, channel count, sample rate, 32-bit float format, data length and exact Float32 sample round-trip; malformed/non-finite PCM is rejected.
- Added a Hann-windowed single-frequency amplitude projection and relative response error in dB. Unit tests cover a non-bin-centred 997.3 Hz signal, distinct stereo channel amplitudes and known gain ratios.
- Tone metric implementation passed CI [53097998237](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097998237) at exact head `2630b8ab6e4020cf96077780a37ae360836ca094`.
- WAV encoder and lossless transport tests passed CI [53098124471](https://github.com/fakeguru69/DJ-Mix/actions/runs/53098124471) at exact head `48da619ce95264113d062f83e21671a40a129ac1`.
- The encoder is now ready as a browser adapter input path: save its ArrayBuffer through the candidate's existing `saveAudioBlob(trackId, arrayBuffer, 'audio/wav')`, then play a local `Track`. The browser adapter still needs implementation and actual decode/capture verification against both frozen engines.
- Current verified scope: fixture transport bytes and metric math only. This is not yet a candidate audio-render pass, because neither engine has been run through the shared browser adapter.
- Next: implement a browser runner that checks out the exact candidate and harness SHAs, uses an isolated browser context/IndexedDB, injects the same Float32 WAV fixture, captures the actual final engine output and returns PCM for neutral metrics. No candidate adapter or winner claim yet.


## Frozen browser capture runner

The candidate capture workflow runs the same 5 frozen stereo Float32 tone fixtures (80, 250, 1,000, 4,000 and 10,000 Hz) through each frozen engine in an isolated Chromium job, with 3 independent playback/capture repetitions per frequency (15 measurements per candidate). Exact input hashes are stored in `fixture-registry.mjs` and asserted before injection. It injects IEEE-float WAV bytes via the candidate's public local-track storage path and captures the final AudioContext destination path through an analyser. The runner records raw Float32 PCM and a pinned JSON report. Capture reports are measurements only; they do not apply sound-quality thresholds or select a winner.

The capture is synchronised to a reported deck transport position (at least 1.25 s) rather than a fixed delay after `playTrack()` resolves. This avoids comparing different startup/loading latencies and reduces the chance that a startup fade contaminates the captured window.

Compare two reports only when the candidate commits, harness commit, input fixture hashes, output sample rates and channel counts match the required pins:

~~~sh
node scripts/shared-audio-bakeoff/compare-browser-captures.mjs results/chatgpt/chatgpt-browser-capture.json results/claude/claude-browser-capture.json results/comparison.json
~~~

The comparator matches every frequency/repetition pair, reports absolute gain error and each candidate's frequency-response shape relative to its own 1 kHz reference separately, and calculates response spans per repetition. It validates shared fixture hashes and capture formats. It deliberately emits no winner or PASS/FAIL judgement; the five-tone capture is an initial smoke test, not the full signal-quality suite.


## Filter response scenarios

The browser capture runner now measures three shared public-API states for every frozen tone and repetition:
- `flat`: default neutral filter state.
- `lowpass`: `setLiveFilter(-1)`, then 500 ms settling before capture.
- `highpass`: `setLiveFilter(1)`, then 500 ms settling before capture.

Both frozen engines expose the same `setLiveFilter(number)` contract. The comparator requires the complete frequency × scenario × repetition matrix, rejects duplicate/missing rows even when both candidates omit the same cell, and keeps response-span summaries separate by filter scenario. This is still a narrow filter smoke: it does not cover sweep calibration, EQ bands, filter phase/group delay, transitions, FX tails or real-track listening.


The same browser pass also triggers the shared `echo_freeze` pad after restoring the neutral filter and captures the early FX tail after 500 ms. This is a first FX-path smoke only: it does not measure full decay envelope, feedback stability, tail termination, click artefacts or overlapping FX interactions.


Each fixture now uses a fresh engine/AudioContext after its Echo Freeze capture. This is deliberate isolation: the delay feedback tail can outlive the send envelope, so reusing the same context for the next fixture could contaminate its flat/filter measurement. The runner disposes the engine, waits briefly for context teardown, and constructs a clean engine before continuing. Browser completion timeout is 120 seconds to accommodate the longer matrix.


Fixture isolation now also asserts that each previous engine's AudioContext reaches `closed` within two seconds after `dispose()` before the next engine is created. A failure is a real lifecycle FAIL, not silently tolerated; this both prevents FX-tail contamination and exercises context teardown repeatedly.


## Capture-window correction — versioned 8-second fixtures

The first filter/FX capture pass used 2-second source fixtures and 500 ms state waits. Because the analyser reads 32,768 frames (about 0.743 s at the 44.1 kHz output rate), those later windows included samples from the previous state and could extend beyond the end of the source track. The candidate workflow itself passed, but **its filter and Echo Freeze measurements are invalid and must not be used for comparison**. The flat-only result remains a separate earlier smoke measurement.

Corrected corpus v2 adds five 8-second stereo tones with new immutable SHA-256 hashes. The runner now waits 900 ms after each filter/FX state change, so the complete analyser window is after the new state has settled and the source track remains playing. A fixture test regenerates and verifies all five v2 hashes. The new candidate capture and general CI runs are pending; no corrected filter/FX result is claimed yet.


## Time-domain FX tail measurement primitive

`audio-metrics.mjs` exports `measureRmsEnvelope(audio, { windowFrames, startFrame, endFrame })`. It returns consecutive non-overlapping windows with frame/time boundaries, RMS/dBFS, peak/dBFS and per-channel RMS. A partial final window is retained. For example, at 48 kHz, 4096 frames represent about 85.3 ms per window:

```js
const envelope = measureRmsEnvelope(
  { samples: capturedFloat32Pcm, sampleRate: 48000, channels: 2 },
  { windowFrames: 4096 },
);
```

This is a candidate-neutral time-domain measurement primitive. It is not yet wired into the frozen browser capture workflow and does not prove feedback stability, freeze/hold, or sound quality. RMS envelope is not LUFS or a standards-certified loudness measure.


## Isolated Echo Freeze tail capture

The browser runner now captures the normal `echo_freeze` response window, then pauses the dry deck programme and samples the still-running delay feedback bus in four further 32,768-frame analyser windows at approximately 1.6, 2.3, 3.0 and 3.7 seconds after pad activation. Each window is retained as raw PCM and measured with `measureRmsEnvelope()` (RMS/dBFS, peak, channel RMS). The comparison report aligns those windows by elapsed time and reports per-window tail RMS difference plus a maximum absolute difference.

This is intended to isolate the audible delay tail: the dry source is stopped after the pad has seeded the delay, while the shared delay feedback graph remains connected. If the tail is silent, that is recorded as a measured zero rather than silently discarded. This is still a synthetic single-tone test and is not a true-freeze quality verdict; add broadband/impulse, longer hold/release and listening checks before drawing product conclusions. The first 900 ms echo snapshot remains a mixed dry-plus-wet response for frequency-response comparison; only the later post-pause windows represent isolated tail output.
