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


## Required operating model — reusable cross-candidate verification

Develop our production engine and our independent verification engine simultaneously with the competing AI's engine and test suite. Keep each implementation and test workstream on its own branch. This branch is the shared verification workstream; do not merge candidate-specific production code into it or require candidates to import private modules.

At the audio stage gate, freeze candidate and suite SHAs, then run every candidate (including the live baseline where feasible) against both our suite and the competing AI's suite. Preserve original tests and thresholds, report adapter gaps as inconclusive, publish raw audio/metrics and investigate disagreements without silently tuning either suite. Combine the strongest verified parts in a new integration branch and rerun both suites. The user approves adoption; never merge to main without explicit approval.

Make this harness usable by other developers/AI: publish the adapter contract, setup/runtime requirements, deterministic fixture pack and hashes, exact commands, output schema, capability manifest and scorecard format. Adapters may map public engine APIs but cannot change test semantics or thresholds. Avoid dependencies on candidate-private files (for example, loopRollSchedule.js).

Repeat the same simultaneous implementation-plus-test-engine lifecycle for detection, then DJ techniques, each on isolated stage-specific branches. Do not start the next stage's implementation until the preceding stage's bake-off/integration gate is complete.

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

## Collaboration strategy revision — 1 January 2027

### Decision: ChatGPT is the primary implementation owner; Claude is the independent adversarial reviewer and benchmark source

Claude's available bandwidth is limited, and it already has an existing engine and test methodology. Maintaining two fully parallel implementations and two independently evolving test systems is therefore not the best use of that limited capacity. From this point, use Claude primarily for high-value independent review rather than asking it to rebuild every subsystem.

**ChatGPT owns:**
- The primary ongoing implementation on the designated ChatGPT branch.
- Reusable, candidate-neutral test infrastructure and adapters.
- Fixes, integration, regression analysis, documentation and CI.
- Maintaining the evidence ledger and preparing comparisons.

**Claude contributes selectively:**
- Its existing engine as a frozen comparison candidate, not a requirement to keep developing a second full engine.
- Its existing tests/methodology as an independent benchmark suite, preserving their original assertions and thresholds.
- Targeted adversarial audits of high-risk diffs or design decisions.
- Reproduction attempts for suspected defects and focused probes where Claude's independent perspective is especially valuable.
- A short review report that identifies concrete defects, missing cases, questionable assumptions and exact evidence/locations.

**User retains the adoption decision.** No merge to `main` without explicit approval.

### How to spend Claude's limited review budget

Use small, bounded review packets rather than broad requests such as "audit the whole engine":

1. **Critical-diff review:** give Claude the exact base and head SHAs, changed files/diff, relevant contract, and test output. Ask it to identify only actionable correctness, lifecycle, concurrency, audio-quality or regression risks. Require file/line references and a reproduction or test proposal for each finding.
2. **Independent failure review:** when our suite fails or produces a surprising measurement, provide the minimal trace/audio artifact and ask Claude to determine whether this is a real product defect, a test defect, or inconclusive. Do not ask it to rewrite the implementation.
3. **Blind test review:** provide the public adapter contract and test specification before showing candidate identity. Ask Claude to identify missing cases, invalid assumptions, and ways a faulty engine could pass. Keep its original suite unchanged for the first cross-run.
4. **Stage-gate audit:** once per stage, ask Claude to review the frozen evidence pack and challenge the proposed conclusion. This should be a concise sign-off/challenge report, not a fresh implementation.

Prioritize Claude review for high-risk changes: scheduling and clock semantics, source/node lifecycle, async cancellation and stale completions, recorder/wake-lock races, transport transitions, FX state cleanup, and any disputed benchmark result. Routine refactors and already well-covered low-risk changes remain with ChatGPT.

### Evidence protocol

- Preserve Claude's existing engine and test suite at exact immutable commit SHAs. Do not silently update them during the comparison.
- Keep Claude's original suite separate from our neutral suite; do not merge or tune thresholds before the first cross-run.
- Run our candidate against both suites. Run Claude's frozen candidate against our suite and, where the adapter permits, Claude's own suite. Include the live baseline where feasible.
- Mark unsupported adapter capabilities as **INCONCLUSIVE/UNSUPPORTED**, not failures. Never let an adapter skip or redefine a common assertion.
- For every Claude finding, record severity, affected SHA/file/line, evidence, reproduction status, disposition (accepted/rejected/inconclusive), and resulting fix/test commit if accepted.
- A Claude approval is useful independent evidence, not proof. A disagreement is a reason to investigate, not a vote. Validate findings against source, traces, reference signals and repeatable tests.
- Do not use Claude to generate a replacement implementation unless a specific bounded subsystem is demonstrably better handled by its existing code and a focused port is justified by comparative evidence.

