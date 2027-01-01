# Stage 1 — F1 / F2 repair checkpoint (2027-01-02)

## Scope and gate

This change is deliberately limited to the two high-priority defects in the DJ Player Stage 1 audit:

- **F1 — deleting the incoming track during preparation or a transition must not strand the outgoing song at a scheduled fade-out.**
- **F2 — Pause, seek and transition cancellation must stop already-scheduled one-shot FX instead of allowing them to fire after the user interrupts playback.**

No detection-engine or DJ-technique-intelligence work is authorised by this checkpoint. Stage 1 remains **not passed** until the complete audio-tool acceptance matrix and device/output checks pass.

## F1 implementation

The previous deletion path only aborted a transition when the deleted track happened to own a key-lock job. A transition that did not need pitch correction could therefore continue into a deleted track; conversely, a transition using a key-locked copy could be aborted without reliably restoring the outgoing deck's scheduled gain and source state.

The repair tracks the incoming track ID for the full preparation/transition lifetime, independent of key-lock use. Removing that track invalidates preparation or aborts the active transition in either case.

When an active transition is aborted while transport is meant to continue, the engine snapshots the outgoing deck's current playhead and playback rate, cancels transition automation, resets its programme/EQ/bass processing, and recreates the outgoing source at that playhead. Pause does not restart it because Pause has already stopped the deck source. Existing loop-roll-specific abort recovery remains in place.

## F2 implementation

All one-shot sources created through the engine's transient-source registry are now stopped and disconnected by the common cancellation path. This includes scheduled future booms, risers, reverse swells, rolls, scratches and other registered transient sources. Pause and active seek both reach this cancellation path; seek also explicitly clears transient FX when transport is already paused.

This does not claim to solve the separate shared delay/reverb tail policy (audit F4). Shared FX bus tails need a distinct decision and test; they are not one-shot sources in the transient registry.

## Regression coverage added

The Chromium production-engine lifecycle harness now includes:

- Delete an incoming track after a non-key-locked Phrase Fade has started; assert the transition is cancelled and the outgoing track remains playing with restored programme gain.
- Delete an incoming track just before a Drop Swap handoff, after the outgoing source has a scheduled stop; assert cancellation recreates the outgoing source rather than merely restoring its gain.
- Delete a tempo-different incoming track while key-lock preparation is pending; assert preparation is cancelled and the current track remains selected.
- Trigger a delayed Fakeout Cut boom, Pause before its scheduled start, and assert all transient sources are stopped/disconnected.
- Trigger a delayed Fakeout Cut boom, seek, and assert the old-playhead transient registry is cleared.

These are production-engine lifecycle/source-ownership tests. They are not a substitute for rendered PCM measurements of audible silence, fade shape, physical output continuity, or phone performance.

## Validation status

**Pending CI.** The code and regression assertions have been prepared on a separate repair branch so the in-flight PCM readiness runs on `repair/audio-engine-stage-1` are not cancelled by a push.

Required before moving this repair onto PR #5:

1. TypeScript, unit tests and production build pass.
2. Chromium lifecycle tests pass at default rate, 44.1 kHz and 48 kHz.
3. Mobile CPU-emulation lifecycle test passes.
4. Inspect any failure and fix the cause; do not weaken the assertions merely to obtain a green run.

Keep PR #5 draft/unmerged and `main` untouched. Live PCM recorder continuity and physical output continuity remain separate evidence categories.


## Follow-up review checkpoint — 2027-01-02

A separate concurrent draft, PR #6 (`fix/f1-f2-transition-cancel-effects`), is being validated independently. Its latest observed CI run has passed TypeScript, unit tests, production build, Chromium crossover rendering, PCM calibration, same-context observer comparison and no-copy PCM topology. At the last check, stable-readiness Phrase Fade capture was still running; the complete lifecycle, sample-rate and mobile-emulation steps had not yet run. This is not a completed CI result for this repair branch.

The PR #6 implementation currently restores deck processing and playback-rate automation on abort, but its abort path does not recreate the outgoing source. Review identified two concrete future-stop paths that require explicit cancellation coverage: Phrase Cut schedules the outgoing source to stop at the cut, and Filter Blend schedules it to stop at the old track's exit. Restoring gain/EQ/rate alone cannot guarantee continued playback once an already-scheduled source stop fires. A regression must delete the incoming track after each stop is scheduled and prove the outgoing programme continues beyond the former stop time, with no stale handoff.

