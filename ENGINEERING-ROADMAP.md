# DJ Mix engineering roadmap

**This order is mandatory and must not be inverted:**

1. **Audio engine robustness**
2. **Detection engine robustness**
3. **DJ technique robustness**

Do not treat later-stage feature work as a substitute for passing earlier-stage acceptance gates.

## Stage 1 — Audio engine robustness (current)

### Scope
- Web Audio graph correctness, stereo preservation and crossover response.
- Gain staging, loudness continuity, clipping and true-peak behaviour.
- Beat-accurate audio-clock scheduling, transition lifecycle and cancellation.
- Key-lock rendering readiness, exact cache identity and fallback behaviour.
- FX routing, automation ownership, feedback/tail control and loop boundaries.
- Phone-class CPU, memory, thermal and latency behaviour.

### Implemented in the current development branch
- Correct Linkwitz–Riley Butterworth Q in Web Audio low/high-pass dB semantics.
- Removed forced mono fold from the deck bass branch.
- Added Chromium-rendered stereo crossover diagnostic (test harness correction is being re-verified).
- Made reverb impulse generation deterministic and seedable.
- Added key-lock render-promise sharing, final entry/rate identity, awaited readiness and visible failure fallback.
- Added source-level regressions for crossover, routing, transition safety, sweep scheduling, key-lock cache/readiness, backspin gain and reverb determinism.

### Remaining acceptance work
- Pass the corrected Chromium stereo crossover diagnostic.
- Add rendered key-lock tests for ready, late, failed and interrupted processing.
- Render the complete production deck graph, not only a mirrored crossover model.
- Measure loudness jumps, true peak, clipping, FX tails, loop clicks and transition timing.
- Verify all technique routes preserve correct gain, stereo and FX routing.
- Profile representative mobile devices and establish measurable CPU/memory budgets.

**Gate:** Stage 1 is not complete on typecheck or source-pattern tests alone. It requires passing rendered audio tests, regression coverage and phone-class profiling. Synthetic tests must be supplemented by a lawful real-audio corpus before claiming production robustness.

## Stage 2 — Detection engine robustness (after Stage 1 gate)

### Scope
- Anti-aliased resampling and efficient mobile analysis.
- Local tempo maps, beat/downbeat confidence and tempo drift.
- Phrase and section boundaries with confidence and unknown states.
- Separate kick/transient detection from sustained bass estimation.
- Section-aware key/chroma estimates and ambiguity handling.
- Vocal activity and phrase timing beyond coarse bar-level estimates.
- Drop and cue-point candidate generation with confidence.
- Evaluation against annotated, licensed/user-provided audio.

**Gate:** publish precision/recall and timing-error measurements across a representative corpus; missing or uncertain analysis must remain unknown rather than being silently treated as zero.

## Stage 3 — DJ technique robustness (after Stage 2 gate)

### Scope
- Select techniques only when detection confidence and musical context support them.
- Phrase-aware cue and transition candidate evaluation.
- Distinct, musically valid implementations for blends, EQ swaps, loops, rolls, echo, backspin, drops and sweeps.
- Whole-playlist energy/style/tonal optimisation.
- Rendered listening tests and failure-safe fallbacks.

**Gate:** demonstrate repeatable musical results across varied real tracks and transitions, with documented failure cases and no dependence on synthetic-only success.

## Working rules

- Keep each repair isolated and independently reviewable.
- Add a regression test with each defect fix.
- Do not claim a test passed until the corresponding CI step has passed on the current branch head.
- Distinguish source-level checks, synthetic rendered tests, real-audio tests and physical-device tests.
- Do not merge a stage based on a green build alone.
- Preserve this priority order in PR descriptions, progress reports and future roadmap edits.
