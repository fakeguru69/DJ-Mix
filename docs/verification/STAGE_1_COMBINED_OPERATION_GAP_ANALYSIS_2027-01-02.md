# Audio Stage 1 — Combined-operation verification gap analysis
Date: 2027-01-02
Candidate: `test/loop-boundary-transient-diagnostics`
PR: #20 (draft; unmerged)

## Decision

**Stage 1 remains open.** The latest completed baseline run (53288865742) passed its individual-operation browser matrix and readiness A/B diagnostics. This is useful evidence for engine lifecycle, low-EQ settings, manual reverb send levels, phrase-fade rendering, and capture instrumentation. It does not establish that simultaneous controls preserve their intended signal behaviour.

No production DSP change is justified by the evidence currently available. The earlier one-quantum capture gaps in EQ and reverb runs were not reproduced in the later full matrix. The readiness experiment shows that capture arming before stable contiguous AudioWorklet callbacks can produce misleading full-capture gaps, while transition windows themselves remained contiguous. This is evidence for a capture-start/readiness boundary problem, not proof that every historical gap was observer-only or that physical output never glitched.

## Evidence boundary

- Individual-operation browser checks passed at default, 44.1 kHz, 48 kHz and 4x CPU-emulated profiles in run 53288865742.
- The readiness A/B artifact contains 20 trials: 10/10 warm-up plus 128-contiguous-callback gated captures were fully contiguous after arming; immediate and delayed-attach cohorts had armed capture gaps in all five trials each. All 20 scheduled transition windows were gap-free.
- Phrase-fade PCM evidence previously passed with 493,440 stereo frames, zero dropped frames, and both fade directions checked.
- Standard-loop periodicity evidence passed its existing 5% steady-state RMS-difference criterion. That criterion is not a click-free entry/release criterion.
- Chromium 4x CPU throttling is not a physical-phone test. The physical-device checklist remains unexecuted.
- PlaybackStats underrun telemetry is unsupported in the tested Chromium environment; PCM capture continuity is not proof of audible output continuity.
- The code commit 7b8c1d5 (concurrent low-EQ command during phrase fade) did **not** receive a completed CI result: run 53290260872 was cancelled when the next commit was pushed. Cancellation is not a test failure and is not a pass.
- The current branch-head run for 19a50c3 is 53290276047. At this report update, both jobs are still in progress: typecheck, unit tests and production build have passed; the core browser job is at production crossover rendering; the separate readiness A/B job is running its 20-trial experiment. No result is inferred for unfinished steps.

## Why the next failures may occur

1. **Shared control scheduling:** two automation sources can target the same AudioParam or graph edge. A test that exercises each control separately will not expose ordering, cancellation, or overlapping-ramp defects.
2. **Gain staging and masking:** EQ boosts plus crossfade gain can clip or create an unintended loudness dip even when each control is correct alone.
3. **Effect routing:** Echo Out must attenuate the dry path while preserving the intended wet feedback/repeat tail. Fade automation can accidentally mute the return or leave it audible indefinitely.
4. **Loop/effect interaction:** a loop boundary transient must be measured separately from reverb-tail energy. A single maximum-sample-jump metric over the whole window would conflate those sources and can create a false failure.
5. **Capture validity:** every fixture must establish readiness before arming, then independently assert no dropped frames, no gap/overlap, no telemetry overflow, and exact expected frame count. A passing capture-integrity gate is necessary but not sufficient for sound-quality acceptance.

These are risks and hypotheses, not claims that the current engine has those defects.

## Required combined-operation fixtures

### C1 — Low EQ + phrase fade

- Render two deterministic, non-identical deck fixtures through the production graph.
- Apply a known low-band setting to the outgoing deck while executing phrase fade in both directions.
- Capture deck-isolated and master PCM, or use independently routed reference taps that do not alter the production path.
- Assert: outgoing/incoming master envelopes are monotonic within a documented tolerance; low-band response matches the single-operation reference; the untouched deck remains within its reference tolerance; no clipping; no capture gaps, overlaps, truncation or telemetry overflow.
- Include neutral, +6 dB and -12 dB EQ cases; do not assume exact dB from broadband RMS. Measure the low-band response with a deterministic low-frequency probe and a separate out-of-band control.

