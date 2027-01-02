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

Current PR #6 head a5c16fc34d6d964705df48fedb941b6440f65b27 completed full CI successfully in run [53248732105](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53248732105). Typecheck, unit tests, production build, Chromium crossover including the new safe/unsafe seam calibration, five-fixture production ordinary-loop PCM capture, bounded PCM calibration, same-context observer comparison, no-copy PCM topology, readiness-gated Phrase Fade capture, 20-context readiness A/B, artifact upload, real-engine lifecycle, explicit 44.1 kHz, explicit 48 kHz and 4× CPU-emulation all passed.

The revised A/B assertion passed **20/20 scheduled transition windows**: each was 170,710 frames / 3.87098 s, contiguous, non-empty and gap-free. Whole armed-capture integrity by condition:
- Immediate attachment: **1/5** clean; 1,664 armed-gap frames total.
- 1 s / 128-contiguous-callback readiness gate: **10/10** clean; zero armed-gap frames.
- 3 s delayed attachment: **2/5** clean; 1,280 armed-gap frames total.

The gated condition reports 3,712 startup/pre-arm observer-gap frames across the group. These occur before capture arming and do not overlap the measured transition windows. They are observer timeline diagnostics, not proof of audible output dropouts or physical speaker underruns. The conclusion is that the readiness gate reliably produced a clean armed capture window in this 10-trial group, not that the entire browser output timeline or physical speaker path is gap-free.

The primary Phrase Fade capture in this run was contiguous at 44.1 kHz: 493,440 frames (11.189 s), zero dropped frames, peak 0.7470, stereo RMS 0.097492 / 0.097464. Its isolated scheduled transition window was 170,710 frames (3.871 s), contiguous, peak 0.70584, stereo RMS 0.079258 / 0.079266. Browser playback underrun counters were unavailable. Lifecycle, 44.1 kHz, 48 kHz and 4× CPU-emulation checks also passed. These measurements establish capture integrity and channel balance for the synthetic browser fixture; they do not prove musical quality, speaker continuity, real-phone performance or full tool acceptance.


## Source audit findings: controls still needing direct PCM acceptance

### Ordinary deck loops

The first production-loop capture in run 53244693762 was a flawed beat-match fixture: its Deep House demo buffer is generated at 118 BPM but the Track metadata was set to 124 BPM. Its sample-jump metrics must not be treated as valid beat-aligned loop-quality evidence. The current PR #6 head fixes this by matching each demo Track's BPM to the native demoSynth tempo and captures five actual DjAudioEngine/master paths in CI run [53248732105](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53248732105). All five captures are 44.1 kHz, contiguous, zero dropped frames and zero clipped samples. Across the three measured native one-bar wraps, maximum L/R sample jumps were:

- Hip-Hop 92 BPM: 0.00662 / 0.00520 / 0.00651; loop-release jump 0.00646; p99 local steps 0.07728 / 0.08322.
- Deep House 118 BPM: 0 / 0 / 0; release 0.00002; p99 0.12983 / 0.13012.
- Tech House 126 BPM: 0 / 0 / 0; release 0.00001; p99 0.15331 / 0.15454.
- Festival 128 BPM: 0 / 0 / 0; release 0.00001; p99 0.12266 / 0.12266.
- Drum & Bass 140 BPM: 0 / 0 / 0; release 0.00004; p99 0.16160 / 0.17107.

These beat-aligned demo-fixture boundaries are far below ordinary transient sample steps and show no obvious sample discontinuity in this run. They are encouraging, not a universal click-free verdict: no deliberately non-zero-crossing or tempo-mismatched production boundary, live production playback-rate change, real user track, or physical-device test has been completed. Several demo fixtures start a kick at or just after the loop boundary, so smooth zero-start transient behaviour is represented; this does not cover every arbitrary loop point.

