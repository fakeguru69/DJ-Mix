# Established Web Audio test systems — study and adoption plan

**Research date:** 2027-01-02  
**Project:** DJ-Mix, Stage 1 audio-engine verification  
**Decision:** Study and reuse established test methods first. Do not build a replacement test framework unless a demonstrated gap remains.

## Executive conclusion

There are established projects to learn from. The strongest references are:

1. **W3C Web Platform Tests (WPT), `webaudio/`:** the normative browser-conformance corpus for Web Audio API behaviour. It is the first reference for testing browser primitives and lifecycle semantics.
2. **Google Chrome Web Audio Test Suite:** a Chrome Web Audio Team project that wraps Web Audio tests in Playwright CI and a browser-based Live Suite. It is the closest reference for a developer-facing automated Web Audio test harness.
3. **Chromium WebAudio browser tests:** useful for understanding how browser engineers validate rendered audio, including expected-WAV baselines and implementation-specific regression tests.
4. **Tone.js:** a mature browser music framework, useful for studying musical transport/scheduling and effect APIs, but not a substitute for an audio-engine verification suite.
5. **MDN / Google AudioWorklet examples:** focused references for recorder worklets, processor behaviour, ring buffers, and real-time architecture patterns.

The right approach is to reuse WPT cases and test idioms, borrow the Google suite's Playwright/Live Suite model, and keep DJ-Mix's own production-engine scenarios as a small domain-specific layer. We should not start a new generic framework.

## 1. W3C Web Platform Tests — primary conformance reference

- Repository: https://github.com/web-platform-tests/wpt
- Web Audio test directory: https://github.com/web-platform-tests/wpt/tree/master/webaudio
- Directory guide: https://chromium.googlesource.com/external/github.com/web-platform-tests/wpt/+/master/webaudio/README.md
- Current Web Audio test areas include AudioBuffer/AudioBufferSourceNode, AudioContext, AudioParam, AudioWorklet, BiquadFilterNode, ConvolverNode, DelayNode, GainNode, IIRFilterNode, OfflineAudioContext, and the processing model.

**What to study/adopt**
- Spec-linked tests, small focused scenarios and explicit assertions.
- OfflineAudioContext rendering for deterministic node behaviour without waiting for real-time playback.
- AudioWorklet tests that verify processor output, parameter-array behaviour, errors, lifetime and message/processing semantics.
- Test helpers and signal-generation utilities in `webaudio/resources`.
- Test cases for AudioBufferSourceNode scheduling, AudioParam automation/cancellation, filter response and node lifecycle.

**Why it matters here**
A browser API quirk or browser regression must not be misdiagnosed as a DJ-Mix bug. WPT gives us a baseline for the primitives our engine depends on. If an isolated GainNode/BiquadFilterNode/AudioWorklet test fails, first classify browser/runtime support; do not patch DJ-Mix's production graph to compensate blindly.

**Limit**
WPT tests API conformance, not whether DJ-Mix's complete deck/channel/master graph produces a good DJ transition. It does not replace product-specific integration or listening tests.

## 2. Google Chrome Web Audio Test Suite — closest harness reference

- Test suite guide: https://github.com/GoogleChromeLabs/web-audio-samples/blob/main/src/tests/playwright/README.md
- Project source: https://github.com/GoogleChromeLabs/web-audio-samples
- Chrome Web Audio Team samples: https://googlechromelabs.github.io/web-audio-samples/

The project describes two ways to run tests:
- Playwright automation from the command line / CI across browser versions.
- A Live Suite page for running and observing tests interactively in a browser.

Its 2024 project write-up says the suite was built with the Chromium Web Audio team, and that WPT Web Audio tests were ported into it. This is a particularly strong precedent for the exact problem DJ-Mix is facing: reproducible browser execution plus an interactive local diagnostic surface.

**What to study/adopt**
- How test cases are represented as small HTML pages.
- How a common test template exposes pass/fail results.
- How Playwright launches and collects browser results.
- How the Live Suite makes failures inspectable outside CI.
- How performance/benchmark tests are separated from functional correctness tests.

**Important caveat**
The current repository package manifest has its generic `test` script disabled due to an upstream issue, while the README documents the Playwright and Live Suite workflows. Therefore treat it as an architecture and implementation reference, not as a dependency we can blindly install and assume is currently green. Inspect the exact revision and scripts before reuse.