### C2 — Echo Out + phrase fade

- Use a deterministic transient/impulse-like source followed by silence so dry and repeat windows are separable.
- Trigger Echo Out on the outgoing deck while the phrase fade progresses and the incoming deck continues.
- Assert: outgoing dry energy decays according to the fade; wet repeat windows remain measurable and decay within the effect's configured feedback envelope; incoming deck continuity and level stay within its solo reference; no stale wet tail after the specified drain window; no capture-integrity failure.
- Retain a negative control with sends/feedback disabled. Do not use a single aggregate RMS value that merges dry and wet regions.

### C3 — Manual reverb + loop

- Run a deterministic loop fixture with manual reverb send at zero and at a non-zero value.
- Capture a pre-entry baseline, loop steady state, entry boundary, release boundary, and a separate reverb-tail drain window.
- Assert: loop period and steady-state periodicity remain within the existing reference; the reverb return is present only when enabled and decays after release; capture is contiguous; entry/release transient metrics are reported separately from tail energy.
- Do not add a universal transient threshold until the metric is correlated with listening-validated fixtures across representative material. Establish baseline distributions and retain raw PCM for review.

## Execution matrix and gate

Run C1–C3 at:
- default sample rate;
- 44.1 kHz;
- 48 kHz;
- Chromium 4x CPU emulation.

Each profile must use the stable readiness gate (1,000 ms warm-up plus 128 contiguous callbacks) before capture arming. Each fixture must report sample rate, frame count, channel count, exact automation times, capture arm frame/callback, gap and overlap ranges, dropped frames, overflow/truncation flags, relevant RMS/band-energy windows, peak level, and pass/fail reason.

A failed sound-behaviour assertion with a valid contiguous capture is an engine/automation investigation. A capture-integrity failure is an instrumentation/readiness investigation first; do not silently retry it into a pass. Preserve both the failed and rerun artifacts.

## Fix policy

- Do not change production DSP to address a test-harness-only capture-start failure.
- Do not relax zero-drop capture integrity or existing signal-response tolerances to obtain green CI.
- If C1/C2 exposes shared automation cancellation or ordering, fix the specific AudioParam scheduling/lifecycle path and add a deterministic regression test.
- If C3 exposes loop-boundary discontinuity, first localize it to loop scheduling, source phase/offset, or effect-return routing using the separate taps; only then change the responsible production path.
- No Stage 1 sign-off until combined-operation fixtures pass and the physical-device checklist has actual evidence for supported target platforms.

## Work order

1. Implement C1 and verify the signal measurements against single-operation controls.
2. Implement C2 and verify dry/wet separation and incoming-deck continuity.
3. Implement C3 and separate loop boundary metrics from effect-tail energy.
4. Run the full four-profile matrix and inspect raw PCM for every failure.
5. Complete physical-device checks.
6. Only after Stage 1 sign-off, proceed to detection-engine robustness, then DJ technique logic.

This report records the current verification gap and the acceptance contract. It does not claim that combined fixtures have already been implemented or passed.

## C1 implementation progress — 2027-01-02

The existing production deck-pair PCM diagnostic now applies a real outgoing-deck low-EQ command (+6 dB) 1.25 seconds after the phrase-fade start, while the fade is active. It verifies that the engine retains the commanded per-deck EQ state and records the actual AudioContext application time alongside the independent deck envelope and capture-integrity metrics. This runs the control and transition concurrently on the production graph, rather than merely testing each control in isolation.

**Scope limitation:** this is an integration diagnostic, not full EQ-response acceptance. The current fixture does not yet calculate a calibrated low-band/out-of-band spectral ratio against a neutral reference. It must not be cited as proof that the +6 dB response is acoustically correct. The next C1 step is a deterministic spectral reference fixture and explicit response tolerance. The capture-integrity and deck-envelope checks remain necessary but are not substitutes for that spectral check.

The code change is committed in `7b8c1d5416c7d1b0c84840f2e4e74d31c1e3cce6`. Its workflow run 53290260872 was cancelled by a subsequent push before the jobs could complete. The documentation commit `19a50c37a2e378116e5fdf2dab51c9eb36620ec3` triggered run 53290276047, which is still in progress at the time of this update. The cancelled run is not counted as validation; the new run must complete before the code is treated as CI-verified.

