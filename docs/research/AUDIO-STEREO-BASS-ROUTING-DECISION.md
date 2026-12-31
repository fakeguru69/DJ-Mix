# Audio engine stage note: preserve stereo bass through the deck crossover

## Change

The deck's low-frequency branch previously forced the left and right channels into a mono GainNode and duplicated that mono signal to both output channels. That can cancel anti-phase low-frequency content before it reaches the master output.

The deck graph now routes:

`source → lowpass stage 1 → lowpass stage 2 → bass gain → deck processing`

The decoded stereo channel layout is preserved through this branch. There is no forced mono fold inside the deck crossover.

## Why

A forced L/R mono fold makes the app itself choose a downmix policy. For material with opposite-polarity low-frequency content, that policy can remove bass energy. Keeping stereo channels separate avoids that premature cancellation and leaves any mono-sub policy to the output system or a deliberate downstream control.

This does not guarantee mono compatibility. If the final playback system sums L/R to mono, anti-phase material can still cancel there. The correct product behaviour is to preserve the source stereo signal and measure/report mono compatibility, rather than silently deleting content inside each deck.

## Regression coverage

- Source routing check requires `bassLp.connect(bass)`.
- Source routing check rejects the old `bassMono` / `bassMerge` forced-fold graph.
- Chromium OfflineAudioContext diagnostic renders in-phase and anti-phase stereo tones at several frequencies around the crossover.
- Diagnostic reports channel RMS and output inter-channel correlation.
- It asserts in-phase correlation remains above +0.98 and anti-phase correlation remains below -0.98.

## Verification status

The source change and test changes are committed. CI is required to execute the updated Chromium diagnostic. No real-device or club PA validation is claimed.

## Remaining audio-engine work

1. Run the complete production deck topology, including all deck filters, gain stages and FX sends, through rendered tests.
2. Test stereo-to-mono output deliberately and expose/measure mono compatibility.
3. Verify loops, rolls, drop tease, scratch and backspin maintain consistent branch routing.
4. Validate loudness, true peak, clipping, FX tails and transition timing with rendered audio.
5. Profile CPU and memory on representative mobile hardware.

## Priority order remains

1. Audio engine robustness.
2. Detection engine robustness.
3. DJ technique robustness.

Do not advance the roadmap to detection or technique work until audio-engine acceptance criteria are met.

## Follow-up verification finding

The first Chromium stereo diagnostic failed because its test-only output merger routed both mono sum nodes to the same destination channel and allowed unintended channel up-mixing. This was a defect in the diagnostic harness, not evidence that the production crossover amplified the signal by 6 dB. The harness now uses explicit mono sum nodes and a two-channel merger with separate left/right outputs. The corrected diagnostic is being rerun in CI; do not mark it passed until that run completes.

## Additional key-lock issue identified

The key-lock cache currently compares the playback render key against the planned entry/rate values, while the actual transition recalculates the entry point and sync rate from local beat fitting. The pre-rendered buffer can therefore miss the exact key and silently fall back to the original, pitch-shifted source. Manual transitions also do not reliably request the same pre-render path as automatic transitions.

This was addressed in the current branch with a shared in-flight render promise and exact final render parameters. The fix now:
- Derive the render key from the final transition entry position and sync rate.
- Share an in-flight render promise between automatic prewarming and manual execution.
- Await or explicitly resolve the render before scheduling the audible transition.
- Recompute the audio-clock start time after any wait.
- Define a safe fallback when key-lock rendering fails, and expose that state rather than silently implying key lock succeeded.
- Reject stale results when the user interrupts or changes tracks.

Do not claim key lock is robust until rendered playback tests cover ready, late, failed and interrupted render cases.
