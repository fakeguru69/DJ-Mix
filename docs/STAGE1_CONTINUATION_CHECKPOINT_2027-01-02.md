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

Current PR #6 head 6527dda1a78d1fd4aaa8a78db3433d6f3f5496ce completed full CI successfully in run [53246496837](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53246496837). Typecheck, unit tests, production build, Chromium crossover, five-fixture production ordinary-loop PCM capture, bounded PCM calibration, same-context observer comparison, no-copy PCM topology, readiness-gated Phrase Fade capture, 20-context readiness A/B, artifact upload, real-engine lifecycle, explicit 44.1 kHz, explicit 48 kHz and 4× CPU-emulation all passed.

The revised A/B assertion passed **20/20 scheduled transition windows**: each was 170,710 frames / 3.87098 s, contiguous, non-empty and gap-free. Whole armed-capture integrity by condition:
- Immediate attachment: **2/5** clean; 1,408 armed-gap frames total.
- 1 s / 128-contiguous-callback readiness gate: **10/10** clean; zero armed-gap frames.
- 3 s delayed attachment: **0/5** clean; 2,176 armed-gap frames total.

The gated condition reports 3,328 startup/pre-arm observer-gap frames across the group. These occur before capture arming and do not overlap the measured transition windows. They are observer timeline diagnostics, not proof of audible output dropouts or physical speaker underruns. The conclusion is that the readiness gate reliably produced a clean armed capture window in this 10-trial group, not that the entire browser output timeline or physical speaker path is gap-free.

The primary Phrase Fade capture in this run was contiguous at 44.1 kHz: 494,336 frames (11.209 s), zero dropped frames, peak 0.7470, stereo RMS 0.097437 / 0.097408. Its isolated scheduled transition window was 170,710 frames (3.871 s), contiguous, peak 0.70584, stereo RMS 0.079263 / 0.079271. Browser playback underrun counters were unavailable. Lifecycle, 44.1 kHz, 48 kHz and 4× CPU-emulation checks also passed. These measurements establish capture integrity and channel balance for the synthetic browser fixture; they do not prove musical quality, speaker continuity, real-phone performance or full tool acceptance.


## Source audit findings: controls still needing direct PCM acceptance

### Ordinary deck loops

The first production-loop capture in run 53244693762 was a flawed beat-match fixture: its Deep House demo buffer is generated at 118 BPM but the Track metadata was set to 124 BPM. Its sample-jump metrics must not be treated as valid beat-aligned loop-quality evidence. The current PR #6 head fixes this by matching each demo Track's BPM to the native demoSynth tempo and captures five actual DjAudioEngine/master paths in CI run [53246496837](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53246496837). All five captures are 44.1 kHz, contiguous, zero dropped frames and zero clipped samples. Across the three measured native one-bar wraps, maximum L/R sample jumps were:

- Hip-Hop 92 BPM: 0.00594 / 0.00535 / 0.00572; loop-release jump 0.00299; p99 local steps 0.0774 / 0.0834.
- Deep House 118 BPM: 0 / 0 / 0; release 0.00001; p99 0.1298 / 0.1301.
- Tech House 126 BPM: 0 / 0 / 0; release 0.00002; p99 0.1534 / 0.1545.
- Festival 128 BPM: 0 / 0 / 0; release 0.00001; p99 0.1227 / 0.1227.
- Drum & Bass 140 BPM: 0 / 0 / 0; release 0.00004; p99 0.1619 / 0.1714.

These beat-aligned demo-fixture boundaries are far below ordinary transient sample steps and show no obvious sample discontinuity in this run. They are encouraging, not a universal click-free verdict: no safe/unsafe threshold calibration, deliberately non-zero-crossing or tempo-mismatched boundary, live playback-rate change, real user track, or physical-device test has been completed. Several demo fixtures start a kick at or just after the loop boundary, so smooth zero-start transient behaviour is represented; this does not cover every arbitrary loop point.

Continue with controlled safe/unsafe fixtures and listening to justify a boundary threshold; add production rate-change and loop-exit measurements, and use representative real tracks when available. If quality fails, evaluate source-frame-correct seam search/crossfade or a worklet/resampler loop implementation. Do not move transport timing to UI timers.


### EQ

The deck graph has a 200 Hz low-shelf, a 1 kHz peaking mid filter and a 4.6 kHz high-shelf. On the PR #6 branch, the low-shelf gain is reset/cancelled but has no active manual gain-control path; transition techniques instead use a separate sub-150 Hz bass low-pass/gain branch plus mid and selected high-shelf automation. This is a three-way bass/mid/high transition path, but the dedicated bass branch is not a conventional low-shelf control. The current browser envelope matrix requires incoming high-shelf gain ramps for `bass_swap` and `filter_blend`; these remain schedule-level assertions, not rendered frequency-response proof.

