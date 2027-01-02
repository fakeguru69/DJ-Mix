# Stage 1 continuation checkpoint — 2 January 2027

## Non-negotiable order

1. Robust audio engine and controls — active; not accepted.
2. Detection engine — blocked until Stage 1 acceptance.
3. DJ technique/automix intelligence — blocked until Stage 2 acceptance.

This checkpoint belongs to draft PR #6, branch `fix/f1-f2-transition-cancel-effects`. Keep it draft and unmerged. Do not change `main` or merge without explicit user approval.

## Current CI evidence

### Last completed full run

Run [53238026192](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53238026192), commit `8eadadd8639eac531a2611c65340dfd2c3e925ef`, completed successfully. Typecheck, unit tests, production build, Chromium crossover, bounded PCM calibration, same-context observer comparison, no-copy PCM topology, readiness-gated production Phrase Fade capture, 20-context readiness A/B, artifact upload, real-engine lifecycle, 44.1 kHz, 48 kHz and 4× CPU-emulation all passed.

The lifecycle timeout was a harness issue: the baseline profile had a 45-second Playwright result deadline while the explicit sample-rate/mobile profiles used 300 seconds. The timeout was aligned to 300 seconds and diagnostics were added; the real-engine lifecycle test then passed without weakening assertions.

The primary Phrase Fade PCM capture from that run was contiguous at 44.1 kHz: 493,440 frames (11.189 s), zero dropped frames, peak 0.747, stereo RMS 0.09752 / 0.09750. The isolated scheduled transition window was 170,710 frames (3.871 s), contiguous, peak 0.706, stereo RMS 0.07926 / 0.07927. This proves capture integrity and channel balance for that scenario, not musical quality or all-technique acceptance.

### Current A/B reporting repair

Head `ec08679cbf` includes the A/B reporting correction. Run [53240098186](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53240098186) completed successfully on this head. The 20-context script reports full armed-capture integrity separately from scheduled transition-window integrity and fails if any of the 20 measured transition windows is missing, empty or non-contiguous.

The uploaded artifact for run 53240098186 was downloaded and inspected:
- Full armed-capture integrity: immediate 0/5, readiness-gated 10/10, delayed attachment 2/5.
- Scheduled transition windows: **20/20 contiguous and gap-free**, each 170,710 frames (3.871 s).
- The readiness-gated condition recorded 3,584 startup/pre-arm gap frames across its ten trials, but zero gaps after arming. Immediate and delayed conditions also had gaps in the full armed capture, but none overlapped their extracted transition windows.
- The primary production Phrase Fade capture is contiguous at 44.1 kHz: 493,440 frames (11.189 s), zero dropped frames, peak 0.747, stereo RMS 0.09752 / 0.09750. The extracted 3.871 s transition window is contiguous, peak 0.706, stereo RMS 0.07926 / 0.07927, with no samples at or above 0.99.

Interpretation: the readiness gate and extraction process produced gap-free transition windows across all 20 trials in this run. Pre-roll observer gaps remain visible diagnostics; they are not proof of audible output dropouts or physical speaker underruns. The capture artifact still does not establish perceptual transition quality or physical output continuity.

## Source audit findings: controls still needing direct PCM acceptance

### Ordinary deck loops

`toggleLoop()` aligns the start to a locally fitted beat or track grid, then calls `restartActive(loopStart, true, bars)`. `startDeckPlayback()` uses native `AudioBufferSourceNode.loop`, `loopStart` and `loopEnd`. No explicit seam crossfade or seam search was found in this ordinary loop path.

The existing rendered-PCM Loop Roll test checks equal-power one-shot handoff envelopes, not repeated native deck-loop wraps. The lifecycle test checks loop state and beat-grid alignment, not click/no-click quality.

Required next test: render the ordinary production loop path over repeated wraps on tonal bass, sustained, percussive and mixed fixtures; measure boundary sample discontinuity, short-window RMS/energy dips, peaks/clipping and stereo continuity. Include non-zero-crossing and phase-mismatched boundaries, rate change and loop exit. If quality fails, evaluate source-frame-correct seam search/crossfade or a worklet/resampler loop implementation. Do not move transport timing to UI timers.