## Follow-up diagnosis — existing EQ spectral coverage vs combined-operation coverage

A review of `scripts/verification/audio-engine-browser-entry.ts` confirms that the repository already has a deterministic single-operation EQ response test. It renders 80 Hz, 1 kHz and 10 kHz sine fixtures through the production channel-EQ graph; compares neutral, +6 dB and -12 dB measurements on both channels; and applies ±0.45 dB neutral and ±0.55 dB boost/cut tolerances. Therefore, C1 should **reuse or reference this established measurement method**, not add a second unrelated EQ calibration suite.

The remaining C1 gap is narrower: the current concurrent deck-pair diagnostic uses the production demo programme, applies +6 dB low EQ during the active phrase fade, and checks the internal EQ state plus deck-isolated envelope/capture integrity. It does not yet prove the spectral response while the fade automation is active, nor does it include a neutral/boost/cut comparison under that simultaneous condition. The next implementation should add a deterministic tone/multitone deck fixture to the *combined* transition path and measure the target-band component from the outgoing deck tap before, during and after the EQ command, with an out-of-band control and both transition directions. The existing single-operation tolerances are a starting reference, but combined-path tolerances must account for the time window and fade envelope rather than blindly comparing broadband RMS.

### Historical capture failure interpretation

An older 48 kHz browser matrix run (53285862405) failed at the first production low-EQ neutral capture with exactly 128 dropped frames. The assertion failed before any EQ-response delta was calculated. Later completed baseline run 53288865742 passed the low/mid/high EQ neutral, +6 dB and -12 dB PCM checks at default, 44.1 kHz, 48 kHz and Chromium 4x CPU emulation. This supports a non-repeatable capture-integrity/readiness issue in that earlier run, not a demonstrated 48 kHz EQ DSP response defect. Preserve the failure as historical evidence; do not call it fixed at the DSP level or discard it.

### Current workflow checkpoint

Run 53290400155 for commit 4bc36478 is still in progress. At the latest job inspection, typecheck, unit tests, production build, production crossover render and bounded raw PCM calibration had passed. The same-context production observer comparison was running; the independent readiness A/B 20-trial job was also running. No later steps or final result are claimed here.

### Workflow checkpoint — 2027-01-02, run 53290603195

Run 53290603195 is executing against head `3fa00b24f2d061931422494f5bb87eb430fb5b49`. At the latest inspection:

- Typecheck, unit tests and production build: passed.
- Production crossover render and bounded raw-PCM calibration: passed.
- Same-context production observer comparison and no-copy topology measurement: passed.
- Stable-readiness production phrase-fade capture and artifact upload: passed.
- The 44.1 kHz engine profile: running; 48 kHz and 4x CPU-emulation profiles: pending.
- Independent 20-trial readiness A/B job: running; its artifact is not yet available.
- Overall workflow: in progress; no overall CI pass is claimed.

The C1 implementation boundary was rechecked in `production-transition-pcm-browser-entry.ts`: the current deck-pair capture taps each deck's post-chopper signal into separate stereo channels, then issues a +6 dB low-EQ command 1.25 s after the scheduled fade start. It currently measures broadband per-deck RMS envelopes and verifies the internal EQ state. A deterministic spectral fixture cannot be bolted onto those envelope measurements without changing what the capture means: it must preserve independent deck isolation, ensure the fixture reaches the production channel-EQ graph (not a parallel test-only path), and use frequency-selective windows with a fade-envelope reference. The existing calibrated single-operation EQ test is the correct calibration reference. Until that fixture is implemented and measured, C1 remains open; the current concurrent command check is not spectral acceptance.

No production DSP change is justified by the evidence collected so far. The observed historic 128-frame failures are capture-integrity failures that precede EQ response calculation, while later baseline profiles passed. The active CI run is the next evidence checkpoint, not a fix by itself. Keep the readiness gate and zero-drop acceptance strict; do not suppress or reclassify captured gaps as harmless without trace-level proof.

### CI cancellation root cause and workflow correction — 2027-01-02

