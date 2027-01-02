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

Current PR #6 head `b856c3d0861f9cfdf034336a55fb1e1d6e671a13` completed full CI successfully in run [53244693762](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53244693762). Typecheck, unit tests, production build, Chromium crossover, production ordinary-loop PCM capture, bounded PCM calibration, same-context observer comparison, no-copy PCM topology, readiness-gated Phrase Fade capture, 20-context readiness A/B, artifact upload, real-engine lifecycle, explicit 44.1 kHz, explicit 48 kHz and 4× CPU-emulation all passed.

The revised A/B assertion passed **20/20 scheduled transition windows**: each was 170,710 frames / 3.87098 s, contiguous, non-empty and gap-free. Whole armed-capture integrity by condition:
- Immediate attachment: **0/5** clean; 2,176 armed-gap frames total.
- 1 s / 128-contiguous-callback readiness gate: **10/10** clean; zero armed-gap frames.
- 3 s delayed attachment: **1/5** clean; 12,288 armed-gap frames total.

The gated condition reports 3,968 startup/pre-arm observer-gap frames across 9/10 traces. These occur before capture arming and do not overlap the measured transition windows. They are observer timeline diagnostics, not proof of audible output dropouts or physical speaker underruns. The conclusion is that the readiness gate reliably produced a clean armed capture window in this 10-trial group, not that the entire browser output timeline or physical speaker path is gap-free.

The primary Phrase Fade capture in this run was contiguous at 44.1 kHz: 493,440 frames (11.189 s), zero dropped frames, peak 0.747, stereo RMS 0.097525 / 0.097496. Its isolated scheduled transition window was 170,710 frames (3.871 s), contiguous, peak 0.706, stereo RMS 0.079263 / 0.079271. Lifecycle, 44.1 kHz, 48 kHz and 4× CPU-emulation checks also passed. These measurements establish capture integrity and channel balance for the synthetic browser fixture; they do not prove musical quality, speaker continuity, real-phone performance or full tool acceptance.

## Source audit findings: controls still needing direct PCM acceptance

### Ordinary deck loops

`toggleLoop()` aligns the start to a locally fitted beat or track grid, then calls `restartActive(loopStart, true, bars)`. `startDeckPlayback()` uses native `AudioBufferSourceNode.loop`, `loopStart` and `loopEnd`. No explicit seam crossfade or seam search was found in this ordinary loop path.

The rendered-PCM Loop Roll test checks equal-power one-shot handoff envelopes. The first ordinary-loop diagnostic rendered the native `AudioBufferSourceNode.loopStart/loopEnd` primitive in an `OfflineAudioContext`; it showed synthetic-tone wrap jumps larger than that fixture's p99 local steps, so a production-graph test was added rather than treating the synthetic result as a defect.

The actual `DjAudioEngine.playTrack() + toggleLoop(1) + toggleLoop(1)` production deck/master capture in run [53244693762](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53244693762) was inspected from its uploaded Float32 WAV and JSON trace. It is a 44.1 kHz, 296,320-frame stereo capture (6.72 s), contiguous with zero dropped frames, no telemetry overflow, no clipping and peak 0.747. On the Deep House demo fixture, the three native one-bar wraps measured maximum L/R sample jumps 0.04233, 0.03823 and 0.03413; the capture's p99 ordinary sample steps were 0.12674 L / 0.12655 R and p99.9 were 0.23655 / 0.23502. The loop-release/source-replacement boundary measured 0.000496. Thus, in this fixture the measured wrap jumps were below the ordinary p99 local step and do not appear as waveform outliers. This is encouraging but not a universal click-free verdict: one fixture, 1× playback, one browser run, and no calibrated perceptual threshold.

PR #8 adds a broader five-demo-genre production loop PCM matrix (Hip-Hop, Deep House, Tech House, Festival/Electronic and Drum & Bass) on its draft branch; those results are not yet accepted as part of PR #6. Continue to measure boundary sample discontinuity, short-window RMS/energy dips, peaks/clipping and stereo continuity; include rate changes, non-zero-crossing/phase-mismatched boundaries and loop exit. Justify any acceptance threshold using controlled safe/unsafe fixtures and listening. If quality fails, evaluate source-frame-correct seam search/crossfade or a worklet/resampler loop implementation. Do not move transport timing to UI timers.

### EQ

The deck graph has a 200 Hz low-shelf, a 1 kHz peaking mid filter and a 4.6 kHz high-shelf. The low-shelf gain is reset/cancelled but static source audit found no active gain-scheduling path. Transition techniques instead use a separate sub-150 Hz bass low-pass/gain branch plus mid and selected high-shelf automation. This is a three-way bass/mid/high transition path, but the dedicated bass branch is not a conventional low-shelf control. The current browser envelope matrix requires incoming high-shelf gain ramps for `bass_swap` and `filter_blend`; these remain schedule-level assertions, not rendered frequency-response proof.

The inspected UI components expose tension filter, crossfader, loops and selected effects, but no manual per-deck low/mid/high EQ controls or manual reverb amount/on-off control. Echo division/feedback are user-operable; reverb is used by internal transition paths. Therefore distinguish internal transition automation from a complete manual 3-band channel EQ or full manual FX section.

Draft PR #8, [per-deck 3-band EQ and reverb controls](https://github.com/FakeGuru69/DJ-Mix/pull/8), adds manual low/mid/high sliders and independent manual reverb sends while preserving transition-owned controls. Its first CI head passed the separate graph-response test and full 44.1/48 kHz + mobile-emulation suite. I found that its first EQ PCM test uses a separately constructed production-equivalent OfflineAudioContext graph, not the actual `DjAudioEngine`; a direct production-engine PCM test has now been added on PR #8 to call `setDeckEq()` and measure 80 Hz / 1 kHz / 10 kHz through the real deck/master graph. That new test is pending CI and is not yet evidence of passing production EQ response. Manual reverb tail is also being tested through the real engine master output.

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
