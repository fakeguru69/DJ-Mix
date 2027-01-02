# PCM Capture Integrity Fix — 2027-01-02

## Scope

This change is verification-harness only. It does not change production mixer DSP, deck routing, transitions, or detection.

## Evidence reviewed

The artifact from CI run `53304233260` contains a 20-context phrase-fade readiness experiment:

- Immediate attach/start: 0/5 full armed captures passed, with 2,048 forward-gap frames across six callbacks.
- One-second / 128-callback readiness gate: 9/10 full armed captures passed. The remaining trial had one backwards-overlap callback (128 frames); it was not a positive dropped-frame gap.
- Three-second pre-attach delay followed by immediate start: 0/5 full armed captures passed, with 2,304 forward-gap frames across five callbacks.
- All 20 scheduled transition windows were contiguous.
- Headless Chromium did not expose `AudioContext.playbackStats`; this artifact cannot establish device-output underruns.

This is evidence of a capture-timeline integrity problem. It does not prove audible output loss or a production DSP defect.

## Defects fixed in this branch

1. `PcmCaptureTap` previously derived `contiguous` from positive dropped-frame count and the first/last frame span only. It did not invalidate a capture when callback telemetry contained backwards `currentFrame` movement. A duplicated timeline block could therefore be misclassified as contiguous.
2. The manual-reverb lifecycle fixture attached both a PCM capture worklet and a separate timeline-probe worklet to the same production graph. That second observer added render-graph workload to an acceptance capture. The timeline probe is removed from that fixture; acceptance now uses one observer.

The capture result now exposes `overlapCallbacks` and `overlappedFrames`, and `contiguous` is false for any backwards callback, telemetry overflow, positive gap, or inconsistent frame span.

## Validation status

- The source changes are committed on `fix/pcm-capture-overlap-and-observer-load`.
- Draft PR: #21, stacked on PR #18.
- CI run: `53307656331`, currently in progress at time of writing.
- No production audio code has been changed.
- Do not merge until the complete TypeScript, unit, build, lifecycle, 44.1 kHz, 48 kHz, and 4× CPU matrix passes.

## Next diagnostic decision

If the one-observer 44.1/48 kHz matrix still reports gaps or overlaps, keep the capture invalid and investigate the worklet/browser scheduling path with a no-observer baseline and browser trace. Do not relax the zero-gap/zero-overlap acceptance criteria, and do not attribute a test observer anomaly to audible playback without independent output evidence.