## 3. Chromium WebAudio tests — rendered audio and expected baselines

- Chromium web-test guidance: https://github.com/chromium/chromium/blob/main/docs/testing/writing_web_tests.md
- WPT AudioWorklet examples: https://github.com/web-platform-tests/wpt/tree/master/webaudio/the-audio-api/the-audioworklet-interface

Chromium documents audio tests that provide audio data and compare the rendered result against an expected WAV baseline. This is an important independent model: test actual rendered samples against a known reference, not merely node properties or UI state.

Recent WPT AudioWorklet cases also demonstrate testing failure/lifetime behaviour explicitly: for example, malformed processor methods must trigger processor errors and output silence; other cases test AudioParam array size and automatic pull/capture behaviour.

**Adoption**
- Use known PCM/WAV reference signals for deterministic offline DSP tests.
- Keep numerical tolerances explicit and justified by sample rate, floating-point behaviour and the expected DSP response.
- For lifecycle cases, assert both the event/error outcome and the actual rendered PCM consequence.
- Preserve failing audio traces as CI artifacts.

## 4. Tone.js — musical transport and scheduling reference, not a test framework

- Project: https://github.com/Tonejs/Tone.js

Tone.js is a mature Web Audio framework with a global transport, synchronized scheduling, instruments and effects. Study its transport clock/scheduling design and effect interfaces for ideas relevant to beat-aligned events, but do not add Tone.js or replace DJ-Mix's engine just to borrow these ideas. It solves a broader music-programming problem and does not validate DJ-Mix's production graph.

## 5. AudioWorklet capture references

- Google AudioWorklet examples: https://googlechromelabs.github.io/web-audio-samples/audio-worklet/
- Google AudioWorklet recorder: https://googlechromelabs.github.io/web-audio-samples/audio-worklet/migration/worklet-recorder/
- MDN AudioWorklet: https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet

These are references for capture and processor design. DJ-Mix already has a bounded AudioWorklet PCM tap (`scripts/verification/pcmCaptureTap.ts`). Do not replace it without evidence. Compare its implementation against established recorder patterns, especially:
- sample-frame indexing and capture-arm semantics;
- channel layout and interleaving;
- bounded/preallocated memory;
- processor error and timeout handling;
- stop/dispose behaviour;
- handling variable render-quantum lengths;
- explicit capture start/end frame metadata.

A key lesson: an analyser's rolling FFT window and a PCM recorder's sample-frame capture are different measurement instruments. Use the PCM tap for authoritative waveform measurements; use AnalyserNode for spectral/diagnostic inspection, not as the only proof of exact source amplitude.

## Recommended test architecture for DJ-Mix

Do not build five separate frameworks. Use one Playwright browser runner and shared fixtures/assertions, with test suites separated by what they prove:

| Layer | Established reference | DJ-Mix responsibility |
|---|---|---|
| Browser API conformance | WPT Web Audio | Verify supported browser primitives and isolate runtime failures |
| Deterministic DSP | WPT + Chromium rendered-audio baselines | Offline known-signal tests for EQ, filter, gain, crossover, echo/reverb primitives |
| Capture/measurement | Google AudioWorklet recorder + current PCM tap | Validate capture against loopback/known-signal controls; report frame ranges and gaps |
| Transport/source lifecycle | WPT AudioBufferSourceNode + DJ-Mix fixtures | Play, pause, resume, seek, source replacement, loop start/end, stale source detection |
| Production graph | Chromium expected-audio approach + DJ-Mix graph | Measure source, channel, FX return, crossfader and master outputs independently |
| Real-time integration | Google Playwright suite + Live Suite | Combined tools, transition/cancel, repeated deck reuse, interruptions and long-running playback |
| Device/performance | Browser/device testing | Real iPhone Safari and Android Chrome, CPU/load, dropouts, latency and listening |

## Immediate diagnostic experiment before any production DSP patch

The recent failing EQ test reported a very low amplitude already at its source tap (about 8.5e-6), with nearly the same amplitude downstream. This is not evidence of an EQ attenuation defect. The source/fixture/playback/capture chain must be validated first.

