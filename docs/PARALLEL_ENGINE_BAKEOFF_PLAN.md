# Parallel Engine Development and Comparative Bake-off Plan

Date: 1 January 2027

## Objective

Develop the audio engine, its verification/test engine, and competing AI-authored implementations in parallel without branch collisions. Do not decide which implementation becomes the app's engine based on authorship, code volume, or a single CI result. At the end of each stage, run all viable candidates through a common, independently maintained test and measurement suite, compare evidence, and combine the strongest parts into an integration candidate.

The same process is repeated for:
1. Audio engine.
2. Detection engine.
3. DJ technique engine.

## Branch isolation

- This workstream's branch: `repair/audio-engine-stage-1`.
- Keep every competing implementation on its own named branch (for example, `chatgpt/audio-engine-stage-1-20270101` or the existing `fix/*` branches).
- Never push this workstream's commits to another AI's branch, and never ask another workstream to use this branch as its development base.
- Keep `main` unchanged during parallel development and bake-off.
- Each candidate must record its branch name, exact commit SHA, implementation scope, known limitations, and CI evidence.
- Avoid shared mutable files during simultaneous work. If a shared test contract or fixture needs to change, make the change on the dedicated verification branch and communicate the exact commit; candidates should not silently fork the acceptance criteria.

## Shared test engine and fair comparison

The verification engine is a separate deliverable, not merely tests written to prove one candidate. It must:
- Exercise production/public interfaces where possible, not private implementation details.
- Use identical fixtures, test inputs, browser/runtime versions, timeouts, and measurement definitions for every candidate.
- Separate deterministic unit/invariant tests, browser integration tests, rendered-audio measurements, resource/lifecycle stress, and subjective listening.
- Record raw outputs and failures, including flaky or inconclusive results.
- Include negative cases, invalid inputs, cancellation, restart, disposal, and competing operations.
- Report which tests are common and which require candidate-specific adapters. Candidate-specific adapters must not weaken or redefine the common assertions.
- Distinguish "test passed" from "feature exists"; do not count assertions as independent product features.

### Audio engine bake-off

Compare at minimum:
- Playback correctness and stability: start, pause, resume, seek, stop, natural end, replacement, transition and cancellation.
- Audio clock correctness, scheduling jitter and transition handoff timing.
- Signal path: channel/stereo preservation, gain/loudness continuity, phase, crossover, EQ, filters, FX sends/returns, peak/headroom and clipping.
- Loop-roll, echo, Chopper, scrub, key-lock and FX interruption/recovery.
- Source and graph cleanup, memory/resource growth, recorder and wake-lock lifecycle.
- CPU, memory, latency and long-session behaviour on representative desktop and phone-class targets.
- Rendered output metrics on shared synthetic fixtures plus representative real-song listening.

Publish a scorecard with exact test version, candidate SHA, pass/fail/inconclusive counts, numerical measurements, regressions, and limitations. Do not collapse materially different dimensions into one opaque score. If an aggregate is useful, publish its weights and retain the dimension-level results.

## Selection and integration

After the bake-off:
1. Compare all viable candidate branches against the same test suite and baseline.
2. Identify which candidate is best by capability, not necessarily one overall winner.
3. Inspect code quality, maintainability, dependency/runtime cost, integration risk and licensing.
4. Select the strongest implementation per subsystem; cherry-pick, adapt or combine parts into a new integration candidate branch.
5. Re-run the complete common suite against the combined candidate. Integration regressions must be reported, not waived.
6. Present the comparison and recommended integration plan to the user.
7. Do not merge into `main` until the user explicitly approves.

## Detection engine stage

After the audio engine bake-off and integration are complete, repeat the parallel branch process and shared-suite comparison for detection. Use a labelled corpus and report at least precision/recall, beat/downbeat timing error, tempo/key/section accuracy, confidence calibration, unknown/reject behaviour, CPU, memory and latency. Do not use unlabelled examples as proof of accuracy.

## DJ technique stage

After detection is accepted, repeat the process for DJ technique. Compare generated cue/transition candidates on shared track pairs and fixtures, render them, and evaluate timing, phrase alignment, harmonic compatibility, vocal/bass conflict, energy/loudness continuity, FX overlap, robustness and fallback behaviour. Include blind or controlled listening where feasible.

## Stage gates and current progress

### Audio engine — active
- Our implementation and verification harness are being developed on `repair/audio-engine-stage-1`, isolated from the other candidate branches.
- Existing work includes real-engine Chromium lifecycle coverage, AudioContext suspend/resume handoff, cancellation, source/graph disposal, and a new FX/loop/echo stress sequence.
- The FX/loop/echo sequence is awaiting CI at the time of this update; do not report it as passed until the browser job finishes.
- Recorder/wake-lock runtime stress, longer-duration stress, representative listening, and cross-browser/device checks remain open.
- No common bake-off scorecard has been produced yet. No candidate has been selected.

