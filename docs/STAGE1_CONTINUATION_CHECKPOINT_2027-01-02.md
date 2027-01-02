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

### Latest full CI and A/B result

Current PR #6 production/test head `562d68cdc63b762806893b0582c6fcf926d9677c` completed full CI successfully in run [53241679281](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53241679281). All 20 workflow steps passed: typecheck, unit tests, production build, Chromium crossover (including the new ordinary-loop seam diagnostic), bounded PCM calibration, same-context observer comparison, no-copy PCM topology, readiness-gated Phrase Fade capture, 20-context readiness A/B, artifact upload, real-engine lifecycle, explicit 44.1 kHz, explicit 48 kHz and 4× CPU-emulation. The new loop test is verification-only; no production audio DSP changed.

The revised A/B assertion passed **20/20 scheduled transition windows**: each was 170,710 frames / 3.87098 s, contiguous, non-empty and gap-free. Whole armed-capture integrity by condition:
- Immediate attachment: **1/5** clean; 1,664 armed-gap frames total.
- 1 s / 128-contiguous-callback readiness gate: **10/10** clean; zero armed-gap frames.
- 3 s delayed attachment: **0/5** clean; 1,920 armed-gap frames total.

The gated condition still reports 7,808 startup/pre-arm observer-gap frames across 9/10 traces. These occur before capture arming and do not overlap the measured transition window. They are observer timeline diagnostics, not proof of audible output dropouts or physical speaker underruns. The conclusion is that the readiness gate reliably produced a clean armed capture window in this 10-trial group, not that the entire browser output timeline or physical speaker path is gap-free.

The primary production Phrase Fade capture in this run was contiguous at 44.1 kHz: 494,336 frames (11.209 s), zero dropped frames, peak 0.747, stereo RMS 0.097437 / 0.097408. Its isolated scheduled transition window was 170,710 frames (3.871 s), contiguous, peak 0.706, stereo RMS 0.079263 / 0.079271. The engine lifecycle, 44.1 kHz, 48 kHz and 4× CPU-emulation checks also passed. These measurements establish capture integrity and channel balance for the synthetic browser fixture; they do not prove musical quality, speaker continuity, real-phone performance or full tool acceptance.

## Source audit findings: controls still needing direct PCM acceptance

### Ordinary deck loops

`toggleLoop()` aligns the start to a locally fitted beat or track grid, then calls `restartActive(loopStart, true, bars)`. `startDeckPlayback()` uses native `AudioBufferSourceNode.loop`, `loopStart` and `loopEnd`. No explicit seam crossfade or seam search was found in this ordinary loop path.

The rendered-PCM Loop Roll test checks equal-power one-shot handoff envelopes. A new ordinary-loop diagnostic was added to `run-crossover-browser.mjs`: it renders native `AudioBufferSourceNode.loopStart/loopEnd` in an `OfflineAudioContext` with a synthetic mixed-tone buffer, at 1×, 1.25×, a 1×→1.25× rate change and loop release. In CI run [53241679281](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53241679281), 48 kHz / BPM 124, measured 1× repeated-wrap max boundary jump L/R 0.0919/0.0539 (p99 local step 0.0387/0.0387; min boundary-window RMS 0.1574/0.1867; peak 0.4087/0.4095). At 1.25× the jump was 0.0825/0.0482; during 1×→1.25× it was 0.0175/0.0333; loop release/source replacement 0.0133/0.0186. These are diagnostic values, not a click-quality pass: no perceptual threshold is set, and this offline synthetic test does not traverse the production deck graph or live output.

Required next test: capture the actual production deck/master graph through repeated native loop wraps on tonal bass, sustained, percussive and mixed fixtures; measure boundary sample discontinuity, short-window RMS/energy dips, peaks/clipping and stereo continuity. Include non-zero-crossing and phase-mismatched boundaries, rate change and loop exit. Then justify a PCM threshold using controlled safe/unsafe fixtures and listening. If quality fails, evaluate source-frame-correct seam search/crossfade or a worklet/resampler loop implementation. Do not move transport timing to UI timers.

### EQ

