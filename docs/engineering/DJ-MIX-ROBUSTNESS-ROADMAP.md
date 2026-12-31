# DJ-Mix robustness roadmap

## Product objective

Build an automatic DJ mixing web app that selects and executes musically coherent transitions reliably on phone-class hardware. The engineering order is deliberate:

1. **Audio engine robustness** — deterministic, click-free, correctly routed and level-controlled audio.
2. **Detection engine robustness** — trustworthy tempo, beat/downbeat, phrase, vocal, kick/bass, section and key analysis with confidence and explicit unknown states.
3. **DJ technique robustness** — candidate-based transition selection, cue-point evaluation, technique execution and whole-set musical flow.

Do not advance creative technique breadth at the expense of the lower layers.

## Stage 1 — Audio engine foundations

### Completed in this branch

- Corrected the crossover section Q from a decibel calculation to the linear Web Audio Butterworth value, `Math.SQRT1_2`.
- Corrected the misleading comment: `BiquadFilterNode.Q` is dimensionless and linear.
- Added an exported constant `CROSSOVER_Q` and a focused regression check at `scripts/mixlab/crossover-q-check.ts`.
- Added the `npm run test:crossover` command.
- Corrected auxiliary loop-source routing: `loop_build` / `loop_tighten` / `intro_loop` sources now feed both the body and bass branches, matching normal deck playback.
- Corrected `drop_tease` routing to feed both the body and bass branches.
- Removed slip-roll dry-path layering by ducking the original deck as repeated slices fade in.
- Made echo-out own and clear its feedback automation envelope, avoiding a competing feedback step during the tail.
- Added `scripts/mixlab/audio-routing-check.ts` and `npm run test:audio-routing` to guard routing.
- Added `scripts/mixlab/audio-transition-safety-check.ts` and `npm run test:audio-transition-safety` to guard slip-roll and echo automation.
- Replaced immediate sweep filter-type mutation with stable parallel dry/low-pass/high-pass paths and audio-clock gain/frequency automation.
- Added `scripts/mixlab/audio-sweep-scheduling-check.ts` and `npm run test:audio-sweep` to guard the scheduled sweep architecture.
- Tightened key-lock cache identity to include rate, entry position, bar count, source BPM and target BPM; playback now requires an exact key match rather than accepting a track-ID prefix and loose rate tolerance.
- Corrected backspin effect gain staging: the generated reverse-buffer effect now receives the calibrated outgoing deck level instead of bypassing deck normalization at a fixed gain.
- Added `scripts/mixlab/backspin-gain-check.ts` and `npm run test:backspin-gain`.
- Added `scripts/mixlab/key-lock-cache-check.ts` and `npm run test:key-lock-cache`.

### Not yet verified

- Three focused regression checks have been committed but have not been executed in this environment.
- A GitHub Actions workflow now invokes typecheck, build and all three regression commands; no workflow run has yet been returned for the latest branch push.
- Added `scripts/verification/run-crossover-browser.mjs`, which renders a two-way LR4 low/high crossover in Chromium `OfflineAudioContext` and measures summed magnitude across test frequencies. First browser run failed with a maximum summed deviation of 7.43 dB at 150 Hz. This is a real acceptance failure, not a passing test. The first diagnostic stereo-merger measurement reported both branches with near-perfect correlation, so the test harness itself was suspect. Replaced it with independent mono OfflineAudioContext renders and complex transfer measurements (magnitude plus phase) for each branch, then sums the complex responses. This removes stereo-merger/downmix ambiguity; rerun CI before drawing conclusions about the production crossover.
- The sweep implementation now uses stable parallel filter paths and schedules AudioParam crossfades; its rendered response and audible continuity still need measurement.
- Stereo low-frequency summing remains a design risk. Do not remove or change mono summing without controlled polarity/correlation tests and an explicit club mono-compatibility decision.
- No full real-device audio validation is claimed.

### Remaining audio-engine work

1. Measure the cascaded low-pass/high-pass crossover magnitude and phase around the split frequency, including summed response.
2. Test mono and stereo signals, including anti-correlated low-frequency content; quantify cancellation and level changes.
3. Audit all source routing so loop, roll, drop and scratch sources feed the intended full-band/bass paths consistently.
4. Replace wall-clock transition scheduling with AudioContext-clock scheduling wherever audio timing is affected.
5. Ensure each AudioParam automation event has one owner and complete cancel/hold/ramp envelopes.
6. Validate slip-roll and echo-feedback fixes with rendered audio; still fix drop-tease fade and backspin gain staging.
7. Add rendered loudness, true-peak, clipping, click, loop-boundary, stereo-image and FX-tail checks.
8. Verify key-lock readiness/fallback and complete cache keys; make live/offline context disposal safe.
9. Revisit master dynamics only after gain staging is measured. A compressor is not a substitute for true-peak control.

## Stage 2 — Detection engine

1. Replace block-average decimation with anti-aliased resampling.
2. Represent tempo and beat timing as local segments with confidence, rather than a single global BPM and phase.
3. Estimate downbeats and phrase boundaries with continuity constraints and uncertainty.
4. Separate kick/transient evidence from sustained bass energy.
5. Improve vocal activity and phrase-boundary estimates; do not treat unknown analysis as vocal absence.
6. Add section-aware key/chroma estimates, alternative keys and confidence.
7. Validate detector output on varied, licensed/user-provided and synthetic adversarial material.
8. Keep expensive model inference off the real-time audio rendering path and enforce phone CPU/memory budgets.

## Stage 3 — DJ technique and automatic planner

1. Generate multiple candidate cue-in/cue-out windows and transition durations.
2. Score candidates using beat/phrase alignment, vocal overlap, bass conflict, harmonic compatibility, loudness risk, energy shape and detector confidence.
3. Reject hard constraint violations before ranking; missing analysis must reduce confidence rather than become zero risk.
4. Evaluate transitions using actual rendered audio measurements, not only planner heuristics.
5. Make technique implementations meaningfully distinct and test each independently.
6. Add playlist-level sequencing and energy-arc optimisation after pairwise transition quality is reliable.
7. Add creative techniques only after core execution passes the audio and detection gates.

## Commit and verification policy

- Work on this repair branch, not directly on `main`.
- Keep each coherent repair in a separate commit with a descriptive message.
- For every stage, record changed files, exact commands, test outputs and remaining limitations.
- Never describe a test as passed unless it was actually run.
- Never describe synthetic/offline tests as proof of real-device listening quality.
- Open a pull request and merge only after the relevant stage's tests pass and the diff is reviewed.
- Preserve the priority order: audio engine first, detection engine second, DJ technique third.

## Current status

- Branch: `fix/audio-engine-detection-technique-staged`
- Stage 1 has two audio-routing corrections and two focused regression checks committed.
- Source-level verification confirms the old Q expression is gone; loop/tease sources feed both branches; slip-roll ducks its dry path; and echo-out owns its feedback envelope.
- Build/lint and execution of all five regression commands are pending because this GitHub editing session does not provide a checked-out local runtime.
- GitHub Actions returned no workflow runs for the latest push; no CI result is available.
- No merge to `main` has been performed.
