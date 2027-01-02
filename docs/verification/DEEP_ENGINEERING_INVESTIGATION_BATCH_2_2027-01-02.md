# Deep Engineering Investigation — Batch 2: Independent Technical Research

Date: 2027-01-02
Repository: https://github.com/FakeGuru69/DJ-Mix
Base: PR #22 head `29961e860850765b5b42bcc14960bf077fe38302`
Scope: research and architecture assessment only. No production DSP changes.

## Executive findings

1. Mixxx's central lesson is strict separation of real-time audio production from work that can block: no I/O or mutex waits in the callback; its engine processes reusable buffers in place and composes deck/channel processors into a modular mixer. This is a useful design reference, not a reason to port Mixxx wholesale.
2. DJ-Mix's current production audio path is predominantly native Web Audio nodes scheduled by `DjAudioEngine` on the main thread. It does not currently demonstrate a custom AudioWorklet DSP engine. This is a defensible minimum architecture for two decks while built-in nodes do the sample processing, but main-thread scheduling, timer jitter, graph complexity, and buffer preparation still need separate tests.
3. The no-observer claim in PR #22 needs qualification. It correctly removes test-only PCM/timeline AudioWorklet observers, but `ensureContext()` unconditionally creates a production `MixRecorder`. That recorder connects two `AnalyserNode` branches to the master output and samples them from a 60 ms main-thread timer. Therefore the experiment is "no test-only observer", not a graph with absolutely no observers. A true A/B baseline must also be able to disable MixRecorder.
4. The CI no-observer run reports `playbackStatsSupportedAtStart=false` and `...AtStop=false`. Its pass proves the phrase-fade ran, the context stayed running, the context clock advanced, and sampled output timestamps did not regress. It does not prove the physical output device had no underruns.
5. The built-in `DynamicsCompressorNode` uses automatic makeup gain by default under the Web Audio API specification. Its gain depends on threshold, knee and ratio, and is applied after the compressor's gain-reduction calculation. Therefore the reported +1.5 dB finding is plausible and must be treated as real until independently measured. Do not assume the compressor is a transparent limiter or that its `reduction` reading alone describes total output gain.
6. AudioWorklet's render quantum is normally 128 frames; the worklet callback must meet the render deadline. At 44.1 kHz that is about 2.90 ms. Ring buffers reconcile block-size mismatches but do not increase the time budget. WASM is justified for a custom CPU-heavy kernel or reuse of existing DSP, not as an automatic optimization for native Web Audio nodes.

## Mixxx: transferable architecture

Sources:
- https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Engine
- https://github.com/mixxxdj/mixxx/blob/main/src/engine/enginebuffer.cpp
- https://github.com/mixxxdj/mixxx/wiki/performance_improvements

The Mixxx guide describes a real-time callback thread in which blocking I/O and mutex waits are strongly discouraged because missing the callback deadline causes xruns. Engine objects process buffers in place; the mixer combines active channels/decks and then applies a modular series of post-processing stages. The reader/read-ahead path is separate from the audio callback and hints which track chunks are needed.

Transfer to DJ-Mix:
- Keep decode, analysis, file storage, key-lock rendering, waveform generation and track preparation outside any custom real-time render callback.
- Make the audio-clock schedule authoritative for transitions; do not let UI timers determine sample-accurate timing.
- Reuse decoded buffers and bounded caches; do not allocate/copy large PCM buffers in a per-quantum processing callback.
- Keep deck/channel processors and master-bus processors modular, with explicit ownership and teardown.
- Keep recording/analysis taps optional and measurable; they must not silently contaminate the baseline used to validate playback.

Do not transfer:
- Mixxx's native OS audio callback, device drivers, native thread priorities, C++ locks, and direct hardware buffer control cannot be assumed available in browser Web Audio.
- Mixxx's 1 ms configured hardware callback example is not a browser AudioWorklet guarantee.

## Web Audio / AudioWorklet

Sources:
- https://developer.chrome.com/blog/audio-worklet-design-pattern
- https://webaudio.github.io/web-audio-api/
- https://developer.mozilla.org/en-US/docs/Web/API/AudioPlaybackStats
- https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/getOutputTimestamp

Key details:
- AudioWorkletProcessor runs in the AudioWorkletGlobalScope on the rendering thread and is synchronously integrated into the Web Audio graph.
- The normal render quantum is 128 frames (subject to newer render-size options); 128 / 44100 = 2.902 ms, and 128 / 48000 = 2.667 ms.
- Chrome's design guidance explicitly warns that a ring buffer only reconciles differing block sizes; it does not give the DSP more execution time. Output-ring underflow produces silence/glitches.
- WASM can reduce JS JIT/GC pressure for custom processing, but adds memory/interop design complexity. Do not introduce it unless profiling identifies a custom DSP bottleneck.
- `AudioPlaybackStats` reports output-path underrun events/duration and latency, but it is experimental and not universally available. Missing support must remain "unavailable", never be counted as a pass.
- `getOutputTimestamp()` relates context time to output-device stream time. Monotonic timestamps are useful timing evidence but are not a recorded waveform and cannot rule out every audible defect.

## Compressor and headroom finding

Source:
- https://webaudio.github.io/web-audio-api/#dom-dynamicscompressornode-dynamicscompressornode

The current Web Audio specification defaults `DynamicsCompressorNode` makeup gain to automatic. The makeup gain is a fixed gain stage derived from threshold, knee and ratio, not from the current input sample level. It is applied in series with the compressor gain. This is an intentional API feature, not an undocumented browser quirk.

