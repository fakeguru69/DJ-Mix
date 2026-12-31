# DJ-Mix robustness roadmap

## Product objective

Build an automatic DJ mixing web app that selects and executes musically coherent transitions reliably on phone-class hardware. The engineering order is deliberate:

1. **Audio engine robustness** — deterministic, click-free, correctly routed and level-controlled audio.
2. **Detection engine robustness** — trustworthy tempo, beat/downbeat, phrase, vocal, kick/bass, section and key analysis with confidence and explicit unknown states.
3. **DJ technique robustness** — candidate-based transition selection, cue-point evaluation, technique execution and whole-set musical flow.

Do not advance creative technique breadth at the expense of the lower layers.

## Stage 1 — Audio engine foundations

### Implemented on the repair branch

- Corrected the crossover section Q to the linear Web Audio Butterworth value, `Math.SQRT1_2`, and documented that `BiquadFilterNode.Q` is dimensionless.
- Corrected auxiliary loop-source routing: `loop_build`, `loop_tighten` and `intro_loop` sources feed both the body and bass branches.
- Corrected `drop_tease` routing to feed both the body and bass branches.
- Removed slip-roll dry-path layering by ducking the original deck as repeated slices fade in.
- Made echo-out own and clear its feedback automation envelope.
- Replaced immediate sweep filter-type mutation with stable parallel dry/low-pass/high-pass paths and audio-clock gain/frequency automation.
- Tightened key-lock cache identity to include track ID, playback rate, entry position, bar count, source BPM and target BPM; playback requires an exact key match.
- Corrected backspin gain staging so the generated reverse-buffer effect receives the calibrated outgoing deck level.
- Added source-level regression checks for crossover Q, routing, transition safety, sweep scheduling, key-lock cache identity and backspin gain.
- Added GitHub Actions CI checks for typecheck, unit tests, the six source regressions and production build.
- Added a Chromium `OfflineAudioContext` crossover render test with complex transfer measurements.

### Latest verification and crossover blocker

- CI run `52999045702` on commit `de5859d0d18ef53c0c0d7e6f711c7cc58cc6472a`: typecheck, unit-test step, all six source regressions and production build passed; the browser crossover step failed.
- CI run `52999322510` on commit `930c953ecfeb003352d978b5194a8d8fc6b5123b`: same preceding steps passed; browser crossover step failed.
- The second browser test used a coherent one-second DFT window with integer-Hz tones and reproduced the high-pass `ConstantSourceNode` frequency control. It still measured +7.4348 dB summed response at 150 Hz, with each branch around +1.414 dB and near-zero phase difference. This is a repeatable measured failure of the *test's two-filter branch model*. It must not be waived or threshold-adjusted.
- Important scope distinction: that browser script renders the two filter sections independently; it does not yet instantiate and measure the complete production deck graph (including the body/bass branches, mono fold and merge). Therefore the measurement is a valid failure of the current test model, but not yet a definitive end-to-end measurement of the production graph.
- Commit `24f590ae5e553c2c4959abcb088b0ffd48e476e4` adds per-stage measurements (single section and cascade) to isolate whether the anomaly is in the first filter, second filter, DFT transfer calculation or cascade. Its CI run/result is not yet available.
- Do not change production crossover coefficients or the 1 dB acceptance threshold until the per-stage diagnostics and a production-graph render identify the cause.
- No full real-device audio validation is claimed.

### Remaining audio-engine work

1. Resolve the filter-stage measurement anomaly and build a render of the complete production crossover topology.
2. Test mono and stereo signals, including anti-correlated low-frequency content; quantify cancellation and level changes before changing mono bass summing.
3. Audit source routing so loop, roll, drop and scratch sources feed the intended full-band/bass paths consistently.
4. Replace wall-clock transition scheduling with AudioContext-clock scheduling wherever audio timing is affected.
5. Ensure each AudioParam automation event has one owner and complete cancel/hold/ramp envelopes.
6. Validate slip-roll, echo-feedback, drop-tease fade and backspin gain with rendered audio.
7. Add rendered loudness, true-peak, clipping, click, loop-boundary, stereo-image and FX-tail checks.
8. Verify key-lock readiness/fallback; exact cache identity does not yet prove the prepared buffer is ready at transition start.
9. Make live/offline context disposal safe and measure phone-class CPU/memory behaviour.
10. Revisit master dynamics only after gain staging is measured. A compressor is not a substitute for true-peak control.

## Stage 2 — Detection engine

Do not begin this stage until the audio-engine acceptance work is complete.

1. Replace block-average decimation with anti-aliased resampling.
2. Represent tempo and beat timing as local segments with confidence, rather than a single global BPM and phase.
3. Estimate downbeats and phrase boundaries with continuity constraints and uncertainty.
4. Separate kick/transient evidence from sustained bass energy.
5. Improve vocal activity and phrase-boundary estimates; do not treat unknown analysis as vocal absence.
6. Add section-aware key/chroma estimates, alternative keys and confidence.
7. Validate detector output on varied, licensed/user-provided and synthetic adversarial material.
8. Keep expensive model inference off the real-time audio rendering path and enforce phone CPU/memory budgets.

## Stage 3 — DJ technique and automatic planner

Do not prioritise creative technique breadth until the audio and detection layers are dependable.