Run 53290603195 did not finish: it was cancelled while the 44.1 kHz profile and the independent readiness A/B experiment were running. The workflow configuration used a concurrency group with `cancel-in-progress: true`. Each push to the same branch therefore cancelled the active multi-profile run; repeated documentation/checkpoint commits during verification were enough to prevent a complete matrix. This is a CI orchestration defect, not evidence of an audio-engine test failure.

Corrected `.github/workflows/ci.yml` to `cancel-in-progress: false` (commit `9ced90a3e01e8e20862e2666dc118934918126a4`). A new push no longer terminates an active run in the same concurrency group. GitHub may retain only the newest pending run, but the active verification should be allowed to finish. Avoid further pushes to this branch until the replacement matrix completes, except for a demonstrated blocking defect.

Before cancellation, run 53290603195 had passed typecheck, unit tests, production build, crossover rendering, bounded raw-PCM calibration, same-context observer comparison, no-copy topology measurement, and the stable-readiness phrase-fade capture. The 44.1 kHz step had started but was cancelled; 48 kHz and 4x CPU-emulation were skipped. The readiness A/B job was also cancelled during its trial step, although its artifact upload step completed. This run is therefore **cancelled / incomplete**, not passed.

The previous checkpoint text above is a historical snapshot of what was running at that time. This section supersedes its in-progress status. The next CI run must complete all profiles and produce the readiness A/B artifact before the capture-readiness hypothesis can be strengthened or weakened.


### Loop PCM capture-readiness correction — 2027-01-02

Workflow run 53291194856 completed with failure in the Chromium 4x CPU-emulation profile. The failure was not in typecheck, unit tests, production build, crossover rendering, the earlier PCM calibration/observer checks, lifecycle checks, or the 44.1/48 kHz engine profiles. The failing assertion was the standard-loop entry/wrap/release diagnostic's strict capture-integrity check: 119,552 captured frames with 128 dropped frames.

Inspection of `scripts/verification/audio-engine-browser-entry.ts` found that the loop-boundary tap and the separate steady-state loop-periodicity tap were armed after only a 250 ms warm-up and 32 contiguous callbacks. That was weaker than this report's Stage 1 gate of 1,000 ms warm-up plus 128 contiguous callbacks. Under 4x CPU emulation, this leaves a plausible capture-start readiness race. It is a test-instrumentation configuration defect; the evidence does not establish an audible loop dropout or a production loop/DSP defect.

Corrected both standard-loop PCM captures to require **1,000 ms warm-up and 128 consecutive callbacks** before arming. The hard assertion remains unchanged: the capture must be contiguous, have exactly zero dropped frames, and not exceed its limit. No gap is ignored, no retry is used to turn a failure into a pass, and no production DSP code was changed.

Commit: `4a5c0b29d733dbfc65995f314c6757648fff7048` (`test: use full PCM readiness gate for loop diagnostics`).

**Validation status:** this is a reasoned instrumentation correction, not yet a verified fix. The prior failing run remains recorded as failed. A new workflow run must complete the loop diagnostics at default, 44.1 kHz, 48 kHz and 4x CPU emulation before this correction can be accepted. If 128-frame gaps recur after the full readiness gate, inspect the raw PCM callback telemetry and independent timeline probe to determine whether the remaining defect is capture observer scheduling or a real output-path discontinuity. Stage 1 remains open.


### Loop PCM readiness correction — completed validation — 2027-01-02

The replacement workflow run **53292233521** completed successfully on branch head `98e9707ec9451425233c7ae595513b6e15b34e26`. Both jobs passed:

- Typecheck, unit tests and production build.
- Production crossover render and bounded raw-PCM calibration.
- Same-context observer comparison and no-copy topology measurement.
- Stable-readiness phrase-fade capture and artifact upload.
- Engine lifecycle checks.
- Default, 44.1 kHz, 48 kHz and Chromium 4x CPU-emulation profiles.
- Independent AudioWorklet readiness A/B diagnostics (20 trials).

The previously failing 4x profile now passes with the loop diagnostic and steady-state loop-periodicity captures using the full 1,000 ms / 128-contiguous-callback readiness gate. The zero-drop, contiguous-capture and limit assertions were not weakened. The correction is therefore **verified as a browser-test instrumentation fix across the configured CI matrix**.