### Detection engine — queued
- Not started in this workstream. Begin only after the audio bake-off and selection/integration decision.

### DJ technique — queued
- Not started in this workstream. Begin only after detection bake-off and selection/integration decision.

## Branch inventory observed on 1 January 2027

The repository currently contains separate branches including:
- `repair/audio-engine-stage-1` — this workstream.
- `chatgpt/audio-engine-stage-1-20270101`.
- `fix/audio-engine-detection-technique-staged`.
- `fix/audio-engine-stage-1-crossover`.
- `fix/audio-engine-staged-repair`.
- `fix/audio-engine-stage-2-verification`.
- `main`.

Branch names alone do not establish who authored a branch or whether it is a valid candidate. Refresh branch heads and inspect actual diffs before comparison.

## Non-negotiable safeguards

- No merging during development or before the common bake-off.
- No overwriting or force-pushing another workstream's branch.
- No candidate-specific weakening of shared acceptance criteria.
- No claiming a winner without comparable test evidence.
- Preserve a rollback path and keep the final integration candidate separate until approved.


## First shared-harness failure and correction — 1 January 2027

- CI for the new live FX/loop/echo sequence (run [53092009146](https://github.com/fakeguru69/DJ-Mix/actions/runs/53092009146)) passed TypeScript, unit tests, production build and the production crossover browser render, but failed in the real-engine lifecycle test.
- The failure was specific and reproducible: after activating Chopper and calling the public pause API, the harness still observed 2 active auxiliary modulation sources (oscillator and ConstantSourceNode). Earlier lifecycle, Echo Freeze, Slip Roll and loop assertions in that run passed.
- This is treated as a production lifecycle defect until disproven, not as a reason to weaken the test. The correction on this branch makes pause immediately stop/disconnect the Chopper modulator instead of relying on its short AudioContext-clock release callback after transport shutdown.
- Fix commit: `05f962867ebccfb18f989cc489ababefd00142f3`. Re-run CI and retain the same assertion. Status remains **pending re-verification**.

## Explicit parallel-workstream operating model — clarified 1 January 2027

The user's required process is:

1. Develop our production engine and our independent test engine simultaneously with the other AI's corresponding production-engine and test-engine work.
2. Keep production-engine implementations on separate branches and keep the shared verification implementation on its own branch. Never push into another AI's branch or make one candidate depend on another candidate's private test files.
3. Make our test engine a reusable repository deliverable: document setup, runtime requirements, fixture format, adapter contract, commands, output schema and how another developer/AI can run it against a different engine. It must not require ChatGPT-only files such as loopRollSchedule.js.
4. At the end of the stage, freeze exact candidate commits and test-suite versions. Run each candidate against our test engine and the other AI's test engine (and run both suites against the live app/baseline where adapters permit). Record adapter gaps or tests that cannot be fairly run; an un-runnable test is inconclusive, not a failure.
5. Compare numerical measurements, real-player scenarios, listening and resource/performance evidence. No suite gets exclusive authority: investigate disagreements, align definitions where appropriate, and retain both suites' independently useful checks.
6. Select the strongest parts by subsystem, not necessarily one whole engine. Build a new integration-candidate branch, combine the best verified parts, then run both test suites against the integrated candidate and compare it with the baseline.
7. Present the report and recommendation. The user decides whether to adopt the integration candidate. No merge to main without explicit approval.

Repeat this exact lifecycle for audio engine → detection engine → DJ techniques, in that order. For each stage, develop the implementation and its test engine concurrently with the competing AI, isolate branches, freeze candidates, cross-run both suites, integrate the strongest parts, and re-test. Later stages do not begin implementation until the preceding stage's comparison/integration gate is complete, except for non-disruptive planning.

### Branch map and ownership boundaries

- Our current audio production work: repair/audio-engine-stage-1.
- Our shared test-engine work: verification/shared-audio-bakeoff-20270101.
- Other AI's production and test work: retain its own branches; refresh exact names and heads before bake-off.
- Future detection and DJ-technique work: create distinct stage-specific production and verification branches rather than reusing or colliding with another workstream.
- Integration: create a new branch from the chosen baseline; do not merge candidate branches directly into main.

### Reusable test-engine minimum

The shared harness must provide a stable public adapter contract, deterministic fixture pack and hashes, documented one-command execution, browser/runtime pinning, common scenario definitions, machine-readable results, raw rendered-audio exports, and human-readable scorecards. Candidate adapters may translate public API calls, but cannot change fixture content, measurements, thresholds or scenario intent. Include a capability manifest so genuinely unsupported operations are marked not_supported/inconclusive rather than silently skipped or falsely failed.

### Fairness and cross-suite rules

- Run Suite A (ours) and Suite B (competing AI's) against every candidate, including the live baseline where possible.
- Preserve each suite's original tests and thresholds for the first pass; do not silently tune either suite to favour a candidate.
- For disputed results, publish both original outcomes, inspect raw traces/audio, then agree a common interpretation or add a separately versioned neutral test. Never erase the disagreement.
- Compare test coverage and false-positive/false-negative behaviour of the suites themselves, not just engine pass counts.
- Freeze candidate commit SHAs, test-suite SHAs, fixture hashes, browser versions and run configuration in every report.
## Clarification: compare the test engines as products too — 1 January 2027

The bake-off has two separate scorecards, not just an engine scorecard:

**A. Production-engine scorecard.** Compare correctness, rendered sound, stability, lifecycle, musical behaviour, performance and device behaviour using both suites.

**B. Test-engine scorecard.** Compare the verification systems themselves for coverage, correctness of measurements, repeatability, determinism, portability, ease of setup, adapter burden, runtime, diagnostic quality, false positives/negatives, raw evidence and ability to test the other candidate without private-source coupling.

Do not assume our test engine is superior simply because it is ours, or that the other AI's test engine is authoritative. First run each suite against each candidate. Then assess suite quality independently using known seeded defects, reference signals with known answers, repeated-run variance, mutation/fault injection where feasible, and a portability exercise in which a third-party adapter runs without changing test semantics. A suite finding more failures is not automatically better: validate whether findings are real and whether the suite misses seeded faults.

**Cross-matrix:** our engine × our suite; our engine × competing suite; competing engine × our suite; competing engine × competing suite; live baseline × both suites where supported. Then compare the suites themselves and publish a separate test-engine report.

After that, preserve useful tests from both suites, resolve duplicate/conflicting measurements, and create a combined neutral verification suite/version. Use it to retest the selected integration candidate. The combined suite must retain provenance for each test and must not silently drop a test because it disadvantages a candidate.

### Current progress correction — 1 January 2027

- The shared verification branch has an initial adapter/measurement foundation, not a complete independently runnable test product yet.
- Cross-running the two test engines has not started; the competing suite and adapter interface still need to be obtained/confirmed, and our suite needs its portable runner/fixtures/adapters completed.
- Latest known audio PR CI run 53092458117 failed the live lifecycle scenario: Chopper pause still left two active auxiliary sources. The earlier production fix is not verified. Keep this as an open defect; do not mark the audio stage complete.
- No production-engine winner, test-engine winner, combined test suite or integration candidate has been selected.
- The next work is to finish the portable test engine and continue fixing/verifying the audio engine in parallel. Detection and DJ-technique stages remain queued.

## Latest audio work checkpoint — 1 January 2027

- Current production branch head: `repair/audio-engine-stage-1` at `b48088a85a331607bafb1eac1c9998745d64e228`.
- Current verification branch head was separately refreshed at `cebcef35c3bf77cc91d3c8cffcb7b3651fd672a2`; it is intentionally not merged into the production branch.
- Reconfirmed that the Chopper test correction exists on the production branch at `83105092c4beea6d6e5901eed745aa132dce9642`; the shared verification branch still has the earlier browser-entry revision `5371f27272ffda77defde0cf89a7412fcd8475c8`. This explains why the shared branch's older Chopper assertion cannot be treated as a current production regression. The exact test difference is the baseline-relative count of the two Chopper-created sources while preserving persistent deck controls.
- New production finding: `MixRecorder.sample()` ran on a wall-clock interval while using AudioContext time. A suspended audio clock could therefore cause duplicate sample timestamps to be appended repeatedly without pruning. Added a strict-advance guard and tests; see the recorder checkpoint in `docs/ENGINEERING_ROADMAP.md`.
- Latest CI run [53094475701](https://github.com/fakeguru69/DJ-Mix/actions/runs/53094475701) is queued for `b48088a85a331607bafb1eac1c9998745d64e228`. Do not claim it passed until all jobs finish.
- Immediate next work: inspect CI; then build browser-level recorder start/sample/cancel/dispose stress and a deterministic deferred-wake-lock race test. Keep Claude's review packet independent and bounded when available. Audio stage remains open; no merge to `main`.


## Latest pickup checkpoint — 1 January 2027

- Production audio branch: `repair/audio-engine-stage-1`, current head `0aba96741088107cc6de188cf57a25529f231145`.
- Recorder sampling guard and disposal tests are in place. The completed-mix persistence and interrupted-mix cancellation paths now have direct unit tests (commit `0aba96741088107cc6de188cf57a25529f231145`); CI for this newest commit is pending.
- The deferred wake-lock request race is covered in the real-engine Chromium lifecycle scenario. [CI run 53094824735](https://github.com/fakeguru69/DJ-Mix/actions/runs/53094824735) passed typecheck, unit tests, production build, Chromium crossover render and lifecycle test. Do not conflate that successful run with the later persistence/cancellation test commit.
- Previous failed runs were debugged: TypeScript errors in the first wake-lock test were corrected; the recorder fake nodes were given the required connect methods; and the wake-lock test resumes playback before subsequent lifecycle cases. The passing run above is the evidence for those fixes.
- Immediate next action: verify CI for `0aba96741088107cc6de188cf57a25529f231145`; fix any genuine failure, then add storage-failure and pending-recorder-disposal cases. Continue with interruption and longer soak testing.
- Audio stage remains active, not signed off. Detection and DJ techniques remain queued. No merge to `main` without explicit user approval.


## Audio progress update — recorder CI passed (1 January 2027)

- Production branch `repair/audio-engine-stage-1` source head `62b31a23276dc5f452b5c1bab48ccf7bffc613b0`.
- New MixRecorder tests cover completed-mix persistence/event dispatch, cancellation before the mix end, malformed prior storage and blocked storage writes.
- End-to-end CI [53095046818](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095046818) passed all steps: typecheck, unit tests, production build, Chromium install, production crossover render and real-engine lifecycle.
- Earlier run [53094824735](https://github.com/fakeguru69/DJ-Mix/actions/runs/53094824735) passed the deferred wake-lock request-after-pause race. The latest pass retains that lifecycle scenario.
- Remaining recorder gap: explicit dispose-while-pending test and repeated save/cancel soak. Remaining device/listening gates remain open. Audio Stage 1 is active and not signed off.
- Next: add dispose-while-pending and repeated recorder stress; then move to physical interruption/device test design and longer transport/FX soak. Do not start detection before audio comparison/gate. Do not merge to `main` without explicit user approval.


## Recorder disposal and retention soak — CI verified (1 January 2027)

- Added pending-mix disposal coverage: dispose clears the pending recording, prevents later persistence/event dispatch, and disconnects the recorder graph exactly once.
- Added 45 sequential completed mixes and verified the bounded history retains the latest 40 entries.
- Commit `198668327c08d540f51a114c1ac69fecf19a7e9e`; CI [53095230675](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095230675) passed all steps including real-engine Chromium lifecycle.
- Automated recorder coverage now exercises sample-clock suspension, disposal, successful persistence, interrupted cancellation, storage failure, pending disposal and history retention.
- Next work: extend repeated transport/seek/FX soak; then document and execute physical interruption, cross-browser/device and listening checks. Audio gate remains open; do not begin detection or merge to main yet.


## Repeated seek stress and device-validation gate — CI passed (1 January 2027)

- Added 25 repeated seek operations through the public engine API, with bounded active-source checks and exact started/disconnected accounting after each seek; pause/resume checkpoints every five cycles.
- Added `docs/AUDIO_STAGE_1_DEVICE_VALIDATION.md`, a manual physical-device checklist for 60-minute playback/FX soak, screen lock/background, call/audio focus, output-route changes and low-power/app lifecycle.
- Commit `00eb832a036812e4bc60a01ac8dd9e4714449db8`; CI [53095451124](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095451124) passed typecheck, unit tests, build, Chromium crossover render and real-engine lifecycle.
- Browser evidence: all 25 seeks passed; active BufferSourceNodes remained bounded and start/disconnect accounting balanced; periodic and final pause left zero active sources. Full disposal check passed with 81/81 started BufferSourceNodes and 156/156 created graph nodes disconnected.
- Physical-device checklist is written but **not executed**. Audio Stage 1 remains open until supported-device interruptions, screen-off, long soak and representative listening are recorded or explicitly scoped out with evidence.
- Next: perform device/listening validation when physical devices are available; continue browser stress where possible. Do not start detection until Audio Stage 1 is compared and gated. No merge to `main` without explicit approval.


## Latest audio gate checkpoint — 1 January 2027

- 25-seek stress was added to the real-engine Chromium lifecycle test. All seek cycles passed with bounded active source count and balanced start/disconnect accounting; periodic pause/resume and final pause left no active playback source.
- Added manual device validation plan `docs/AUDIO_STAGE_1_DEVICE_VALIDATION.md`. It is a checklist, not evidence of execution.
- CI [53095451124](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095451124) passed typecheck, unit tests, build, crossover render and real-engine lifecycle. Disposal evidence: 81/81 started BufferSourceNodes and 156/156 created graph nodes disconnected; AudioContext closed.
- Current source/checklist commit: `00eb832a036812e4bc60a01ac8dd9e4714449db8`.
- Audio Stage 1 remains open solely in part because real-device interruption, screen-off, cross-browser/device and representative listening gates are not yet evidenced. These must be executed on supported physical devices or explicitly scoped out with reasons and user decision.
- Next: execute the device checklist when devices are available; in parallel, continue candidate-neutral bake-off adapter and fixture work. Detection remains queued until audio comparison and gate are complete. No merge to `main` without explicit user approval.


## Recorder real-browser suspend/resume regression — CI passed (1 January 2027)

- Added a real-engine Chromium check for recorder behaviour across AudioContext suspension: at most one final settling sample is allowed, all recorded timestamps must remain strictly increasing, and sampling must resume when audio time resumes.
- First attempt failed because it required exactly zero samples after the suspend promise resolved; Chromium emitted one final sample at a later audio timestamp. The corrected assertion permits that single settling sample but rejects ongoing growth and duplicate timestamps. No production change was needed for this assertion.
- Commit `c7742249f3814a22781ee708eaa3bd3ad60d1091`; CI [53095758467](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095758467) passed all jobs.
- Observed browser result: 11 samples at suspend completion, 12 after the 2.3-second settling window; strict timestamp monotonicity passed and recorder sampling resumed after context resume.
- Device validation checklist remains unexecuted; Audio Stage 1 remains open for physical screen-off/call/audio-focus, long soak, cross-browser/device and representative listening evidence.


## Audio lifecycle ownership checkpoint — 1 January 2027

- A real Chromium lifecycle failure was reproduced at `6a08b8b83bf50eafce8105bae081c4885c8513d8`: engine disposal left 5 of 9 started oscillator/ConstantSourceNodes active. This was a genuine production lifecycle defect, not a stale test baseline.
- Sub-boom source/gain ownership and disposal cleanup were added at `5e1d33d418c33bb322b6e3601b34b1e7d3b4aa5e`. CI [53096203812](https://github.com/fakeguru69/DJ-Mix/actions/runs/53096203812) passed all steps and confirmed 81/81 BufferSourceNodes, 9/9 oscillator/ConstantSourceNodes and 166/166 graph nodes disconnected; AudioContext closed.
- Broader transient FX ownership then added at `a023c8e05f29a08b1ec9ea4e1f9fc0c3957ecd21` and `3b51bd1b1a97a97a389ffb3ed6d586f154a024b1`. The browser test now leaves scheduled Slip Roll one-shots pending when disposing, commit `14442b850928ea740033e8324958d5d31f9831f4`.
- Latest CI is pending for the broader transient ownership/test commits. The passing 53096203812 result must not be represented as validation of the newer code.
- Current production branch head at this checkpoint: `14442b850928ea740033e8324958d5d31f9831f4`.
- Next: verify latest CI; then expand FX interruption/abort and transport soak. Physical-device checks and representative listening remain unexecuted. Audio Stage 1 remains active, detection/DJ techniques queued, and no merge to `main` without explicit approval.


## Transient FX refactor follow-up — 1 January 2027

- Shared `trackTransient()` now owns short-lived synth/FX sources and their companion nodes until natural end or engine disposal. The pending Slip Roll test exercises disposal while future one-shots remain scheduled.
- The first source-level guard run failed because it expected inline `onended` callbacks; the guard was updated to check the shared helper. A follow-up correctly identified that scrub has a separate lifecycle and drop-tease still needed to be moved to the helper. Both have been addressed.
- Latest production head: `055acc49bf151a99df5404722b8bfe2af41197bd`. CI for the exact head is not yet confirmed. The prior passing sub-boom-only CI does not validate the broader refactor.
- Continue from this exact head; wait for full CI and review Chromium disposal counts. Audio stage remains open; no merge to main.


## Latest validation handoff — 1 January 2027

- Production source/test commit under validation: `055acc49bf151a99df5404722b8bfe2af41197bd`.
- The first two CI attempts after the transient ownership refactor failed only in source guards that still expected inline callbacks or incorrectly grouped scrub with generic transients. Those guards have been updated; the drop-tease production source was also corrected to use `trackTransient()`.
- The CI run for `055acc49bf151a99df5404722b8bfe2af41197bd` was cancelled by subsequent documentation pushes before completing the unit/browser stages. Therefore there is no full green result for the broader refactor yet.
- Do not count the earlier sub-boom-only pass as proof of this later change. Run the complete workflow against the latest documented head and inspect the real Chromium disposal report.
- Shared harness has separately added frozen PCM fixture SHA-256 verification and a synthetic genuine-FAIL exit-code test; its current CI is in progress.


## Current execution checkpoint — 1 January 2027, 13:55 Singapore time

### Audio engine

- Current production branch head: `29732da4468a07721aa5ae0b574b52ea98f472e9`.
- Full CI [53096736341](https://github.com/fakeguru69/DJ-Mix/actions/runs/53096736341) completed **successfully** on that exact head: typecheck, unit tests, production build, Chromium crossover render and real-engine lifecycle all passed.
- This exact passing head includes the broader transient FX ownership helper, pending Slip Roll disposal coverage and the drop-tease transient ownership correction. This closes the previous uncertainty about whether the broad transient refactor passed CI.
- Chromium evidence: 97/97 started BufferSourceNodes disconnected; 9/9 oscillator/ConstantSourceNodes disconnected; 198/198 created graph nodes disconnected; AudioContext closed. It also passed 25 repeated seek cycles with bounded active playback sources, Chopper pause cleanup, deferred wake-lock release after pause, timer-registry cleanup and disposal with 17 pending Slip Roll transient sources plus active transition/scrub sources.
- Run 53096732061 also passed for the exact head. This is a strong CI lifecycle gate, not a complete Stage 1 sign-off: no physical-device screen-off/call/audio-focus test, 60-minute soak, cross-browser/device matrix or representative listening has been completed.
- Do not claim those device/listening gates passed. Keep Stage 1 open until evidence is obtained or explicitly documented as an external/manual limitation.

### Shared verification harness

- Current branch: `verification/shared-audio-bakeoff-20270101`, head `6e289e4f43284aace1bcf4b5ca8d0a065354891d`.
- Added candidate PCM isolation: canonical frozen fixtures remain harness-owned, and each adapter receives a fresh copy because non-empty typed arrays cannot be portably frozen. Added a regression test that mutates one copy and verifies canonical and second-copy SHA-256 remain unchanged.
- Added runner use of `cloneFixture()`, adapter contract and README clarification, and updated this plan.
- Latest CI [53096846409](https://github.com/fakeguru69/DJ-Mix/actions/runs/53096846409) is in progress for the current verification head. Earlier runs for intermediate commits were cancelled by subsequent pushes; do not count them as passes.
- The harness remains incomplete: initial four-fixture registry only; no full browser audio capture/scenario matrix, no actual ChatGPT/Claude/live adapters, no scorecard generator, no calibrated BS.1770 true-peak/loudness, no 60-minute/device automation.

### Next execution order

1. Wait for and inspect CI 53096846409 on the current shared-harness head. Fix genuine failures, then avoid pushing intermediate commits during a running workflow.
2. Continue audio Stage 1 with explicit interruption/abort and repeated FX/transport soak coverage; keep physical device and listening gates separate.
3. Freeze the Claude candidate and its original suite at exact SHAs when available. Build only thin adapters; do not ask Claude for a duplicate full engine.
4. Run neutral cross-candidate tests only after adapter support is real; unsupported/inconclusive outcomes must remain separate from failures.
5. Detection and DJ technique work remain blocked on the audio Stage 1 gate. No merge to `main` without explicit user approval.


## Pause-during-transition regression checkpoint — 1 January 2027

- Added a real Chromium public-API scenario for pausing while a transition is scheduled. It asserts pause clears the transitioning state, stops playback, emits no track-advanced callback and produces no delayed handoff after the original transition schedule.
- First attempt (CI [53097009423](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097009423), head `db812f9d4a0a7829180c88326b990e99e80715ea`) failed because the preceding seek-abort fixture left the incoming track active, and the new case attempted to transition to that same track. The engine correctly ignored a same-track transition; this was a fixture sequencing error, not a production pause defect.
- Corrected the fixture by explicitly restoring the original source track before starting the pause-abort transition: commit `35c421bb63bbf0718db69f2d1f9e318e6fb993bd`.
- CI [53097116215](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097116215) passed on that exact head: typecheck, unit tests, production build, Chromium crossover render and real-engine lifecycle.
- New lifecycle evidence: pause aborts the transition with no delayed handoff; disposal disconnected 99/99 started BufferSourceNodes, 9/9 oscillator/ConstantSourceNodes and 200/200 created Web Audio graph nodes; AudioContext closed.
- Current production branch head: `35c421bb63bbf0718db69f2d1f9e318e6fb993bd`.
- Stage 1 remains open for device-level screen-off/call/audio-focus, extended soak, cross-browser/device and representative listening. Detection and DJ technique stages remain blocked until the audio gate is complete. No merge to `main` without explicit approval.


## Claude candidate freeze for the 6pm review — 1 January 2027

- Claude workstream branch: `console-tools`, current head `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b`.
- The last commit that changed Claude's production audio engine is `69cfb1d6529a89c34924a0a179d4378aada26171`. Comparing that commit to the current `console-tools` head shows only workflow/documentation changes; `src/audio/djAudioEngine.ts` is unchanged. Treat `69cfb1d...` as the frozen Claude engine code SHA, and `7c6cbd4...` as the branch/test-harness/documentation head.
- Claude's independent real-browser checks passed at current branch head: CI [53092885238](https://github.com/fakeguru69/DJ-Mix/actions/runs/53092885238), including the controls and awkward-moments tools plus lifecycle suite. Preserve that test suite unchanged for the first cross-run.
- This does not mean Claude's suite is neutral: it was authored alongside Claude's engine and may favour its interfaces or assumptions. Use the shared adapter contract and fixture bytes for candidate-neutral comparisons, then retain Claude's native suite as an additional independent stress suite.
- Live app baseline remains `main` at `3b2a3175ed2c73969bb083c9700ed04278aa222b`.
- ChatGPT audio production code last changed at `055acc49bf151a99df5404722b8bfe2af41197bd`; comparison to `35c421bb63bbf0718db69f2d1f9e318e6fb993bd` shows only documentation and the browser lifecycle test changed after that production SHA. The candidate branch is `repair/audio-engine-stage-1`, latest code/test head `35c421bb63bbf0718db69f2d1f9e318e6fb993bd`, and latest documentation head at this record is `5731d671fff412cfc998c633d360e0b6557ce388`. CI [53097116215](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097116215) passed on the exact code/test head, including the new pause-during-transition abort case.
- Do not change Claude's branch or test assertions before the initial cross-run. At 6pm, request a bounded adversarial review of the frozen ChatGPT code and ask Claude to report findings with exact file/line, reproduction and severity. Keep candidate implementations separate until the shared matrix is ready.


## Shared harness pinning checkpoint — 1 January 2027

- Shared verification branch head: `verification/shared-audio-bakeoff-20270101` at `43aeafdbc62b8fa32bea2f48a1d5cb4fbe746ff2`.
- Runner schema 1.1 now requires and reports both a full 40-character candidate engine SHA and a full 40-character harness SHA. Missing/invalid harness pins and malformed candidate SHAs are rejected before engine creation.
- CI [53097397598](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097397598) passed on exact code/test head `9c11e74d07f9ab0f8949ac0b1b7bab9120e75a46`. The first pinning attempt failed because the CLI SHA was not parsed into a variable; that was corrected and the successful run validates the corrected implementation.
- The subsequent commit `43aeafdbc62b8fa32bea2f48a1d5cb4fbe746ff2` updates the README, adapter contract and shared bake-off record with the mandatory pin format and candidate baseline references. Its docs-only CI run is in progress; no new result claimed yet.
- Candidate pins for the first controlled review are recorded above: Claude engine `69cfb1d6529a89c34924a0a179d4378aada26171` (tests/workflow branch head `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b)); ChatGPT engine `055acc49bf151a99df5404722b8bfe2af41197bd` (passing lifecycle test head `35c421bb63bbf0718db69f2d1f9e318e6fb993bd)); live app `main` at `3b2a3175ed2c73969bb083c9700ed04278aa222b`.
- Do not merge candidate branches or alter Claude's original test suite before the first cross-run. The neutral harness is still incomplete; candidate adapters, complete browser/audio capture scenarios and scorecards remain before a fair bake-off.


## Frozen benchmark refs created — 1 January 2027

To protect both candidates from subsequent work, created immutable-by-convention benchmark branches (do not push new work to these refs):
- `benchmark/claude-frozen-20270101` → `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b` (Claude engine plus its unchanged native suite/workflow/docs).
- `benchmark/chatgpt-frozen-20270101` → `35c421bb63bbf0718db69f2d1f9e318e6fb993bd` (ChatGPT engine candidate plus passing browser lifecycle tests).
- Production engine source SHAs remain Claude `69cfb1d6529a89c34924a0a179d4378aada26171` and ChatGPT `055acc49bf151a99df5404722b8bfe2af41197bd`; later commits on each frozen ref are tests/workflows/docs only, as confirmed by compare results.
- These refs are preserved for controlled testing only. No merge, cherry-pick or main update has been performed.

- `benchmark/live-frozen-20270101` → `3b2a3175ed2c73969bb083c9700ed04278aa222b` preserves the current live/main engine baseline for comparison.


## Latest harness and candidate freeze status — 1 January 2027

- Shared harness branch head `43aeafdbc62b8fa32bea2f48a1d5cb4fbe746ff2` passed full CI [53097556807](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097556807). This validates the schema 1.1 runner pinning changes and fixture-isolation work.
- The shared harness docs were then updated at `be608b0ac47c9d36f1eb8a3c5a5059ccff9b2dbe` to record the successful run. No implementation change after the passing harness head is claimed.
- Frozen refs now exist:
  - Claude: `benchmark/claude-frozen-20270101` → `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b`.
  - ChatGPT: `benchmark/chatgpt-frozen-20270101` → `35c421bb63bbf0718db69f2d1f9e318e6fb993bd`.
  - Live/main: `benchmark/live-frozen-20270101` → `3b2a3175ed2c73969bb083c9700ed04278aa222b`.
- The frozen refs are preserved for testing; no merges or cherry-picks have occurred. The native Claude suite remains unchanged and is kept separate from the candidate-neutral harness.
- Immediate next engineering work: expand the shared harness beyond transport smoke into browser-render capture and common FX/transition/lifecycle scenarios, then create thin adapters for each frozen candidate. Only after that can the first fair cross-run happen. The user plans to have Claude resume at 6pm; use the frozen Claude ref and request adversarial findings against the frozen ChatGPT engine SHA, not a competing rewrite.


## Audio Stage 1 CI refresh — 1 January 2027

- Latest production branch head: `0b7ed856fee9423cab0a7a38c64e65d83617bf09` (documentation checkpoint; production source remains `055acc49bf151a99df5404722b8bfe2af41197bd`, and the frozen ChatGPT candidate remains separately pinned).
- CI [53097877642](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097877642) passed on the exact latest branch head: typecheck, unit tests, production build, Chromium crossover render and real-engine lifecycle.
- Crossover evidence: production deck summed response worst deviation 0.000 dB against ±0.35 dB; cascaded LP4+HP4 theoretical/rendered sum deviation 0.000 dB. A dual-deck + delay/reverb-tail render measured 48 kHz sample peak −1.12 dBFS and 4x windowed-sinc true-peak estimate −1.12 dBTP; 192 kHz oversampled peak −1.20 dBFS. The stress-render assertion passed its configured −0.92 dBFS ceiling.
- Lifecycle evidence: 5 repeated play/pause cycles and 25 repeated seeks with bounded playback sources; pause-during-transition abort and no delayed handoff; FX/loop/chopper cleanup; deferred wake-lock completion after pause is released; completed FX timers removed; disposal with 17 pending Slip Roll sources plus transition/scrub sources active. Disposal disconnected 99/99 BufferSourceNodes, 9/9 oscillator/ConstantSourceNodes and 200/200 created graph nodes; AudioContext closed.
- This is a stronger automated CI gate, not a 60-minute soak or physical-device sign-off. Phone screen-off, incoming-call/audio-focus, real device interruption, cross-browser/device and representative listening remain open.
- Detection and DJ-technique work remain blocked until Stage 1's remaining external/manual gates are completed or explicitly accepted with documented limits. No merge to `main` without explicit user approval.


## Candidate adapter feasibility audit — 1 January 2027

### Frozen public API comparison

Inspected the frozen engine sources directly:
- ChatGPT engine: `benchmark/chatgpt-frozen-20270101`, source blob `c57f81602579b2d95f63e94c55ceb81fcc892461`, source commit `055acc49bf151a99df5404722b8bfe2af41197bd`.
- Claude engine: `benchmark/claude-frozen-20270101`, source blob `dc76f8cd36689c6aa8284662759d52b9a510f0f2`, source commit `69cfb1d6529a89c34924a0a179d4378aada26171`.

Both expose the common transport/FX surface needed for a first adapter: `playTrack(track, startSec)`, `pause()`, `seekActiveDeck(sec)`, `toggleLoop(bars)`, `setCrossfader(value)`, `setLiveFilter(value)`, `triggerLiveFxPad(pad)`, `startScrub()`, `scrubMove(velocity)`, `endScrub()`, `executeTransition(track, plan, mixAtSec)`, `getSnapshot()` and `dispose()`. Both use the same `Track`, `EngineCallbacks`, `TransitionPlan` and `EngineSnapshot` type shapes at their frozen refs.

Material API differences to keep visible rather than silently normalise:
- ChatGPT additionally exposes `setLoopRollRate`, `setEchoFeedback` and `setEchoDivision`; Claude does not. Those rows must be UNSUPPORTED for Claude in a common test, not emulated.
- Claude exposes `isUnplayable(trackId)`; ChatGPT does not. Treat this as a candidate-specific capability, not a required common operation.
- ChatGPT accepts an optional `audioContextFactory` in its constructor; Claude constructs its own context from `window.AudioContext`. The neutral adapter must not depend on this ChatGPT-only seam.
- Claude wraps transition execution in failure recovery (`recoverFromFailedMix`); ChatGPT's frozen implementation has a different transition failure path. Exercise and report outcomes rather than assuming equivalence.
- ChatGPT's frozen graph includes a WaveShaper master peak guard; Claude's frozen graph does not have that same stage. Peak and loudness comparisons must be measured at the actual output, not inferred from node inventory.

### Exact fixture injection path

Both engines accept a `Track` and resolve local audio through the shared `audioStorage` module. A browser adapter can therefore:
1. Take the frozen Float32 PCM fixture from the harness.
2. Encode it as IEEE-float WAV without changing sample values.
3. Save the WAV ArrayBuffer under a unique local track ID using the candidate's `saveAudioBlob(trackId, arrayBuffer, mimeType)`.
4. Call the candidate's public `playTrack(track)` with `source: 'local'`.
5. Capture actual engine output from the browser AudioContext and return the measured PCM to the harness.

Use a fresh Playwright browser context per candidate/scenario to isolate IndexedDB. Do not use demo-track synthesis as a substitute for the frozen PCM; the demo generators differ between revisions and would invalidate the controlled comparison.

### Browser capture constraint

The current Node adapter runner's optional `render()` operation is only a contract/synthetic smoke. Neither frozen production engine exposes an offline `render()` API. A fair candidate render must be a separate browser adapter that drives the public engine and captures the actual output (for example, by attaching an AnalyserNode at the final output connection). Do not count the current synthetic render test as candidate-engine evidence.

### Adapter implementation order

1. Add and validate the Float32 WAV transport (same bytes after encode/decode).
2. Build a browser runner that can load a candidate checkout at an exact frozen SHA and the harness at its own pinned SHA.
3. Implement thin browser adapters using only public engine methods plus observation/capture; no DSP or recovery logic in adapters.
4. Start with untouched single-deck transparency and lifecycle. Then add EQ/crossover, FX decay, transitions, pause/seek abort, faults and resource accounting.
5. Cross-run both candidate engines against both neutral scenarios and unchanged native suites. Keep all unsupported/inconclusive rows explicit.
