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
- Added GitHub Actions CI for typecheck, unit tests, the six source regressions and production build.
- Added a Chromium `OfflineAudioContext` crossover render test with complex transfer measurements.

### Latest verification

- CI run: `52999045702`, commit `de5859d0d18ef53c0c0d7e6f711c7cc58cc6472a`.
- Passed: dependency installation, typecheck, unit-test step, crossover-Q regression, audio-routing regression, transition-safety regression, sweep-scheduling regression, key-lock-cache regression, backspin-gain regression and production build.
- Failed: browser-rendered crossover step.
- The first browser measurement reported a 7.43 dB maximum deviation, but its 650 ms DFT window did not contain a whole number of cycles for several integer-Hz tones. That creates spectral leakage and makes the reported complex transfer values unreliable. Do not interpret this as a confirmed production crossover defect.
- The browser test is being corrected to use integer-Hz tones with a one-second coherent analysis window and to reproduce the production high-pass frequency control (a `ConstantSourceNode` connected to both high-pass `frequency` AudioParams). The 1 dB acceptance threshold remains unchanged. A new CI run is required before drawing a conclusion.
- No full real-device audio validation is claimed.

### Remaining audio-engine work

1. Complete a valid rendered magnitude/phase crossover measurement, including summed response.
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
- The six source-level regression steps and production build passed in CI run `52999045702`.
- The browser crossover measurement failed, but its non-coherent DFT window invalidated the measurement. The harness is being corrected; no production crossover pass or fail is claimed yet.
- No merge to `main` has been performed.