The production-equivalent graph's controlled seam calibration also passed. A safe 2.000 s periodic loop measured max L/R boundary jumps 0.0050 / 0.0021 against p99 local steps 0.0389 / 0.0390. A deliberately unsafe 1.995 s phase-mismatch loop measured 0.2217 / 0.3632 against the same p99 range. Thus the diagnostic distinguishes the known-safe and known-unsafe fixtures. The separate 124-BPM multitone diagnostic loop (1.935 s) measured 0.1062 / 0.0826; the 1.25× version measured 0.0952 / 0.0762; the 1×→1.25× rate-change boundary measured 0.0209 / 0.0239; release/source replacement measured 0.0222 / 0.0103. These are synthetic OfflineAudioContext/production-equivalent graph diagnostics, not real-track or physical-output claims.

Continue with deliberately non-zero-crossing/tempo-mismatched production loop boundaries and representative real tracks; set any perceptual acceptance threshold using controlled safe/unsafe fixtures and listening. The current production loop capture still has no live rate-change path through a public playback-rate control. Do not move transport timing to UI timers.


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


## PCM estimator correction — 2 January 2027

A later direct review of the production-EQ browser measurement found a test-harness amplitude-normalization defect. Both the 80 Hz analyser route diagnostic and the interleaved stereo master-PCM estimator solve the two-basis least-squares normal equations for sine and cosine coefficients, then incorrectly apply an additional DFT-style `2/N` normalization. Those fitted coefficients are already peak-amplitude coefficients; the fitted peak amplitude is `Math.hypot(re, im)`. The extra factor therefore shrank a real 0.035 peak signal to approximately `0.035 * 2 / 8192 = 8.54e-6` in the 8192-sample analyser diagnostic, closely matching the reported near-zero tap. This explains the approximately -85 dB false failure without implicating the production DSP or PCM worklet.

### Changes on PR #8 branch

- Added `scripts/verification/sineAmplitude.ts`, a shared least-squares estimator supporting frame windows, interleaved channels and absolute capture-frame/time origins.
- Replaced both incorrect `2/N` calculations in `scripts/verification/audio-engine-browser-entry.ts` with the shared helper. No production DSP graph or control code was changed.
- Added `scripts/verification/sineAmplitude.test.ts` with five test groups: phase/frequency/sample-rate/window matrix; DC offset and deterministic noise; interleaved stereo with absolute frame/time origin; silence and peak/RMS identity; invalid-input rejection.
- Added the estimator tests to `npm test`.
- Independent numerical cross-check of the deterministic fixtures reproduced the expected peak amplitude to far better than the test tolerances.

### Exact-head CI

The changes are committed on PR #8 branch `feat/stage1-channel-eq-reverb-controls`; latest commit: `78e81700615d538c7e120c73c8bfea6ab4b360e6`. GitHub Actions run [53256985214](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53256985214) targets this exact head. At the latest inspection, TypeScript typecheck, unit tests (including the new estimator tests) and production build had passed; Playwright browser-runner installation was still in progress. Chromium, full production PCM lifecycle, explicit 44.1/48 kHz and mobile-emulation steps had not yet completed. Do not report the full run as passed until every required step finishes.

### Interpretation and next steps

The old -85 dB EQ result is not valid evidence of a production EQ failure because the measurement was mis-normalized. It is also not evidence that production EQ passes. The next gate is to let the corrected exact-head browser run finish, inspect the 80 Hz route values and measured neutral/+6/-12 dB PCM results, then inspect the complete lifecycle, sample-rate and mobile-emulation results. If the source tap is restored to the known 0.035 peak and downstream measurements are plausible, continue to investigate only any remaining stage-specific deviation. Keep production DSP unchanged unless a corrected, reproducible measurement demonstrates an engine defect.

Reference models retained rather than reinvented: [Google Chrome Web Audio Test Suite](https://github.com/GoogleChromeLabs/web-audio-samples/tree/main/src/tests/playwright) for Playwright/AudioWorklet PCM capture and [W3C Web Platform Tests Web Audio suite](https://github.com/web-platform-tests/wpt/tree/master/webaudio) for browser API conformance. The existing DJ-Mix Playwright and bounded PCM tap remain the integration harness; no parallel generic framework was introduced.

**Stage 1 remains NOT PASSED.** PR #8 remains draft and unmerged; PR #6 remains the base; `main` is untouched. Detection and DJ-technique work remain blocked.
