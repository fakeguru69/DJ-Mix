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
