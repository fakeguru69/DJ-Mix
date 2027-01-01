# Transition Technique Envelope Acceptance Matrix

Status: partial automated schedule-level coverage is now implemented for seven techniques; no technique is accepted by this document until rendered PCM and the full acceptance assertions pass.

## Purpose

The Stage 1 audio-engine gate must establish that every implemented transition schedules the intended signal envelope, starts at the intended programme level, hands bass/mids/filters over at the intended musical point, and aborts without stale automation or a click. A working button or a successful transition callback is not sufficient.

This is an audio-engine verification task, not a redesign of DJ technique selection. Do not change a technique's musical behaviour merely to make its waveform resemble another technique.

## Required capture channels

For both outgoing and incoming decks, capture the rendered PCM or instrument the scheduled AudioParams for:

- Programme gain (trim/transition envelope) and dedicated crossfader gain.
- Bass, mid and high EQ gains.
- Filter frequency/type and any resonance/Q controls.
- Echo/reverb send levels and wet return output.
- Any transient/one-shot source (riser, boom, scratch, roll, brake, backspin).
- Deck source state, playback rate, loop state and handoff ownership.

Capture synchronized values at: before scheduling; immediately before transition start; transition start; first audible incoming sample; bass swap; phrase midpoint; outgoing fade/cut; transition completion; and after abort. Keep the raw PCM and an event trace with AudioContext timestamps.

## Technique coverage register

All 24 techniques currently declared in `TransitionTechnique` must have their own row in the eventual automated report. A shared envelope archetype may share assertion helpers, but it must not hide technique-specific timing or effects.

| Technique | Direct envelope matrix status |
|---|---|
| `scratch_cut` | Not yet directly measured |
| `backspin` | Not yet directly measured |
| `slip_roll` | Not yet directly measured |
| `fakeout_drop` | Not yet directly measured |
| `drop_swap` | Not yet directly measured |
| `drop_tease` | Not yet directly measured |
| `double_drop` | Not yet directly measured |
| `bass_swap` | Schedule-level AudioParam regression passes; rendered PCM envelope pending |
| `echo_out` | Not yet directly measured |
| `vinyl_brake` | Not yet directly measured |
| `spiral_riser` | Not yet directly measured |
| `space_drop` | Not yet directly measured |
| `dub_brake` | Not yet directly measured |
| `loop_bridge` | Not yet directly measured |
| `harmonic_fade` | Schedule-level AudioParam regression passes; rendered PCM envelope pending |
| `filter_blend` | Schedule-level AudioParam regression passes; filter-frequency and rendered PCM evidence pending |
| `phrase_cut` | Schedule-level regression passes: outgoing matched-gain anchor/cut ramp and incoming linear ramp to matched gain at cut; rendered PCM remains pending |
| `loop_build` | Not yet directly measured |
| `loop_tighten` | Not yet directly measured |
| `intro_loop` | Not yet directly measured |
| `breakdown_swap` | Schedule-level AudioParam regression passes; rendered PCM envelope pending |
| `loop_roll` | Not yet directly measured |
| `long_eq_blend` | Schedule-level AudioParam regression passes; rendered PCM envelope pending |
| `phrase_fade` | Schedule-level AudioParam regression passes; rendered PCM envelope pending |

## Acceptance assertions

1. **No pre-start dip:** outgoing programme gain immediately before and at transition start equals its matched level within the fixture's measurement tolerance. Incoming deck remains silent until its scheduled entry, except where the technique intentionally previews or teases it.
2. **Gain ownership:** programme gain and crossfader gain remain independent. Transition scheduling must not overwrite track trim; manual fader policy during a transition must match the documented policy.
3. **Envelope shape:** compare the rendered gain trajectory with a technique-specific expected envelope. Check monotonic sections only where intended; scratch, fakeout, brake and cut techniques may intentionally be non-monotonic or discontinuous in control space, but must still avoid unintended sample discontinuities.
4. **Bass handoff:** verify the outgoing and incoming bass envelopes at the intended swap point. Flag unintended simultaneous full-level bass and unintended bass gaps; allow intentional exceptions only when explicitly documented per technique.
5. **Mid/high and filter handoff:** verify the intended spectral ownership and ensure EQ/filter automation returns to neutral or the documented post-transition state.
6. **FX tails:** after dry programme cut, pause, handoff and abort, wet tails must either continue or stop according to an explicit technique contract; no stuck feedback or unbounded tail is allowed.
7. **Abort and replacement:** pause, seek, track replacement, stop and dispose must cancel future automation, scheduled one-shots and stale handoff callbacks. Replaying the same transition must not inherit stale EQ, filter, loop or source state.
8. **Rendered quality:** measure sample peak, oversampled inter-sample peak, adjacent-sample discontinuity and RMS trajectory. Keep standards-based true-peak reporting separate from engineering estimates.
9. **Repeatability:** run deterministic fixtures at 44.1 and 48 kHz, both deck identities, unity and non-unity trim, and at least two BPM pairs. Preserve raw PCM and event logs as CI artifacts.

