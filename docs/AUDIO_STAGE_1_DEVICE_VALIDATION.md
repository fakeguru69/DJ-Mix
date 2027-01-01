# Audio Stage 1 — Physical Device Validation Checklist

Status: **NOT YET EXECUTED**. This document defines the manual gate; CI/browser emulation is not a substitute for physical-device evidence.

## Record the test environment

For every run, record:
- Date/time and tester.
- Device make/model and OS version.
- Browser/app shell and exact version.
- Audio output route (built-in speaker, wired, Bluetooth) and any interface.
- Battery saver / low-power mode state.
- Network state (offline/online) where relevant.
- Candidate branch and exact commit SHA.
- Track/fixture IDs, transition plan and FX settings.
- Outcome for each case: PASS / FAIL / INCONCLUSIVE, with observations.

## Required matrix

At minimum, test one current Android device/browser and one iOS device/browser if both are supported by the product. Add desktop Chromium, Firefox and Safari where supported. Do not infer support from a successful Chromium CI run.

### D1 — Continuous playback and 60-minute soak
1. Start a track and leave playback running for 10 minutes.
2. Run at least 20 track transitions with mixed durations and at least 20 seek operations.
3. Trigger and release Echo Freeze, Slip Roll, Chopper, loop and EQ/filter controls repeatedly.
4. Continue playback for a total of 60 minutes.
5. Observe audible dropouts, clicks, pitch/time drift, duplicated audio, stale FX tails, UI/playhead divergence, heat and abnormal battery use.

Pass criteria:
- No uncommanded stop, duplicate playback, runaway FX or persistent stale transition.
- Transport and UI recover to a consistent state after every operation.
- No progressively worsening audio glitching or resource symptoms.
- Record any audible artefact with the exact operation sequence and timestamp.

### D2 — Background and screen lock
1. Start playback and verify whether the browser grants the screen wake lock.
2. Background the app, then lock the screen for 5 minutes.
3. Return to the app and inspect AudioContext state, transport state and audio output.
4. Repeat with the wake-lock request deliberately denied/unavailable where the browser permits.

Pass criteria:
- If a wake lock is granted, it is held only while playback owns it.
- If the request resolves after playback is stopped, the stale lock is released (covered by automated Chromium race test).
- If the OS suspends audio despite the lock, resumption is safe and does not create duplicate sources or stale transitions.
- Any browser-policy limitation is INCONCLUSIVE for candidate correctness unless it causes a reproducible engine defect.

### D3 — Call and audio-focus interruption
1. Play audio, then receive and answer a cellular/VoIP call or trigger a system audio interruption.
2. End the interruption and return to the player.
3. Repeat with a notification/assistant audio interruption if available.

Pass criteria:
- No stuck transition or stale source after interruption.
- Playback resumes only according to the product's intended user/OS policy.
- If a user gesture is required by the OS, the player reports a recoverable paused state rather than falsely claiming audible playback.
- No duplicated audio after recovery.

### D4 — Output-route changes
1. Play through the built-in output.
2. Connect Bluetooth/wired headphones and verify route change.
3. Disconnect the output while playing; reconnect it.
4. Repeat during a transition and during an active FX tail.

Pass criteria:
- No unhandled exception, runaway gain or duplicated playback.
- Transport state remains truthful; output recovery is clear and bounded.
- Any browser/OS route limitation is recorded separately from engine defects.

### D5 — App lifecycle and low-power conditions
1. Lock/unlock, background/foreground and force-close/reopen the app.
2. Repeat with low-power/battery-saver mode enabled.
3. Test after an extended idle period and after device memory pressure if reproducible.

Pass criteria:
- A disposed engine does not retain active sources or wake locks.
- Reopening creates a clean engine/context lifecycle.
- No stale asynchronous completion mutates the new session.

## Evidence template

| Field | Value |
|---|---|
| Device / OS | |
| Browser / version | |
| Candidate commit | |
| Test case | |
| Repetitions / duration | |
| Outcome | PASS / FAIL / INCONCLUSIVE |
| Audio symptoms | |
| Transport / context state | |
| Reproduction steps | |
| Logs / recording / screenshots | |
| Follow-up issue / owner | |

## Stage-gate rule

Do not mark Audio Stage 1 complete until supported-device checks have been run and recorded, or a specific platform limitation is documented with evidence and an explicit decision that it is outside the supported product matrix. A blank checklist is not a pass.
