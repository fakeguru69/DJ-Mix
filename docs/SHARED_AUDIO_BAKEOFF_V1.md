# Shared Audio Bake-off v1 — Implementation Record

Date: 1 January 2027

## Why this exists

The interim Claude/ChatGPT comparison identified two incompatible test suites: Claude's real-player fault scenarios and ChatGPT's rendered-output measurements. The previous ChatGPT suite could not start on Claude because it imported a ChatGPT-only helper file. That is a harness portability failure, not evidence against Claude.

This work creates a third, neutral verification workstream. It is isolated from both engine implementations and owns the shared contract, fixtures, measurements and scorecard.

## Branch

- Branch: `verification/shared-audio-bakeoff-20270101`
- Base: `repair/audio-engine-stage-1` at `1962e98a1486783cc89a607cab602690decb4737`
- Current head at this record: `0d2413aaf27e0c6e3e429ea5d330a4d2ce3d17f6`
- `main` is not modified and no PR has been merged.

## Implemented

- `scripts/shared-audio-bakeoff/README.md`: neutral test architecture, layers and fairness rules.
- `scripts/shared-audio-bakeoff/ADAPTER_CONTRACT.md`: common adapter boundary and scenario matrix.
- `scripts/shared-audio-bakeoff/audio-metrics.mjs`: candidate-neutral PCM metrics for RMS, peak, 4x linear-interpolation peak estimate, DC, channel RMS, stereo correlation and adjacent-sample discontinuity.
- `scripts/shared-audio-bakeoff/audio-metrics.test.mjs`: deterministic tests for sine metrics, correlated/anti-phase stereo, DC/discontinuity, invalid PCM and dB calculations.
- npm test now includes the new pure metric tests.
- CI is configured to run on this verification branch.

## Important measurement limitation

The 4x peak value is explicitly an interpolation-based estimate, not a standards-compliant BS.1770 true-peak measurement. The harness must not label it dBTP or claim broadcast-grade true peak. A standards-compliant oversampling implementation remains a required next step. Similarly, loudness weighting and gated programme loudness are not yet implemented.

## Not yet implemented

This is the first foundation, not a completed bake-off engine:
- no candidate adapters yet for Claude, ChatGPT or main;
- no shared fixture corpus/fixture byte hashes yet;
- no executable browser scenario runner yet;
- no automated capture/normalisation of real-player fault scenarios;
- no complete frequency-response, phase, echo/reverb-window, transition loudness, click and clipping report pipeline;
- no phone/device, screen-off, audio-focus or 60-minute soak automation;
- no scorecard generator.

## Next implementation sequence

1. Freeze common fixture format and generate deterministic tone, impulse, noise, correlated/anti-phase stereo, kick/bass, vocal/transient and synthetic-song-pair fixtures. Publish SHA-256 for every fixture.
2. Implement a browser runner that loads adapters by explicit module path and executes a common scenario registry.
3. Add adapters for ChatGPT candidate, Claude candidate and live app. If a public operation differs, map it in adapter glue only. Never import candidate-private helper modules from the common runner.
4. Port Claude's 12 awkward-moment cases into common scenarios, including real-player fault injection where possible. Add equivalent cases missing from Claude's list.
5. Port ChatGPT's spectral and output measurements into shared metric code; add calibrated true-peak, loudness, phase, click and decay metrics.
6. Run the exact same harness commit against pinned candidate SHAs, at least three runs each, then publish raw JSON and dimension-level scorecards.
7. Add a physical Android phone listening/soak protocol; report it separately from CI.

## Current CI

The first CI run is queued for head `0d2413aaf27e0c6e3e429ea5d330a4d2ce3d17f6`:
https://github.com/fakeguru69/DJ-Mix/actions/runs/53093141031

No test result is claimed until this run completes.


## Fixture foundation update — 1 January 2027

- Added `scripts/shared-audio-bakeoff/fixtures.mjs`: deterministic tone, impulse, seeded-noise and stereo (mono/correlated/anti-phase/right-only) fixture generators.
- Added `fixtures.test.mjs`: determinism/hash repeatability, PCM metadata, RMS/peak, impulse sparsity, stereo correlation and invalid-parameter checks.
- Updated `npm run test:shared-audio` to run both metrics and fixture tests.
- Fixture commit sequence currently ends at `4e38ad0363b440e08c944afb84c64203947e4ff2`; this is still a fixture-generation foundation, not yet a frozen corpus. Exact per-fixture hashes and committed fixture binaries/metadata registry remain to be added.
- CI for the fixture branch is running; no result is claimed yet.