The separate `repair/audio-engine-f1-f2` candidate includes outgoing-source recreation and a Drop Swap cancellation fixture, but that candidate has not yet been run through CI. Do not treat it as accepted or verified solely because its assertions are present.

The PR #5 Stage 1 runs have also passed the initial production PCM observer/topology and stable-readiness Phrase Fade steps; the repeated immediate-versus-readiness capture comparison remains in progress. Later PCM trace, engine lifecycle, 44.1 kHz, 48 kHz and 4× CPU mobile-emulation checks remain outstanding.

**Gate unchanged:** no merge, no change to `main`, and no Detection or DJ-technique-intelligence work until the full Stage 1 evidence is complete.


## Test-coverage comparison — 2027-01-02 (follow-up)

A direct comparison of the concurrent PR #6 browser harness against the separate candidate harness found that PR #6's current test file does not yet contain the delayed one-shot Pause/seek assertions, and its incoming-track deletion fixtures cover Phrase Fade and Vinyl Brake but not an outgoing source with a future `stop(when)`. This is a coverage gap even though PR #6's implementation contains transient-source cleanup.

The candidate harness on this branch contains:
- delayed Fakeout Cut one-shot cancellation on Pause, followed by a 1.35-second wait and assertions that the transient registry and active source set are empty;
- delayed Fakeout Cut cancellation on seek, followed by the same wait and registry assertion;
- Drop Swap incoming-track deletion just before its scheduled handoff/stop, asserting the outgoing source identity changes (recreated), outgoing track remains playing, and programme gain is restored.

These are candidate assertions only. The candidate branch has not been CI-verified, and the tests must be reviewed for timing determinism and source-registry accounting before acceptance. PR #6 has been given review comments identifying these exact missing cases and asking for the tests to be ported/reviewed there.

## CI status at this checkpoint

The two PR #5 runs each have 14 of 22 steps successful and remain in the repeated immediate-versus-readiness PCM comparison. PR #6 has 13 of 22 steps successful and remains in stable-readiness Phrase Fade capture. No completed step has failed in these snapshots. The remaining PCM trace, lifecycle, 44.1 kHz, 48 kHz and 4× CPU mobile-emulation steps have not started.

No result from these active runs establishes F1/F2 correctness or a Stage 1 pass. Keep all PRs draft/unmerged and `main` untouched.


## Readiness A/B capture evidence recovered from cancelled run — 2027-01-02

The PR #5 run was cancelled during its planned 5-immediate / 10-gated / 5-delayed comparison, but the uploaded log and artifact contain partial trial results. This is useful evidence and must not be reported as a completed matrix:

| Capture condition | Trials completed | Contiguous / passed | Dropped frames |
|---|---:|---:|---|
| Immediate attach | 3 | 0/3 | 384, 128, 384 |
| 1-second readiness gate | 8 | 8/8 | 0 in every trial |
| 3-second delayed attach | 4 | 2/4 | 384, 384, 0, 0 |

All trials were 44.1 kHz. The immediate captures show that attaching before the AudioWorklet readiness gate is not reliable in this harness. The readiness-gated captures were contiguous in all eight completed repetitions, and their two deck directions both passed the phrase-fade envelope checks. A fixed 3-second delay is not equivalent to readiness gating: two delayed trials still contained gaps, while two did not.

The workflow was cancelled before the required 5/10/5 matrix completed, so these counts are preliminary and must not be treated as a finished statistical comparison. The artifact was uploaded successfully as `production-phrase-fade-pcm-and-trace` (artifact ID `18432417587`). The log reports no audio-output playback-stats/underrun API support in this Chromium environment, so the evidence is captured PCM continuity, not proof of physical device output continuity.

**Interpretation:** the results support keeping the readiness gate in the test harness and reject the assumption that a fixed delay alone removes the capture gap. They do not establish that the production engine itself has no browser audio-clock gaps, and they do not close Stage 1.

The two PR #5 workflow runs for this comparison were cancelled before the full matrix and subsequent lifecycle/sample-rate/mobile steps. PR #6's later run was still active at the last poll; its current progress must be checked separately. Keep all PRs draft/unmerged and `main` untouched.


