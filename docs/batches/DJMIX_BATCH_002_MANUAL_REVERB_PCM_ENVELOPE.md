# DJ-Mix Batch 002 — expanded manual-reverb PCM envelope and deck isolation

**Date:** 2027-01-02  
**Implementation branch:** `feat/stage1-channel-eq-reverb-controls`  
**Implementation commit:** [0022bde5d1676eb3585f3ece2b3ebed24afd97dc](https://github.com/FakeGuru69/DJ-mix/commit/0022bde5d1676eb3585f3ece2b3ebed24afd97dc)  
**Scope:** Strengthen direct production-engine browser PCM coverage for PR #8's manual per-deck reverb send.

## Changes made

Updated `scripts/verification/audio-engine-browser-entry.ts`:

1. **Independent deck controls**
   - Asserts Deck A and Deck B have distinct manual-reverb send nodes.
   - Commands 0.2 and 0.4 separately and checks both AudioParam values and public snapshot values.
   - Sets the non-target deck's send to zero during each wet/dry capture and checks it remains zero after pause.

2. **Delay exclusion**
   - Explicitly sets both deck delay sends and shared delay feedback to zero before capture.
   - Asserts those controls remain zero at the capture boundary.
   - Waits for the previous shared return to flush before attaching the PCM observer.

3. **Multi-window rendered PCM**
   - Extends the post-pause capture from 650 ms to 1.7 seconds.
   - Measures four windows after pause: 80–250 ms, 250–500 ms, 500–900 ms, and 900–1500 ms.
   - Reports per-window RMS, sample peak, and stereo correlation.
   - Compares the early wet window with the dry control.

4. **Threshold discipline**
   - Does not yet assert a specific decay time or strictly monotonic window-by-window decline. Convolution responses can contain reflections and local fluctuations; observed repeatable browser baselines should determine useful product thresholds.

## Evidence and limitations

- Existing lifecycle unit coverage also confirms that transition-processing reset preserves the user's channel EQ and manual reverb send while independently resetting the transition-owned reverb send. This is mocked/unit-level state evidence, not rendered PCM evidence of deck reuse.
- The source change is committed to PR #8's head branch.
- The test code has **not yet been verified by a completed GitHub Actions run on commit 0022bde**.
- An Actions run visible during this inspection was associated with an earlier head and is not evidence for this commit.
- The Vercel status on the commit reported a deployment rate limit. That is a deployment status, not a GitHub Actions test result.
- No claim is made that the expanded PCM test passed, that reverb sounds perceptually good, or that physical devices were tested.
- This batch does not yet test reverb send ramp transients, transition abort/deck reuse, isolated reverb-return PCM, or physical iPhone/Android devices.

## Next engineering actions

1. Obtain and inspect a full GitHub Actions result for exact commit `0022bde5d1676eb3585f3ece2b3ebed24afd97dc`.
2. Resolve any failure before adding more tests.
3. Add ramp-up/ramp-down PCM checks, measuring actual response rather than assuming AudioParam target timing.
4. Exercise abrupt stop, transition abort, cleanup and reuse of both decks.
5. If possible, observe the convolution return and master separately without changing audible routing.
6. Run explicit 44.1/48 kHz cases on the same tested head.
7. Continue Stage 1 combined-tool, loop seam, crossfader/trim, clipping/true-peak and physical-device acceptance.

## Gate

**Stage 1 remains NOT PASSED.** Detection and DJ-technique intelligence remain blocked. PR #8 remains draft/unmerged; `main` remains untouched.