### Revised stage workflow

1. ChatGPT implements and validates the current stage while extending the portable neutral harness.
2. Freeze a review packet at a named commit: diff, contracts, test logs, known limitations and relevant artifacts.
3. Claude performs a bounded adversarial audit and/or runs its existing methodology against the candidate.
4. ChatGPT triages every finding, reproduces it where possible, fixes valid defects and adds regression coverage.
5. Freeze the candidate and test-suite SHAs; perform the cross-run matrix with Claude's existing engine/suite where technically supported.
6. Publish separate production-engine and test-engine comparisons, plus Claude's review disposition ledger.
7. Only after the stage gate is passed, proceed to the next stage. The same model applies to detection and DJ techniques, but Claude review is targeted at high-risk decisions rather than duplicated full-time development.

### Immediate audio-stage application

- Continue ChatGPT-owned audio-engine hardening and portable test-harness work.
- Treat Claude's current engine and test methodology as frozen independent references until their exact current SHAs and reproducible setup are confirmed.
- First ask Claude for a focused audit of our current audio-engine diff and the highest-risk lifecycle/concurrency paths, not for another audio engine.
- Then ask Claude to run its existing tests against our candidate using a thin adapter, preserving its original expectations. If that is not practical, record the precise incompatibility and compare the parts that can be exercised.
- Use Claude's time on the unresolved recorder/dispose and wake-lock races, transport/FX interruption behaviour, and disputed test findings—not routine code generation.
- The audio stage remains open. The latest CI run referenced in this plan must be checked against its actual job logs before its failure is diagnosed or closed.


## Handoff checkpoint — 1 January 2027 (latest verified state)

This section supersedes earlier progress statements above where they conflict. It is the pickup point for the next session.

### Branch and commit
- Verification branch: `verification/shared-audio-bakeoff-20270101`.
- Head inspected before this update: `80106e9e4bd00b12492c57e1080181ea36c6e626`.
- This update is being committed to the same verification branch.
- Do not assume the verification branch contains the latest production fixes from `repair/audio-engine-stage-1`; compare exact source/test revisions before interpreting browser failures.

### Shared harness completed so far
- Candidate-neutral PCM metric foundation and deterministic fixture generators exist.
- Dynamic adapter contract and runner exist, with JSON reporting.
- Runner tests exercise output/schema using a temporary adapter.
- `npm run test:shared-audio` includes metric, fixture and runner tests.
- This remains an initial portable harness, not a complete bake-off product: no confirmed production adapters/cross-candidate matrix, no full browser scenario registry, no committed frozen fixture corpus with published hashes, no calibrated standards-compliant true-peak/loudness pipeline, and no scorecard generator.

