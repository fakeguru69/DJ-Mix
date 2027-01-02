# Stage 1 physical-device validation protocol

This protocol applies to the web-first DJ-Mix audio engine. Chromium desktop CPU emulation is not a substitute for Safari on iPhone or Chrome on Android.

## Record the test environment

For each run, record device make/model and chipset/RAM tier if known; OS and browser versions; output route (speaker, wired or Bluetooth); actual AudioContext sample rate, baseLatency and outputLatency when exposed; battery saver/Low Power Mode; thermal state; fixture IDs and sequence; permission prompts, context suspension and console errors.

Use a production build served over HTTPS. Do not use hot reload or developer tools during the primary playback test.

## Candidate feature inventory

PR #8 is a draft candidate adding independent per-deck low/mid/high EQ and manual reverb-send controls. Their presence in the candidate UI is not an acceptance pass, and does not mean they are available on the deployed/default branch. Keep candidate features separate from deployed features until integration.

## Test sequence

### 1. Audio-context and transport lifecycle

1. Start playback from a user gesture and verify the context reaches running.
2. Pause, resume, seek, restart and switch tracks repeatedly.
3. Background and foreground the browser at least five times.
4. Verify no duplicate playback, stuck mute, stale loading state or lost transport.
5. Record expected OS/browser suspension separately from unexplained engine failures.

### 2. Fader and transition rendering

1. Play two decks with distinct stable material.
2. Test crossfader hard-left, quarter, centre, three-quarter and hard-right, with unequal trims and both deck identities.
3. Run Phrase Fade in both directions.
4. Run Bass Swap / Filter Blend and listen for level jumps, bass holes, peaks and clicks.
5. Repeat while seeking or cancelling an incoming transition.

A pass requires stable playback, no stuck transition state, no unexplained audible discontinuity and correct outgoing-deck recovery after cancellation. Use PCM/event traces where available; listening alone is insufficient for regression diagnosis.

### 3. Three-band EQ

1. Verify neutral response on each deck.
2. Sweep low, mid and high bands independently using tones or a frequency sweep; record gain response and phase around crossover regions.
3. Test boost and cut at representative frequencies, then test both decks together.
4. Perform a two-deck EQ swap while monitoring master level, clipping, bass loss and unintended interaction with transition automation.
5. Rapidly move controls in opposing directions and cancel/restart transitions.

A pass requires measured response, smooth automation and deck isolation. A UI slider moving is not evidence of correct audio processing.

### 4. Looping

1. Test supported short and long loop lengths on tonal bass, sustained pads, percussive material and mixed music.
2. Listen through at least 20 repeated wraps per loop.
3. Capture PCM around wrap boundaries; measure peak step, short-window RMS dip/peak and stereo difference.
4. Release the loop while playing; repeat after seek and playback-rate change.
5. Test activation near track end and safe rejection when insufficient audio remains.
6. Repeat on both decks.

The native AudioBufferSourceNode loopStart/loopEnd path has not passed rendered-PCM seam acceptance. Do not introduce custom crossfade DSP unless the targeted test reproduces a meaningful defect.

### 5. Echo and reverb tails

1. Trigger echo/freeze on one deck, cut its dry path and move the crossfader away.
2. Confirm the intended echo tail remains audible and follows its documented decay/release policy.
3. Repeat with the per-deck manual reverb send.
4. Verify the two deck sends are independent and the wet return reaches the intended output.
5. Pause, seek, cancel a transition and load another track while tails are active.
6. Check for stuck tails, premature disappearance and leakage into a later track/session.

Record dry and wet PCM at meaningful graph points where feasible. Verify abrupt stop, abort, cleanup and deck reuse. Existing analyser/control checks alone do not prove return routing or audible decay.

### 6. Combined-tool stress

Only after individual controls pass:
1. Run a transition while applying live EQ/filter and echo/reverb.
2. Combine loop playback, crossfader movement and a transition.
3. Exercise effect tails while seeking, pausing and cancelling.
4. Repeat at least ten transitions without reloading.
5. Monitor PCM continuity, CPU, memory, thermal state and browser responsiveness.

### 7. Long-session and resource behaviour

1. Run a 30-minute session with track changes and transitions.
2. Repeat while the device is warm and battery saver is active.
3. Watch for memory growth, increasing latency, thermal throttling, interruptions and tab reloads.
4. Repeat background/foreground cycles according to supported platform policy.

## Acceptance record

For each device/browser pair, record **Pass**, **Fail**, **Not testable** or **Not run**. A fail must include exact reproduction steps, device/browser details and PCM/event traces where available. A device pass is not a universal mobile pass.

Stage 1 mobile acceptance requires at least one current iPhone Safari configuration and one current Android Chrome configuration, plus any lower-tier devices the product intends to support.

## Current known limitations

- Chromium 4× CPU emulation is not physical-device evidence.
- Ordinary native deck-loop seam quality remains unmeasured in rendered PCM.
- Full EQ frequency/phase/crossover and two-deck swap coverage remains open.
- Manual reverb wet-return/master decay, abrupt stop/abort/deck-reuse and physical listening acceptance remain open.
- Physical iPhone Safari and Android Chrome validation has not been completed.

Do not mark Stage 1 complete until applicable physical-device tests and all other Stage 1 PCM gates pass.
