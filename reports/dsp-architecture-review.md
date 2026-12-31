# DJ-Mix DSP Architecture Review

**Status:** Research and engineering decision record  
**Date:** 2026-12-31  
**Branch:** `fix/audio-engine-stage-1-crossover` (current integration branch)  
**Scope:** Real-time audio processing on mobile-class CPUs, with the current Web Audio implementation as the baseline.


**Provenance and status note:** This architecture review was originally researched on PR #1's `fix/audio-engine-staged-repair` branch and has been carried into PR #2. Historical commit hashes and CI run references in the follow-up sections refer to that earlier branch. The current implementation and validation status are tracked in [`reports/implementation-progress.md`](./implementation-progress.md). Current PR #2 verification is summarized at the end of this document.

## Executive decision

Do not rewrite the audio engine wholesale and do not introduce WASM merely because this is a DJ application. Keep browser-native Web Audio nodes for standard filters, gain, delay, convolution, and dynamics while they meet measured quality and latency requirements. Use an `AudioWorkletProcessor` for custom sample-level DSP only when a requirement cannot be met cleanly with native nodes. Consider WASM inside an AudioWorklet only when profiling demonstrates that the custom DSP is computationally significant or benefits from a portable native DSP implementation. If the product later becomes a native iOS/Android app with tighter device integration requirements, benchmark native Audio Unit / Oboe implementations against the Web Audio version rather than assuming they are automatically better.

