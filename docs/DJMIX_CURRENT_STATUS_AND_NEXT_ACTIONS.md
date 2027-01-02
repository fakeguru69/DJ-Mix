# DJ-Mix current status and next actions

**Updated:** 2027-01-02  
**Working branch:** `repair/audio-engine-stage-1-envelope-validation`

## Status

- **Stage 1 — Audio engine:** ACTIVE / NOT PASSED.
- **Stage 2 — Detection engine:** BLOCKED pending Stage 1 acceptance.
- **Stage 3 — DJ technique intelligence:** BLOCKED pending Stage 2 acceptance.
- PR #5, #6, #7 and #8 remain draft/unmerged. `main` remains untouched.

## Latest batch

Batch 002 expanded PR #8's production-graph manual-reverb PCM test. It now measures four post-pause windows (RMS, peak, stereo correlation), explicitly disables both deck delay sends and shared delay feedback, verifies distinct Deck A/B manual-send nodes and independent values, and checks the non-target deck remains at zero during each capture.

The new code is committed as [0022bde](https://github.com/FakeGuru69/DJ-mix/commit/0022bde5d1676eb3585f3ece2b3ebed24afd97dc) on `feat/stage1-channel-eq-reverb-controls`. GitHub Actions evidence for this exact commit has not yet been verified; an in-progress run visible during inspection was started against an earlier head. A Vercel deployment status reported a rate limit; this is not a GitHub Actions test verdict.

## Next actions — in order

1. Verify GitHub Actions on the exact PR #8 head `0022bde5d1676eb3585f3ece2b3ebed24afd97dc`; inspect every job, not just the run summary.
2. If CI fails, fix the root cause and rerun the exact head. In particular inspect capture-window bounds, stable AudioParam values, and whether pause/track replacement leaves any unexpected source or return energy.
3. Add rendered PCM ramp-up/ramp-down tests for manual reverb send; measure actual response and ensure no discontinuity.
4. Add abrupt stop, transition abort, cleanup and deck-reuse tests for manual reverb tail ownership.
5. Capture the reverb return and master output separately if a non-invasive observation point can be added; distinguish effect return from other shared-bus residuals.
6. Verify explicit 44.1 kHz and 48 kHz actual AudioContext rates on the exact tested head.
7. Continue production-graph loop seam, combined EQ/filter/fader/FX, crossfader/trim direction, clipping/true-peak and representative-track tests.
8. Arrange physical iPhone Safari and Android Chrome tests. Emulation does not close this gate.

## Constraints

- Preserve the existing Web Audio implementation; no rewrite from scratch.
- Keep changes on the working repair branch or an explicitly stacked Stage 1 feature branch.
- Do not merge without explicit user approval.
- Do not start detection or technique-intelligence work before Stage 1 acceptance.


## CI follow-up — exact-head run attempt 2

**Checked:** 2027-01-02 04:17 UTC  
**Run:** [GitHub Actions #53246694240, attempt 2](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53246694240)  
**Tested commit:** `0022bde5d1676eb3585f3ece2b3ebed24afd97dc`

The run is confirmed to target the exact commit above. Steps 1–13 completed successfully: setup, checkout, Node setup, locked dependency install, typecheck, unit tests, production build, browser runner/Chromium installation, production crossover rendering, bounded raw PCM capture calibration, same-context observer comparison under transition load, and production PCM topology measurement with sample copying disabled.

Step 14, production phrase-fade capture after stable AudioWorklet readiness, was still in progress at the latest poll. Steps 15–20 remain pending: readiness A/B, PCM/event-trace upload, production lifecycle, explicit 44.1 kHz, explicit 48 kHz, and 4× mobile CPU emulation. Therefore the run is **not complete and not a full pass**. No reverb PCM success claim is made until the browser entry completes and its result is inspected.

The PR branch ref currently resolves to a newer head (`0d640e9c85362b4c2e7d77773ac08952e6723cf3`) than the tested commit. Treat the current run strictly as evidence for `0022bde`; rerun the acceptance suite on the actual latest PR head before relying on it for merge readiness.

**Gate unchanged:** Stage 1 NOT PASSED; Stage 2 and Stage 3 blocked; no merge and no changes to `main`.


## CI follow-up — current PR #8 head and continuing PCM capture

**Checked:** 2027-01-02, after the 04:17 UTC update.

The PR #8 branch has advanced again. Its current ref is **`cc07b50b18cf6ffe772bd121119de4d777c716c2`**, commit message: “Initialize production deck state before EQ PCM measurement”. The preceding `0d640e9` commit adjusted the neutral EQ PCM assertion to account for the production master headroom baseline. The newest `cc07b50` commit initializes production deck state before the EQ PCM measurement. Neither change is covered by the older run against `0022bde`.

A new GitHub Actions run has been created for the current head:
- [Run #53247137161](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53247137161)
- Head: `cc07b50b18cf6ffe772bd121119de4d777c716c2`
- Status at this check: **pending**. No current-head test result is yet available.

The older run #53246694240, attempt 2, remains **in progress**. Step 14 (phrase-fade PCM capture after stable AudioWorklet readiness) has now passed. Step 15 (immediate vs stronger-readiness PCM capture) is still running; steps 16–20 remain pending. No artifacts have yet been published. This is useful progress, but it is not a completed acceptance run and does not validate the current PR #8 head.

### Updated immediate actions

1. Poll run #53247137161 and verify it tests exactly `cc07b50`; inspect all steps and artifacts after completion.
2. Continue polling run #53246694240 attempt 2 until it finishes; inspect uploaded PCM and event trace rather than treating step completion alone as proof of audio quality.
3. If either run fails, retrieve the failing step logs, fix the underlying test or production defect, and rerun the current branch head.
4. Once the current-head suite is stable, add rendered PCM tests for manual reverb send ramps, abrupt stop, transition abort, cleanup and deck reuse. Do not add arbitrary pass thresholds before observing and documenting valid baselines.
5. Keep Stage 1 acceptance blocked until production graph tests, real-device listening, mobile performance and lifecycle behaviour are adequately evidenced.

**Gate unchanged:** Stage 1 NOT PASSED; Stage 2 and Stage 3 remain blocked. PR #8 remains unmerged; `main` is untouched.


## Correction — latest CI poll

Run #53246694240, attempt 2, has now completed with conclusion **cancelled**. Step 15 was in progress when last inspected; steps 16–20 did not complete and no artifacts were published. Do not describe this run as passed or as a completed failure diagnosis. The current-head run #53247137161 for `cc07b50` is queued at the latest poll. Next action is to poll that run and inspect its complete step results and artifacts.


## CI follow-up — current-head run #53247137161

**Latest poll:** 2027-01-02. Run #53247137161 is testing exact PR #8 head `cc07b50b18cf6ffe772bd121119de4d777c716c2`. Steps 1–11 have completed successfully, including typecheck, unit tests, production build, Chromium setup, production crossover render and bounded PCM capture calibration. Step 12 (same-context production observers under transition load) is still in progress. Steps 13–20 remain pending. Job logs were not yet downloadable from GitHub's log endpoint at this poll, so no observer metrics or audio conclusions are inferred.

The previous run #53246694240 on `0022bde` was cancelled before its full suite completed. The current-head run is the authoritative in-flight check; neither run constitutes a Stage 1 acceptance pass.

**Next action:** poll run #53247137161, then inspect every step and uploaded PCM/event trace. If it stalls or fails at step 12, diagnose the observer timing and capture behaviour before changing production audio code.

## CI follow-up — phrase-fade capture failure on current head

**Checked:** 2027-01-02 04:21 UTC  
**Run:** [GitHub Actions #53247137161](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53247137161)  
**Job:** 164895803276  
**PR #8 head:** `cc07b50b18cf6ffe772bd121119de4d777c716c2`

Steps 1–13 have completed successfully: setup, checkout, Node, locked dependencies, typecheck, unit tests, production build, browser runner/Chromium installation, production crossover rendering, bounded PCM capture calibration, same-context observer comparison, and PCM topology measurement with sample copying disabled.

**Step 14 failed:** “Capture production phrase fade after stable AudioWorklet readiness (1s and 128 contiguous callbacks).” Step 15, the immediate/gated/delayed readiness A/B experiment, was still running at this check. Steps 16–20 (artifact upload, lifecycle, explicit 44.1 kHz, explicit 48 kHz, and 4× CPU emulation) had not yet run. The job-log endpoint returned BlobNotFound while the job was active, and no artifacts were listed at this poll. The exact assertion/error and captured PCM metrics are therefore **unknown**; do not infer whether this is a production audio defect, a capture-integrity failure, or a test harness issue.

The current browser runner writes the detailed result and PCM/event trace only after the page test completes; the CI step asserts the browser result status is `passed`. Next action is to let the readiness A/B step finish, then retrieve complete logs/artifacts. Diagnose the step-14 failure from its actual browser error, telemetry and trace before modifying production audio code. Do not mask the failure by weakening readiness or capture-integrity assertions without evidence.

**Gate unchanged:** Stage 1 NOT PASSED; Stage 2 detection and Stage 3 DJ techniques remain blocked. PR #8 remains draft/unmerged; `main` is untouched.


## Follow-up — readiness A/B still running; failure root cause not yet available

**Checked:** 2027-01-02 04:22 UTC. Run [#53247137161](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53247137161) still reports `in_progress`, exact head `cc07b50b18cf6ffe772bd121119de4d777c716c2`. Step 14 remains failed. Step 15 (20 sequential fresh-Chromium-context trials: 5 immediate, 10 readiness-gated, 5 delayed attachment) remains in progress. Steps 16–20 remain pending; no artifacts are listed. The job-log endpoint still returns BlobNotFound, so the failure's actual browser exception and trace cannot yet be inspected.

Code inspection confirms the readiness A/B runner records each trial's exit code, metrics, callback telemetry, full armed-capture integrity, and separately the scheduled transition-window continuity. Its final exit code is nonzero if any trial lacks metrics/trace or any transition window is discontinuous. These are diagnostic experiment gates, not evidence that the production audio itself is defective. The main step-14 runner starts its strict capture only after the 1s/128-contiguous-callback readiness gate, then asserts complete capture continuity and successful production transition. No assertion should be relaxed without the failing trial's error and telemetry.

**Next:** allow the A/B step to complete; fetch logs and artifact summary; classify failures by condition and exact callback/frame gap; then make the smallest test-harness or production fix justified by evidence and rerun the exact updated head. Do not launch another workflow while this run is active because workflow concurrency may cancel it.


## External architecture research — 2027-01-02

Added [Batch 003: Mixxx audio-engine architecture study](batches/DJMIX_BATCH_003_MIXXX_AUDIO_ENGINE_ARCHITECTURE_RESEARCH.md). Main reusable lessons: strict real-time render-path discipline; independent deck/channel state; explicit master and monitoring buses; deliberate pre-/post-fader FX placement; and verification of actual signal flow rather than UI feature declarations. Mixxx's native C++ callback architecture is a design reference, not code to port wholesale into Web Audio. The research adds no claim of Stage 1 acceptance and does not change the current CI blocker.


## Reference implementation research added — 2027-01-02

Added [`docs/research/MIXxx_AUDIO_ENGINE_REFERENCE_NOTES.md`](docs/research/MIXxx_AUDIO_ENGINE_REFERENCE_NOTES.md), based on direct source inspection of Mixxx revision `c639375e5bfe3a642beda3ee8a7572a26c51b11f`. Findings cover pre-/post-fader effect order and tail behaviour, sample-buffer gain ramps, preallocated real-time mixer buffers and callback telemetry, sample-position-based loop control, and deck/effect lifecycle. Translated these into Stage 1 verification requirements; no Mixxx code was copied and no production code changed. Research commit: `f0227e5565d0689b7cecc23a331371546d2146ea`.


## Re-poll — current-head CI remains blocked — 2027-01-02 04:24 UTC

Run [#53247137161](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53247137161) still targets exact PR #8 head `cc07b50b18cf6ffe772bd121119de4d777c716c2`. The latest step poll confirms steps 1–13 completed successfully, including the same-context observer comparison (step 12) and PCM topology measurement (step 13). Step 14 remains **failed**: production phrase-fade PCM capture after the 1-second / 128-contiguous-callback readiness gate. Step 15 (20-trial immediate/gated/delayed readiness comparison) remains **in progress**. Steps 16–20 remain pending, so artifact upload, lifecycle, 44.1 kHz, 48 kHz and 4× CPU-emulation evidence are not yet available. The artifact list is still empty and the job-log download still returns GitHub's BlobNotFound response while the job is active.

No new root-cause conclusion is justified. The failure is an actual failed CI step, but its exact assertion, PCM metrics and event trace remain unavailable. Do not modify production audio or relax capture-continuity thresholds speculatively. Wait for step 15 and the job to finish, then retrieve complete logs and artifacts and classify the failure. Avoid pushing to this workflow's branch while it is active because the workflow's cancel-in-progress concurrency may terminate the run.

**Gate unchanged:** Stage 1 NOT PASSED; Stage 2 and Stage 3 blocked; PR #8 draft/unmerged; `main` untouched.


## Readiness experiment harness review — 2027-01-02

Inspected the exact PR #8 head's CI workflow and `scripts/verification/run-production-transition-pcm-readiness-ab.mjs`. Step 15 runs 20 fresh Chromium/Vite child processes sequentially on ports 4200–4219. Each child invokes the production PCM runner, which has a 90-second browser-result wait; the enclosing CI job has a 20-minute timeout. The experiment emits per-trial stdout summaries and writes per-trial PCM/trace files, but GitHub Actions uploads the artifact directory only in the later step 16. Therefore an empty Actions artifact list while step 15 is still running is expected and does not show that step 14 produced no local trace. The A/B script currently has no explicit per-child process timeout, so a stuck child can consume the job's overall timeout; this is a test-harness robustness item to revisit after the current run, not evidence explaining step 14's failure.

No code was changed and no new workflow was started. The current run remains authoritative and in progress; preserve its evidence until completion. Next: inspect its complete logs and uploaded artifact, then decide whether to add bounded child-process timeouts and failure-path artifact upload as separate harness hardening, without conflating that with the phrase-fade failure diagnosis.


## Completed CI diagnosis — run #53247137161

**Checked:** 2027-01-02 04:30 UTC  
**Tested SHA:** `cc07b50b18cf6ffe772bd121119de4d777c716c2`  
**Run:** [#53247137161](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53247137161) — completed **failure**.

All 20 workflow steps have completed. Steps 1–13 passed; step 14 failed; step 15 completed successfully; step 16 uploaded the 79.9 MB PCM/trace artifact; steps 17–20 failed. The earlier pending-step status is superseded by this completed result.

### Evidence and diagnosis

1. **Phrase-fade primary capture:** the strict 1-second / 128-callback readiness gate succeeded (341 contiguous callbacks observed). The primary 11.189-second, 44.1 kHz capture was contiguous, with 0 dropped frames, peak 0.7470 and RMS 0.09751. The scheduled transition window was also contiguous (170,710 frames / 3.87098 seconds). This is positive evidence for that specific capture only.
2. **Step 14 failure:** a later deck-pair PCM capture in the same browser test was discontinuous: 128 dropped frames in one gap, with 511,104 retained frames. The browser test refused to calculate envelope windows from the discontinuous capture. This is a capture-continuity failure; it does not invalidate the clean primary capture, and it does not yet prove a production output dropout.
3. **Readiness A/B (step 15):** all 20 scheduled transition windows were contiguous (20/20, 0 transition-window gap frames). Full armed-capture continuity was 10/10 for the gated condition, 0/5 immediate, and 0/5 delayed. Immediate captures accumulated 2,432 gap frames across five trials; delayed captures accumulated 2,176 across five. Gated captures had zero armed gap frames. Gated readiness therefore materially improves observer capture continuity in this Chromium CI environment. The experiment explicitly does not prove physical output continuity.
4. **Lifecycle / sample-rate / CPU steps 17–20:** the lifecycle browser run failed at the neutral low-EQ reconstruction check. It measured **−77.964 dB** against a baseline expectation of **−2.499 dB ±0.45 dB**. The measurement is effectively silent. The error occurred after the low-EQ capture readiness/contiguity checks had passed for 0 dB, +6 dB and −12 dB settings. Treat this as a serious test-fixture/production-state routing failure to isolate, not as a reason to widen the tolerance. The 44.1 kHz, 48 kHz and 4× CPU runs also failed; their individual root causes must be read separately before assigning them to the same defect.
5. Artifact [production-phrase-fade-pcm-and-trace](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53247137161) (79,868,081 bytes) was downloaded and inspected. It contains the primary PCM/trace and per-trial immediate/gated/delayed traces and transition-window WAVs.

### Exact next actions

1. Inspect the full lifecycle and sample-rate/CPU failure details separately. Determine why the neutral low-EQ PCM observer sees silence after the deck state initialization change; verify source routing, active deck identity, master graph connection, and measurement window before changing the threshold.
2. Diagnose the deck-pair observer's 128-frame gap by correlating its trace callback indices/absolute frames and load timing. Keep the no-gap assertion.
3. Preserve the A/B finding: gated capture is the only tested condition with 10/10 full armed-capture continuity. Do not claim that a one-second gate guarantees gap-free capture on real devices.
4. Re-run the entire acceptance suite on the actual current PR #8 head. The PR API now reports head `d2baa4e8373605883220f2795ef4727841725dba`, which is newer/different from the tested `cc07b50`; run #53247137161 is not evidence for that newer head.
5. Do not start Stage 2 or Stage 3. Add manual reverb ramp, stop/abort/reuse and separate return/master PCM coverage only after the current blockers are isolated.

**Gate unchanged:** Stage 1 NOT PASSED; PR #8 remains draft/unmerged; `main` untouched.


## Exact-head verification rerun in progress — 2027-01-02

A new CI run [#53249965990](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53249965990) is testing the updated PR #8 head `e241c0a0a81ea2d9dca71d3154a2443f4cd656a2`. This is the first run on the newer head after the fixture correction.

At the latest poll, the following checks passed: dependency installation, TypeScript typecheck, unit tests, production build, browser runner and Chromium installation, production crossover rendering, and raw PCM capture calibration. The same-context production observer comparison (step 12) was still running; later PCM topology, phrase-fade, readiness A/B, lifecycle, sample-rate and CPU checks had not yet run. No artifacts were available yet. Do not infer a final result from these early passes.

The test now uses a deterministic tone buffer injected into the engine cache and the public `playTrack()` API for each EQ measurement. It asserts the active deck identity and audible deck gain/crossfader/gate before measuring. This replaces the earlier private source-start path that could leave the test tone on a muted deck. The previous −77.964 dB neutral result must be considered superseded only if the new exact-head test reaches and passes the corresponding rendered EQ checks.

**Gate unchanged:** Stage 1 NOT PASSED pending the complete exact-head suite and the remaining real-device checks. PR #8 remains draft/unmerged; `main` untouched.


## External Claude batch 001 incorporated — 2027-01-02

Reviewed the user-supplied `DJMIX_CUMULATIVE_MASTER_REPORT_CLAUDE.md`, `DJMIX_BATCH_001_CLAUDE_TRANSPORT_DECLICK.md`, and `DJMIX_CURRENT_STATUS_AND_NEXT_ACTIONS_CLAUDE.md`.

Claude's separate commit `9952492` on `claude/stage1-declick` reports a desktop/CI transport-declick improvement: 8 ms master delay plus a short gate; echo clearing/reconnection on seek/cancel; 16/16 test cases passing; GitHub run #53248328293 successful. The change has not been merged or combined with PR #8. Its global 8 ms output/recording latency is a design trade-off requiring evaluation before integration. The report explicitly says no phone testing or listening assessment was done.

The corrected audit interpretation is retained: echo/reverb tails after Pause are intended; the delete-next-song silence fault was over-broad in the earlier report and applies only to the four identified pitch-corrected-copy techniques. Remaining Claude-reported items include echo-freeze behaviour, live echo-time changes, filter type switching, fake-out/scrub hard edges, volume-shape acceptance, capture gaps, true peak and physical-device testing.

### Immediate actions

1. Preserve and complete the currently active exact-head PR #8 CI run #53249965990 on `e241c0a0a81ea2d9dca71d3154a2443f4cd656a2`; do not push a new commit to its branch while it is running.
2. Inspect its final step results and PCM/trace artifacts. The latest poll had steps 1–13 passed and step 14 (phrase-fade production PCM capture) in progress; steps 15–20 were pending. No exact-head final verdict yet.
3. Separately inspect Claude's `9952492` patch and test design against the current PR #8 graph. Evaluate the 8 ms global delay, echo-tail lifecycle, interaction with production capture taps and latency budget before considering a combined branch.
4. Keep the open manual-control concerns and all remaining Stage 1 acceptance items on the checklist. Do not start Stage 2/3.

**Gate unchanged:** Stage 1 NOT PASSED; PR #8 remains draft/unmerged; `main` untouched.


## Research-led engineering process update — 2027-01-02

**Decision: increase reference research and restructure verification; do not pause all implementation.** Repeated failures have mixed different fault classes: an earlier deck-pair PCM observer gap (128 frames) is not itself proof of physical programme-output dropout; an earlier EQ lifecycle test measured silence because its fixture did not use the public playback path; Phrase Fade capture needed an AudioWorklet readiness gate. The current PR head now uses public `playTrack()` for EQ fixture playback, and the latest CI has passed the Phrase Fade capture step. These are distinct issues, not one recurring generic audio failure.

### Reference research completed this turn

Inspected Mixxx upstream `EngineMixer`, `EngineDeck`, and `EngineBuffer` source plus its Engine Developer Guide and Effects Framework. Key pattern: separate deck/channel processing from main/crossfader, headphone/PFL, talkover, effects and recording/side-chain buses; keep the real-time callback bounded; ramp controls continuously across processing blocks. Web Audio AudioWorklet runs custom processing on the audio rendering thread; latency accumulates across nodes and buffering. Serato documents the buffer-size/CPU/dropout trade-off. Algoriddim's Neural Mix demonstrates dedicated mobile engineering but does not justify starting detection/stems before the audio foundation is accepted.

See the cumulative master report for source links, code-level observations and proposed architecture.

### Process changes

Use a layered test ladder: (1) pure unit/math, (2) offline production-graph DSP renders, (3) graph routing/lifecycle, (4) browser real-time output vs observer continuity, (5) constrained-CPU and long-session tests, (6) physical-device and listening tests. Every failure must name the layer and distinguish programme-output failure from capture-observer failure. Use a targeted reproducer and regression test before rerunning the full CI matrix.

Architecture review should assess explicit deck ownership, separate channel/main/headphone/record buses, explicit effect send/return and tail policy, ramp/cancel semantics, bounded render-path work, and independent output/recording instrumentation. This is a design direction, not approval for a broad migration yet.

### Current exact-head CI

Run #53249965990 on PR #8 SHA `e241c0a0a81ea2d9dca71d3154a2443f4cd656a2`: steps 1–14 passed, including production Phrase Fade PCM capture; readiness A/B step 15 is running; artifact upload and lifecycle / 44.1 kHz / 48 kHz / 4x CPU tests pending. Do not push to this branch until the run completes.

### Next actions

1. Preserve and inspect the full CI run and its artifacts.
2. Use its evidence to fix only isolated, reproduced defects.
3. Build targeted offline DSP tests for gain envelopes, EQ/filter, echo/reverb, loop seams, clipping and combined-control interactions.
4. Compare Claude's 8 ms transport-gate patch with the current graph and measure end-to-end latency/recording alignment before integration.
5. Plan physical iPhone Safari and Android Chrome acceptance.

Stage 1 NOT PASSED. Stage 2 detection and Stage 3 DJ technique remain blocked.


## Engineering decision — reference proven behaviour, not architecture imitation — 2027-01-02

**User direction confirmed:** Mixxx is a proven, mature DJ application, so its implementation and operational behaviour deserve serious weight. However, DJ-Mix must not be rewritten merely to resemble Mixxx. We will reuse proven principles where they solve a demonstrated problem, retain Web Audio mechanisms where they are suitable, and reject complexity that adds no measurable product value.

### Decision rule for every proposed architecture change

1. State the concrete defect, missing capability, or measurable risk in DJ-Mix.
2. Identify the relevant Mixxx implementation or another credible reference and inspect the actual source/technical documentation where available.
3. Explain the transferable invariant or behaviour separately from the reference's language/runtime-specific implementation.
4. Compare the smallest Web Audio-native solution with any larger architectural alternative.
5. Add a reproducible test and baseline; adopt the change only when it improves correctness, reliability, latency, CPU, maintainability, or user-visible DJ behaviour without an unjustified regression.
6. Record rejected alternatives and why. No wholesale rewrite, port, new abstraction layer, or extra bus is justified by resemblance alone.

### Initial transferability decisions

| Reference principle | DJ-Mix treatment | Evidence required |
|---|---|---|
| Independent deck/channel state | Retain and verify existing deck ownership; do not recreate Mixxx classes | Cross-deck isolation, deck reuse, transport and automation lifecycle tests |
| Explicit signal-flow and pre-/post-fader effect semantics | Adopt as a documented invariant; implement with existing Web Audio graph where adequate | PCM at meaningful graph points; tail, fader, pause, stop and abort tests |
| Smooth gain ramps across render blocks | Use AudioParam automation when it meets the same invariant; AudioWorklet DSP only if a measured limitation requires it | PCM edge/continuity, cancellation and rapid opposing-ramp tests |
| Bounded real-time processing | Adopt fully, using browser-appropriate constraints | Callback/CPU telemetry, allocation and long-session tests, physical mobile checks |
| Sample-position-based loop control | Keep audio-clock/frame-authoritative timing; do not use UI timers as authority | Loop seam, boundary, seek, resize and rapid exit tests |
| Desktop-specific controller, routing and native threading abstractions | Do not port unless the web product acquires the corresponding requirement | Explicit product need and demonstrated Web Audio limitation |

### Current implementation boundary

The current Web Audio graph remains the implementation baseline. This decision does not authorise migration to C++, a native core, a wholesale AudioWorklet graph, or a Mixxx-shaped object hierarchy. Web Audio nodes, AudioParam scheduling, AudioWorklet and browser routing remain preferred when they meet the measured requirements. New custom DSP or structural layers require a specific failing test, performance measurement, or product capability that justifies them.

### Current CI checkpoint

Run [#53250484593](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53250484593) targets exact PR #8 head `39caccf2f744ef61125557bc736e5a7d91ecba88`. At this update, steps 1–11 passed; step 12 (same-context production observers under transition load) was in progress; steps 13–20 had not yet run. This is not a completed CI pass. The previous run #53249965990 was cancelled during readiness A/B; its gated captures were contiguous, but the full suite did not complete and lifecycle/sample-rate/CPU tests were skipped.

### Next actions

1. Let run #53250484593 finish without pushing to PR #8; inspect its exact-head step results, logs and PCM/event artifacts.
2. Diagnose each failing layer independently; do not treat observer capture gaps as programme-output dropouts without independent output evidence.
3. Use the transferability table above when reviewing Mixxx or other reference code; every proposed change must map to a concrete DJ-Mix defect and a test.
4. Continue Stage 1 PCM coverage (EQ frequency/phase/crossover, two-deck swaps, reverb ramp/tail/abort/reuse, loop seams, combined tools, clipping and long-session behaviour).
5. Keep physical iPhone Safari and Android Chrome validation as an explicit gate. Do not start Stage 2 detection or Stage 3 technique intelligence until Stage 1 is accepted.

**Gate unchanged:** Stage 1 NOT PASSED; Stage 2 and Stage 3 blocked; PR #8 remains draft/unmerged; `main` untouched.


## Exact-head CI checkpoint — Phrase Fade capture passed — 2027-01-02

Run [#53250484593](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53250484593) is testing PR #8 head `39caccf2f744ef61125557bc736e5a7d91ecba88`. The latest observed step state is:

- Steps 1–14 passed: dependency install, typecheck, unit tests, production build, browser runner/Chromium install, crossover render, raw PCM calibration, same-context observer comparison, PCM topology with sample copying disabled, and production Phrase Fade capture after 1 s / 128 contiguous AudioWorklet callbacks.
- Step 15, the 20-context readiness A/B experiment (5 immediate, 10 gated, 5 delayed), was in progress.
- Artifact upload and lifecycle / 44.1 kHz / 48 kHz / 4× CPU checks had not yet run. No artifacts were available at this checkpoint; active-job log download returned GitHub BlobNotFound, so no unobserved metrics are inferred.

The Phrase Fade step passing establishes that this configured production capture test completed successfully on this exact head. It does not establish that all readiness conditions are universally required, that programme output is physically gap-free, or that Stage 1 passes. The A/B experiment separately reports full armed-capture continuity and scheduled transition-window continuity; inspect its summary and per-trial traces before changing the capture gate. Do not weaken continuity assertions to make the test pass.

The next actions remain: allow run #53250484593 to finish without pushing to the PR head; inspect A/B summary and PCM/event artifacts; diagnose any lifecycle, sample-rate or CPU failure at its own layer; then rerun only after a narrow evidence-backed correction. Stage 1 remains NOT PASSED, Stage 2/3 remain blocked, PR #8 remains draft/unmerged, and `main` remains untouched.


## Physical-device protocol reconciliation — 2027-01-02

A review of the current PR #8 source found that the older `docs/STAGE1_PHYSICAL_DEVICE_TEST_PROTOCOL.md` text on the PR branch still describes manual EQ/reverb controls as absent. That description is stale for the current candidate: PR #8 adds independent per-deck low/mid/high EQ and a manual reverb send. This does **not** mean those controls have passed device validation. Update the protocol on the PR branch after the active CI run completes, so no commit interrupts the current test.

The remaining physical/PCM gaps are more precise: full EQ frequency sweeps, phase/crossover interaction, two-deck EQ swaps, abrupt stop/transition-abort/deck-reuse; raw PCM of reverb return and master decay/isolation; loop seam continuity and sample-position timing; combined controls; and physical iPhone Safari plus Android Chrome. Existing analyser/lifecycle checks and desktop Chromium emulation are not substitutes for these checks. The current PR #8 run #53250484593 was still at the 20-context readiness A/B step at the latest poll; later lifecycle/sample-rate/CPU steps had not yet started. No additional conclusion is drawn from its lack of fresh artifacts/logs while active.


## Code-level Stage 1 coverage audit — loop and reverb — 2027-01-02

Reviewed the current PR #8 browser verification entry and loop implementation after the last checkpoint.

### Reverb coverage now present in the candidate

The direct browser test verifies distinct Deck A/B manual-reverb send nodes, independently commanded 0.2/0.4 send values and matching deck snapshots. It explicitly zeros both delay sends and shared delay feedback before isolating the manual-reverb capture. It then captures dry (send 0) and wet (send 0.7) post-pause windows and requires a measurable early wet tail. The later decay windows are deliberately diagnostic only; no decay-shape acceptance threshold has yet been justified by repeatable browser baselines. This is useful coverage, but does not yet establish reverb return isolation at the bus, abrupt stop/abort/deck-reuse behaviour, or physical listening quality.

### Ordinary deck-loop coverage remains materially incomplete

The ordinary deck loop path sets `AudioBufferSourceNode.loop = true`, `loopStart` and `loopEnd` in `startDeckPlayback()`; `resolveLoopWindow()` validates supported musical lengths and rejects a loop extending beyond the decoded track. The browser lifecycle test checks stale loop state is cleared when a new track source is installed. The separate loop-roll scheduler has explicit overlap/fade envelope logic, but that does not certify the ordinary native deck-loop seam.

No current exact-head evidence identified in this audit measures raw PCM across repeated ordinary loop wraps, tests a seam at different sample rates, or quantifies the transient discontinuity on tonal/percussive material. Treat seam quality as **unverified**, not as a proven defect. Add a targeted production-graph PCM loop test before changing the implementation: use deterministic buffers with (a) matching loop boundary values/slopes, (b) deliberately mismatched boundary values, and (c) percussive transients; measure wrap-aligned peak step, short-window RMS dip/peak, and stereo difference over at least 20 wraps. Include both decks, short/long supported lengths, seek into/out of loop, loop resize, and release. Only introduce a crossfade or custom loop DSP if this reproduces an audible/quantified defect; otherwise retain the native loop path.

This audit is documentation/review only; no PR #8 source was changed while run #53250484593 remained active. Stage 1 remains NOT PASSED.


## Physical-device protocol refresh — 2027-01-02

Added `docs/STAGE1_PHYSICAL_DEVICE_TEST_PROTOCOL.md` on this documentation branch (commit `54eee245c29229293b378abb1e4f78ac4ad998a5`). It corrects the candidate feature inventory: draft PR #8 contains independent per-deck low/mid/high EQ and manual reverb-send controls, but candidate UI presence is not an acceptance pass and does not imply availability on the deployed/default branch. The revised protocol adds direct EQ frequency/phase/crossover and two-deck swap tests, PCM loop-seam measurements over repeated wraps, manual reverb wet-return and lifecycle checks, combined-tool stress, and explicit iPhone Safari / Android Chrome evidence requirements.

A stale copy of the old protocol remains on PR #8's branch. It should be synchronised after run #53250484593 completes, because pushing to the active PR branch now would cancel that run under the workflow's concurrency policy.

The readiness A/B script was inspected: it executes 20 fresh Chromium contexts serially (5 immediate, 10 gated, 5 delayed), and records full armed-capture continuity separately from scheduled transition-window integrity. This is intentionally stricter than counting successful captures alone. It reports transition-window integrity separately; its results are not physical output continuity evidence. At the latest poll, run #53250484593 remained in the A/B step with no artifacts yet, so no metrics are inferred.


## Exact-head CI re-poll and channel signal-path audit — 2027-01-02

Run [#53250484593](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53250484593) remains **in progress** on exact PR #8 SHA `39caccf2f744ef61125557bc736e5a7d91ecba88`. At the latest poll, steps 1–14 are successful, step 15 (20-context immediate/gated/delayed capture-readiness comparison) is still running, and steps 16–20 are pending. No artifacts are listed yet. The active-job log endpoint returned BlobNotFound, so no additional trace metrics or failure details are available. Do not push to PR #8 while this workflow remains active.

### Source audit: current channel EQ and manual reverb topology

Inspected the exact tested source revision, `src/audio/djAudioEngine.ts`.

- The source enters a per-deck low-shelf EQ before it splits into the high/full-band and low-frequency crossover branches. The two branches are recombined at the deck filter. The mid peaking EQ and high shelf EQ sit in series on the high/full-band branch after the existing transition EQ stages. This placement means the user EQ is not simply another automation writing to the transition EQ nodes; the controls have distinct AudioParams and can be reset independently.
- Ordinary deck playback, loop-roll one-shots and drop-tease sources all feed the channel EQ entry node. This is important: a source that bypassed the channel EQ would sound different from the normal deck.
- Manual reverb uses a separate per-deck send node and state from the transition-owned reverb send. Both feed the shared convolution reverb return. The send tap is taken from the deck filter before deck gain/crossfader/chopper stages; this is a pre-fader send by current topology. That is consistent with the existing transition reverb send and allows tails to persist after the deck is faded, but the precise manual-control behaviour on pause, abrupt stop, abort and deck reuse still needs PCM verification.
- The shared convolution return is high-passed at 320 Hz, then passed through a wet gain into the live/master path. Deck A/B sends are independent, but their return is shared; current tests of independent send values do not, by themselves, prove return isolation or decay correctness.

### Audit implications / tests still required

1. Measure each EQ band across a frequency sweep, not only one representative tone per band. Verify neutral response, boost/cut, crossover-region summation, phase and stereo consistency at both 44.1 and 48 kHz.
2. Test EQ interaction with the existing transition low/mid/high automation and verify the user's physical channel settings survive deck reuse and transition reset without stale automation.
3. Capture the manual reverb return and master separately where feasible. Test send ramps up/down, wet/dry level, tail decay, pause, abrupt stop, transition abort and deck reuse. Distinguish shared-return energy from the other deck and from delay.
4. Test combined EQ, filter, fader/crossfader, echo and reverb at realistic overlapping levels; inspect peak and true-peak/clipping behaviour.
5. Keep the current pre-fader send placement as a documented implementation fact, not a blanket claim that it is the correct final UX. Compare it against the intended DJ-console behaviour with listening and PCM tests before changing it.

No production code was changed in this audit. It identified test obligations, not a demonstrated EQ or reverb defect. The native Web Audio graph remains the implementation; no Mixxx-shaped rewrite is proposed.

**Gate unchanged:** Stage 1 NOT PASSED; Stage 2 detection and Stage 3 DJ techniques remain blocked. PR #8 remains draft/unmerged; `main` untouched.


## Exact-head CI results — readiness A/B and later-stage failures — 2027-01-02

Run [#53250484593](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53250484593) tests PR #8 SHA `39caccf2f744ef61125557bc736e5a7d91ecba88`. At this update, steps 1–16 completed successfully, step 17 (lifecycle) failed, steps 18 (44.1 kHz) and 19 (48 kHz) failed, and step 20 (4× mobile CPU emulation) was still running. The 79.9 MB artifact was downloaded and its readiness summary inspected. Job logs are not yet retrievable while the job remains active; exact failure messages for steps 17–20 are therefore not yet available.

### Readiness A/B measured results

The 20-trial summary reports:

| Condition | Trials | Full armed-capture continuity | Scheduled transition-window continuity | Armed gap frames |
|---|---:|---:|---:|---:|
| Immediate attach | 5 | 0/5 | 5/5 | 2,048 |
| 1 s / 128-callback gated | 10 | 10/10 | 10/10 | 0 |
| 3 s delayed attach | 5 | 2/5 | 5/5 | 896 |

Every condition had 5/5 or 10/10 contiguous scheduled transition windows, each 170,710 frames (3.87098 s), with zero transition-window gap frames. The gated condition was the only condition with 10/10 complete armed captures. It also had 6,272 startup-gap frames across the ten trials, before capture was armed; those are explicitly separate from the armed capture interval.

Interpretation: the readiness gate strongly improves capture-observer continuity in this Chromium CI environment. It does **not** prove programme-output continuity, because the PCM observer is not an independent physical output measurement and browser playback-underrun statistics were unavailable. Do not use these numbers to claim that speakers/headphones had no dropout.

### Current test state and diagnosis boundary

- Steps 1–16 passed, including production Phrase Fade capture, the readiness A/B experiment and artifact upload.
- Steps 17–19 failed. Their detailed logs are not yet available. Do not assume they share a root cause or reuse the earlier `−77.964 dB` neutral-EQ fixture diagnosis without checking this exact run's failure output.
- Step 20 remains in progress at this update. The workflow has not completed.
- The artifact is `production-phrase-fade-pcm-and-trace`, 79,915,632 bytes, GitHub artifact ID `18446821415`. It contains primary capture, per-trial readiness traces, transition-window WAVs and `readiness-ab-summary.json`.

### Immediate next actions

1. Let step 20 and the job finish. Retrieve the final logs and record exact assertions/measurements for lifecycle, 44.1 kHz, 48 kHz and 4× CPU separately.
2. Inspect any lifecycle PCM or trace artifacts and correlate failures with public engine commands and actual deck/output state. Do not widen tolerances or weaken gap checks.
3. Preserve the readiness gate as a test-observer reliability measure only; keep observer integrity distinct from programme-output integrity.
4. Once the run is complete, synchronise the corrected physical-device protocol to PR #8, then make narrowly targeted fixes and rerun the full suite on the new exact head.
5. Keep EQ sweep/phase, manual reverb ramp/tail/abort/reuse, loop seam, combined-control, clipping, long-session and physical-device tests open.

**Gate unchanged:** Stage 1 NOT PASSED; Stage 2 detection and Stage 3 technique intelligence blocked; PR #8 draft/unmerged; `main` untouched.


## Completed exact-head CI diagnosis and targeted low-band route instrumentation — 2027-01-02

Run [#53250484593](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53250484593) has completed with **failure** on exact PR #8 head `39caccf2f744ef61125557bc736e5a7d91ecba88`.

### Final step results

- Steps 1–16 passed, including typecheck, unit tests, build, crossover render, PCM capture calibration, same-context observer comparison, no-copy topology, primary Phrase Fade capture, 20-context readiness A/B and artifact upload.
- Steps 17–20 all failed at the same direct production EQ assertion. The mobile-emulated 4× CPU run did not expose a distinct performance failure; it stopped at the same low-band assertion.
- Exact measured neutral 80 Hz reconstruction:
  - Default desktop (44.1 kHz): **−85.421 dB**
  - Explicit 44.1 kHz: **−85.455 dB**
  - Explicit 48 kHz: **−86.172 dB**
  - Mobile viewport / 4× CPU: **−85.419 dB**
  - Expected master-headroom baseline: **−2.499 dB ±0.45 dB**
- In all four profiles, the test confirmed the active deck identity, open deck gain/crossfader/chopper gate, stable PCM observer readiness, contiguous capture and valid measurement window. The first failed assertion is the missing 80 Hz projection at master output. No high/mid EQ or manual reverb assertions are reached in these four lifecycle runs.

This repeated result is stronger than the earlier fixture failure but still does not establish whether the low-frequency branch is defective or the test observer/fixture is measuring the wrong signal. It is now a specific, reproducible failure to isolate. Do not widen the tolerance or call it merely a test issue.

### Targeted diagnostic committed to PR #8

Added non-invasive AnalyserNode taps to the existing production EQ browser test. On the neutral low-band fixture, it now measures the 80 Hz component at these points: source output, channelLow, crossover, bassLp, bass gain, summed deck filter, sweep dry branch, programme gain, crossfader gain, chopper gate, live filter and master gain. It also records source-buffer identity, playback rate, source start time and AudioContext time.

This is test-only instrumentation; it does not reroute the programme or alter production DSP. The first implementation's least-squares projection expression was corrected before testing. Commits:
- `219996d` — add production graph route instrumentation.
- `d742652` — correct the diagnostic projection expression.

The next CI run must confirm whether the 80 Hz signal disappears at the source, crossover/bass branch, summed deck path or master path. Only then decide whether to change production routing or correct the test fixture. After the low-band diagnostic, rerun all EQ bands and manual-reverb checks; they remain unverified on this head.

### Readiness A/B (same completed run)

- Immediate: 0/5 full armed-capture passes; 2,048 armed gap frames.
- 1 s / 128-callback gated: 10/10 full armed-capture passes; zero armed gap frames.
- 3 s delayed: 2/5 full armed-capture passes; 896 armed gap frames.
- All 20 scheduled transition windows were contiguous (170,710 frames / 3.87098 s each; zero transition-window gaps).

This validates improved **observer capture integrity** under the gated condition in this CI environment, not physical output continuity.

**Gate unchanged:** Stage 1 NOT PASSED; Stage 2 and Stage 3 blocked; PR #8 draft/unmerged; `main` untouched.


## Diagnostic instrumentation CI run — 2027-01-02

The follow-up run [#53251907599](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53251907599) is now testing the exact PR #8 head `d742652c2dbc45aefdceb8286c8c4d98ae9a191e`. This includes the low-band graph-boundary analyser instrumentation described above. At the latest poll, typecheck, unit tests and production build passed; Playwright installation was in progress. The browser capture and lifecycle steps have not yet run, so no diagnostic amplitudes are available. Do not push another commit to PR #8 while this run is active.

## CI checkpoint — diagnostic follow-up run #53251907599

**Checked:** 2027-01-02 05:11 UTC  
**Run:** [#53251907599](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53251907599)  
**Exact tested PR #8 head:** `d742652c2dbc45aefdceb8286c8c4d98ae9a191e`  
**Job:** `164910903437`

The run remains **in progress**. Steps 1–14 have completed successfully: setup, checkout, locked dependency install, typecheck, unit tests, production build, Chromium setup, production crossover, bounded PCM calibration, same-context observer comparison, no-copy PCM topology measurement, and primary production Phrase Fade capture. Step 15 (20-context immediate / readiness-gated / delayed capture comparison) is running. Steps 16–20 remain pending: artifact upload, production-engine lifecycle, explicit 44.1 kHz, explicit 48 kHz, and 4× mobile CPU emulation.

The diagnostic instrumentation added in commits `219996d` and `d742652` has not yet produced a final low-band route diagnosis. The workflow log endpoint returned GitHub BlobNotFound while the job was active, and no artifact was published at this poll. Therefore the 80 Hz route amplitudes and lifecycle result remain **unknown**. Do not infer a production EQ defect, fixture defect, or successful correction until the completed run's logs and trace are inspected.

### Immediate next actions

1. Let this run finish without pushing to the PR #8 branch; its workflow uses cancel-in-progress concurrency.
2. Fetch the complete job log and uploaded artifact after completion; extract the `80 Hz route diagnostic=` record and inspect each tap from source through master.
3. Compare the measured tap amplitudes to identify the first stage where the 80 Hz component disappears. If the diagnostic itself is invalid, verify its measurement method before touching production DSP.
4. Only then make a narrow, evidence-led test or production fix, add a regression at the correct test layer, and rerun the complete suite on the new exact head.
5. Continue remaining Stage 1 PCM coverage (manual reverb ramps/tails/abort/reuse, loop seams, combined EQ/filter/fader/FX, clipping/true peak, long-session and physical-device tests) after the immediate blocker is classified.

**Gate unchanged:** Stage 1 Audio Engine NOT PASSED. Stage 2 Detection Engine and Stage 3 DJ Technique Intelligence remain blocked. PR #8 remains draft/open/unmerged; `main` is untouched. No production DSP change was made by the two diagnostic commits.

## Readiness A/B results and lifecycle rerun checkpoint — 2027-01-02

**Run:** [#53251907599](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53251907599), exact PR #8 SHA `d742652c2dbc45aefdceb8286c8c4d98ae9a191e`. Artifact [production-phrase-fade-pcm-and-trace](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53251907599) (79,927,586 bytes; artifact ID `18446988071`) was downloaded and its readiness summary inspected.

### Completed readiness experiment (step 15)

All 20 trial metrics and transition-window traces were returned. Every scheduled transition window was contiguous: immediate 5/5, gated 10/10, delayed 5/5; zero transition-window gap frames in all conditions. Full armed-capture continuity differed substantially:

- Immediate: 1/5 full armed captures clean; 1,920 total armed gap frames across five trials (four callbacks).
- 1-second / 128-callback readiness-gated: 10/10 clean; zero armed gap frames. There were 4,736 startup-gap frames before capture was armed, which are not counted as armed capture loss.
- 3-second delayed attachment: 1/5 clean; 1,920 total armed gap frames across five trials (four callbacks).

This confirms that the tested readiness-gated capture is much more reliable as a Chromium observer in this CI environment. It does **not** establish physical output continuity or guarantee the same behaviour on Safari/Android devices. The scheduled phrase-fade windows themselves were intact in all 20 trials, independently of whole-capture gaps.

### Lifecycle and remaining matrix

Step 17, “Exercise real audio engine lifecycle in Chromium”, has now completed with **failure**. Step 18, explicit 44.1 kHz verification, is running; steps 19 (48 kHz) and 20 (4× CPU emulation) are pending. The workflow remains in progress. GitHub's job-log endpoint still returns BlobNotFound while the job is active, so the lifecycle assertion and the 80 Hz route diagnostic are not yet available. Do not guess the failure cause or treat the A/B result as an audio-engine pass.

### Next actions

1. Let steps 18–20 and post-job cleanup finish; do not push to the active PR #8 branch.
2. Fetch complete logs after the workflow closes. Extract the exact lifecycle failure and `80 Hz route diagnostic=` payload; inspect source, channelLow, crossover, bassLp, bass, filter, sweepDryGain, programme gain, crossfader, chopper, live filter and master measurements.
3. Compare 44.1/48 kHz and 4× CPU outcomes separately. Do not assume a shared cause without the assertions and values.
4. Apply the smallest fix justified by the first failing signal-path boundary or test setup; preserve the existing thresholds unless measurements demonstrate that a threshold is invalid.
5. Rerun the full suite on the new exact head and continue remaining Stage 1 checks.

**Gate unchanged:** Stage 1 NOT PASSED; Stage 2/3 blocked; PR #8 draft/unmerged; `main` untouched.

**Matrix update:** In the same run, step 18 (explicit 44.1 kHz engine verification) has now also completed with **failure**. Step 19 (48 kHz) is running; step 20 (4× CPU emulation) is pending. Exact assertion output is still unavailable because GitHub does not expose the job log until the job completes. Keep each profile's result separate until the final logs establish whether they share a cause.


## CI failure root-cause investigation — 2027-01-02 (supersedes the in-progress checkpoint above)

**Run:** [#53251907599](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53251907599)  
**Exact tested PR #8 SHA:** `d742652c2dbc45aefdceb8286c8c4d98ae9a191e`  
**Final result:** completed / failure. The workflow log is now available.

### What actually failed

The four browser invocations (default desktop, explicit 44.1 kHz, explicit 48 kHz, and 4× CPU mobile emulation) all stop at the **same first failing assertion** in `scripts/verification/audio-engine-browser-entry.ts:1740`:

- Expected 80 Hz low-band neutral reconstruction: `-2.499 dB ±0.45 dB` (master headroom baseline).
- Desktop default 44.1 kHz: `-85.421 dB`.
- Explicit 44.1 kHz: `-85.421 dB`.
- Explicit 48 kHz: `-86.172 dB`.
- Mobile profile / 4× CPU: `-85.313 dB`.

This is **one deterministic failure repeated across four profiles**, not four independent defects. The step name “Exercise real audio engine lifecycle” is misleading for this failure: the page runs a long sequence of lifecycle and transition checks, then reaches the production channel-EQ PCM test and throws on its first 80 Hz neutral assertion. The error object contains 364 preceding successful detail checkpoints. The later EQ bands, reverb tests and remaining checks do not run after that thrown assertion. Do not classify this as a generic lifecycle failure.

### What the evidence rules out or supports

- TypeScript, unit tests, production build, standalone rendered crossover test, PCM calibration, observer comparisons and phrase-fade/readiness tests passed earlier in the same job.
- The standalone rendered EQ check reports its 80 Hz low-band neutral/boost/cut responses correctly. That does not prove the full live deck-to-master route is correct.
- The live EQ test confirms the selected deck is the snapshot's active deck, the deck gain/crossfader/chopper gates are open, the source buffer identity matches the injected fixture, playback rate is 1, the PCM capture is contiguous, and the measurement window is inside the capture.
- The 80 Hz route diagnostic reports roughly (1.8\times10^{-6}) amplitude at every tap, including the raw source. However, those AnalyserNodes use `fftSize=8192` and are attached only about 40 ms before reading. An 8192-frame window spans about 186 ms at 44.1 kHz (171 ms at 48 kHz). That diagnostic was therefore sampled before its full observation window could be populated and **cannot identify the first failing production node**. Its near-identical values must not be treated as proof that the raw source is silent or that every graph stage has the same gain.
- The test fixture itself is a 1.5-second AudioBuffer containing 80 Hz / 1 kHz / 10 kHz tones, injected into the engine cache and played through public `playTrack()`. The expected 80 Hz input amplitude is 0.035.
- The `FLAT_Q = 20 * log10(sqrt(1/2)) = -3.0103` setting is intentional for Web Audio low-pass/high-pass filters: their Q parameter is interpreted as resonance in dB. **Do not “fix” this to +0.7071.** The Web Audio specification explicitly defines this interpretation.

### Current diagnosis

The repeatable failure is in the live 80 Hz neutral PCM measurement path, but the available instrumentation does not yet distinguish among:
1. a real production low-frequency routing/response defect;
2. a test fixture/source-start or capture alignment problem;
3. an observer/projection implementation problem.

The failure is not caused by a 44.1-vs-48 kHz difference or the 4× CPU profile: all four produce essentially the same result. The 40 ms AnalyserNode diagnostic is insufficient evidence to select among the three causes.

### Next diagnostic work — no speculative DSP edits

1. Add a fixture self-check before playback: project the actual AudioBuffer samples over the intended 80 Hz window and assert the known 0.035 amplitude.
2. Capture the raw AudioBufferSourceNode output and master output concurrently with the existing AudioWorklet PCM tap, or attach diagnostic analysers before playback and warm them for at least one complete FFT window. Do not use the current 40 ms / 8192-frame analyser reading.
3. Record `source.start()` offset, `startAt`, actual context frame at start, `sourceDeck.startOffset`, and capture `armFrame`; verify the capture projection's phase/time origin against the actual source offset.
4. Measure the signal at the raw source, after `channelLow`, after the low crossover, after `bassLp`, after `bass`, and at master output using one consistent capture/timebase. Identify the first boundary with material loss.
5. If the source tap is already wrong, repair the fixture/playback/capture test. If the source is correct and a production node first loses the tone, fix that production route and add a targeted rendered-PCM regression.
6. Rerun the exact four-profile matrix. Do not relax the ±0.45 dB threshold or alter production DSP until the first failing boundary is established.

**No production DSP change made.** PR #8 remains draft/open/unmerged and `main` untouched. Stage 1 remains NOT PASSED; Stage 2 Detection and Stage 3 DJ Technique Intelligence remain blocked.


## Follow-up study — low-EQ CI failure and test-isolation audit — 2027-01-02

**Repository inspection:** PR #8 remains open/draft/unmerged. Its current head is `d742652c2dbc45aefdceb8286c8c4d98ae9a191e`. The documentation branch is separate; this update changes documentation only.

### Exact completed CI evidence

Run [#53251907599](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53251907599), job `164910903437`, tested the exact PR #8 head above and completed with failure.

- Steps 1–16 passed: setup, typecheck, unit tests, production build, Chromium, crossover render, PCM calibration, observer comparison, topology measurement, primary Phrase Fade capture, readiness A/B and artifact upload.
- Steps 17–20 failed in the same production-engine browser test: default, explicit 44.1 kHz, explicit 48 kHz and 4× CPU-emulated profiles.
- The first failing assertion is the 80 Hz low-band neutral reconstruction. Expected `-2.499 dB ±0.45 dB`; measured `-85.421 dB` (default and explicit 44.1 kHz), `-86.172 dB` (48 kHz), and `-85.313 dB` (4× CPU).
- The browser test stops at this first assertion. Later EQ bands, manual-reverb PCM checks and disposal checks are not reached in those invocations. Do not describe the four profiles as four separate defects.
- Readiness A/B completed: all 20 scheduled transition windows were contiguous; full armed-capture continuity was 1/5 immediate, 10/10 readiness-gated, and 1/5 delayed. This is observer-capture evidence in Chromium, not proof of physical programme-output continuity.

### New, independently verified test-isolation weakness

The browser test creates one long-lived `DjAudioEngine` with `getNextTransitionPlan: () => plannedNext`. The test assigns `plannedNext` to a real plan in the earlier Mix Now fixture. A full scan of the test file finds no subsequent assignment clearing it before the production EQ fixture.

The production engine's loop ticker runs every 60 ms and calls `checkAutoTransition()` while playback is active. The EQ fixture then declares `duration: 2` seconds but injects an AudioBuffer only 1.5 seconds long. The production `fireAtSec()` cap is `buffer.duration - 6`, which evaluates to **−4.5 seconds** for this fixture. If the stale plan is available in the buffer cache (or becomes available after warming), the transition due condition is immediately satisfied for a playing fixture. The auto-transition path can then prepare key-lock and/or begin a real transition while the test is attempting to measure neutral EQ.

This is a **confirmed isolation defect in the test setup** and a credible confound. It is **not yet proven to be the direct cause** of the −85 dB measurement. Do not change production transition logic on this evidence alone.

### Why the current route diagnostic cannot localise the loss

The test attaches each `AnalyserNode` only about 40 ms before reading it, with `fftSize = 8192`. The nominal full observation window is about 186 ms at 44.1 kHz and 171 ms at 48 kHz. The analyser therefore has not received a full new window after attachment. Its near-identical ~(1.8\times10^{-6}) readings from raw source through master are not valid evidence that all stages are silent, nor can they identify the first faulty node.

The main PCM capture is frame-contiguous and its projection window is within the capture, but the source/observer phase origin still needs an independent fixture self-check and a concurrent source-to-master measurement using one frame clock.

### Narrow next diagnostic sequence — no speculative DSP change

1. Make the EQ test genuinely independent of auto-transition: use a dedicated engine whose transition-plan callback always returns `null`, or otherwise clear and assert the plan is null for the entire EQ measurement. A fresh isolated engine is preferable if it can reuse the existing production graph construction without duplicating DSP.
2. Make fixture metadata and AudioBuffer duration agree, and use a buffer comfortably longer than the engine's six-second mix-out safety margin. Assert both values before playback.
3. Before playback, calculate the 80 Hz component directly from the injected AudioBuffer samples and assert the expected amplitude/phase for both channels.
4. Capture source and master concurrently using frame-aligned PCM taps; if intermediate graph boundaries are needed, use pass-through worklet taps with a shared frame origin, or warm each analyser for at least one full `fftSize` window before reading.
5. Log the actual source start frame/time, source offset, playback rate, capture arm frame, selected deck, transition state and transition-plan state for every measurement.
6. Re-run the focused low-band neutral test first. Only after it is isolated and repeatable should the complete four-profile matrix be run.
7. Preserve the existing ±0.45 dB threshold unless a valid calibrated baseline proves it wrong. Do not alter `FLAT_Q`; its −3.0103 dB value is intentional under Web Audio Q-in-dB semantics.

### Gate and scope

No production code, DSP, PR metadata, merge state or `main` branch was changed in this study. The next code change should be a narrowly scoped test-harness isolation correction, followed by a focused reproducer. Stage 1 remains **NOT PASSED**. Stage 2 detection and Stage 3 DJ technique intelligence remain blocked. PR #8 remains draft/unmerged.


### Causal-path detail from source inspection

A second pass through the exact PR #8 source confirms the isolation risk is not merely a stale variable in an inactive test scope:

- The shared engine callback returns `plannedNext` directly. The earlier Mix Now fixture assigns a real plan, and the only assignments in the browser test are the initial `null` declaration and two assignments to real plans; there is no reset to `null` before the EQ test.
- `playTrack()` calls the same callback for the incoming fixture and starts the engine's 60 ms loop ticker. The ticker calls `checkAutoTransition()` on every tick.
- The EQ test's fixture metadata says 2 seconds while its injected buffer is 1.5 seconds. `fireAtSec()` uses the buffer duration and subtracts a 6-second safety margin, yielding −4.5 seconds. For any non-looping active fixture, the scheduler's due check is therefore immediately true once the stale next-track buffer is available.
- When due, the real `executeTransitionInternal()` path sets transition state and calls `neutralizeCrossfaderForTransition()`, which changes both deck crossfader gains to 1, before scheduling the technique's gain/EQ automation. That is a real graph/state mutation during what is intended to be a neutral-EQ measurement.
- The fixture is measured repeatedly through `playTrack()`; each call restarts the ticker while the stale callback remains active. The first measurement can therefore be contaminated before the 950 ms sample window completes.

This establishes a concrete route by which the test can invoke an unrelated transition during EQ measurement. It still does not establish that this is the sole or direct cause of the near-silent −85 dB projection. The next focused run must prove the isolation correction before drawing a production-DSP conclusion.

**Test-harness repair acceptance:** assert that the EQ engine's transition-plan callback returns null throughout each measurement; assert `isTransitioning === false` and `preparing === false` immediately before and after capture; assert fixture `track.duration` matches `AudioBuffer.duration`; and record whether any transition automation writes occur during the measurement. Keep a regression that deliberately supplies a stale plan to a separate scheduler test, rather than allowing it to leak into the EQ fixture.


## Test-isolation correction committed; exact-head CI running — 2027-01-02

A narrow **test-only** correction has now been committed to PR #8:

- Commit: [`f9f7394`](https://github.com/FakeGuru69/DJ-Mix/commit/f9f7394612778e96b804ee1c6d9dee2a99397b54)
- Full SHA: `f9f7394612778e96b804ee1c6d9dee2a99397b54`
- Branch: `feat/stage1-channel-eq-reverb-controls`
- No production DSP or transition implementation was changed.

The production EQ PCM test now clears the stale shared transition plan before its fixture, asserts no plan / no active transition at the beginning and end of each measurement, aligns the fixture's declared duration with its injected AudioBuffer (12 seconds), and warms its 8192-frame diagnostic analysers for at least one full window before reading. The intent is to isolate the measurement and make the route diagnostic meaningful; these changes are **not yet validated** until CI completes.

GitHub Actions run [#53254711656](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53254711656) was confirmed to target the exact new head. At the first poll, job `164919808122` was in progress at Node setup; dependency install and all subsequent checks were pending. No test outcome is claimed. A Vercel status reported a build-rate limit, which is separate from the GitHub Actions verdict.

**Next:** let run #53254711656 finish; inspect all steps and the lifecycle assertion / route diagnostic. If the focused EQ measurement still fails, use the now-warmed route taps and no-transition assertions to identify the first failing boundary. Do not widen thresholds or change production DSP without that evidence.

Stage 1 remains **NOT PASSED**. Stage 2 and Stage 3 remain blocked. PR #8 remains draft/unmerged; `main` remains untouched.


### CI poll — early checks passed

Run [#53254711656](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53254711656), exact head `f9f7394612778e96b804ee1c6d9dee2a99397b54`: locked dependency install, TypeScript typecheck, unit tests and production build have passed. The browser test runner installation is in progress; Chromium and all browser/PCM checks remain pending. This is an early partial result only, not an audio-engine test pass. No additional code was pushed while the workflow was running.


### Follow-up result: test isolation correction was insufficient — run still active

A later poll of [run #53254711656](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53254711656) confirms the revised exact-head commit `f9f7394612778e96b804ee1c6d9dee2a99397b54` has:

- Passed typecheck, unit tests, production build, Chromium crossover render, PCM calibration, observer comparison, topology measurement, phrase-fade capture and readiness A/B.
- Failed the full lifecycle browser invocation, the explicit 44.1 kHz invocation and the explicit 48 kHz invocation.
- Still been running the 4× CPU mobile-emulation invocation at the time of this update.

The test-isolation change therefore **did not make the complete production-engine verification pass**. The run's failure log was not yet available through the job-log endpoint while the job remained active. Do not infer that the original −85 dB assertion is still the failing assertion; the exact new failure message and the warmed route readings must be retrieved from the completed job log.

**Next diagnostic gate:** wait for the mobile-emulation step and job to finish, then retrieve the complete job log. Compare the first assertion and route-tap values across the three completed invocations. If the 80 Hz assertion remains, the warmed taps can now be used to locate the first failing boundary; if the first assertion has moved, diagnose that new assertion separately. Do not add another broad code patch before reading the log.

No further source code was changed in this follow-up. Stage 1 remains **NOT PASSED**. PR #8 remains draft/unmerged.


## Established Web Audio test references — 2027-01-02

The test-engine research now explicitly references established systems rather than proposing a new generic framework:

- **W3C Web Platform Tests (WPT):** primary Web Audio API conformance corpus, including AudioBufferSourceNode, AudioParam, AudioWorklet, BiquadFilterNode, GainNode, DelayNode, ConvolverNode and OfflineAudioContext cases.
- **Google Chrome Web Audio Test Suite:** Playwright CI plus an interactive Live Suite; its 2024 project write-up says WPT Web Audio tests were ported into the suite. Its current package manifest has the generic `test` script disabled due to an upstream issue, so it is a design/source reference, not a dependency assumed to be green.
- **Chromium WebAudio tests:** rendered-audio comparison against expected WAV baselines; useful model for known-signal and PCM regression tests.
- **Tone.js:** reference for musical transport/scheduling design only; not a verification suite and not a reason to replace DJ-Mix.
- **Google AudioWorklet recorder examples:** capture implementation reference. Retain DJ-Mix's existing bounded PCM tap unless independent calibration exposes a defect.

Detailed study and adoption policy: [Established Web Audio test systems](research/ESTABLISHED_WEB_AUDIO_TEST_REFERENCES.md).

### Next work, revised

1. Inspect relevant WPT cases/helpers for AudioBufferSourceNode scheduling, AudioParam automation, BiquadFilter/Gain/Delay/Convolver and AudioWorklet capture/lifetime.
2. Inspect the Google suite's actual Playwright templates, Live Suite, runner and PCM recorder source at a pinned revision; decide what can be reused directly without adding another framework.
3. Independently calibrate the existing PCM tap with a minimal known-sine source → unity gain → destination test, compared against OfflineAudioContext.
4. Prove the measurement detects negative controls (disconnected source, zero gain, stopped source) before using it to diagnose production graph output.
5. Use a fresh engine/context for each test unless cross-operation lifecycle state is the explicit subject.
6. Re-run the production source path only after fixture/playback/capture controls pass; do not change EQ/DSP based on the current near-zero source-tap result.

**Gate unchanged:** Stage 1 audio engine NOT PASSED. Stage 2 detection and Stage 3 DJ technique intelligence remain blocked. PR #8 remains unmerged; `main` untouched.


## Important test-harness diagnosis — 2027-01-02

A source-level audit found that both the production EQ PCM estimator and its 80 Hz route diagnostic solve a least-squares sine/cosine fit, then incorrectly divide the fitted amplitude by `N/2` a second time. The least-squares coefficients are already amplitude estimates; the extra `2/N` factor predicts approximately `0.00000854` from the known `0.035` test tone with an 8192-sample window. This closely matches the reported source-tap reading of `0.00000852`.

This is a strong, quantitatively matching test-measurement defect. It explains why the signal appeared almost absent at the source and stayed similarly small downstream. It is **not** evidence of a production EQ fault. The existing PCM capture worklet is not implicated by this estimator error.

Detailed derivation and corrective test plan: [Established Web Audio test systems — critical estimator finding](research/ESTABLISHED_WEB_AUDIO_TEST_REFERENCES.md#critical-audit-finding--existing-eq-measurement-normalises-twice).

**Next:** correct the estimator, add independent known-sine tests across phase/frequency/sample-rate/window length plus silence and zero-gain negative controls, then rerun the exact PR #8 head and inspect all route taps. Keep production DSP unchanged until the corrected measurements show a reproducible engine defect.

**Gate unchanged:** Stage 1 NOT PASSED; Stage 2 and Stage 3 remain blocked. PR #8 remains unmerged; `main` untouched.
