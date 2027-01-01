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

`fixture-registry.mjs` freezes the first four byte-level reference fixtures: a 1 kHz tone, impulse, seeded broadband noise and anti-phase stereo tone. The SHA-256 is calculated over the raw Float32Array bytes in interleaved PCM order (little-endian on supported Node/browser platforms). `fixtures.test.mjs` regenerates each fixture and checks the exact hash; changing any parameter or sample generation algorithm therefore fails the test until a deliberate corpus version change is made.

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