This result does not retroactively erase run 53291194856, does not prove that every historical 128-frame gap was observer-only, and does not establish physical output continuity or click-free loop entry/release. Chromium CPU emulation is not physical-phone validation. No production DSP change was made.

**Current decision:** the loop readiness correction is closed for the tested CI profiles. Audio Stage 1 remains open. C1 still lacks calibrated spectral-response acceptance while EQ and phrase-fade automation run simultaneously; C2 still lacks combined Echo Out + fade PCM acceptance; C3 still lacks combined manual-reverb + loop transient/tail acceptance. Continue with C1, using the existing calibrated production-EQ tone method as the reference and preserving strict capture integrity. Do not claim the existing concurrent +6 dB state check is spectral proof.

### C1 analyser-tap failure: second diagnostic correction — 2027-01-02

The first analyser-based C1 revision (cd557fe85e6a8109f11c47314e6e89fdc33d155a) still failed its combined EQ diagnostic in run **53295715819**. The uploaded trace is materially different from the earlier post-chopper failure:

- The independent master-output phrase-fade capture is contiguous: **494,336 frames at 44.1 kHz**, zero dropped frames, no gap ranges, and a contiguous transition window of **170,710 frames / 3.871 s**.
- The failure occurs only in the added channel-low spectral fixture: `combined EQ spectral fixture is silent or produced non-finite target/control measurements`.
- This does not demonstrate a production phrase-fade dropout. The strict master PCM capture remains healthy in this run; C1 spectral acceptance is still not met.
- The analyser branch was connected through a gain node whose gain was exactly zero. That is a plausible browser-backend graph-pruning / non-rendered-observer cause, but the trace did not preserve the raw analyser amplitudes, so the root cause was not proven.

Correction committed as **6574a2a794c44aa57b9e3116a6f11073f7c51016**:
- Change the analyser sink from exact zero to **1e-6** (−120 dB), so the diagnostic branch remains render-connected without creating an audible duplicate.
- Average three fresh 8192-frame time-domain analyser windows, separated by 40 ms, instead of trusting a single read.
- Include all six raw target/control amplitudes, active EQ state, sample rate, FFT size and context time in the failure message, so a further failure is diagnosable rather than collapsing to a generic “silent fixture” message.
- Preserve the production EQ tap location before bass-swap/fade gain, both transition directions, spectral tolerances, and strict independent PCM integrity checks.

**Validation:** pending. This is a diagnostic-path correction based on a plausible cause, not yet a verified fix. Do not mark C1 accepted unless the new workflow passes the spectral checks in both directions and the applicable sample-rate/CPU profiles. Do not infer physical-device behaviour from Chromium CI.


### Phrase-fade C1 timing root cause and correction — 2027-01-02

Run **53297031763** completed with overall failure. The latest artifact and the production scheduler source now identify the exact C1 cause.

**Why the combined EQ reads returned zero:** the test treated `internal.transitionDurSec` as the phrase-fade's bass-handover / outgoing-ramp start. In `src/audio/djAudioEngine.ts`, the actual schedule is:
- `hitCtx = transitionStartCtx + rawDur`;
- for `phrase_fade`, the outgoing gain ramp runs from `hitCtx` through `hitCtx + 4 * beatSec`;
- `endAfter = rawDur + 4 * beatSec`;
- the engine then stores `transitionDurSec = endAfter` and stops/resets the outgoing deck at `transitionStartCtx + endAfter`.

The diagnostic had sampled at `startCtx + transitionDurSec + offsets`, i.e. after the four-beat ramp and after outgoing source teardown. The baseline was valid before the transition, while boost/cut target and control amplitudes were all zero after teardown. This explains the trace without evidence of an EQ DSP defect or analyser-backend defect.

**Correction committed:** `17ef18c68cc92f2fefb29682503b918445877b26` (`test: measure phrase-fade EQ inside outgoing ramp`).
- Derive the four-beat ramp start from the engine's actual scheduled bar count and total technique lifetime: `beatSec = transitionDurSec / (scheduledBars * 4 + 4)`; `rampStart = transitionStartCtx + transitionDurSec - 4 * beatSec`.
- Schedule +6 dB at rampStart + 0.15 s and measure at +0.50 s.
- Schedule -12 dB at rampStart + 0.90 s and measure at +1.25 s.
- Record the derived ramp start/end and beat period in diagnostic metrics.
- Fix the TypeScript diagnostic access by explicitly narrowing the private deck EQ state in the failure payload. The exact compiler error was TS2339 at line 748: `eq` was not present on the intentionally narrow local deck type.
- Keep existing calibrated response tolerances, both A→B and B→A directions, and strict zero-drop capture assertions. No production DSP code or tolerances changed.

