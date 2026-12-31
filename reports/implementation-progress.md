# DJ-Mix staged repair — implementation progress

Last updated: 2026-12-31

## Current Git state

- Base: `main`
- Working branch: `fix/audio-engine-stage-1-crossover`
- Pull request: [#2 — Audio engine repairs](https://github.com/fakeguru69/DJ-Mix/pull/2)
- Branch is 6 commits ahead of `main`, 0 behind at the last comparison.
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

## Overall implementation plan

| Priority | Workstream | Status | Exit evidence |
|---|---|---|---|
| P0 | Crossover Q correction | Source committed; validation pending | Measured frequency and phase response |
| P0 | Loop/drop-tease routing | Source committed; validation pending | Rendered loop/drop-tease regressions |
| P0 | Echo feedback ownership | Source committed; validation pending | Echo tail peak/RMS and decay report |
| P0 | Backspin gain staging | Source committed; validation pending | Rendered gain-trim matrix |
| P0 | Filter sweep scheduling | Not started | Future-start and type-switch timing tests |
| P0 | Stereo bass/polarity | Not started | Normal, anti-phase and partially correlated stereo tests |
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
