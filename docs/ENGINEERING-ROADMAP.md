# DJ-Mix Engineering Roadmap

**Priority order is deliberate and must be preserved:**

1. **Audio engine robustness** — correct, deterministic, click-free, stereo-safe and measurable DSP/playback.
2. **Detection engine robustness** — reliable local beat/tempo, downbeat, phrase, vocal, kick/bass, section and harmonic analysis, with confidence and unknown states.
3. **DJ technique robustness** — only after the first two layers are dependable, improve technique selection, cue points, transition scoring and whole-set musical flow.

Do not reverse this order by adding creative techniques while the audio and detection foundations remain unreliable.

## Stage 1 — Audio engine: crossover and routing integrity

- [x] Replace incorrect dB-valued BiquadFilterNode.Q with linear Butterworth Q = Math.SQRT1_2 in the LR4 crossover.
- [x] Correct the misleading Web Audio Q documentation.
- [x] Add regression tests for all four crossover sections, branch topology, stereo-preserving topology and invalid split-frequency rejection.
- [ ] Run npm test, npm run lint, and npm run build in a real checkout/CI environment; record actual outputs.
- [ ] Render frequency-response and phase-sum measurements with OfflineAudioContext (or equivalent deterministic DSP harness); verify crossover sum across the split band.
- [ ] Add adversarial stereo tests (in-phase, anti-phase and partially correlated low-frequency material) and measure mono compatibility and level changes.

## Stage 2 — Audio engine: transition and FX integrity

- [ ] Audit every source path (deck, loop, roll, drop tease, scratch, backspin) for complete low/body/high and FX routing.
- [ ] Fix and render-test missing bass branches and unintended dry/effect duplication.
- [ ] Make all transition automation audio-clock scheduled; remove wall-clock timing from audible handovers where possible.
- [ ] Ensure one automation owner per shared FX parameter/envelope; verify echo feedback and tail decay.
- [ ] Fix sweep timing, drop-tease fade, backspin gain staging and effect cleanup.
- [ ] Measure peaks, RMS/LUFS proxies, tail decay and transition discontinuities; do not infer audio quality from source inspection alone.

## Stage 3 — Audio engine: gain, lifecycle and mobile performance

- [ ] Establish gain staging and loudness matching before relying on the master compressor.
- [ ] Add oversampled true-peak measurement and clipping regression tests.
- [ ] Make key-lock readiness explicit; cache by full processing identity and test delayed/failing preparation.
- [ ] Verify live and offline context disposal separately.
- [ ] Bound decoded-buffer, stem/model and effect memory; profile CPU and memory on representative phone-class hardware.

## Stage 4 — Detection engine robustness

- [ ] Replace crude decimation with anti-aliased resampling.
- [ ] Add local tempo/beat-grid segments, downbeat confidence and tempo-change handling.
- [ ] Add section-specific key/harmonic confidence and ambiguity representation.
- [ ] Improve vocal activity and phrase-boundary timing; missing analysis must remain unknown, not safe.
- [ ] Separate kick/transient detection from sustained bass energy.
- [ ] Validate detectors on varied, licensed/user-provided audio and synthetic adversarial cases; publish precision/recall/error distributions and confidence calibration.

## Stage 5 — DJ technique and automatic planner robustness

- [ ] Generate multiple candidate mix-in/mix-out cue pairs per transition.
- [ ] Enforce hard safety constraints before scoring; missing data lowers confidence rather than silently passing.
- [ ] Score candidates using vocal, bass, harmonic, loudness, phrase, groove and energy risks.
- [ ] Render/measure shortlisted candidates where feasible instead of relying solely on rule-based proxies.
- [ ] Add whole-playlist energy/variety/transition-style optimisation.
- [ ] Validate each technique as a distinct audible operation; remove or rename techniques that share the same implementation.
- [ ] Add user correction/feedback only after the automatic baseline is reliable.

## Stage 6 — Release gate

A stage is not complete because TypeScript compiles. Completion requires:
- Reproducible commands and actual test output.
- Regression tests for the defect being fixed.
- Rendered DSP evidence for audio-path changes.
- Device profiling for mobile performance claims.
- A list of remaining failures and known limitations.
- A separate commit for each independently reviewable stage.

## Current branch and commit log

Working branch: fix/audio-engine-stage-1-crossover

- Crossover correction: use linear Butterworth Q (Math.SQRT1_2) rather than the erroneous decibel value.
- Crossover regression tests: verify all four filter Q values, complementary routing, non-mono-forcing topology and invalid-frequency rejection.

**Current status:** source correction and test code are committed. Runtime test execution and rendered frequency/phase/stereo validation are still pending. Do not describe Stage 1 as fully verified until those checks have run.