## Handoff checkpoint — 1 January 2027

This checkpoint supersedes the earlier "current CI" statements above where they conflict.

### Current implementation inventory
- Deterministic fixture generators: tone, impulse, seeded broadband noise, and stereo modes (mono, correlated, anti-phase, right-only).
- Fixture tests cover determinism/hash repeatability, metadata, RMS/peak, impulse sparsity, stereo correlation and invalid parameters.
- Candidate-neutral dynamic adapter runner supports create/dispose, load/play/pause/resume/seek/snapshot and versioned JSON output.
- Runner tests use a temporary adapter to validate report/schema behaviour.
- The harness is still a foundation: no frozen binary fixture corpus plus published hashes, no confirmed real candidate adapters, no complete shared browser scenario registry, no full automated audio capture/metrics pipeline, and no scorecard generator.

### CI run 53093916532
- TypeScript, unit tests, production build, Chromium installation and production crossover render passed.
- Real-engine Chromium lifecycle failed at Chopper pause, with 2 active auxiliary sources.
- This failure came from a branch revision that may not include the subsequent production-branch test correction. On `repair/audio-engine-stage-1`, commit `7d3470e2836fd89a38fa71a4e3c2a4fde57bb5a3` corrected the test's baseline accounting: persistent deck low-cut ConstantSourceNodes are not Chopper leaks; the test now checks the two Chopper-created sources relative to the pre-Chopper baseline.
- Audio-branch CI runs 53093694552 and 53093700684 passed, including real-engine Chromium lifecycle coverage. The latter run is the stronger recorded confirmation.
- Interpretation: the shared-branch failure is not evidence of a current production leak. It is a stale-revision/test-baseline mismatch until exact source revisions are cross-compared. Do not mark the shared branch's real-engine job as passed; do not weaken its assertion.

### Remaining work
1. Pin or adapt the shared branch to the intended production revision and rerun the lifecycle suite with the corrected baseline assertion.
2. Finish neutral adapters and a portable browser scenario runner; do not couple common tests to candidate-private helper modules.
3. Commit a frozen fixture registry and exact SHA-256 values.
4. Add calibrated true-peak, loudness, phase, click, clipping and FX-decay metrics; clearly label any estimates.
5. Obtain Claude's exact frozen engine and suite SHAs and setup instructions; preserve original tests/thresholds.
6. Run the cross-candidate/cross-suite matrix and repeated runs only when adapters are genuinely supported.
7. Generate separate production-engine and test-engine scorecards, preserving raw JSON and inconclusive outcomes.

### Session pickup rule
Before coding, refresh branch heads and confirm the production/test source revision used by each CI run. After each work unit, append exact commits, test commands, run IDs, outcomes and the next action here and in the main plan.

### Outcome classification and lifecycle sync — 1 January 2027

- The portable runner now preserves `UNSUPPORTED` and `INCONCLUSIVE` separately from `FAIL`, based on exact `error.code` values. Only genuine FAIL outcomes set a non-zero process exit code. Summary counts are independently retained.
- Adapter signalling and rules are documented in `scripts/shared-audio-bakeoff/README.md` and `ADAPTER_CONTRACT.md`.
- Added runner tests for both classifications. The first CI attempt exposed incorrect fake adapter state (pause still reported playing), not a runner defect. The fixture was corrected to update its transport snapshot before throwing the intended status.
- Updated the branch's real-engine Chromium lifecycle entry to the corrected baseline-relative Chopper source accounting and added the deferred wake-lock-after-pause race test. The production source file on this branch is byte-identical to `repair/audio-engine-stage-1` at the comparison point; the test correction does not alter engine code.
- CI [run 53095281372](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095281372) passed TypeScript, unit tests (including unsupported/inconclusive runner cases), production build, Chromium setup, production crossover render and real-engine lifecycle. The lifecycle assertions include the corrected Chopper test and deferred wake-lock race.
- Verification branch head for the tested code: `57b4e24d9083e48a957726caecc00fac03786c30`.
- The harness remains a foundation rather than a completed bake-off product: candidate adapters/cross-matrix, frozen fixture corpus and hashes, browser capture/scenario abstraction, calibrated loudness/true-peak, fault injection and scorecards remain open.