## Test design

- Use deterministic stereo fixtures with distinct left/right content and stable tonal components in low, mid and high bands. Include a broadband/transient fixture for click and peak checks.
- Drive the real `DjAudioEngine.executeTransition()` API and real Web Audio graph; do not recreate the production graph in a separate test-only implementation.
- Use a controlled start position and enough remaining source duration that the transition cannot silently shorten because the track ends.
- Use the same fixture track pair and plan for each deck direction, then repeat with non-unity `gainTrim` on both tracks.
- Record both scheduled AudioParam events and rendered PCM. A parameter trace alone does not prove audible output; PCM alone may not explain why a deviation occurred.
- Avoid brittle absolute wall-clock sleeps. Wait for AudioContext-time milestones and verify the expected transition state before capture.
- Emit per-technique JSON with measured values, thresholds, raw PCM artifact references and explicit pass/fail reasons.

## Current limitations and next work

The current Phrase Cut regression checks the outgoing programme-gain anchor at transition start. Existing browser tests cover several other engine behaviours (crossfader law, both handoff directions, overlap source end, FX-tail persistence, loop/FX lifecycle and rapid fader movement), but they do not constitute this complete technique-by-technique envelope matrix.

Implement the matrix incrementally, starting with the highest-risk envelope families: long/phrase fades; bass swaps and EQ blends; hard cuts/drop techniques; then loop/scratch/brake/echo/FX techniques. Do not claim complete technique coverage until all 24 rows have direct rendered evidence. Stage 2 detection remains blocked until the broader Stage 1 acceptance gates also pass.


## First automated schedule slice — 1 January 2027

Commit `c157efa8add3f6fcb05efc73197c32ce7203e5ef` added direct instrumentation for GainNode and BiquadFilter gain AudioParams and invokes the real `DjAudioEngine.executeTransition()` for Phrase Fade, Bass Swap, Filter Blend, Long EQ Blend, Breakdown Swap and Harmonic Fade. The regression checks:

- outgoing programme gain is explicitly anchored to the matched level at the scheduled transition start;
- the expected programme, bass and mid ramp controls are scheduled on the actual outgoing/incoming deck nodes for that technique family;
- no handoff is emitted before the scheduled start;
- abort clears transition ownership and prevents a stale handoff callback.