### EQ

The deck graph has a 200 Hz low-shelf, a 1 kHz peaking mid filter and a 4.6 kHz high-shelf. The low-shelf gain is reset/cancelled but static source audit found no active gain-scheduling path. Transition techniques instead use a separate sub-150 Hz bass low-pass/gain branch plus mid and selected high-shelf automation. This is a three-way bass/mid/high transition path, but the dedicated bass branch is not a conventional low-shelf control. The current browser envelope matrix requires incoming high-shelf gain ramps for `bass_swap` and `filter_blend`; these remain schedule-level assertions, not rendered frequency-response proof.

The inspected UI components expose tension filter, crossfader, loops and selected effects, but no manual per-deck low/mid/high EQ controls. Therefore distinguish internal transition automation from a complete manual 3-band channel EQ.

Required next tests: positive/negative gain sweeps for each EQ band; neutral reconstruction; left/right magnitude and phase; crossover interaction; rendered two-deck EQ swaps with loudness, clipping and transient measurements. Add UI controls only as a separately scoped product feature after engine control semantics are proven.

### F1/F2 cancellation repair

PR #6 includes:
- incoming-track deletion cancellation independent of key-lock availability;
- outgoing deck snapshot/restoration and source recreation for scheduled-stop techniques;
- cancellation of transient one-shot FX on abort/Pause/seek;
- playback-rate automation restoration on abort;
- browser lifecycle coverage for deletion and Pause/seek cleanup.

The completed run 53238026192 passed the real-engine lifecycle assertions on its exact commit. Continue to require a full current-head CI run after any subsequent source/test changes.

## Reference research

Draft PR #7, [DJ audio-engine reference study](https://github.com/FakeGuru69/DJ-Mix/pull/7), remains docs-only and unmerged. Its Section 22 now records the ordinary-loop and EQ coverage findings above. It also compares Mixxx, MochaMix, Velyos Deck, Traktor, Serato, rekordbox and djay. No third-party source code was copied. Respect each project's license before any future code reuse.

## Latest Phrase Fade PCM capture inspection

The primary production Phrase Fade capture in run 53240098186 was 493,440 stereo frames at 44.1 kHz (11.1891 s), contiguous with zero dropped frames. Peak was 0.7470; overall RMS was 0.09751 (left 0.09752, right 0.09750). The extracted scheduled transition window was 170,710 frames (3.8710 s), contiguous; peak 0.70584, RMS 0.07927, with effectively equal channel RMS. The browser reported `playbackStatsSupported: false`, so output underrun counters were unavailable. These measurements establish capture continuity and channel balance for this fixture, not audible quality, absence of physical output underruns, or universal transition quality. The source music fixture and reference mix are not a mastered perceptual benchmark.

The 4× emulation step completed in Chromium at a 390×844, 3× viewport with CPU throttle rate 4. The rapid-fader PCM acceptance check passed. This is not a physical iPhone/Android test.

## Remaining Stage 1 gates

1. Preserve the successful current-head CI and inspected artifact evidence on every subsequent source/test change.
2. Add ordinary-loop rendered-PCM seam tests and rate-change/loop-exit coverage.
3. Add direct positive/negative EQ response and neutral-reconstruction PCM tests; verify actual transition automation and bass crossover separately.
4. Add combined-control tests only after individual controls pass.
5. Inspect complete transition PCM and event traces for cancellation, echo/reverb tails, fade/EQ/bass paths and combined operation; do not infer sound quality from scheduling assertions.
6. Validate on physical iPhone Safari and Android Chrome devices, including backgrounding, thermal/CPU pressure, memory and long sessions. Desktop 4× emulation is not a physical-phone test.
7. Reconcile the independent adversarial review against the exact current source and CI evidence.

**Stage 1 remains OPEN. No Detection or DJ-technique implementation starts until all acceptance gates are met.**
