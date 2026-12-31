# DJ-Mix staged repair — implementation progress

Last updated: 2026-12-31

## Current Git state

- Base: `main`
- Working branch: `fix/audio-engine-stage-1-crossover`
- Pull request: [#2 — Audio engine repairs](https://github.com/fakeguru69/DJ-Mix/pull/2)
- Branch remains ahead of `main`; `main` is unchanged. See the latest branch comparison for the live commit count.
- All work below is committed to the repair branch. `main` has not been modified.
- PR remains a draft and must not be merged until executable and audio validation is complete.

## Completed source changes (not yet fully validated)

### Stage 1 — crossover Q correction
- Replaced the incorrect decibel expression for `BiquadFilterNode.Q` with the linear Butterworth value `Math.SQRT1_2`.
- Corrected the misleading comment that described Web Audio Q as decibels.
- Required validation still outstanding: measure LP/HP magnitude response, phase and summed response around the crossover, including stereo material.

### Stage 2 — auxiliary source routing
- Changed the transition loop-source helper to route the loop source into both the deck body path and bass low-pass path.
- Routed `drop_tease` into both paths.
- Required validation still outstanding: render the affected loop techniques and drop tease; verify bass balance, no double-routing, clicks or phase problems.

### Stage 3 — echo automation ownership
- Generic transition setup no longer seeds the feedback AudioParam with 0.2 for `echo_out`.
- The `echo_out` branch cancels prior feedback automation and owns its feedback envelope.
- Required validation still outstanding: render echo tails, measure peak/RMS decay and feedback stability, verify no residual effect leaks into the next transition.

### Stage 4 — backspin gain staging
- Passed the outgoing deck's level compensation into the backspin buffer renderer.
- Scaled both the backspin gain and its release endpoint by that compensation because the effect routes directly to the live output.
- Required validation still outstanding: rendered level comparison at several outgoing gain trims; check peak, loudness and tail behaviour.

## Source issues inspected but not yet repaired

1. **Filter sweep scheduling:** the local `sweep()` helper changes `BiquadFilterNode.type` immediately, even when the requested sweep starts in the future. Filter type is not an AudioParam and cannot be scheduled with `setValueAtTime`. It also schedules the starting frequency at `ctxNow`, potentially changing the filter before the intended start. This needs a topology-level solution (e.g. parallel fixed-type filter paths with audio-clock gain crossfades) rather than a wall-clock timeout.
2. **Slip-roll pad:** current implementation mutes the dry deck during the roll and restores it at the end of the two-beat roll. Confirm with rendered peak and click tests before changing it; source inspection alone does not establish whether the layered roll is clean.
3. **Wall-clock timers:** remaining `window.setTimeout` / `setInterval` calls are used for UI state, prewarming, and some performance-pad status/timing. Separate UI-only timers from audio-critical scheduling. Any audio event must be scheduled against `AudioContext.currentTime`, not a browser timer.
4. **Stereo bass path:** source currently explicitly sums the low-frequency path to mono before duplicating it to stereo. Opposite-polarity and partially correlated bass can cancel. Needs controlled stereo tests and an intentional design decision; do not change blindly.
5. **Build/test automation:** package scripts expose build and lint, but no dedicated test script was found in the inspected package manifest. Add deterministic audio graph/regression tests and a rendered OfflineAudioContext suite.


## Stage 5 investigation — filter sweep architecture (2026-12-31)

### Confirmed call-site scope
The transition-local `sweep()` helper is called for five transitions:
- `fakeout_drop`: high-pass sweep, scheduled to begin before the blackout.
- `filter_blend`: high-pass sweep beginning at the handover midpoint.
- `space_drop`: high-pass sweep from transition start.
- `dub_brake` / `vinyl_brake`: low-pass sweep from transition start.
- The remaining high-pass call is in the filter-blend/exit path.

The helper currently assigns `deck.nodes.filter.type` immediately, then schedules frequency at `ctxNow` and `t0`. Web Audio does not expose filter `type` as an AudioParam, so assigning it cannot be scheduled for a future audio-clock time. The existing deck graph uses one serial filter node for the combined body and bass signal and feeds both the master path and post-filter FX sends from it.

### Safe implementation design — not yet coded
Avoid trying to defer `BiquadFilterNode.type` with a JavaScript timer. Instead, preserve a stable graph with parallel filter branches:
1. Keep the current all-pass path as the neutral/default path.
2. Add dedicated high-pass and low-pass biquad nodes, with their types fixed once during graph construction.
3. Feed the same pre-filter deck mix into all three branches.
4. Give each branch an explicit gain stage and sum those branches before the existing deck output gain and FX sends.
5. For a sweep, schedule the target filter's frequency and Q on the AudioContext clock; schedule the branch-gain crossfade at `t0` and completion at `t1`.
6. At transition reset/abort, cancel branch gain and frequency automation and restore the neutral all-pass branch at the current audio time.
7. Ensure post-filter delay/reverb sends receive the same summed signal as the audible deck path; avoid accidentally duplicating sends or changing their gain structure.

### Required regression tests before calling Stage 5 complete
- Future-start test: output before `t0` must match neutral baseline within tolerance.
- Start/end timing: branch crossfade begins at `t0` and reaches target by `t1` within one render quantum.
- Both sweep directions and filter types: high-pass rise, low-pass fall, cancellation and overlapping/replaced sweeps.
- FX routing: delay/reverb send receives one correctly summed signal, not parallel duplicates.
- Transition reset: a subsequent ordinary transition starts with a neutral filter and no stale automation.
- Peak and RMS: no material gain jump during crossfade; check stereo render.

### Implementation decision
No source change was made in this investigation. The filter node is embedded in the deck graph and is also reset elsewhere; a safe parallel-path change must update the node type, construction, routing, reset and disposal paths together. A one-line helper edit would only hide the scheduling defect or introduce an audible discontinuity. Keep Stage 5 open until the graph-level change and rendered tests are implemented.


## Stage 5 — parallel filter paths implemented (2026-12-31)

### Source change committed
Commit: `a96a5b2d5fd4748acac7b0f8e9c5d4e0956c6650`

In `src/audio/djAudioEngine.ts`:
- Replaced the single mutable-type transition filter with three fixed-type paths: all-pass (neutral), high-pass and low-pass.
- Added explicit branch gain stages and a summing gain node. The combined signal still feeds the deck gain and the existing post-filter delay/reverb sends, so the sends receive one summed signal rather than separate duplicated branches.
- Rewrote the transition `sweep()` helper to schedule the selected filter cutoff and a neutral-to-filtered branch crossfade using AudioContext time. It no longer changes `BiquadFilterNode.type` at runtime or sets the cutoff at `ctxNow` before a future `t0`.
- Updated both the standard deck reset and the transition handover reset to cancel branch automation and restore the all-pass path.

### Static checks performed
- The source transformation asserted each expected old code fragment occurred exactly once before replacement.
- A static scan confirmed no remaining `nodes.filter.type`, `nodes.filter.frequency` or `nodes.filter.Q` references.
- Confirmed the high-pass and low-pass branches are connected to the summed filter output and that existing delay/reverb sends remain connected to that output.

### Validation still required — Stage 5 is not closed
- Run TypeScript lint/build in the actual project environment.
- Render future-start tests: audio before `t0` should remain neutral; transition should begin at the scheduled audio time.
- Measure high-pass/low-pass sweep response, phase, gain continuity, peak and RMS through the crossfade.
- Test transition cancellation, repeated sweeps, and a following normal transition for stale automation.
- Confirm delay/reverb tails are unchanged and not doubled.
- Benchmark CPU on representative mobile hardware. The new graph adds parallel biquad processing; the cost must be measured rather than assumed negligible.

The branch change is committed, but it is not yet proven perceptually or by rendered regression tests.


## Stage 6 — stereo bass and polarity audit (2026-12-31)

### Confirmed current implementation
In `createDeckState()`, the low-frequency path is:

`crossover (stereo) → bassLp (stereo) → bassMono (explicit mono, speakers interpretation) → channel merger (duplicate mono to L/R) → bass gain → shared filter input`.

This intentionally folds the low band to mono before it reaches the deck mix. A stereo-to-mono speaker downmix combines the two input channels; content with opposing polarity/correlation can therefore be attenuated or cancelled before the bass is duplicated back to stereo. Duplicating the resulting mono signal cannot recover information already cancelled by the fold-down.

### Engineering decision: do not change the production graph yet
There are two distinct design goals that must not be conflated:
1. Preserve stereo low-frequency information for stereo playback.
2. Guarantee a stable mono-compatible sub signal for club/mono playback.

Simply deleting the mono fold solves neither goal universally: a downstream mono sub sum can still cancel anti-phase material. Conversely, retaining the current fold can remove legitimate stereo low-frequency energy. Selecting the louder channel or applying a phase-dependent correction would introduce its own image, pumping, or distortion risks and needs explicit design/testing.

### Required adversarial test corpus
Before selecting a policy, render the existing graph and candidate alternatives with:
- Identical in-phase L/R low-frequency sine and kick transients.
- Right channel polarity inverted (anti-phase).
- Partial phase offsets across several frequencies, not just a single 180° test tone.
- One-sided low-frequency content (left-only and right-only).
- Uncorrelated stereo bass/noise and realistic correlated stereo music.
- Stereo and mono output monitoring, with peak/RMS and low-band energy measured separately.

Measure input-to-output low-band level, inter-channel correlation, mono fold-down level, transient peak, crest factor and unintended modulation. Compare at the actual crossover/bass low-pass settings and at multiple sample rates.

### Candidate policies to compare
- **Current mono sum:** predictable centred sub, but vulnerable to cancellation in anti-correlated material.
- **Preserve stereo low band:** retains source image, but mono compatibility remains the playback system's responsibility.
- **Controlled mono-compatible fold:** use a defined correlation/phase policy with a documented threshold and transition smoothing; this requires analysis and validation and must not be improvised per sample.

No production source change is made in this stage. The current behaviour is a real design trade-off, not yet enough evidence to justify a particular replacement. Stage 6 remains open pending renders and a chosen product policy.

## Overall implementation plan

| Priority | Workstream | Status | Exit evidence |
|---|---|---|---|
| P0 | Crossover Q correction | Source committed; validation pending | Measured frequency and phase response |
| P0 | Loop/drop-tease routing | Source committed; validation pending | Rendered loop/drop-tease regressions |
| P0 | Echo feedback ownership | Source committed; validation pending | Echo tail peak/RMS and decay report |
| P0 | Backspin gain staging | Source committed; validation pending | Rendered gain-trim matrix |
| P0 | Filter sweep scheduling | Source implemented; validation pending | Future-start, crossfade, reset, FX and mobile CPU tests |
| P0 | Stereo bass/polarity | Audited; policy and renders pending | In-phase, anti-phase, partial-phase, one-sided and realistic stereo corpus |
| P0 | Loudness/true peak | Not started | BS.1770 loudness and oversampled true-peak checks |
| P1 | Key-lock readiness/cache correctness | Not started | Delayed-worker and cache-key regression tests |
| P1 | Audio lifecycle/disposal | Not started | Live/offline context lifecycle tests |
| P1 | Vocal phrase analysis | Not started | Ground-truth vocal phrase precision/recall |
| P1 | Kick vs sustained bass analysis | Not started | Separate onset/kick and bass-energy validation |
| P1 | Beat grid/local tempo | Not started | Tempo-change, swing and weak-transient test corpus |
| P1 | Candidate-based transition planner | Not started | Candidate trace, hard constraints and rendered scoring |
| P1 | Whole-playlist energy sequencing | Not started | Multi-track sequence evaluation |
| P2 | New creative techniques and effects | Deferred | Only after P0/P1 audio quality gates pass |

## Verification policy

A source change is not considered complete merely because it is committed or the TypeScript build succeeds.

For every stage, record separately:
1. Source change and commit SHA.
2. Build/lint result.
3. Unit/regression test result.
4. Rendered audio measurement result.
5. Device/listening validation, if actually performed.

Do not invent test results. If this environment cannot execute the project, mark the relevant checks as pending and provide reproducible commands for a developer environment.

## Current PR decision

Keep PR #2 as draft. Do not merge until the project build/lint and relevant rendered audio tests have actually run and the remaining failures are documented.


## Stage 7 — executable filter-sweep regression harness (2026-12-31)

### Production refactor
- Extracted the exact filter-sweep AudioParam scheduling used by `DjAudioEngine` into `src/audio/transitionFilter.ts`.
- The production engine now calls `scheduleTransitionFilterSweep()` and `resetTransitionFilter()`; the regression suite imports those same functions. This avoids testing a second hand-written copy of the automation logic.
- No extra runtime dependency was added to the application bundle.

### Browser-render regression coverage
Added `scripts/verification/crossover.html` and `scripts/verification/run-crossover-browser.mjs`. The browser suite renders the production scheduling helper through stereo `OfflineAudioContext` and checks:
1. A future-start sweep leaves the pre-start output unchanged.
2. A high-pass sweep attenuates the low-frequency test tone.
3. The high-pass passband tone remains substantially intact.
4. A low-pass sweep preserves its low-frequency passband.
5. The low-pass sweep attenuates its high-frequency test tone.
6. Reset after a sweep restores the neutral audible path in a rendered signal.

The test uses deterministic synthetic tones at 48 kHz and measures sinusoidal amplitude in a post-sweep window. It is a focused regression test for the extracted scheduler, not a substitute for full-track listening or the full deck graph.

### CI integration and status
- Updated `.github/workflows/ci.yml` so pushes to this repair branch run CI as well as pull requests to `main`.
- The existing workflow conditionally installs Playwright/Chromium and runs the browser render when the runner script exists; this condition now resolves true. The runner uses Vite's development server to load the production helper source module, while the production bundle is checked separately by the build step.
- Previous run #124 completed successfully for dependency install, TypeScript check and production build, but the browser steps were skipped because the runner did not yet exist. The `npm test --if-present` step is not a real unit-test suite because no `test` script exists in `package.json`.
- PR run #130 completed successfully for the initial six-check filter suite. Run #127 was superseded/cancelled during the first attempt while Chromium was being installed. The later PR run #142 completed successfully on the key-lock repair head: dependency install, TypeScript check, production build, Playwright/Chromium installation and the 14-assertion OfflineAudioContext/cache-matcher browser suite all passed.
- Browser render measurements: pre-start maximum sample difference = 0; high-pass low-tone amplitude ratio = 0.00694; high-pass passband ratio = 1.0493; low-pass passband ratio = 1.0900; low-pass high-tone ratio = 0.00935; reset low-tone ratio = 1.0000. These are synthetic 48 kHz test tones, not commercial music. The passband checks now bound gain to 0.80–1.20.
- There is no Node `test` script in `package.json`; the CI workflow no longer includes a no-op `npm test --if-present` step. The browser regression is the actual automated audio test in this stage.

### Scope limitations — still not validated
This suite tests the production scheduling helper, but constructs a minimal test graph. It does not yet exercise the complete `DjAudioEngine` deck construction, all transition call sites, loop/drop-tease routing, echo/reverb tails, backspin gain, bass mono-fold policy, true peak, or real-device CPU/battery use. Stages 1–6 remain subject to their respective rendered/device exit criteria. Keep PR #2 as draft.


## Stage 8 — key-lock cache identity repair (2026-12-31)

### Confirmed defect
The engine stored key-lock preparation identity as track ID, rate, mix-in position and bar count, but the transition path only checked the track ID prefix and approximate playback rate. A ready copy could therefore be reused for the same track/rate even when the requested entry position or mix duration had changed. The prepared copy also depends on its hold and glide durations.

### Source repair
- Added `src/audio/keyLockCache.ts` with a single cache matcher.
- Cache reuse now requires the same track, exact mix-in position, exact bar count, matching hold/glide durations (within 1 ms), a ready buffer, and the existing bounded playback-rate tolerance (<0.012).
- The preparation identity now stores the actual processing parameters rather than an encoded string.
- When pitch correction is below the existing 0.3-semitone threshold, any previous prepared copy is cleared so it cannot accidentally be reused.
- Both deck-processing reset paths now use the shared `resetTransitionFilter()` helper, removing duplicate filter-reset logic.

### Regression coverage added
The OfflineAudioContext browser suite now also tests key-lock cache matching:
- accepts a matching ready copy within the bounded rate tolerance;
- rejects wrong track, entry position, bar count, hold duration, glide duration, out-of-tolerance rate, and an unready buffer.

The updated suite has 14 assertions in total: six rendered filter checks and eight cache-identity checks. The new cache tests are pure matching tests; they do not render Signalsmith time-stretch audio or prove the preparation completes before a real transition.

### Validation status
- The previous repair head passed TypeScript, production build and the six-check browser render in PR run #135.
- PR run #142 tested the key-lock source change and eight new cache assertions; all 14 browser assertions, TypeScript checking and production build passed.
- Still outstanding: asynchronous preparation readiness/failure behaviour, real time-stretch quality, memory peak from full-length corrected buffers, and real-device performance.