**Crossover status (verified 2026-12-31):** The production LR4 crossover now passes the rendered Chromium OfflineAudioContext test at commit `37f0107e3323545123a97206f38c94f5ce4dedeb` (GitHub Actions run [#76](https://github.com/fakeguru69/DJ-Mix/actions/runs/52958162297)). Typecheck, all six unit tests, production build, browser runner installation, Chromium installation, and the rendered response test all completed successfully. Across 40 Hz–8 kHz, the in-phase summed response stayed within the ±1 dB criterion; at the 150 Hz split, each single stage measured approximately -3.01 dB, each two-stage branch -6.02 dB, and the combined output approximately 0.00 dB. The root cause was a Web Audio parameter-unit misunderstanding: for `lowpass` and `highpass`, `BiquadFilterNode.Q` is interpreted in dB, so a Butterworth section requires `20 * log10(1 / sqrt(2))` (approximately -3.0103 dB), not the linear value `sqrt(1/2)`. See the [Web Audio specification](https://www.w3.org/TR/webaudio/#BiquadFilterNode) and [MDN Q documentation](https://developer.mozilla.org/en-US/docs/Web/API/BiquadFilterNode/Q).

**Stereo-preservation status (verified 2026-12-31):** the low branch no longer folds left/right to mono. The production graph preserves stereo through the low-pass branch and routes that branch directly to the deck bass gain. The anti-phase 60 Hz rendered test measured -0.22 dB on the low branch and -0.00 dB for the complete crossover, meeting the current >= -1 dB acceptance threshold. This verifies that the previous destructive mono-sum cancellation is absent in the tested Chromium graph. It does not establish mono-compatibility, perceived bass-image quality, or correct behaviour on every mobile browser/device. Those remain separate product and device-validation questions.

## 1. Real-time architecture for a phone

### 1.1 Processing model

The audio rendering callback is a deadline-driven real-time path. A 128-frame quantum at 48 kHz represents approximately 2.67 ms of audio. The callback must finish its work within its available deadline; missing it can produce glitches or dropouts. This is not equivalent to average CPU usage over a second.

The real-time path must not:
- allocate objects or large buffers per render quantum;
- perform file, network, database, or console I/O;
- wait on locks, promises, timers, or other threads;
- trigger unpredictable garbage collection;
- perform expensive analysis, model inference, decoding, or resampling setup;
- depend on UI/main-thread scheduling for sample-accurate events.

Keep analysis, waveform generation, loudness measurement, track loading, key-lock preparation, and transition planning off the real-time render path. Prepare buffers and automation ahead of their scheduled start times.

### 1.2 Recommended layering

| Layer | Recommended implementation | Reason |
|---|---|---|
| Deck playback, basic EQ, gain, pan, delay, convolution | Web Audio native nodes | Browser/OS optimized; no JavaScript sample loop |
| Sample-accurate custom transition envelopes | AudioParam automation scheduled against AudioContext time | Avoid wall-clock timer drift |
| Custom filters, transient shaping, stereo utilities | AudioWorklet when native graph is insufficient | Dedicated audio rendering thread and deterministic block processing |
| Expensive custom DSP | WASM called from AudioWorklet, only after profiling | Reuse optimized DSP kernels; not a substitute for good real-time design |
| Track analysis, ONNX inference, cue generation, key detection | Worker / offline processing | Not deadline-critical; isolate from playback |
| Native application path, if later required | iOS Audio Units / Android Oboe | Device-level control and native integration; benchmark separately |

The Web Audio API's AudioWorklet is designed to move custom audio processing away from the main UI thread. It does not remove real-time constraints: the processor still needs bounded work and must avoid allocations, blocking, and unpredictable operations. Native Web Audio nodes should remain the default for ordinary biquads and gain operations.

### 1.3 Mobile performance budgets

Do not set a single arbitrary CPU percentage as the acceptance test. Record:
- render quantum size and sample rate;
- audio callback / worklet processing time distribution (median, p95, p99, maximum);
- underruns, glitches, and callback deadline misses;
- end-to-end output latency and control-to-audio scheduling error;
- CPU and memory on representative low-, mid-, and high-tier phones;
- thermal behaviour after at least 30 minutes;
- battery drain during a representative continuous mix;
- behaviour when the screen is locked, app backgrounded, or notifications interrupt the UI.

Test at 44.1 kHz and 48 kHz, stereo, two simultaneously playing decks, all normal EQ/filter paths, and the maximum supported concurrent effects. Add stress cases for key-lock preparation and track loading while audio is playing. The target is no audible glitches and no missed scheduled transitions during a 60-minute soak on the lowest supported device class.

## 2. Crossover reference design

### 2.1 LR4 requirements

A conventional fourth-order Linkwitz-Riley crossover (LR4) is formed by cascading two second-order Butterworth sections in each branch. Each second-order section uses Q approximately 0.7071. The low-pass and high-pass branches each reach approximately -6 dB at the crossover frequency; their phase relationship is chosen so that their electrical sum is flat in magnitude.

For a two-way split, the production acceptance test must verify:
1. Low-pass magnitude response independently.
2. High-pass magnitude response independently.
3. Phase difference between branches across the crossover region.
4. Complex sum (not merely sum of magnitudes) across the crossover region.
5. Both channels independently, plus the actual stereo-to-mono bass policy.
6. Correct behaviour at multiple sample rates and split frequencies.

A test that measures only the final sum cannot identify which branch is wrong. A test that measures only branch magnitudes cannot prove that their phases sum correctly.

### 2.2 Current implementation assessment

The current graph in `src/audio/crossover.ts` uses:
- two cascaded high-pass `BiquadFilterNode` nodes;
- two cascaded low-pass `BiquadFilterNode` nodes;
- Butterworth Q expressed in Web Audio's dB convention: `20 * Math.log10(Math.SQRT1_2)`, approximately -3.0103 dB per section;
- a `ConstantSourceNode` to modulate the high-pass frequency AudioParams;
- independent stereo low- and high-frequency branches, with no mono fold in the crossover.

The rendered Chromium verification passed on commit `f34a404799b38b4e1ae2320f66929598fc498406`, GitHub Actions run [#52958804642](https://github.com/fakeguru69/DJ-Mix/actions/runs/52958804642):
- Typecheck passed.
- All six unit tests passed.
- Production build passed.
- Browser runner and Chromium installation passed.
- Production crossover OfflineAudioContext render passed at 40, 75, 120, 140, 150, 160, 180, 220, 300, 1000 and 8000 Hz.
- At the 150 Hz split, both single Butterworth stages measured -3.01 dB and both two-stage LR4 branches measured -6.02 dB.
- The in-phase summed response measured approximately 0.00 dB across the tested grid, within the +/-1 dB acceptance criterion.
- With a 60 Hz anti-phase stereo input, the low branch measured -0.22 dB and the complete crossover measured -0.00 dB. The anti-phase stereo preservation assertion passed.

The earlier +7.43 dB combined response and approximately -32 dB anti-phase result were from the prior incorrect Q configuration and mono-fold topology. They are historical diagnostics, not current behaviour.

### 2.3 TPT versus cascaded biquads

JUCE documents its Linkwitz-Riley implementation as a TPT (Topology-Preserving Transform) structure and defines its LR4 filter as a -24 dB/octave crossover whose low/high outputs sum to an all-pass response. TPT structures are particularly relevant when cutoff frequency is modulated, because they are designed to behave robustly under parameter changes. A static, correctly configured cascade of biquads can also implement LR4.

Decision:
- First prove the current native-node graph and test harness using independent response and phase measurements.
- If the native graph remains correct for static and automated cutoffs, retain it; it is efficient and avoids a custom DSP loop.
- If cutoff modulation produces unacceptable behaviour or the graph cannot meet measurable requirements, prototype a TPT LR4 in AudioWorklet.
- Compare both implementations with identical deterministic input signals and offline render tests.
- Do not copy JUCE source code into this project without reviewing its licence and the project's distribution obligations. Reimplementing the published filter design from first principles is preferable to copying implementation code.

### 2.4 Stereo bass fold is a product decision, not a free optimisation

The previous mono fold cancelled opposing-polarity bass. The current production graph instead preserves stereo through the low-pass branch. The rendered anti-phase test now measures -0.22 dB on the low branch and -0.00 dB for the full crossover at 60 Hz, rather than the prior approximately -30 dB collapse.

This is a deliberate topology choice, not proof that stereo bass is universally preferable. Preserve the following follow-up checks:
- Measure inter-channel correlation and phase on a diverse real-world music corpus.
- Check mono fold-down compatibility at the master/output stage and on common playback systems.
- Measure peak and true-peak changes with wide-stereo low-frequency material.
- Verify centre-image stability and bass localisation perceptually.
- Add test cases for partially correlated, uncorrelated, mono, and polarity-inverted material.

Do not reintroduce an implicit mono fold inside the crossover. If a mono-compatible bass mode is later required, implement it as an explicit selectable/output policy with defined handling for anti-phase content.

## 3. Filter modulation and gain automation

- Use AudioParam automation on a stable graph for gain and frequency controls.
- Avoid changing `BiquadFilterNode.type` at an arbitrary wall-clock time during a transition; type changes are not continuous AudioParam automation. Use parallel filter paths and crossfade if a topology change must be audible and sample-accurate.
- Schedule all audible events using `AudioContext.currentTime` and AudioParam methods. `setTimeout` may update UI state or perform cleanup, but must not determine loop boundaries or audible transition timing.
- Before scheduling a new envelope, cancel or hold conflicting future automation deliberately. Define whether the new envelope starts from the instantaneous value or a known baseline.
- Ensure all deck, effect, loop, scratch, and transition paths share the intended gain staging. A path that bypasses the deck gain can defeat loudness matching and headroom.
- A dynamics compressor is not a substitute for a true-peak limiter. Establish gain staging and headroom before choosing a final protection stage.

## 4. Effects and transition design

Every effect or transition must have an explicit signal-flow diagram and rendered acceptance tests.

| Subsystem | Required verification |
|---|---|
| Echo / delay | Feedback stability, tail duration, automation replacement, no stuck feedback, peak growth |
| Reverb | Deterministic impulse for tests, decay/RT60, wet gain, tail after deck stop |
| Loop bridge / loop roll | Audio-clock loop start/end, boundary discontinuity, click energy, dry/wet overlap |
| Slip roll | No unintended dry duplication, level continuity, phase and boundary clicks |
| Backspin | Correct deck gain path, pitch trajectory, tail and stop behaviour |
| Sweep / filter blend | Scheduled topology and frequency changes, phase and gain discontinuity |
| Bass swap | No low-frequency gap or excess overlap, loudness continuity, kick alignment |
| Master output | True peak, clipping, inter-sample peaks, loudness jump and compressor gain reduction |

Use deterministic seeds or fixed impulses in tests. Random production reverb impulses can remain a creative option, but test fixtures must be repeatable.

## 5. Verification strategy

### 5.1 Unit / mathematical tests

Add tests for:
- filter coefficient generation and stability, if custom filters are introduced;
- frequency response at a logarithmic sweep of frequencies;
- phase response and group delay;
- branch sum as complex transfer functions;
- channel correlation and anti-phase handling;
- gain-envelope continuity and bounds;
- loop boundary discontinuity;
- delay feedback decay and stability;
- peak and true-peak estimation;
- sample-rate conversion and resampler anti-aliasing.

### 5.2 Browser render tests

Use the production graph, not a copied test implementation. Render deterministic sine sweeps, impulses, stepped tones, correlated stereo, uncorrelated stereo, and anti-phase stereo through `OfflineAudioContext`. Capture left and right separately. Report branch magnitude, phase, sum magnitude, peak, RMS, and error against the reference.

For the crossover, use a tolerance justified by the browser's implementation and measurement method; do not loosen the threshold to make a broken implementation pass. Use a frequency grid dense enough to expose narrow resonances and phase anomalies.

### 5.3 Device matrix

At minimum:
- Android low-tier and mid-tier physical phones;
- recent high-tier Android phone;
- supported iPhone generation(s);
- Chrome Android and Safari iOS versions in the support matrix;
- 44.1 kHz and 48 kHz;
- wired and Bluetooth output (latency measured separately);
- foreground, background, screen lock, interruption/resume;
- 30- and 60-minute continuous mixes.

Record device model, OS, browser, sample rate, output route, buffer/quantum information where available, CPU, memory, thermal state, glitches, and latency. Browser desktop CI is necessary but does not certify mobile real-time performance.

## 2026-12-31 follow-up: audio-clocked loop bridge handoff

The transition engine now has a per-deck source gain and a dedicated `scheduleDeckLoop()` handoff for `loop_bridge`. Instead of toggling `AudioBufferSourceNode.loop` from a wall-clock `setTimeout`, it schedules a replacement looping source at the planned `AudioContext` time, routes it through the same deck low/EQ and crossover branches, and crossfades source gains over 20 ms. The outgoing source is stopped just after the crossfade and disconnected from its `onended` callback. This makes the bridge's loop-entry boundary independent of JavaScript timer throttling.

**Verification boundary:** commit `cfa286fa80c2999bdd4a8d01ed312bc49822330a`, GitHub Actions run [#52959470884](https://github.com/fakeguru69/DJ-Mix/actions/runs/52959470884), passed TypeScript checking, all six existing unit tests, production build, Chromium installation, and the existing production crossover browser test. These checks establish compilation and no crossover regression; they do **not** measure loop handoff continuity, transient peaks, phase discontinuity, or mobile timing. A dedicated rendered loop-transition harness is still required before calling this loop repair acoustically verified.

The `loop_roll` path has now also been moved off wall-clock timers. It schedules the first replacement loop for the audio-clock time the original playhead reaches the selected loop boundary, then schedules the shorter loop at the next full-loop boundary after the transition midpoint. Both handoffs use source-specific gain envelopes; the shortening handoff is omitted if it would fall at or after the transition's landing point. This avoids timer-throttling drift and avoids restarting the shortened loop in the middle of the current loop cycle.

**Verification boundary:** commits `3f5c1f01067dd71d556931d95989accad2ead3e6` and `0e1e91b40b109c86fa8bd2c97360fd3ad36c949b` introduced the two-stage loop-roll handoff and boundary/transition-end guards; follow-up commit `fca1329a6d64c9421051939badda265fea4442b6` contains the final guarded version. GitHub Actions run [#52960579803](https://github.com/fakeguru69/DJ-Mix/actions/runs/52960579803) passed typecheck, all six unit tests, production build, and Chromium crossover regression. The browser harness does not yet render loop-roll audio. Loop entry timing, phase continuity, transient peaks, and actual mobile background behaviour remain unverified acoustically.

## 2026-12-31 follow-up: scheduled filter sweep path

Transition sweeps no longer change the audible deck filter's `BiquadFilterNode.type` immediately. A separate, initially muted sweep path now receives the deck's vocal/mid and bass signals. The transition configures that path's filter type while muted, schedules its frequency ramp on the Web Audio clock, and crossfades from the normal all-pass path at the requested start time. This removes the previous immediate topology change and the premature frequency write at `ctx.currentTime`.

**Verification boundary:** code commit `733314363cbfb7c610c8dedec8b381854a804fbd`, GitHub Actions run [#52959949131](https://github.com/fakeguru69/DJ-Mix/actions/runs/52959949131), passed typecheck, all six unit tests, production build, and the Chromium crossover regression test. The existing browser harness exercises the crossover, not the transition sweep path; therefore this is a compile/regression check, not an acoustic validation of sweep timing, response, click-free handoff, or FX-send behaviour. Add a dedicated rendered sweep test before accepting this stage as DSP-verified.

The sweep-path change also routes both FX sends from the dry/sweep crossfade gains rather than from the always-on all-pass path. This prevents the audible transition path and the echo/reverb send path from diverging during a sweep. Commit `c5607c129663733c32927aafa5d495fadc0edf84` passed both push CI run [#52960168617](https://github.com/fakeguru69/DJ-Mix/actions/runs/52960168617) and PR CI run [#52960174068](https://github.com/fakeguru69/DJ-Mix/actions/runs/52960174068): typecheck, six unit tests, production build, and Chromium crossover regression. Neither run includes a rendered sweep test, so the sweep remains pending acoustic acceptance.

The transition sweep path also uses the correct Butterworth Q representation for Web Audio highpass/lowpass filters: `20 * log10(sqrt(1/2)) ≈ -3.0103 dB`. The earlier linear-looking `sqrt(1/2)` value would have produced the wrong response because `BiquadFilterNode.Q` for these filter types is interpreted in decibels. Final source commit `cffc87ba0ce78cdd266edbd5a7db6470708fa478` passed [CI run #52960850920](https://github.com/fakeguru69/DJ-Mix/actions/runs/52960850920): typecheck, six unit tests, production build, and Chromium crossover regression. No transition-sweep response render is included yet.

## 6. Prioritised implementation sequence

1. **Crossover proof:** retain the passing production-graph response and anti-phase regression tests; expand frequency/phase coverage and verify on mobile browser engines.
2. **Stereo policy:** validate the current stereo low branch against real music, master mono fold-down, and perceptual bass-image requirements.
3. **Audio-clock correctness:** replace wall-clock timers for loop activation, loop shortening, and other audible events.
4. **Signal-path integrity:** ensure every transition/effect source passes through intended deck gain, EQ, headroom, and output protection.
5. **Rendered effect tests:** echo, reverb, slip roll, backspin, sweeps, and loop boundaries.
6. **Loudness and true peak:** measure real transitions and calibrate gain staging before changing compressor settings.
7. **Mobile profiling:** profile actual supported phones before selecting AudioWorklet or WASM.
8. **Custom DSP only where justified:** prototype TPT crossover or other custom algorithms as isolated modules with a native-node reference implementation.

## 7. Reference material

1. JUCE, `juce::dsp::LinkwitzRileyFilter`: describes an LR4 TPT implementation and the all-pass sum property. https://docs.juce.com/master/classjuce_1_1dsp_1_1LinkwitzRileyFilter.html
2. Web Audio API, `BiquadFilterNode`: defines filter node parameters, including frequency and Q AudioParams. https://www.w3.org/TR/2018/CR-webaudio-20180918/
3. Linkwitz Lab, active filters: explains LR4 as cascaded second-order sections and the -6 dB branch response at crossover. https://www.linkwitzlab.com/filters.htm
4. CamillaDSP filter functions: provides Butterworth and Linkwitz-Riley biquad Q tables and cascade relationships. https://www.camilladsp.com/docs/camilladsp/2.0.x/filterfunctions/
5. Google, multichannel-audio-tools crossover filter: describes practical phase alignment and the need to test summed response rather than assume perfect flatness. https://github.com/google/multichannel-audio-tools/blob/master/audio/dsp/hifi/multi_crossover_filter.h
6. Mozilla, AudioWorklet performance guide: https://hacks.mozilla.org/2020/05/high-performance-web-audio-with-audioworklet/
7. MDN, AudioWorklet: https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet
8. Android Oboe, low-latency audio guidance: https://developer.android.com/games/sdk/oboe/low-latency-audio
9. Apple, Audio Unit custom effects guidance: https://developer.apple.com/documentation/audiotoolbox/building_a_custom_audio_unit_effect
10. Apple, Accelerate/vDSP Audio Unit example: https://developer.apple.com/documentation/accelerate/creating_an_audio_unit_with_dsp

## 8. Acceptance gates

No audio-engine repair PR should be merged solely because TypeScript compiles or a browser bundle builds. The relevant stage must pass:
- static checks and unit tests;
- deterministic offline render tests for its DSP path;
- browser integration tests using the production graph;
- regression tests for adjacent signal paths;
- mobile device profiling for real-time and lifecycle-sensitive changes.

A failing DSP test is evidence to investigate, not a reason to weaken the test. A desktop browser pass is not evidence of acceptable performance on a phone. Keep the current repair branch separate from `main` until the crossover and the other affected signal paths have objective passing evidence.


## Current PR #2 verification snapshot (2026-12-31)

PR #2's current integration branch uses the same production LR4 crossover design and now has an automated suite beyond the original PR #1 checks. At commit `c1a3e679a9c7ee37d430fc7a2a52b4f8df7a90b2`, GitHub Actions run [#52966356465](https://github.com/fakeguru69/DJ-Mix/actions/runs/52966356465) passed TypeScript, six Node PCM-metric tests, production build and 22 Chromium OfflineAudioContext assertions.

- LR4 summed response: within approximately ±0.00004 dB of unity at 12 test frequencies (40 Hz–8 kHz); each branch is approximately -6.02058 dB at the 150 Hz split.
- Anti-phase 60 Hz stereo low branch: 97.50% amplitude retained per channel and correlation -1.0. This confirms no internal mono fold in the tested graph; downstream mono compatibility remains a separate question.
- Filter automation: future-start behaviour, high-pass/low-pass attenuation, passband bounds and reset tests pass.
- Loop handoff helper: a periodic 100 Hz stereo render measured maximum sample error 0.0000251 and peak 0.250025 around the scheduled loop boundary. The complete loop_bridge/loop_roll path on arbitrary music is not yet acoustically verified.
- Key-lock cache matcher: exact track/window/bar/hold/glide identity and readiness cases pass. Actual Signalsmith time-stretch quality, async readiness and memory peak remain open.

These are synthetic 48 kHz Chromium renders and Node helper tests. They are not real-track listening tests or mobile-device performance measurements. See the implementation progress report for outstanding gates.
