# Transition Technique Envelope Acceptance Matrix

Status: specification and test plan only. No technique is marked accepted by this document.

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
| `bass_swap` | Not yet directly measured |
| `echo_out` | Not yet directly measured |
| `vinyl_brake` | Not yet directly measured |
| `spiral_riser` | Not yet directly measured |
| `space_drop` | Not yet directly measured |
| `dub_brake` | Not yet directly measured |
| `loop_bridge` | Not yet directly measured |
| `harmonic_fade` | Not yet directly measured |
| `filter_blend` | Not yet directly measured |
| `phrase_cut` | Partial: matched outgoing programme gain is anchored at transition start; complete envelope remains unmeasured |
| `loop_build` | Not yet directly measured |
| `loop_tighten` | Not yet directly measured |
| `intro_loop` | Not yet directly measured |
| `breakdown_swap` | Not yet directly measured |
| `loop_roll` | Not yet directly measured |
| `long_eq_blend` | Not yet directly measured |
| `phrase_fade` | Not yet directly measured |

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