## PR #6 CI advancement — 2027-01-02

A later poll of PR #6 workflow run `53216302625` shows the full planned immediate/readiness comparison step has now completed successfully, and the PCM/transition-trace artifact upload is in progress. TypeScript, unit tests, production build, Chromium crossover render, PCM calibration, observer comparison, no-copy topology and stable-readiness Phrase Fade capture also remain successful. The real-engine lifecycle, 44.1 kHz, 48 kHz and 4× CPU mobile-emulation steps are still pending.

The active job log endpoint was unavailable during this poll, so the trial-level 5/10/5 counts and metrics have not yet been independently extracted for PR #6. Do not infer the PR #6 matrix results from PR #5's cancelled-run partial data. The run is not complete and no Stage 1 pass is claimed.


## PR #6 lifecycle matrix result — 2027-01-02

Workflow run `53216302625` has completed with failure. The immediate/readiness comparison and PCM artifact upload completed successfully, but the following four acceptance steps failed:
- default Chromium real-engine lifecycle;
- explicit 44.1 kHz real-engine lifecycle;
- explicit 48 kHz real-engine lifecycle;
- 4× CPU mobile-emulation lifecycle.

All four stop at the same assertion: `moving the crossfader across all positions leaves the 0.5 programme trim AudioParam untouched`. The five assertions immediately before it pass, confirming that both deck crossfader GainNodes receive the expected equal-power coefficients at -1, -0.5, 0, 0.5 and 1. Source review of `setCrossfader()` and `setCrossfaderStage()` shows the production method writes the dedicated `crossfaderGain` AudioParams, not the deck programme `gain` AudioParam.

This is therefore a test/instrumentation investigation, not yet proof of a product defect. The current assertion compares the total number of writes to the programme Gain AudioParam before and after a time window that includes analyser capture and asynchronous engine activity. It does not report the unexpected write(s), their timestamps, or the call site. The PR has been given a review comment requesting diagnostic write records/call-source attribution before changing the assertion. Do not weaken the check or label it a product fix without identifying the writes.

The four failures block lifecycle, sample-rate and mobile-emulation acceptance. The run's successful readiness/PCM steps do not override them. PR #6 remains unmerged; Stage 1 remains not passed.


### Follow-up root-cause narrowing: programme-gain assertion baseline

Further source tracing identifies a likely test-ordering explanation for the repeated assertion. In the browser harness, `trimWrites` is snapshotted immediately after `playTrack(trimFixture)`; the harness then calls `engine.pause()`; only after Pause does it perform the crossfader sweep and compare the current write count to the pre-Pause snapshot.

In the production implementation, `pause()` calls `abortTransition()`, and `abortTransition()` calls `resetDeckProcessing(active, this.levelOf(active.track))`. That reset legitimately writes the active deck's programme `nodes.gain.gain` AudioParam. Therefore the existing count comparison includes a write that occurs before the fader sweep and can fail even if `setCrossfader()` never touches programme gain.

This is a likely false-positive caused by the test baseline, not yet proof of a product defect. PR #6 has been given a precise review comment: take the baseline after Pause/reset, immediately before the sweep, then assert the write delta across the sweep only. Retain the five per-position crossfader AudioParam checks and rendered-PCM equal-power checks. The change still needs CI rerun; do not count the lifecycle matrix as passed yet.


## Crossfader lifecycle assertion correction submitted to PR #6 — 2027-01-02

After narrowing the lifecycle failure to a pre-sweep baseline captured before Pause, a test-only correction was committed directly to PR #6 branch `fix/f1-f2-transition-cancel-effects`:

- Commit: `dda4cd5a4a9fb50a8777fce1186be3646f45b1f6`
- The initial 0.5 programme trim assertion is retained.
- The programme-gain write-count baseline is now captured after `engine.pause()` and its legitimate abort/reset work.
- The fader sweep still asserts that no further programme-gain writes occur, and all five per-position equal-power coefficient checks and rendered-PCM checks remain intact.
- No production audio-engine code was changed in this test-only commit.

A new push workflow `53217553080` was queued for this commit. At the latest poll it was in progress at Node setup; all browser, PCM, lifecycle, sample-rate and mobile checks were still pending. The correction is not yet verified. PR #6 remains draft/unmerged.