Create a minimal reference experiment, ideally as an isolated test page/context:
1. Generate a known sine buffer with a documented frequency, amplitude, sample rate and exact frame count.
2. Play it through a minimal source → gain(1) → destination graph.
3. Capture the output with the existing PCM AudioWorklet tap and independently compare with OfflineAudioContext output.
4. Assert sample count, frame range, RMS, peak, frequency and expected amplitude using a stable measurement window.
5. Include negative controls: disconnect the source, set gain to zero, and stop the source before capture. The test must detect each deliberate fault.
6. Repeat at 44.1 kHz and 48 kHz, then with the production source/transport path.
7. Only after the measurement control passes, use the same capture/analysis functions on the DJ-Mix production graph.

This isolates three separate questions: is the fixture correct, is playback producing it, and is the recorder measuring it correctly?

## Explicit reuse policy

- First inspect WPT helpers and relevant cases; adapt their test idioms rather than inventing new assertions.
- First inspect the Google suite's current source/scripts; reuse its Playwright/Live Suite approach where compatible.
- Keep existing Playwright and PCM capture infrastructure if it passes independent controls.
- Do not add a second browser automation framework.
- Do not introduce a Node Web Audio polyfill as proof of browser real-time correctness; a server-side renderer can help offline unit tests but cannot validate Safari/Chrome device scheduling, output, autoplay, or AudioWorklet lifecycle.
- Keep each test isolated with a fresh engine/context unless the test explicitly targets state carried across operations.
- A failing test must report which boundary failed, include capture/frame metadata, and retain its trace. A generic "PCM mismatch" is insufficient.

## Decision

**Adopt, don't reinvent:** WPT as the browser primitive/conformance reference; Google Chrome Web Audio Test Suite as the Playwright/Live Suite design reference; Chromium rendered-audio baselines as the golden-signal model; existing DJ-Mix PCM tap retained but independently calibrated.

Stage 1 remains NOT PASSED until the harness itself passes known-good and negative-control experiments, then the production audio engine passes its complete integration and physical-device acceptance tests. Stage 2 detection and Stage 3 DJ techniques remain blocked.


## Critical audit finding — existing EQ measurement normalises twice

**Checked:** 2027-01-02 against PR #8 test source commit `f9f7394612778e96b804ee1c6d9dee2a99397b54`.

The production EQ PCM measurement and the supplementary 80 Hz analyser route diagnostic both use a two-basis least-squares sine/cosine fit. They solve the 2×2 normal equations:

`re = (sinProjection * cosEnergy - cosProjection * sinCos) / determinant`

`im = (cosProjection * sinEnergy - sinProjection * sinCos) / determinant`

These `re` and `im` values are already the fitted sine and cosine amplitudes. For a sinusoid of peak amplitude `A`, the fitted magnitude `hypot(re, im)` is `A` (up to finite-window and noise error). The subsequent calculation currently applies another DFT-style normalisation:

- analyser route diagnostic: `2 * hypot(re, im) / samples.length`
- production PCM measurement: `2 * hypot(re, im) / (last - first)`

That division is incorrect after solving the normal equations. It scales a correctly fitted amplitude by approximately `2/N`. For the 8192-sample analyser window and a 0.035-amplitude test sine, the erroneous result is approximately `0.00000854` — essentially the reported source-tap value of `0.00000852`. This is a compelling, numerically matching explanation for the near-zero route readings and EQ failure. It is a test measurement defect, not evidence that the production EQ attenuates the source.

**Important distinction:** the independent PCM recorder may still be sound; this defect is in the test's sinusoid estimator applied to its captured samples. Do not replace the recorder or alter production DSP on this evidence.

**Corrective verification sequence:**
1. Replace the estimator with `Math.hypot(re, im)` after the least-squares solve (no second `2/N` factor).
2. Add a unit test for the estimator using known-amplitude sine waves at multiple phases, frequencies, sample rates and window lengths; include a DC offset and small noise case.
3. Validate against an independently computed RMS/peak relationship for a pure sine: peak amplitude should be approximately `sqrt(2) * RMS`.
4. Add negative controls (silence and zero-gain path) and verify they remain near zero.
5. Re-run the exact PR head and inspect the corrected source, each route tap, and all downstream EQ bands before drawing conclusions about production DSP.

This is a focused test-harness correction. It does not establish Stage 1 acceptance; the complete suite and physical-device checks remain required.