The deck graph has a 200 Hz low-shelf, a 1 kHz peaking mid filter and a 4.6 kHz high-shelf. The low-shelf gain is reset/cancelled but static source audit found no active gain-scheduling path. Transition techniques instead use a separate sub-150 Hz bass low-pass/gain branch plus mid and selected high-shelf automation. This is a three-way bass/mid/high transition path, but the dedicated bass branch is not a conventional low-shelf control. The current browser envelope matrix requires incoming high-shelf gain ramps for `bass_swap` and `filter_blend`; these remain schedule-level assertions, not rendered frequency-response proof.

The inspected UI components expose tension filter, crossfader, loops and selected effects, but no manual per-deck low/mid/high EQ controls or manual reverb amount/on-off control. Echo division/feedback are user-operable; reverb is used by internal transition paths. Therefore distinguish internal transition automation from a complete manual 3-band channel EQ or full manual FX section.

Required next tests: positive/negative gain sweeps for each EQ band; neutral reconstruction; left/right magnitude and phase; crossover interaction; rendered two-deck EQ swaps with loudness, clipping and transient measurements. Add UI controls only as a separately scoped product feature after engine control semantics are proven.

### F1/F2 cancellation repair

PR #6 includes:
- incoming-track deletion cancellation independent of key-lock availability;
- outgoing deck snapshot/restoration and source recreation for scheduled-stop techniques;
- cancellation of transient one-shot FX on abort/Pause/seek;
- playback-rate automation restoration on abort;
- browser lifecycle coverage for deletion and Pause/seek cleanup.

The full current-head run 53240098186 passed the real-engine lifecycle assertions. Continue to require a full current-head CI run after any subsequent source/test changes.

## Physical-device execution guide

Added [`docs/STAGE1_PHYSICAL_DEVICE_TEST_PROTOCOL.md`](STAGE1_PHYSICAL_DEVICE_TEST_PROTOCOL.md), a repeatable iPhone Safari / Android Chrome validation sequence covering transport lifecycle, fader/transitions, ordinary loops, echo/reverb tails, combined-tool stress and long-session resource behaviour. This is a test protocol, not evidence that physical-device tests have been run.

## Reference research

Draft PR #7, [DJ audio-engine reference study](https://github.com/FakeGuru69/DJ-Mix/pull/7), remains docs-only and unmerged. Its Section 22 now records the ordinary-loop and EQ coverage findings above. It also compares Mixxx, MochaMix, Velyos Deck, Traktor, Serato, rekordbox and djay. No third-party source code was copied. Respect each project's license before any future code reuse.

## Latest Phrase Fade PCM capture inspection

The primary production Phrase Fade capture in run 53240098186 was 493,440 stereo frames at 44.1 kHz (11.1891 s), contiguous with zero dropped frames. Peak was 0.7470; overall RMS was 0.09751 (left 0.09752, right 0.09750). The extracted scheduled transition window was 170,710 frames (3.8710 s), contiguous; peak 0.70584, RMS 0.07927, with effectively equal channel RMS. The browser reported `playbackStatsSupported: false`, so output underrun counters were unavailable. These measurements establish capture continuity and channel balance for this fixture, not audible quality, absence of physical output underruns, or universal transition quality. The source music fixture and reference mix are not a mastered perceptual benchmark.

The 4× emulation step completed in Chromium at a 390×844, 3× viewport with CPU throttle rate 4. The rapid-fader PCM acceptance check passed. This is not a physical iPhone/Android test.

## Remaining Stage 1 gates

1. Preserve the successful current-head CI and inspected artifact evidence on every subsequent source/test change.
2. Extend the ordinary-loop diagnostic from the OfflineAudioContext native primitive to the actual production deck/master graph; set evidence-based seam thresholds and cover rate change/loop exit.
3. Add direct positive/negative EQ response and neutral-reconstruction PCM tests; verify actual transition automation and bass crossover separately.
4. Add combined-control tests only after individual controls pass.
5. Inspect complete transition PCM and event traces for cancellation, echo/reverb tails, fade/EQ/bass paths and combined operation; do not infer sound quality from scheduling assertions.
6. Validate on physical iPhone Safari and Android Chrome devices, including backgrounding, thermal/CPU pressure, memory and long sessions. Desktop 4× emulation is not a physical-phone test.
7. Reconcile the independent adversarial review against the exact current source and CI evidence.

**Stage 1 remains OPEN. No Detection or DJ-technique implementation starts until all acceptance gates are met.**