### Shared harness status refresh — 1 January 2027

- Current verification branch head: `71ddba3450b693fc94d57807e337f3f736cf1a43`.
- CI [53095426735](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095426735) passed on that exact head. It includes the candidate-neutral runner's PASS/FAIL/UNSUPPORTED/INCONCLUSIVE classification tests and the corrected real-engine lifecycle test.
- Runner behaviour is deliberately narrow: create/dispose plus load/play/pause/resume/seek/snapshot. It does not measure rendered audio or test the full engine. Its three status-classification tests are synthetic adapter contract tests, not evidence about any candidate engine.
- No candidate-neutral browser capture adapter exists yet. There is no completed Claude adapter, ChatGPT adapter or cross-suite matrix. The fixture generators are deterministic, but the frozen binary corpus and published fixture SHA-256 registry are still absent.
- Current next steps: (1) freeze and hash fixture outputs; (2) define the browser capture/report contract; (3) build candidate adapters only after the exact candidate SHAs and supported APIs are known; (4) run the cross-matrix without altering original suite assertions; (5) produce separate engine and test-suite scorecards.
- The shared harness is not yet ready to declare an engine winner. Do not infer a comparative result from synthetic adapter tests or candidate-specific CI.


### Runner failure semantics test — 1 January 2027

- Added a fourth synthetic adapter contract test: an ordinary adapter error (not coded UNSUPPORTED/INCONCLUSIVE) is reported as FAIL and causes process exit code 1.
- Commit: `0506ed9b5eb40abb4b519cec92ab4aa23133ef06`.
- CI for this new commit is pending. The prior successful run [53095426735](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095426735) predates this additional test and is not evidence for it.
- This validates the runner's status semantics only; it remains synthetic, not candidate-engine evidence.


## Candidate fixture isolation — 1 January 2027