DJ-Mix's production graph constructs the compressor without an explicit `makeupGain` option and sets threshold/knee/ratio afterward. The actual browser measurement reported by the user/Claude of approximately +1.5 dB must be independently reproduced on the exact CI/browser versions and against PCM immediately before and after the compressor. Also record the `makeupGain` AudioParam value where exposed and the `reduction` value over time.

Important distinction:
- Makeup gain is not the same as compression gain reduction.
- A near-zero `reduction` reading does not mean the compressor's total transfer gain is 0 dB; automatic makeup can still add gain.
- The current graph has a pre-compressor headroom gain and a post-compressor peak-guard stage on the investigation branch. Both need measured transfer curves. Do not compensate by arbitrary master attenuation until the entire chain is measured.
- A Waveshaper peak guard must be tested for actual maximum sample peak and true peak under oversampled and inter-sample stress; its name/comment is not proof of a hard ceiling.

## New repository-specific finding: PR #22's baseline is not fully observer-free

PR #22 creates no test-only AudioWorkletNode, PCM tap, timeline probe or analyser in its no-observer branch. However, `DjAudioEngine.ensureContext()` constructs `new MixRecorder(ctx, masterGain)` for every context.

`src/audio/mixRecorder.ts`:
- creates `AnalyserNode` instances for full-band and bass analysis;
- connects the master output to both analyser branches (one via a low-pass filter);
- calls `getFloatTimeDomainData` twice from `sample()`;
- is sampled by the engine's 60 ms main-thread timer.

This is a legitimate product feature, but it means PR #22 only removes *test-only* observers. Recommended correction to the experiment:
- add an explicit optional engine option/factory flag to disable MixRecorder in verification;
- run a randomized paired A/B with MixRecorder enabled and disabled, holding the production transition and all other variables fixed;
- label current PR #22 evidence accurately as "no test-only observer; production MixRecorder remains active";
- preserve a separate product-realistic run with MixRecorder enabled.

## Current evidence interpretation (rechecked 2027-01-02)

- PR #22 remains draft/open/unmerged.
- CI run https://github.com/FakeGuru69/DJ-Mix/actions/runs/53309017072:
  - typecheck, unit tests, build, crossover, PCM calibration, no-test-observer transition, observer comparisons, 44.1 kHz and 48 kHz lifecycle passed;
  - 4x CPU-throttled lifecycle failed in manual-reverb capture with a 128-frame capture discontinuity.
- In the same run, no-observer metrics showed:
  - AudioContext running at start and stop;
  - context clock advanced 12.228 s;
  - 39 output timestamp samples, zero regressions;
  - `playbackStats` unavailable at both start and stop.
- Other PCM capture in the run reported 384 dropped frames in one observer condition, while a later readiness-gated capture was contiguous. This pattern is consistent with capture/readiness sensitivity but does not prove the cause.
- No physical hardware loopback evidence exists in the inspected CI results.

## Minimum viable architecture recommendation

Keep native Web Audio nodes for the present two-deck engine:
- two AudioBufferSourceNode deck sources;
- independent per-deck gain/crossfader/three-band EQ/send controls;
- shared master bus with explicit headroom, compressor and verified final peak control;
- tempo-synced delay and convolution reverb returns;
- all transport/transition AudioParam automation scheduled against AudioContext time;
- decode, analysis, key-lock generation and file I/O off the audio rendering path;
- optional recorder/analysis taps with a switch for controlled tests.

Do not add a custom AudioWorklet mixer, WASM or SharedArrayBuffer ring buffer until a repeatable profile shows a limitation in native nodes or a required custom DSP feature. If a custom processor becomes necessary, make its callback bounded, allocation-free, lock-free, and instrumented with a preallocated telemetry ring buffer that does not synchronously message the main thread per quantum.

## Batch 2 conclusions

The strongest near-term problem is not evidence that Web Audio itself is unsuitable. It is that our verification categories and production instrumentation are not yet cleanly separated. The next batch should root-cause the 128/256/384-frame gaps with a controlled experiment that includes MixRecorder ON/OFF, no test observer, timeline-only, PCM no-copy and PCM-copy conditions, randomized repetitions, and hardware loopback planning.

No production DSP code changed in this batch.

## Automatic-DJ research (kept secondary to audio-engine reliability)

Sources:
- Mosaikbox (ISMIR 2024): https://repositum.tuwien.at/handle/20.500.12708/212628
- AutoMashUpper (IEEE/ACM TASLP 2014): https://repositorio.inesctec.pt/items/ee22c2f1-26ac-47eb-17e9-e963535d115b
- Automatic DJ cue-point detection (Umeå): https://arxiv.org/abs/2007.08411
- Switch-point detection in EDM (2024): https://www.mdpi.com/2624-6120/5/4/36
- Real-world DJ mix analysis (ISMIR 2020): https://mir-aidj.github.io/djmix-analysis/

These systems establish that automatic DJ mixing is a real, studied engineering problem. They also reinforce that audio reliability and mix intelligence are different layers:
- AutoMashUpper models phrase-level mashability from harmonic compatibility, rhythmic compatibility and spectral balance, with tempo/key transformations.
- Mosaikbox combines music-information-retrieval features, stem-aware compatibility and precise beat-grid estimation; its published evaluation reports improvements from rule-based stem modification.
- Umeå's cue-point work formalizes switch points from DJ-informed rules, features and novelty analysis, with held-out evaluation rather than relying on beat-grid alignment alone.
- Real-world mix analysis over 1,557 mixes and 13,728 tracks reports that DJs tend to preserve source tempo/key, use musical structure for transitions and select recurring cue positions.

Relevance now: these works should inform later detection/technique stages, but they do not solve the current audio-engine verification failure. The first stage remains to prove clean, stable playback and predictable DSP with known test signals and controlled output measurements.