### CI evidence and interpretation
- Shared-branch CI run [53093916532](https://github.com/fakeguru69/DJ-Mix/actions/runs/53093916532) completed with TypeScript, unit tests, production build, Chromium setup and production crossover render passing.
- The real-engine Chromium lifecycle job failed at the Chopper-pause assertion, reporting 2 active auxiliary sources.
- Do **not** treat this as proof that the current audio implementation still has the defect. The shared verification branch's checked-out production/test revision may predate the later correction on `repair/audio-engine-stage-1`.
- On the audio branch, the investigation established that the test had counted two persistent deck low-cut ConstantSourceNodes as leaks. The corrected test snapshots the pre-existing auxiliary-source baseline, verifies exactly two Chopper sources are added, and verifies pause disconnects those two while preserving persistent deck controls.
- Correction commit on the audio branch: `7d3470e2836fd89a38fa71a4e3c2a4fde57bb5a3`.
- Audio-branch CI runs [53093694552](https://github.com/fakeguru69/DJ-Mix/actions/runs/53093694552) and [53093700684](https://github.com/fakeguru69/DJ-Mix/actions/runs/53093700684) passed; the latter included typecheck, unit tests, production build, crossover render and real-engine Chromium lifecycle checks.
- Therefore classify the shared-branch Chopper failure as **stale-revision / test-baseline mismatch pending exact cross-branch confirmation**, not as a newly reproduced production defect and not as a passing shared-harness test.

### Audio-stage evidence still valid, with scope limits
The successful audio-branch lifecycle run reported:
- 5 repeated play/pause/resume cycles.
- 28/28 started BufferSourceNodes disconnected once.
- 2/2 started auxiliary sources disconnected once.
- 84/84 created Web Audio graph nodes disconnected on disposal.
- AudioContext closed.
- Suspend/resume handoff, seek abort, replacement cancellation, natural-end auto-restart and stale-source protection passed.

These results cover the exercised scenarios only. They do not close recorder/dispose races, deferred wake-lock resolution races, long-duration transport/seek/FX stress, device interruptions, cross-browser/device behaviour or representative listening.

### Revised work allocation
- ChatGPT remains primary audio implementation and neutral-harness owner.
- Claude is an independent adversarial reviewer and frozen benchmark source, not a second full-time parallel implementation owner.
- Preserve Claude's engine and original suite at exact SHAs; do not modify its tests or thresholds before the first cross-run.
- Use bounded Claude review packets on high-risk changes and disputed failures. Do not claim Claude has reviewed or run anything unless its report/results are actually available.
- Keep the three stages sequential: audio gate first, then detection, then DJ techniques.

### Next actions (in order)
1. Refresh exact heads of `repair/audio-engine-stage-1` and this verification branch; compare the Chopper test and production source revisions to document precisely why run 53093916532 is stale.
2. Update the verification branch's CI/test setup so the real-engine lifecycle test runs against the intended pinned production candidate, without changing the assertion to hide a defect.
3. Add/verify recorder start-stop-dispose and deferred wake-lock race tests on the production audio branch; add regression coverage for each confirmed issue.
4. Extend repeated transport/seek/FX stress and interruption tests; keep physical-device and listening checks explicitly separate from CI.
5. Finish the portable adapter and shared fixture/hash contract; then obtain exact Claude candidate/suite SHAs and test setup.
6. Run the cross-matrix only after adapters are genuinely runnable; mark unsupported combinations inconclusive.
7. Publish dimension-level engine and test-suite scorecards, triage Claude findings, and make the audio stage-gate recommendation.
8. Do not start detection until audio passes its gate. Do not merge to `main` without the user's explicit approval.

### Session discipline
After each meaningful work unit, update this document with the exact branch/head, files/commits changed, commands/CI run IDs, observed outcomes, unresolved risks and the single next action. Never describe queued, started or partially run tests as passed.


## Shared harness status update — CI verified (1 January 2027)

- Branch `verification/shared-audio-bakeoff-20270101` at tested code head `57b4e24d9083e48a957726caecc00fac03786c30`.
- Portable runner now distinguishes PASS, FAIL, UNSUPPORTED and INCONCLUSIVE. Adapter contract documents exact error-code signalling; runner tests cover both non-failure statuses. A first test attempt failed because fake adapters did not update pause state; the fixture was corrected, then rerun.
- Synchronized the branch's real-engine lifecycle assertions with the corrected Chopper baseline measurement and added deferred wake-lock resolution-after-pause coverage. Production engine source was not modified in this sync.
- CI [53095281372](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095281372) passed typecheck, all unit tests, build, Chromium crossover render and real-engine lifecycle.
- Remaining harness work: neutral adapters for each candidate, immutable fixture pack/hashes, portable common browser scenarios, raw render capture, calibrated metrics, seeded fault injection, repeatability runs and separate test-engine scorecard.
- Do not treat this as a completed cross-candidate bake-off; no Claude candidate/suite SHA has been frozen or cross-run yet.


## Shared harness status refresh — 1 January 2027

- Verification branch head: `71ddba3450b693fc94d57807e337f3f736cf1a43`.
- CI [53095426735](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095426735) passed on the exact head.
- The runner now tests and reports PASS/FAIL/UNSUPPORTED/INCONCLUSIVE distinctly. This is tested with synthetic adapters only; it is not an engine comparison.
- Outstanding harness work: frozen fixture corpus with hashes, browser capture/report layer, actual candidate adapters, cross-run matrix, fault injection, calibrated metrics and independent test-suite scorecards.
- Audio production branch remains separate; its latest disposal and broader transient-source changes are being validated there. No code from the verification branch is merged into production.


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


## Shared Echo Freeze FX capture — 1 January 2027

- Added a fourth common scenario for every frozen tone/repetition: trigger public `triggerLiveFxPad('echo_freeze')` after resetting the filter and capture the early wet/feedback output after 500 ms.
- Both frozen candidates expose this exact FX pad method and token. The shared comparator already keys on scenario × frequency × repetition and now checks this scenario as part of the complete matrix.
- This is an initial FX-path smoke only. It does not yet measure decay envelope, feedback stability, tail termination, clicks, overlapping FX or transition/FX interruption.
- Validation is pending at the latest harness head. The next meaningful step is to inspect measured filter/FX outputs, then add tail-envelope and cleanup tests rather than overinterpreting the fundamental-amplitude snapshot.


Each fixture now uses a fresh engine/AudioContext after its Echo Freeze capture. This is deliberate isolation: the delay feedback tail can outlive the send envelope, so reusing the same context for the next fixture could contaminate its flat/filter measurement. The runner disposes the engine, waits briefly for context teardown, and constructs a clean engine before continuing. Browser completion timeout is 120 seconds to accommodate the longer matrix.


Fixture isolation now also asserts that each previous engine's AudioContext reaches `closed` within two seconds after `dispose()` before the next engine is created. A failure is a real lifecycle FAIL, not silently tolerated; this both prevents FX-tail contamination and exercises context teardown repeatedly.


## Capture-window correction — versioned 8-second fixtures

The first filter/FX capture pass used 2-second source fixtures and 500 ms state waits. Because the analyser reads 32,768 frames (about 0.743 s at the 44.1 kHz output rate), those later windows included samples from the previous state and could extend beyond the end of the source track. The candidate workflow itself passed, but **its filter and Echo Freeze measurements are invalid and must not be used for comparison**. The flat-only result remains a separate earlier smoke measurement.

Corrected corpus v2 adds five 8-second stereo tones with new immutable SHA-256 hashes. The runner now waits 900 ms after each filter/FX state change, so the complete analyser window is after the new state has settled and the source track remains playing. A fixture test regenerates and verifies all five v2 hashes. The new candidate capture and general CI runs are pending; no corrected filter/FX result is claimed yet.


## Continuation checkpoint — 1 January 2027, 17:33 Singapore time

- Rechecked shared harness CI run [53097816018](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097816018) at harness commit `a7faf33983ae29d7bb0280feb3816731167ba5ba`. TypeScript, unit tests, production build, Chromium install, crossover render and real-engine lifecycle all passed. The shared harness unit output at this exact SHA was 19/19 passing, 0 failing.
- The 19 tests cover PCM metrics, deterministic fixture generation/hash verification, candidate PCM-copy isolation, PASS/FAIL/UNSUPPORTED/INCONCLUSIVE runner outcomes, strict candidate/harness SHA pins, and malformed render rejection. This validates the harness primitives at that SHA, not a candidate bake-off.
- Important chronology: later harness work added the candidate browser capture/comparator, filter and Echo Freeze scenarios, per-capture AudioContext teardown checks, and corrected 8-second fixture corpus v2. The earlier 2-second filter/FX capture windows were explicitly invalid because the analyser window overlapped prior states / exceeded fixture playback. Do not reuse those filter or Echo Freeze numbers. The v2 fixture/capture workflow is pending verification; no current filter/FX comparison is accepted yet.
- The earlier flat-only single-deck tone comparison remains only an exploratory smoke: its near-identical values do not select a winner or certify real-song quality. Frozen native suites have only been statically audited; they have not yet been cross-run against each other's candidate.
- Current shared harness deliverable is still incomplete for sign-off: the portable adapter and runner do not yet provide the complete common transition/FX-tail/fault-injection matrix, calibrated loudness/true-peak and phase/group-delay measurements, phone resource profiling, 60-minute soak, blind listening, or independent test-suite scorecards.
- Frozen refs remain unchanged: Claude engine source `69cfb1d6529a89c34924a0a179d4378aada26171`; ChatGPT engine source `055acc49bf151a99df5404722b8bfe2af41197bd`; live/main baseline `3b2a3175ed2c73969bb083c9700ed04278aa222b`. Do not assume these SHAs represent newer moving branches.
- Next action: run and inspect the corrected v2 candidate-capture workflow at its exact harness SHA; only after its capture matrix is valid, repeat at least three times per candidate and extend transition/FX-tail/fault cases. Then complete the untouched native-suite 2×2 cross-run matrix. Keep the audio gate active; no detection/technique implementation and no merge to `main`.


## Additional common audio test — gain trim must survive crossfader movement

A static audit of the current production deck graph found that the single deck `nodes.gain` GainNode is written by both transition gain matching and `setCrossfader()`. The latter writes equal-power fader coefficients directly, replacing the per-track matched level held in `levels`. This is a candidate P0 defect to reproduce, not yet an accepted audible-failure measurement.

Required candidate-neutral scenario:
1. Load deterministic stereo fixtures with deliberately unequal per-track gain trims.
2. Measure the output with crossfader at each endpoint and centre before/after a completed transition.
3. Move the crossfader in both directions; verify the per-track trim remains independent from the fader envelope.
4. Check equal-power law, continuity/clicks, peak/loudness, FX tails and final handoff.
5. Record exact candidate and harness SHAs and raw PCM for each point.

Expected architecture is separate gain stages for track trim and transition/crossfader envelope; the common assertion is on rendered output, not internal node names. Add this to the shared suite before declaring gain matching complete.

Measurement terminology: current production level estimator is 75th-percentile half-second channel-averaged RMS, not BS.1770 LUFS. Report it as relative RMS level only. Calibrated loudness and true-peak results require a distinct validated measurement implementation.


## Comparator fixture correction — 1 January 2027

- General CI at commit `346d9db84f04f69d4c6538eba5a8797406d88eb3` failed one unit test (33/34 passed). The missing-matrix test attempted to remove a 250 Hz row although its fixture only contained 80, 1000 and 4000 Hz. The comparator correctly found no missing row; the test itself was wrong.
- Corrected the fixture to remove the actual 4000 Hz low-pass row in commit `cb7168774ed9f7822d726c4587cfe2162de30cc9`. General CI `53120710480` and the two-candidate browser capture workflow `53120710555` are pending. This failure is not an engine-candidate result.
- Keep the complete matrix guard intact. Do not accept v2 captures until corrected CI and both candidate capture jobs complete, artifacts are available, and the comparator succeeds.


## First successful frozen candidate comparison — 1 January 2027

Run [53120710555](https://github.com/fakeguru69/DJ-Mix/actions/runs/53120710555) completed successfully: both candidate browser captures and the comparator passed. General CI [53120710480](https://github.com/fakeguru69/DJ-Mix/actions/runs/53120710480) also passed after the comparator missing-row fixture correction. The corrected test removed the real 4000 Hz row rather than a nonexistent 250 Hz row.

Pins:
- ChatGPT: `055acc49bf151a99df5404722b8bfe2af41197bd`
- Claude: `69cfb1d6529a89c34924a0a179d4378aada26171`
- Shared harness: `cb7168774ed9f7822d726c4587cfe2162de30cc9`

Test: 48 kHz deterministic 8-second tone fixtures; 80, 250, 1000, 4000 and 10000 Hz; flat, lowpass, highpass and echo_freeze; three repetitions; 60 rows. Artifacts:
- [Measurement-only comparison JSON](https://github.com/fakeguru69/DJ-Mix/actions/runs/53120710555/artifacts/18393657493)
- [ChatGPT raw PCM/report](https://github.com/fakeguru69/DJ-Mix/actions/runs/53120710555/artifacts/18393891711)
- [Claude raw PCM/report](https://github.com/fakeguru69/DJ-Mix/actions/runs/53120710555/artifacts/18393703280)

Cross-candidate results (maximum absolute delta across tested rows):
| Scenario | Absolute gain delta | Relative response-curve delta |
|---|---:|---:|
| Flat | 0.000009 dB | 0.000007 dB |
| Low-pass | 0.000129 dB | 0.000078 dB |
| High-pass | 0.000322 dB | 0.000277 dB |
| Echo Freeze | 2.513 dB | 2.701 dB |

The flat and static filter probes are effectively equivalent within this headless Chromium capture. Echo Freeze has a repeatable, material difference: mean relative response-curve delta ChatGPT minus Claude is about +0.36 dB at 80 Hz, +1.45 dB at 250 Hz, 0 dB at 1 kHz (the per-scenario reference), -1.81 dB at 4 kHz and -2.68 dB at 10 kHz. Do not call either better: the comparator has no quality threshold and this probe cannot establish musical preference or correct FX behaviour.

Metric caveat: `firstResponseSpanDbByScenario` and `secondResponseSpanDbByScenario` measure each candidate's own response span, not candidate-to-candidate error. Large highpass/lowpass spans are expected stopband attenuation. Cross-candidate metrics are row-level `responseCurveDifferenceDb` and `absoluteGainDifferenceDb`.

Next matrix: Echo Freeze time-domain decay/freeze stability and broadband response; then transitions, loops, fader/trim coupling, FX tails and full programme material. Add calibrated loudness/true-peak, stereo/phase, phone-resource, long-soak and listening gates. No winner selection and no production merge.


## Echo Freeze differential — static source comparison

Following the first common capture, the frozen source implementations were inspected at the exact candidate SHAs. Both pads set feedback to 0.72, send to 0.95, ramp the send down over four beats, and use the same default dotted-eighth delay timing (ChatGPT resolves the default `1/8D`; Claude uses `beat * 0.75`). However, their shared delay-bus tone-shaping differs:
- ChatGPT candidate: delay filter is a band-pass at 1,100 Hz, Q 0.4.
- Claude candidate: delay filter is a high-pass at 250 Hz, Q = `FLAT_Q`.

This is a strong, testable explanation for the repeatable Echo Freeze spectral divergence, especially the much lower Claude attenuation at 4–10 kHz. It is not proof of which response is musically correct. Do not "fix" either candidate just to make the graphs match. First establish intended Echo Freeze behaviour using a documented reference response, broadband/impulse captures, tail decay and blind listening. Keep the candidates frozen for this comparison.

Also note the ChatGPT candidate guards unsupported delay divisions with `resolveEchoDelaySeconds()`; Claude hardcodes the dotted-eighth value. The common benchmark currently exercises only the default setting and therefore does not cover division selection or invalid-range handling.


## Echo Freeze semantic and time-domain coverage gap — 1 January 2027

Static source review at both pinned candidate commits shows both implementations currently set delay feedback to 0.72 and ramp the delay send from 0.95 to 0.001 over four beats. This is a finite decaying echo throw. It does not latch an audio loop or sustain feedback near unity, so it is not a true indefinite delay freeze. Whether this is a bug depends on the intended control semantics; compare with a documented DJ reference and either rename to Echo Throw or implement a separate safe freeze/hold mode. Do not alter the frozen candidates.

Current browser matrix samples only one 32,768-frame analyser window 900 ms after triggering the pad. It cannot prove decay envelope, feedback stability, sustained hold, release/unfreeze, repeat count or tail termination. Extend the candidate-neutral capture with impulse and seeded-noise inputs, multiple post-trigger windows, RMS envelope and spectral/peak/discontinuity metrics. Include deck pause/stop, repeated trigger, release, and long-tail checks. Compare both candidates without assuming matching is the quality objective.

The existing filter differential (ChatGPT 1.1 kHz band-pass Q 0.4 vs Claude 250 Hz high-pass) plausibly explains the measured spectral delta, but the single-window tone test is insufficient to choose either design.


## Time-domain FX measurement primitive — 1 January 2027

Added candidate-neutral `measureRmsEnvelope()` to the shared PCM metrics. It reports consecutive non-overlapping windows with exact frame/time boundaries, RMS and dBFS, peak and per-channel RMS; a final partial window is retained. This allows a later browser capture to quantify a delay/reverb tail's changing energy rather than relying on one snapshot. Unit tests cover a stepped decay, silence, partial windows, stereo channel values and invalid ranges/non-finite samples.

**Scope boundary:** this is a pure measurement primitive, not yet connected to the browser candidate capture. It does not itself create a tail, determine feedback stability, prove a freeze/hold state, or establish a quality threshold. Browser capture still needs to collect sufficiently long, time-aligned PCM windows from a dedicated long fixture and then publish the envelope. The metric is RMS energy, not LUFS.


### CI correction log — 1 January 2027

The first CI run for the new RMS-envelope tests failed in two test-fixture assertions, not in the metric implementation: the stepped-decay test had filled only one 2,000-frame window at each level while asserting two windows at the first level, and the stereo partial-window fixture used an invalid 10 Hz sample rate plus an incorrect right/left expectation. Both test fixtures were corrected (commits `8c60874` and `3655adb`). The corrected test suite and browser candidate capture are now running at `3655adb17631dadf4b6ef457b4a371fa6707a645`; no pass is claimed yet.


The first corrected CI attempt passed the stepped-decay test but exposed one remaining off-by-one expectation in the final partial stereo window: three stereo frames are encoded by six samples, so a two-frame window leaves one frame (not two) in the final window. The assertion was corrected at `cc3a3a8d46995b56bb0ce7bec462ff8b0fd287f5`. Fresh general CI and frozen-candidate browser capture runs are queued at this exact head; their results remain pending.


## Crossfader / transition-gain shared-parameter audit — 1 January 2027

A source-level coupling is confirmed in `src/audio/djAudioEngine.ts` (repair branch source blob `c57f816`): the same `deck.nodes.gain.gain` AudioParam is used as (1) the per-deck transition/level envelope and (2) the crossfader coefficient. `levelOf()` returns the matched level map or `track.gainTrim`; transition matching computes and stores `inLevel` and schedules it on that AudioParam. Outside transitions, `setCrossfader()` writes the equal-power cosine/sine coefficient directly to the same parameter, without multiplying by the stored per-track trim. During transitions, `setCrossfader()` returns early. This proves parameter ownership is conflated and the crossfader can overwrite the trim/level value in idle playback; the exact audible severity and edge cases still require rendered-PCM reproduction.

Do not patch this by multiplying values ad hoc at one call site. The intended signal model should be explicit: independent per-deck trim/transition envelope and crossfader gain stages, with documented order and gain law. Before refactor, add rendered-PCM regressions for non-unity trims on both decks; A/B endpoints and centre; both movement directions; crossfader movement after matched transition; deck handoff and next-track load; gain continuity/clicks; output peak and level. Include overlapping scheduled automation and reset/dispose. The current lifecycle CI does not prove these behaviours.


### Follow-up static trace: crossfader writes shared deck gain node — 1 January 2027

`setCrossfader()` sets the same deck `nodes.gain.gain` AudioParam used by transition automation, but applies only equal-power coefficients (`cos(angle)`, `sin(angle)`) and does not compose them with `levelOf(track)`. Manual crossfader is ignored during an active transition. This is a confirmed shared-control-point design issue and potential trim bypass/discontinuity, not yet a proven audible defect. Reproduce with unequal track gain trims and capture actual PCM before changing production routing. A candidate architecture uses separate programme/trim and crossfader gain stages; regression must cover trim × fader coefficient, endpoints/centre, transition handoff, continuity and peak.


### Latest verification checkpoint — 1 January 2027

- The corrected shared RMS-envelope tests have advanced past the previous fixture failure in both production push and PR CI; both jobs have proceeded through typecheck, unit tests, production build, Chromium crossover render and into the real-engine lifecycle step. Full CI runs [53121946431](https://github.com/fakeguru69/DJ-Mix/actions/runs/53121946431) and [53121950460](https://github.com/fakeguru69/DJ-Mix/actions/runs/53121950460) remain in progress at the time of this update; do not mark the whole CI green yet.
- Frozen candidate capture run [53121803171](https://github.com/fakeguru69/DJ-Mix/actions/runs/53121803171) completed successfully for both ChatGPT and Claude captures and the measurement-only comparator. Its pinned harness SHA predates the final partial-window fixture correction, so it validates the existing browser capture/comparator path but does not prove the new RMS-envelope unit suite is green. No new product winner or Echo Freeze quality conclusion is inferred.
- The immediately preceding shared harness CI run failed only in the test's final partial-window duration assertion (three stereo frames with a two-frame window leave one frame). The assertion was corrected; the new full CI runs are the verification gate.
- Crossfader source trace is now documented: the manual equal-power fader writes the shared deck gain AudioParam without composing with the track's stored trim level. This is an architectural coupling; audible impact remains unproven until unequal-trim rendered-PCM regression is run.


## Multi-window isolated Echo Freeze tail capture — 1 January 2027

The browser capture now keeps the 900 ms mixed dry+wet echo response for the existing frequency-response matrix, then pauses the dry deck after the delay has been seeded. It samples the remaining delay feedback output in four time-aligned windows (~1.6, 2.3, 3.0, 3.7 seconds from activation). Each window is stored as raw interleaved Float32 PCM and summarized using the RMS-envelope metric. The comparator validates identical timepoints and reports tail RMS dBFS per candidate and maximum absolute inter-candidate tail RMS delta; zero values are retained as silence, not dropped.

The capture workflow adds a dedicated candidate-neutral unit-test job that must pass before candidate browser captures begin. This is a synthetic tone-based tail isolation step, not a full DJ freeze acceptance test. Follow with impulse/seeded broadband, longer decay and hold/release behaviour, stop/pause interactions, true-peak/stereo checks and blind listening against a documented reference.


### CI checkpoint — 1 January 2027

The candidate-neutral harness unit-test job passed on the new capture workflow (run [53122377648](https://github.com/fakeguru69/DJ-Mix/actions/runs/53122377648)); it includes the RMS-envelope and time-aligned echo-tail comparator tests. The two pinned-candidate browser capture jobs are still running, so the new pause-and-tail capture is not yet verified end-to-end. Production branch CI [53122386925](https://github.com/fakeguru69/DJ-Mix/actions/runs/53122386925) and the parallel bake-off branch CI [53122382679](https://github.com/fakeguru69/DJ-Mix/actions/runs/53122382679) are also in progress. Do not treat a passing unit-test job as proof that browser capture or product audio is correct.


## Completed isolated Echo Freeze tail comparison — 1 January 2027

Workflow [53122377648](https://github.com/fakeguru69/DJ-Mix/actions/runs/53122377648) completed successfully: shared harness unit tests, ChatGPT frozen browser capture, Claude frozen browser capture, and the candidate comparator all passed. Raw PCM and JSON reports are retained as workflow artifacts (ChatGPT capture artifact 18394727447; Claude 18394577320; comparison 18395202049). Frozen candidate source SHAs remain ChatGPT `055acc49bf151a99df5404722b8bfe2af41197bd` and Claude `69cfb1d6529a89c34924a0a179d4378aada26171`.

The post-pause tail captures show a large spectral/decay divergence, not a small implementation noise:
- At 1.6 s, median inter-candidate tail RMS differences (ChatGPT minus Claude) were about +0.5 dB at 80 Hz, +0.6 dB at 250 Hz, +1.0 dB at 1 kHz, +1.2 dB at 4 kHz, and -3.6 dB at 10 kHz.
- At 2.3 s the corresponding medians were -2.2, -14.9, +0.7, -16.5 and -44.1 dB.
- At 3.0 s: -2.6, -16.2, +0.7, -25.4 and -43.3 dB.
- At 3.7 s: -2.8, -13.7, +0.6, -32.4 and -39.6 dB.
- Maximum absolute time-aligned tail RMS difference in the 60-row report was 48.70 dB. Existing mixed-response metrics also remain different (max gain delta 2.513 dB; max response-curve delta 2.678 dB).

Interpretation is limited: the synthetic single-tone tail demonstrates that the two frozen delay feedback paths have materially different spectral decay. It does not establish which sounds better, because no documented reference target or blind listening test exists. The result is consistent with the source audit: ChatGPT's feedback bandpass at 1100 Hz/Q 0.4 versus Claude's 250 Hz high-pass. At 10 kHz and after 2.3 s, the ChatGPT tail is much quieter; around 1 kHz the candidates are close. This is a measurement finding, not a quality verdict or a reason to alter either frozen candidate.

Important semantic finding remains: the tested pad ramps its send nearly to zero over four beats; this is a finite echo throw/decay, not evidence of a sustained captured-loop freeze. Product semantics must be clarified before changing the DSP or label. Next: compare both candidates against a documented DJ mixer reference and blind listening, add broadband/impulse and release/hold tests, then address the independently identified trim/crossfader gain-stage ownership defect with rendered-PCM regression. Audio engine acceptance remains the gate before detection and DJ-technique phases.
