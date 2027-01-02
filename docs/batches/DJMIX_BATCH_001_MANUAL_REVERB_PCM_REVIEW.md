# DJ-Mix Batch 001 — adversarial review of manual reverb PCM acceptance

**Date:** 2027-01-02  
**Scope:** Review of the open Stage 1 per-deck EQ/reverb change (PR #8) and its current browser PCM acceptance fixture.  
**Evidence reviewed:** PR #8 metadata and patch; production graph changes in `src/audio/djAudioEngine.ts`; browser test addition in `scripts/verification/audio-engine-browser-entry.ts`; unit tests and the PR's reported CI evidence.  
**Status:** Review only. No production code changed and no new test run is claimed.

## Findings

### F1 — The new manual-reverb test is a useful first positive-output check, not a complete acceptance test

The browser fixture exercises the public `setDeckReverbSend` API and captures the production master PCM. It compares a dry send with a 0.7 send and checks one post-pause RMS window. This is materially stronger than a mock-only test.

It does not yet establish:
- tail onset and decay shape across multiple windows;
- whether the tail decays smoothly or contains a late burst / stuck energy;
- send=0 residual against a defined noise floor over the full tail horizon;
- Deck A versus Deck B isolation;
- whether the inactive deck's send remains zero;
- ramp-up and ramp-down response at the actual AudioParam;
- abrupt stop, transition abort, cleanup, and subsequent deck reuse;
- whether the delay return contributes to the measured energy;
- behaviour at both explicitly selected and verified 44.1 kHz and 48 kHz render rates.

**Disposition:** Keep the current test as a smoke/positive-output regression. Do not describe it as complete manual-reverb acceptance.

### F2 — The single tail window can hide a bad decay envelope

The current capture computes RMS over one interval approximately 100–550 ms after pause. A single aggregate can pass even if the tail has an undesirable early spike, a late plateau, or a discontinuity inside that interval.

**Required next test:** Capture several consecutive, non-overlapping windows from the same master PCM trace (for example 0–100, 100–250, 250–500, 500–1000, 1000–1800 ms after source stop; adjust durations to the actual reverb design). Report RMS, peak, and channel correlation per window. Use the actual measured envelope to set tolerances; do not invent a decay-time target before observing the implementation and agreeing on product behaviour.

### F3 — The wet/dry comparison does not isolate the reverb return from every other source

The fixture uses the engine's live master graph. The engine may contain shared return state or unrelated residual sources. The code waits 1.6 seconds after setting both sends to zero, which helps, but the test does not assert the delay send is zero or prove that no other source contributes to the post-stop window.

**Required next test:** Explicitly set and verify both deck delay sends to zero; clear or wait out shared tails before each run; use identical deterministic input and run order; measure a pre-source baseline and post-source windows; include a negative control where the reverb send stays zero. If the shared reverb bus cannot be isolated without changing production routing, add a test-only observation point at the return and at master output, without changing audible topology.

### F4 — Deck isolation and control independence are not covered by the current rendered test

The unit test checks that the manual send does not overwrite the transition-owned reverb-send AudioParam. It does not prove that the two deck manual sends are independent in the live graph.

**Required next test:** Run a controlled A-only signal and then a B-only signal. For each, assert the selected deck's manual send changes the return while the other deck's manual send remains at zero. Then set different nonzero values on both decks and verify the two send AudioParams and snapshot values independently. Repeat after transition abort and deck reuse.

### F5 — Existing EQ production-graph PCM checks are valuable but do not cover the whole mixer acceptance matrix

The added real-engine EQ capture exercises each band at neutral, +6 dB, and -12 dB on both stereo channels. That is strong direct evidence for the selected frequencies and states. It does not by itself prove all-band frequency response, interaction with transition automation, loop/one-shot source routing, both decks, or combined EQ + filter + fader + FX operation.

**Required next test:** Retain these tone checks, then add swept or multi-tone frequency response and a small combined-tool matrix through the actual production graph. Include Deck A/B, normal playback and loop/one-shot paths, and transition cleanup. Avoid making the test matrix combinatorially huge; choose pairwise cases that expose routing and state interference.

## Implementation sequence

1. Keep PR #8 draft. Do not merge and do not advance to Detection.
2. Upgrade the manual-reverb PCM fixture to record multiple post-stop windows, pre-source noise floor, peak and stereo metrics.
3. Explicitly disable and assert delay sends; isolate/measure the reverb return as well as master output where feasible.
4. Add A/B deck isolation, independent values, ramp, abort, and reuse cases.
5. Render at explicit 44.1 kHz and 48 kHz and assert the actual context sample rate equals the requested rate.
6. Run the full CI on the exact resulting head; inspect logs and artifacts. Do not use a prior green run as evidence for later code.
7. Schedule physical iPhone Safari and Android Chrome validation. Browser emulation is not a substitute.
8. Continue loop-seam, crossfader/trim direction matrix, combined-tool, clipping/true-peak, representative-track and long-session acceptance.

## Gate

**Stage 1 remains NOT PASSED.** The existing PR #8 CI result is a valid pass for the exact commit and jobs reported by that run, but it does not close the acceptance gaps above. Detection and DJ-technique intelligence remain blocked. PRs remain draft/unmerged; `main` remains untouched.

## Next batch

Implement the expanded manual-reverb PCM envelope and isolation tests against the production graph, then run and inspect full CI. If the test harness cannot deterministically isolate the return, first document the graph constraints and add the smallest non-invasive test observation point.