Full desktop and 4× CPU-emulated CI passed on commit `f9cc31324cbc551faf9069d08fbd406942135300` in [run 53131567002](https://github.com/fakeguru69/DJ-Mix/actions/runs/53131567002). The matrix is still only **schedule-level** for these six techniques. It does not yet capture per-technique rendered PCM trajectories, first-audible-sample timing, filter-frequency curves, or actual bass spectral handoff. The remaining 18 techniques have no direct matrix entry test yet. The browser 4× profile is not a physical-device result.



## First automated schedule-level slice — CI passed 1 January 2027

The browser lifecycle test instruments actual production GainNode and BiquadFilterNode AudioParams and drives `DjAudioEngine.executeTransition()` for `phrase_fade`, `bass_swap`, `filter_blend`, `long_eq_blend`, `breakdown_swap` and `harmonic_fade`. It verifies the outgoing matched programme-gain anchor, expected gain/bass/mid ramp calls, no early handoff, and cancellation/ownership cleanup on abort.

Full CI [53131571830](https://github.com/fakeguru69/DJ-Mix/actions/runs/53131571830) passed on `f9cc31324cbc551faf9069d08fbd406942135300`, including desktop and 4× CPU mobile-emulated lifecycle tests.

These six rows are **schedule-level tested only**. They are not rendered-envelope accepted: PCM trajectories, musical milestone alignment, filter frequency/Q traces and blind listening remain outstanding. All other rows retain their prior status. Do not treat this partial slice as acceptance of the full technique matrix or Stage 1.


### Inventory integrity check — 1 January 2027

The browser lifecycle fixture now contains an explicit, type-checked inventory of all 24 `TransitionTechnique` values and asserts that the inventory has 24 unique entries. This is a drift guard for the type union and test register; it is **not** evidence that all 24 techniques have been executed or accepted. The direct schedule-level regression coverage remains the six techniques listed above.


## Phrase Cut schedule regression added — 1 January 2027

Commit `3af54d616683d87793c729443872937c2e6b23ed` extends the production-engine envelope schedule matrix to `phrase_cut`. In addition to the common matched outgoing programme-gain anchor, it asserts that the outgoing programme gain has a scheduled cut ramp and that the incoming programme gain has a linear ramp ending at its matched level at the exact scheduled cut point. The test aborts before handoff and verifies transition ownership clears without a stale callback.

Full CI [53132614694](https://github.com/fakeguru69/DJ-Mix/actions/runs/53132614694) passed on code/test commit `e85e42fd2ea66485a27f7a47ce9ce1a4f3f0322c`, including typecheck, unit tests, production build, Chromium crossover render, real-engine desktop lifecycle and 4× CPU mobile-emulated lifecycle. Phrase Cut is now schedule-level covered alongside the six existing families. This does not replace rendered PCM capture or listening; it strengthens the scheduled control assertions only.


## Continuation checkpoint — 1 January 2027

The current direct schedule-level coverage remains **7 of 24 techniques**, not 24. The seven passing rows are Phrase Cut, Phrase Fade, Bass Swap, Filter Blend, Long EQ Blend, Breakdown Swap and Harmonic Fade. The browser fixture has an explicit 24-technique inventory guard, but the other 17 techniques still require individual production-engine schedule assertions with technique-specific expected events and abort/handoff checks.

Next increment: add direct schedule tests in coherent groups (drop/cut; loop; FX/brake/scratch), then add rendered PCM capture for the first seven techniques. A schedule passing means only that expected AudioParam automation was issued; it does not establish audible continuity, bass handoff, true peak, FX tail quality or musical suitability. No Stage 1 acceptance is claimed.


## Next acceptance increment — 1 January 2027

Before expanding the matrix, keep the evidence categories separate:
- 24/24 is the declared technique inventory and all 24 now have direct production-engine schedule probes in the browser harness.
- The 17 added cases were executed successfully in the Chromium real-engine lifecycle step of CI run `53137100874`; the complete workflow is not green because the later 4× CPU rapid-fader click-bound test failed.
- 0/24 should be treated as full per-technique rendered-PCM acceptance until the shared production graph is captured and metrics are evaluated.

The 17 additional direct schedule cases were added in commit `0ef1f91efd26c6cb126bb00b1030f2cd7b719b52`. Chromium executed the added cases successfully, including technique-specific AudioParam/source/loop checks, no-early-handoff assertions and abort cleanup. The subsequent 4× CPU mobile-emulation step failed the existing rapid-fader click-bound assertion (baselineDelta=0.00520, rapidDelta=0.07326, samplePeak=0.08407, interpolatedPeak=0.08639). Treat schedule coverage as 24/24 exercised, but keep CI red and investigate the fader result before claiming a passing tranche. Next: reproduce and diagnose the rapid-fader transient, then capture PCM through the same production graph for both deck directions and supported sample rates. Measure loudness, bass transfer, first audible sample, discontinuity, peak and FX tail. No stage sign-off from schedule tests alone.


## CI checkpoint — 1 January 2027

The corrected lifecycle fixture passed full CI on commit `bc82e3b9648f7f61c918b8b4061dcd0e92d4d10b`, run [53135061932](https://github.com/fakeguru69/DJ-Mix/actions/runs/53135061932), including Chromium real-engine lifecycle and 4× CPU mobile-emulated lifecycle. This verifies the fixture and regression checks, not the technique-envelope acceptance matrix. Direct schedule-level technique coverage remains 7/24; rendered-PCM acceptance remains 0/24. Physical-device, real-track listening and complete production-graph measurements remain outstanding.


## CI result for expanded schedule coverage — 1 January 2027

- Commit: `0ef1f91efd26c6cb126bb00b1030f2cd7b719b52`.
- Workflow: [53137100874](https://github.com/fakeguru69/DJ-Mix/actions/runs/53137100874).
- Typecheck, unit tests, production build, production crossover render and Chromium real-engine lifecycle all passed. All 17 new schedule cases executed and their assertions passed.
- The final 4× CPU mobile-emulation lifecycle step failed at the rapid-fader click-bound assertion. This is a real unresolved test result, not a pass. The run did not complete successfully.
- Physical-device, real-track listening and full rendered-PCM acceptance remain outstanding.


## Rapid-fader diagnostic follow-up — 1 January 2027

Commit `f4f9b62d038a32698ff723608fb9f52397f3f2e7` adds per-position diagnostics to the 4× CPU rapid-fader failure message. It reports baseline peak metrics and each of the nine fader positions independently, without changing production DSP or the 0.03 peak acceptance bound. CI run [53137654469](https://github.com/fakeguru69/DJ-Mix/actions/runs/53137654469) has passed typecheck, unit tests and production build; Chromium and mobile-emulation results are pending. Keep the rapid-fader issue open until the diagnostic run completes and a deterministic rendered-PCM reproduction distinguishes production behaviour from analyser-fixture contamination. Technique schedule coverage remains 24/24 exercised; rendered-PCM acceptance remains 0/24.


## Rapid-fader CI result and diagnostic checkpoint — 1 January 2027

CI run [53137730603](https://github.com/fakeguru69/DJ-Mix/actions/runs/53137730603) completed with failure in the 4× CPU mobile-emulation step. TypeScript, unit tests, production build, Chromium crossover rendering, and the real audio-engine lifecycle step all passed. The failure is specifically the rapid-fader click-bound assertion; it is not a general lifecycle failure.

The expanded per-position diagnostics report: baseline adjacent-sample delta 0.01961; baseline peak 0.23065; rapid-fader maximum delta 0.02614; sampled peak 0.23065; 4× interpolated peak 0.23066. The nine positions report deltas 0.01018, 0.01018, 0.02614, 0.02614, 0.02614, 0.02614, 0.00286, 0.00283 and 0.00329. The peak is essentially unchanged from baseline. The rapid delta is 0.02614 versus a baseline delta of 0.01961, an increase of 0.00653. The logged failure therefore concerns the rapid-versus-baseline click-bound predicate, not an absolute 0.03 comparison (the logged rapid delta itself is below 0.03). Per-position output shows the largest deltas across early steps and declining peak values, which is consistent with a possible capture-window/source-state interaction but does not prove one.

Next diagnostic action: inspect the exact assertion predicate and fixture signal path/window timing, reproduce the same run deterministically, and compare isolated PCM against a stable no-fader baseline. Do not weaken the click bound or change production crossfader smoothing until the failure is explained. 24/24 schedule probes remain executed; rendered-PCM technique acceptance remains 0/24. Physical device tests and representative music listening remain outstanding.


## Rapid-fader fixture isolation and full CI result — 1 January 2027

Commit `48c10464072f3e2fca734e87a81c262e7695a58c` isolates the rapid-fader probe from normal deck programme audio. The fixture mutes the programme-gain input, injects a calibrated 1 kHz tone after that stage into the production crossfader-gain node, and measures through the production crossfader and chopper output path. Production DSP and the existing acceptance thresholds were not changed.

Full CI [53138741367](https://github.com/fakeguru69/DJ-Mix/actions/runs/53138741367) passed on this commit: typecheck, unit tests, production build, Chromium crossover render, real-engine lifecycle, and the 4× CPU mobile-emulation lifecycle/rapid-fader probe all passed.

This resolves the prior rapid-fader CI failure for the corrected isolated fixture. It does **not** certify the production crossfader for every musical programme or establish rendered-PCM acceptance for the 24 transition techniques. Direct technique schedule probes remain 24/24 exercised; rendered-PCM technique acceptance remains 0/24. Next: begin repeatable rendered-PCM capture through the production graph for the initial seven high-priority techniques, both deck directions and 44.1/48 kHz, retaining raw PCM and timestamped event traces.

## Production phrase-fade PCM capture evidence — 1 January 2027

Full CI run [53156361479](https://github.com/fakeguru69/DJ-Mix/actions/runs/53156361479) passed on commit `2a3027bcbcd6b841f565456f8b2aeab4861e7626`, including a complete production phrase-fade PCM capture and artifact upload. The independently inspected artifact contains 238,592 stereo Float32 frames at 44.1 kHz (5.410249 s), all finite, peak 0.74702382, RMS 0.08421218, with zero dropped frames and no gap ranges. The trace reports a 1.2 s pre-roll and 339 ms post-roll around the scheduled phrase fade.

This is a valid successful capture-path observation, not a phrase-fade envelope verdict. The capture was contiguous in this run, but other runs have failed with 512-frame and 384-frame gaps, and minimal timeline baselines have reported gaps. The capture harness is therefore not yet repeatability-accepted. No per-technique PCM metrics (gain trajectory, first-audible sample, bass-band handoff, true peak, discontinuity, abort tail) have yet been evaluated against technique-specific thresholds. Phrase Fade remains schedule-level tested; rendered-PCM acceptance remains pending. Overall rendered-PCM technique acceptance remains 0/24.