- Identified a fairness/integrity gap: non-empty `Float32Array` buffers cannot be portably frozen, so the earlier wording that the runner supplied immutable PCM was too strong.
- Added `cloneFixture()` to create a fresh, independent PCM buffer for each adapter handoff. The canonical fixture remains untouched and candidate mutation cannot contaminate a second candidate's copy.
- The portable runner now hands `cloneFixture(fixture)` to `loadTrack`.
- Added a regression test that mutates one adapter copy and verifies the canonical fixture and a second copy retain the original SHA-256.
- Commits: `61d8ba232c04736a5b81093eeb80b5d87a2c2f3a`, `7caf8dbd6412cd106770ccc58c5bffb9c97ed8e6`, `9821bb527e86a1189c72cac988f690173340204a`.
- CI run [53096807065](https://github.com/fakeguru69/DJ-Mix/actions/runs/53096807065) was observed in progress for the first fixture-isolation commit; it does not include later runner/test commits. Validation of current branch head is still pending.
- Current verification branch head at this checkpoint: `9821bb527e86a1189c72cac988f690173340204a`.
- Remaining major harness gaps: no complete browser audio capture/FX scenario runner, no candidate adapters, no scorecard generator, no calibrated BS.1770 true-peak/loudness, and no device/soak protocol automation. No candidate cross-run should start until adapters and scenarios are genuinely supported.


## Candidate PCM isolation validation — 1 January 2027

- Candidate adapters now receive a fresh PCM copy from `cloneFixture()`; canonical frozen fixture bytes remain owned by the harness.
- Added a mutation-isolation test: overwrite the first candidate copy and assert both canonical bytes and a second candidate copy retain the original SHA-256.
- The first CI attempt on head `6e289e4f43284aace1bcf4b5ca8d0a065354891d` failed in the new test because its import list omitted `cloneFixture`. This was a test integration error, not a fixture-hash or runner failure.
- Fixed the import in commit `5256453fd63a2b6257c5cee3f23760dce8eb8bd7`.
- CI [53096922899](https://github.com/fakeguru69/DJ-Mix/actions/runs/53096922899) passed on that exact commit: typecheck, unit tests, production build, Chromium crossover render and real-engine lifecycle.
- Current verification head at this record: `5256453fd63a2b6257c5cee3f23760dce8eb8bd7`.
- The fixture-isolation foundation is validated. It does not complete the bake-off: the shared scenario matrix, browser render/capture adapter interface, candidate adapters, calibrated loudness/true-peak metrics, scorecard and device/soak protocol remain unfinished.


## Exact candidate/harness pinning — 1 January 2027

- The portable runner now requires an explicit full 40-character harness SHA via `--harness-sha`, and rejects candidate adapters whose `candidate.commit` is not a full 40-character Git SHA.
- Result schema is now `1.1`; each JSON report carries both `candidate.commit` and `harness.commit`. This closes a reproducibility gap where a report named the candidate but did not pin the harness source revision.
- Added tests for valid candidate/harness pins, missing or malformed harness SHA and malformed candidate SHA.
- First CI run [53097299917](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097299917) failed because the initial runner edit referenced `harnessSha` without parsing it. The test failure exposed the missing CLI binding; fixed in commit `9c11e74d07f9ab0f8949ac0b1b7bab9120e75a46`.
- CI [53097397598](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097397598) passed on that exact code/test commit: typecheck, unit tests, production build, Chromium crossover render and real-engine lifecycle.
- Current verification head before this documentation checkpoint: `9c11e74d07f9ab0f8949ac0b1b7bab9120e75a46`.
- Frozen candidate references for preparation (not yet cross-run): Claude production engine code last changed at `69cfb1d6529a89c34924a0a179d4378aada26171`, with current Claude test/workflow branch head `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b`; ChatGPT production engine code last changed at `055acc49bf151a99df5404722b8bfe2af41197bd`, with latest passing lifecycle test head `35c421bb63bbf0718db69f2d1f9e318e6fb993bd`. Live app baseline is main `3b2a3175ed2c73969bb083c9700ed04278aa222b`.
- Claude native workflow [53092885238](https://github.com/fakeguru69/DJ-Mix/actions/runs/53092885238) passed on the `console-tools` branch. Preserve its original tests and run them unchanged as a separate suite; do not treat them as neutral because they were authored with Claude's engine.
- The harness is still only a transport smoke layer plus deterministic fixture/metric tests. Do not start the cross-candidate bake-off until real thin adapters and the full shared browser/audio scenario matrix are ready.


## Current validated handoff — 1 January 2027

- Current verification branch head: `43aeafdbc62b8fa32bea2f48a1d5cb4fbe746ff2`.
- CI [53097556807](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097556807) passed on that exact head, including typecheck, all unit tests, production build, Chromium crossover render and real-engine lifecycle.
- The passing head includes fixture-copy isolation and mandatory candidate/harness SHA validation in report schema 1.1.
- Frozen refs created for future comparisons:
  - `benchmark/claude-frozen-20270101` at `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b`.
  - `benchmark/chatgpt-frozen-20270101` at `35c421bb63bbf0718db69f2d1f9e318e6fb993bd`.
  - `benchmark/live-frozen-20270101` at `3b2a3175ed2c73969bb083c9700ed04278aa222b`.
- The refs are preserved; no candidate code has been merged or cherry-picked. The shared harness is still not ready for a fair bake-off: no real candidate adapters, full shared browser audio capture/FX scenario matrix, scorecard generator, calibrated loudness/true-peak pipeline or device/soak protocol.


## First PCM render smoke layer — 1 January 2027

- Extended the portable runner with an optional `render({ fixture })` adapter operation. Each candidate receives an isolated fixture copy; returned PCM is structurally validated and measured using the shared metrics module.
- The report includes sample rate, channels, RMS, peak, DC, stereo correlation and adjacent-sample metrics for a valid render. Missing render capability is recorded as UNSUPPORTED, not silently passed.
- Added tests for a valid PCM render and for malformed/empty PCM being classified as a genuine FAIL. The initial render smoke reports measurements only; it does not grade transparency or DSP quality.
- This is the first step beyond transport smoke, not completion of the signal suite. Shared thresholds, browser audio capture, frequency response, calibrated loudness/true peak, decay, clicks, phase and FX remain to be implemented.


## Tone response metric increment — 1 January 2027

- Added `measureToneAmplitude()`: Hann-windowed single-bin amplitude estimate with independent per-channel output.
- Added `measureResponseErrorDb()`: relative amplitude error in dB.
- Added unit coverage for a non-bin-centred tone (997.3 Hz), different left/right amplitudes, unity/−6.02 dB response ratios, and invalid frequency/amplitude inputs.
- Documented that this is a primitive, not a calibrated analyser. It is not a substitute for full sweep response, phase/group-delay, uncertainty, BS.1770 true-peak/loudness or listening.
- Implementation commits: `519fcf2b6fad2087e7b32be85109077da3eb3fc7`, `c8e74f29995beb6766cabeea6ff0eec4ad49106f`. CI for the first commit was in progress when this checkpoint was drafted; current branch head includes the test and docs commits and requires its own green CI before the metric is called validated.
- This remains harness work only. No candidate adapters have been run and no engine winner is implied.


## Lossless browser fixture transport and response metric validation — 1 January 2027

- Added `encodeFloat32Wav()`: writes little-endian IEEE-float WAV (format code 3, 32-bit) from frozen interleaved PCM without sample quantisation.
- Tests verify RIFF/WAVE/fmt/data headers, channel count, sample rate, 32-bit float format, data length and exact Float32 sample round-trip; malformed/non-finite PCM is rejected.
- Added a Hann-windowed single-frequency amplitude projection and relative response error in dB. Unit tests cover a non-bin-centred 997.3 Hz signal, distinct stereo channel amplitudes and known gain ratios.
- Tone metric implementation passed CI [53097998237](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097998237) at exact head `2630b8ab6e4020cf96077780a37ae360836ca094`.
- WAV encoder and lossless transport tests passed CI [53098124471](https://github.com/fakeguru69/DJ-Mix/actions/runs/53098124471) at exact head `48da619ce95264113d062f83e21671a40a129ac1`.
- The encoder is now ready as a browser adapter input path: save its ArrayBuffer through the candidate's existing `saveAudioBlob(trackId, arrayBuffer, 'audio/wav')`, then play a local `Track`. The browser adapter still needs implementation and actual decode/capture verification against both frozen engines.
- Current verified scope: fixture transport bytes and metric math only. This is not yet a candidate audio-render pass, because neither engine has been run through the shared browser adapter.
- Next: implement a browser runner that checks out the exact candidate and harness SHAs, uses an isolated browser context/IndexedDB, injects the same Float32 WAV fixture, captures the actual final engine output and returns PCM for neutral metrics. No candidate adapter or winner claim yet.


## Frozen browser capture + automated comparator — 1 January 2027

- Candidate workflow [53099446100](https://github.com/fakeguru69/DJ-Mix/actions/runs/53099446100) passed end-to-end at harness commit `d39c9547557d1956ed5bab76bb490dc581ba02e4`: both frozen candidate browser-capture jobs passed, then the comparison job downloaded both artifacts, validated pins/fixture hashes/capture formats and produced a measurement-only comparison JSON.
- General CI [53099446137](https://github.com/fakeguru69/DJ-Mix/actions/runs/53099446137) passed on the same exact head: typecheck, unit tests (including comparator guardrails), production build, Chromium crossover render and real-engine lifecycle.
- The capture runner injects identical 48 kHz IEEE Float32 WAV tone fixtures into both frozen engines, waits until deck position >= 1.25 s, then captures the final destination path. Both candidates ran at 44.1 kHz stereo in Chromium 143.0.7499.4.
- Comparator result artifact: `shared-audio-candidate-comparison` (workflow artifact ID `18385498153`). Raw PCM/report artifacts: ChatGPT `18385642535`; Claude `18385890663`.
- Measured smoke result only: max absolute gain difference across 80/250/1k/4k/10k Hz = **0.00000850 dB**; max difference between each candidate's 1 kHz-normalised response curves = **0.00000633 dB**. Response spans were 0.001399 dB (ChatGPT) and 0.001393 dB (Claude).
- This is an extremely close result for the clean single-deck tone path, not a calibrated metrology claim, quality threshold pass, engine winner or broad sound-quality verdict. It does not test transitions, EQ, FX, overlap, failure recovery, device interruptions, long soak or listening.
- Initial comparator job failed because a multi-line shell command was escaped incorrectly; the CLI entry check and workflow invocation were corrected. The subsequent full workflow passed. Earlier comparator unit-test failures were test-fixture reset mistakes, corrected before the passing general CI run.
- Frozen native suite coverage audit: `docs/FROZEN_NATIVE_TEST_SUITE_AUDIT_20270101.md`. ChatGPT's frozen browser entry has 64 explicit assertions across transport, transition aborts, source/graph cleanup, FX, wake-lock and disposal; Claude's frozen lifecycle suite has 12 scenario rows with stronger explicit bad-file/setup-fault cases. This is static coverage analysis only; the suites have not yet been cross-run against each other's candidate.
- Next: repeat the same capture at least three times per candidate; then add shared EQ/crossover, transition, FX decay and interruption/fault scenarios. Preserve the frozen native suites unchanged for the first 2x2 cross-run matrix. No merge to `main`.


## Shared filter response scenarios — implementation in CI (1 January 2027)

- Extended the frozen browser runner to capture three states per fixture/repetition: default flat, full low-pass (`setLiveFilter(-1)`) and full high-pass (`setLiveFilter(1)`). Each filter is allowed 500 ms to settle before the analyser snapshot.
- Both pinned candidates expose the same public `setLiveFilter(number)` API, so no candidate-specific shim is needed.
- Expanded comparator to require the complete frequency × scenario × repetition matrix; it now rejects duplicate rows and a frequency/scenario cell missing from both candidates. Response-span summaries are separated by scenario and repetition.
- Added tests for complete matrix coverage and duplicate-row rejection. The run at the latest code head is pending; do not mark this increment validated until both general CI and candidate capture workflow pass.
- Caveat: this is a filter response smoke, not a calibrated EQ/crossover, phase/group-delay, transition, FX-tail or listening test. Next after CI: inspect the captured response curves and add transition/FX/fault scenarios using the common API.


## Filter and Echo Freeze scenario increment — 1 January 2027

- Browser capture now measures flat, low-pass, high-pass and early Echo Freeze output for every one of the five frozen tone frequencies and three repetitions.
- The filter scenarios use the common public `setLiveFilter(-1/+1)` API and 500 ms settling. Echo Freeze is triggered via the common `triggerLiveFxPad('echo_freeze')` API and sampled 500 ms after activation.
- Comparator checks the full scenario × frequency × repetition matrix, including duplicates and missing cells; per-scenario response spans are kept separate.
- The current capture/CI runs are pending. This increment is not validated until both workflows pass and the raw response/FX measurements have been inspected.
- Remaining: FX decay/termination and cleanup, transitions and overlapping playback, seeded failure injection, interruption/recovery, physical-device checks and cross-run native suites.


Each fixture now uses a fresh engine/AudioContext after its Echo Freeze capture. This is deliberate isolation: the delay feedback tail can outlive the send envelope, so reusing the same context for the next fixture could contaminate its flat/filter measurement. The runner disposes the engine, waits briefly for context teardown, and constructs a clean engine before continuing. Browser completion timeout is 120 seconds to accommodate the longer matrix.


Fixture isolation now also asserts that each previous engine's AudioContext reaches `closed` within two seconds after `dispose()` before the next engine is created. A failure is a real lifecycle FAIL, not silently tolerated; this both prevents FX-tail contamination and exercises context teardown repeatedly.


## Capture-window correction — versioned 8-second fixtures

The first filter/FX capture pass used 2-second source fixtures and 500 ms state waits. Because the analyser reads 32,768 frames (about 0.743 s at the 44.1 kHz output rate), those later windows included samples from the previous state and could extend beyond the end of the source track. The candidate workflow itself passed, but **its filter and Echo Freeze measurements are invalid and must not be used for comparison**. The flat-only result remains a separate earlier smoke measurement.

Corrected corpus v2 adds five 8-second stereo tones with new immutable SHA-256 hashes. The runner now waits 900 ms after each filter/FX state change, so the complete analyser window is after the new state has settled and the source track remains playing. A fixture test regenerates and verifies all five v2 hashes. The new candidate capture and general CI runs are pending; no corrected filter/FX result is claimed yet.