1. Generate multiple candidate cue-in/cue-out windows and transition durations.
2. Score candidates using beat/phrase alignment, vocal overlap, bass conflict, harmonic compatibility, loudness risk, energy shape and detector confidence.
3. Reject hard constraint violations before ranking; missing analysis must reduce confidence rather than become zero risk.
4. Evaluate transitions using actual rendered audio measurements, not only planner heuristics.
5. Make technique implementations meaningfully distinct and test each independently.
6. Add playlist-level sequencing and energy-arc optimisation after pairwise transition quality is reliable.
7. Add creative techniques only after core execution passes the audio and detection gates.

## Commit and verification policy

- Work on `fix/audio-engine-detection-technique-staged`, not directly on `main`.
- Keep each coherent repair in a separate commit with a descriptive message.
- For every stage, record changed files, exact commands, test outputs and remaining limitations.
- Never describe a test as passed unless it was actually run.
- Never describe synthetic/offline tests as proof of real-device listening quality.
- Keep the PR draft and do not merge until acceptance gates pass and the diff is reviewed.
- Preserve the priority order: audio engine first, detection engine second, DJ technique third.

## Current status

- Stage 1 remains active; Stage 2 and Stage 3 have not been started.
- The source-level regression checks and production build pass in the two latest CI runs, but the browser crossover test fails.
- The coherent-window measurement repeats a +7.4348 dB summed deviation at 150 Hz. The current test still measures a simplified two-filter model rather than the full production graph.
- Per-stage browser diagnostics have been committed; await CI evidence, then render the complete production graph and isolate the source of the anomaly before making a DSP change.
- PR #4 remains draft and unmerged. No merge to `main` has been performed.

## Established DJ software research (added 2027-01-01)

- Added [Established DJ Software Practices](../research/ESTABLISHED-DJ-SOFTWARE-PRACTICES.md), comparing publicly documented practices from AlphaTheta CDJ, Serato, Traktor, Algoriddim djay, Mixxx and Web Audio.
- Key architecture lessons: beatgrid-first timing; pre-analysis separated from live performance; non-blocking audio render path; explicit quantize/readiness/fallback; device-aware optional compute; explicit Automix entry/exit regions; distinct master and cue buses; slip/Flux actions preserve the underlying transport.
- This research is evidence about documented behaviour and open-source implementation guidance, not a claim to know proprietary DSP internals.
- The research does not change the stage order. Audio engine remains first; detection remains second; DJ technique remains third.

### Latest browser crossover evidence — CI run 52999814533

- All source regressions and production build passed; browser install and Chromium setup passed.
- The rendered crossover check failed at its final assertion.
- Per-stage diagnostics show the issue is present in the single-section measurements as well as the cascade. At 150 Hz, lowpass stage 1 measured +0.7071 dB, highpass stage 1 +0.7071 dB, each two-stage branch +1.4142 dB, and the summed result +7.4348 dB.
- The shape of the measured response is not consistent with the expected Butterworth response. Do not modify production coefficients based on this result. First independently validate the browser test harness: verify the actual AudioParam frequency and Q values at render time, verify the generated input and DFT reference, and compare against a known analytical biquad response or a trusted offline DSP implementation. Then add a render of the complete production graph.
- CI #537 is therefore **failed**, not green. This evidence supersedes the earlier note that the latest per-stage diagnostic run was pending.


### Follow-up measurement instrumentation

- Commit `0d10873d453f0353ed64d43238df3414c3bb83fa` adds browser-reported filter parameter values and the BiquadFilterNode static frequency response alongside the rendered DFT result.
- Purpose: distinguish a real rendered response problem from incorrect parameter setup or a measurement/reference error. This is diagnostic instrumentation only; it does not change production DSP or acceptance thresholds.
- CI run #544 for this commit is pending at the time of this update. Inspect its rendered diagnostic output before making the next code change.


### Crossover root cause found and correction committed — 2027-01-01

- The per-stage diagnostic from CI #545 showed the rendered DFT and BiquadFilterNode.getFrequencyResponse returned the same response at every measured frequency. This rules out the DFT harness as the source of the observed response.
- The W3C Web Audio specification explains the mismatch: BiquadFilterNode.Q is interpreted in **dB for lowpass/highpass**, while it is linear for bandpass/notch/allpass/peaking. Passing +0.707 as if it were a linear Butterworth Q produced +0.707 dB of resonance at the nominal cutoff.
- Correct Web Audio lowpass/highpass Butterworth value: 20*log10(1/sqrt(2)) = approximately -3.0103 dB. The source now exports CROSSOVER_Q_DB and applies it to both crossover filter pairs and the parallel sweep LP/HP filters.
- Updated the source regression to assert the correct dB conversion. Updated the Chromium render script to read and use CROSSOVER_Q_DB and retain the browser static-response cross-check.
- Updated the established-product research document with this Web Audio-specific parameter-unit lesson and the W3C/MDN references.
- Relevant commits: a6d870b (production filter parameters), a107b30 (source regression), 45d8ae0 (browser render harness), ae586c8 (research documentation).
- **Verification pending:** the latest CI run must show the full browser-rendered crossover within the unchanged 1 dB acceptance limit. Do not mark the blocker closed until that render passes. Then build the full production graph render including body/bass routing and mono fold/merge.