**Run 53297031763 results:** typecheck failed on the above TS2339 and therefore unit tests/build were skipped. The phrase-fade combined diagnostic also failed due the timing mistake described above. Production engine lifecycle passed; 44.1 kHz, 48 kHz and Chromium 4× CPU-emulation engine profiles all completed successfully. The independent readiness A/B job failed its strict full-capture criterion.

### Readiness A/B experiment result — run 53297031763

The 20-trial artifact distinguishes full armed-capture integrity from scheduled transition-window integrity:

| Setup | Full armed-capture integrity | Transition-window integrity |
|---|---:|---:|
| Immediate attach | 0/5 | 5/5 |
| 1 s warm-up + 128 contiguous callbacks | 9/10 | 10/10 |
| 3 s delayed attach | 1/5 | 5/5 |

All 20 scheduled phrase-fade transition windows were contiguous with zero transition-window gap frames. However, the stronger readiness gate still had one full-capture 128-frame gap, and a 3 s delay was not a monotonic improvement. The readiness hypothesis therefore explains much of the observed capture-boundary sensitivity but does not establish a deterministic full-capture fix. Keep zero-drop criteria strict; inspect the offending gated trial's callback telemetry against its arm/readiness frame before making another readiness change.

**Current status after correction:** C1 remains unaccepted pending a new full CI run for commit `17ef18c68cc92f2fefb29682503b918445877b26`. Audio Stage 1 remains open. C2 (Echo Out + phrase fade) and C3 (manual reverb + loop) remain unimplemented combined-operation acceptance tests. Physical-device validation remains outstanding.


### C1 corrected combined EQ + phrase-fade result — 2027-01-02 (44.1 kHz)

The corrected production browser diagnostic in run **53298411322**, code commit `17ef18c68cc92f2fefb29682503b918445877b26`, now passes its actual combined-operation spectral checks in both directions at 44.1 kHz. This is measured from the uploaded trace `production-phrase-fade-trace.json`, not inferred from the workflow step alone.

| Measurement | B → A | A → B |
|---|---:|---:|
| +6 dB low-EQ measured relative response | +5.8249 dB | +5.8317 dB |
| −12 dB low-EQ measured relative response | −11.6008 dB | −11.5579 dB |
| 1 kHz control delta at boost | +0.0210 dB | +0.0171 dB |
| 1 kHz control delta at cut | −0.0203 dB | −0.0255 dB |
| Independent deck-pair PCM frames | 768,640 | 766,464 |
| Dropped frames | 0 | 0 |
| Contiguous | yes | yes |

Acceptance tolerances remain ±0.75 dB on the 80 Hz target and ±0.35 dB on the 1 kHz control. Both directions pass with margin. The measurements occur about 0.158 s after the derived four-beat outgoing ramp start for boost and about 0.907 s after it for cut, before the ramp end / source teardown. This confirms that the prior zero measurements were caused by the diagnostic sampling after outgoing-deck stop/reset; it does not indicate a production EQ defect.

The independent master phrase-fade PCM artifact also reports 493,824 frames at 44.1 kHz, zero dropped frames, no gap ranges, no telemetry overflow, and a contiguous transition window (170,710 frames / 3.871 s). Its callback telemetry records a 512-frame gap before the capture was armed; the armed capture begins at frame 58,752 after readiness and is itself contiguous. This is consistent with the current gate excluding pre-arm observer startup from the captured programme; it is not evidence of a gap in the scheduled transition output.

**Scope limitation:** only the 44.1 kHz browser diagnostic artifact has been inspected and accepted here. Run 53298411322 is still in progress through the remaining lifecycle and 44.1/48 kHz/4× CPU profile steps; do not extend this C1 result to those profiles or physical devices until they complete. C1 is provisionally accepted at 44.1 kHz only. C2 and C3 remain open.