On the PR #6 branch, the inspected UI components expose tension filter, crossfader, loops and selected effects, but no manual per-deck low/mid/high EQ controls or manual reverb amount/on-off control. Echo division/feedback are user-operable; reverb is used by internal transition paths. PR #8 is the separate draft feature branch for manual EQ and reverb controls; it has not been merged or accepted.

Draft PR #8, [per-deck 3-band EQ and reverb controls](https://github.com/FakeGuru69/DJ-Mix/pull/8), adds manual low/mid/high sliders and independent manual reverb sends while preserving transition-owned controls. Its first CI head passed the separate graph-response test and full 44.1/48 kHz + mobile-emulation suite. I found that its first EQ PCM test uses a separately constructed production-equivalent OfflineAudioContext graph, not the actual `DjAudioEngine`; a direct production-engine PCM test has now been added on PR #8 to call `setDeckEq()` and measure 80 Hz / 1 kHz / 10 kHz through the real deck/master graph. The first direct-engine run exposed a test-harness routing error: the test selected its deck from a stale snapshot before public `playTrack()` setup, and the measured neutral output was near-silent (−77.964 dB). The latest PR #8 head selects the authoritative active deck after setup and asserts deck gain/crossfader/gate routing before PCM measurement. That corrected test is pending a fresh full CI result; manual reverb tail is also being tested through the real engine master output.

Required next tests: positive/negative gain sweeps for each EQ band; neutral reconstruction; left/right magnitude and phase; crossover interaction; rendered two-deck EQ swaps with loudness, clipping and transient measurements. Add UI controls only as a separately scoped product feature after engine control semantics are proven.

### F1/F2 cancellation repair

PR #6 includes:
- incoming-track deletion cancellation independent of key-lock availability;
- outgoing deck snapshot/restoration and source recreation for scheduled-stop techniques;
- cancellation of transient one-shot FX on abort/Pause/seek;
- playback-rate automation restoration on abort;
- browser lifecycle coverage for deletion and Pause/seek cleanup.

The full current-head PR #6 run 53246496837 passed the real-engine lifecycle assertions, explicit 44.1/48 kHz checks and 4× CPU emulation. Continue to require a full current-head CI run after any subsequent source/test changes.

## Physical-device execution guide

Added [`docs/STAGE1_PHYSICAL_DEVICE_TEST_PROTOCOL.md`](STAGE1_PHYSICAL_DEVICE_TEST_PROTOCOL.md), a repeatable iPhone Safari / Android Chrome validation sequence covering transport lifecycle, fader/transitions, ordinary loops, echo/reverb tails, combined-tool stress and long-session resource behaviour. This is a test protocol, not evidence that physical-device tests have been run.

## Reference research

Draft PR #7, [DJ audio-engine reference study](https://github.com/FakeGuru69/DJ-Mix/pull/7), remains docs-only and unmerged. Its Section 22 now records the ordinary-loop and EQ coverage findings above. It also compares Mixxx, MochaMix, Velyos Deck, Traktor, Serato, rekordbox and djay. No third-party source code was copied. Respect each project's license before any future code reuse.

## Latest Phrase Fade PCM capture inspection

The primary production Phrase Fade capture in run 53246496837 was 494,336 stereo frames at 44.1 kHz (11.2094 s), contiguous with zero dropped frames. Peak was 0.7470; overall RMS was 0.09742 (left 0.09744, right 0.09741). The extracted scheduled transition window was 170,710 frames (3.8710 s), contiguous; peak 0.70584, RMS 0.07927, with effectively equal channel RMS. The browser reported playbackStatsSupported=false, so output underrun counters were unavailable. These measurements establish capture continuity and channel balance for this fixture, not audible quality, absence of physical output underruns, or universal transition quality. The source music fixture and reference mix are not a mastered perceptual benchmark.


## Remaining Stage 1 gates

1. Preserve the successful current-head CI and inspected artifact evidence on every subsequent source/test change.
2. Calibrate the five BPM-matched production-loop captures with controlled safe/unsafe seam fixtures; add production playback-rate-change and non-zero-crossing/tempo-mismatched boundary tests, then justify thresholds using listening and representative real tracks.
3. Complete the direct production-engine positive/negative EQ response and neutral-reconstruction PCM tests on PR #8 after the active-deck routing correction passes CI; then add a frequency sweep, phase/crossover interaction and two-deck EQ-swap measurements.
4. Add combined-control tests only after individual controls pass.
5. Inspect complete transition PCM and event traces for cancellation, echo/reverb tails, fade/EQ/bass paths and combined operation; do not infer sound quality from scheduling assertions.
6. Validate on physical iPhone Safari and Android Chrome devices, including backgrounding, thermal/CPU pressure, memory and long sessions. Desktop 4× emulation is not a physical-phone test.
7. Reconcile the independent adversarial review against the exact current source and CI evidence.

**Stage 1 remains OPEN. No Detection or DJ-technique implementation starts until all acceptance gates are met.**
