# Stage 1 continuation checkpoint — 1 January 2027

## Order and gate

1. Audio engine robustness — active.
2. Detection engine robustness — blocked until Stage 1 acceptance.
3. DJ technique robustness — blocked until Stage 2 acceptance.

PR #5 remains draft and unmerged. Do not merge or change `main` without the user's explicit approval.

## Claude audit comments — current repair-branch reconciliation

Audited `audit/AUDIT.md` from `claude/audit-audio-engine` against the current repair-branch source and `scripts/verification/audio-engine-browser-entry.ts`.

The original Claude report compared historical snapshots. Findings 1 and 2 were present on the separate ChatGPT branch, not the repair branch at the time of that audit. They remain valuable regression targets, not proof of current repair-branch defects.

Current browser fixture contains explicit assertions for:
- Unreadable local file: two buffer requests return unavailable, callback fires once, and failed transition does not hand off.
- Pause during first-track load: stale decode resolution does not restore loading/playing state.
- Transition setup exception: public wrapper clears preparation/mixing state.
- Manual loop: loop start is checked against the local beat grid and release is checked.
- Mix Now while paused: no stale preparation lock; resumed Mix Now schedules a real transition.
- Manual brake: playhead advance follows the slowed source-time curve.
- Stale incoming loop: incoming deck metadata and source loop flag are reset.
- Outgoing source natural end during overlap: global playback remains active and incoming handoff completes.
- Transition gain anchoring: seven techniques assert matched outgoing programme gain at transition start; separate rendered PCM assertions cover programme trim and independent crossfader gain.

Finding 5 has a deterministic stale wake-lock completion-after-pause test and a source-level visibility listener. The current fixture does not simulate a complete foreground/background visibility cycle; physical iOS/Android verification remains open.

These assertions are present in source. Do not call them CI-passed until the exact current branch-head workflow run is checked. A source test existing is not evidence that it passed.

## Current Stage 1 progress

- Seven techniques have direct production `executeTransition()` AudioParam schedule checks: Phrase Cut, Phrase Fade, Bass Swap, Filter Blend, Long EQ Blend, Breakdown Swap and Harmonic Fade.
- Schedule-level checks are not rendered-PCM acceptance. Remaining techniques need technique-specific control expectations.
- Programme-trim and crossfader gain are separate stages; current browser fixture checks equal-power fader response and that fader movement does not rewrite programme trim.
- Echo Freeze candidate comparison found material spectral divergence. No winner selected; impulse/broadband capture, time-domain decay, hold/release semantics and blind listening remain required.
- Vercel deployment quota errors are infrastructure rate limits, not build failures. Use CI/build evidence rather than repeated deployment attempts.

## Next execution steps

1. Retrieve the exact current repair-branch head and inspect its GitHub Actions runs. Record pass/fail per workflow; do not infer green from older commits.
2. Close Claude regression proof: add a real visibilitychange foreground/return test for finding 5, and link current-head tests/CI to all ten findings.
3. Extend the production technique schedule matrix from 7 to all 24 techniques with per-technique expected envelopes and abort/handoff assertions.
4. Capture synchronized rendered PCM and event traces for the first seven techniques: both deck directions, non-unity trims, 44.1/48 kHz, pre-start level, first audible sample, programme RMS, bass-band handoff, peaks, discontinuity and abort tails.
5. Finish Echo Freeze impulse/broadband multi-window capture and measure decay, freeze/hold, release, pause/stop and tail termination.
6. Complete the full production signal graph, calibrated oversampled true-peak/clipping reference tests, representative full-track blind listening, and physical iOS/Android CPU, memory, latency, underrun and long-session tests.

**Stage 1 remains open. No Detection or DJ-technique phase implementation starts until its acceptance gate passes.**


## Latest continuation — wake-lock foreground regression

- Added a deterministic browser lifecycle case in `scripts/verification/audio-engine-browser-entry.ts`: start playback while hidden, simulate the browser releasing the screen wake lock while hidden, restore visible state, dispatch `visibilitychange`, and assert a fresh lock request is made.
- This directly targets Claude finding 5's foreground-return path, which previously had only a stale-request-after-pause test and source-level listener inspection.
- Test commit: `d36d22976161d396b2c282ea1b0b88f9d55e67d9`.
- The previous CI run `53133914018` had TypeScript, unit tests, production build and Chromium crossover render pass; real-engine lifecycle was still in progress at the last observed status. The new test commit requires its own CI run; no result is claimed yet.
- Next: inspect the new run, fix any failing assertion or type issue, then continue the all-24 technique schedule matrix and rendered-PCM work. Stage 1 remains open.


## CI status correction — latest observed

- Previous run `53133914018` completed with the Chromium real-engine lifecycle step **passed**. The subsequent 4× mobile CPU-emulation step was **cancelled**, so that run is not a full green acceptance run.
- Wake-lock foreground-return regression commit: `d36d22976161d396b2c282ea1b0b88f9d55e67d9`.
- CI run for that test commit: PR run `53134159042` (run 1707) was in progress at the latest check; setup was still running and no test result is yet available.
- Earlier TypeScript, unit tests, production build and Chromium crossover render passed on run `53133914018`; its real-engine lifecycle also passed. Do not count the cancelled mobile-emulation step as passed.
