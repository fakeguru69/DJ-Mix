# Stage 1 physical-device validation protocol

This protocol is for the web-first DJ-Mix audio engine. It is deliberately separate from Chromium desktop CPU emulation: a 4× throttled desktop browser is not a substitute for Safari on iPhone or Chrome on Android.

## Record the test environment

For every run, record:

- Device make/model, RAM tier and chipset (if known).
- OS version and browser name/version.
- Whether output is built-in speaker, wired headset or Bluetooth.
- Requested and actual `AudioContext.sampleRate`, `baseLatency` and `outputLatency` when exposed.
- Whether Low Power Mode / battery saver is enabled.
- Whether the device is cool, warm or thermally throttled at test start.
- Track fixture IDs and exact test sequence.
- Any permission prompts, context-suspension messages, browser warnings or console errors.

Use a production build served over HTTPS. Do not use hot reload or developer tools during the primary playback test.

## Test sequence

### 1. Audio-context and transport lifecycle

1. Open DJ-Mix in a fresh tab and explicitly start playback from a user gesture.
2. Verify the context reaches `running` and audio is audible.
3. Pause, resume, seek, restart and switch tracks repeatedly.
4. Lock the screen / background the browser, then return to the app.
5. Repeat background/foreground transitions at least five times.
6. Confirm no stale loading state, duplicate playback, stuck mute, lost transport or unhandled permission state.

Record whether the OS/browser suspends audio in the background. Do not interpret an OS-imposed suspension as an engine failure without checking the expected platform policy.

### 2. Fader and transition rendering

1. Play two decks with distinct, stable material.
2. Move the crossfader through hard-left, quarter, centre, three-quarter and hard-right positions.
3. Repeat with unequal deck trims and both deck identities.
4. Run a Phrase Fade transition in both directions.
5. Run a Bass Swap / Filter Blend transition and listen for level jumps, bass holes, peaks and clicks.
6. Repeat while seeking or cancelling an incoming transition.

A pass requires stable playback, no stuck transition state, no audible discontinuity attributable to the engine, and correct outgoing-deck recovery after cancellation. Capture browser PCM/event traces where available; listening alone is not enough for regression diagnosis.

### 3. Looping

1. Test supported short and long loop lengths on tonal bass, sustained pads, percussive material and mixed music.
2. Listen through at least 20 repeated wraps per loop.
3. Release the loop while playing; repeat after seek and after a playback-rate change.
4. Test loop activation near track end and verify safe rejection when there is insufficient audio.
5. Repeat on both deck identities.

Record audible clicks, transient spikes, level dips, stereo-image changes and whether release resumes the correct playhead. The current native `AudioBufferSourceNode.loopStart/loopEnd` path has not yet passed rendered-PCM seam acceptance; do not mark this section passed based only on the loop-state UI.

### 4. Echo and reverb tails

1. Trigger Echo Freeze / tempo-synchronised echo on one deck.
2. Cut that deck's dry path and move the crossfader away.
3. Confirm the intended echo tail remains audible, then decays or releases according to the effect's policy.
4. Repeat with the reverb send and a track handoff.
5. Pause, seek, cancel a transition and load another track while tails are active.
6. Check that tails do not become permanently stuck, unexpectedly disappear, or leak into a later unrelated session.

Record the intended tail policy for each action. The current app exposes echo controls but the inspected UI does not expose a manual reverb amount/on-off control; mark manual reverb usability as a product gap, not a test pass.

### 5. Combined-tool stress

After each individual control has passed:

1. Run a transition while applying the live filter and echo.
2. Combine loop playback, crossfader movement and a transition.
3. Exercise effect tails while seeking, pausing and cancelling.
4. Repeat at least ten transitions without reloading the page.
5. Listen for glitches and monitor CPU, memory, thermal state and browser responsiveness.

Do not accept a combined scenario if any individual control is still failing or unverified.

### 6. Long-session and resource behaviour

1. Run a 30-minute session with regular track changes and transitions.
2. Repeat a shorter session while the device is warm and battery saver is active.
3. Watch for growing memory, increasing latency, thermal throttling, audio interruptions and browser tab reloads.
4. Repeat with the screen backgrounded and foregrounded according to the supported platform policy.

## Acceptance record

For each device/browser pair, record one of:

- **Pass:** all applicable steps completed without unexplained audio interruption, click, stuck state, runaway tail, crash or resource degradation.
- **Fail:** reproducible issue with exact steps, device/browser details and any PCM/event trace.
- **Not testable:** feature/control is absent from the UI or the platform does not expose the required telemetry.
- **Not run:** device/browser pair has not been tested.

A device pass is not a universal mobile pass. Stage 1 mobile acceptance requires a stated support matrix covering at least one current iPhone Safari configuration and one current Android Chrome configuration, plus any older/lower-tier devices the product intends to support.

## Current known limitations before execution

- Chromium 4× CPU-emulation passes in CI, but no physical iPhone Safari or Android Chrome run has been completed.
- Ordinary native deck-loop seams have a synthetic OfflineAudioContext diagnostic at 1×/1.25×, rate change and release; real-music fixture coverage, production deck/master-graph capture, a perceptual threshold and any production seam treatment remain unaccepted.
- Direct low/mid/high EQ boost/cut and neutral-reconstruction PCM tests remain outstanding; manual per-deck EQ controls are absent from the inspected UI.
- Manual reverb controls are absent from the inspected UI.
- Echo/reverb lifecycle analyser checks exist, but full raw-PCM decay/isolation acceptance remains open.

Do not mark Stage 1 complete until the applicable physical-device matrix and the other Stage 1 PCM gates have passed.
