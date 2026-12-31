# Native real-time audio engine: architecture decision and prototype plan

**Status:** recommendation for a prototype; no native engine implementation has been merged or claimed.
**Target:** real-time two-deck DJ mixing on current iOS and Android phones, including screen-locked playback and automatic transitions.

## Executive decision

Do not try to make the current JavaScript timer loop into a permanent background service. Retain the React/Vite UI and existing browser audio engine for web, but prototype a **native real-time audio backend** for mobile.

The preferred technical direction is a shared C++ DSP/transport core with platform-specific real-time output adapters:
- Android: Oboe (which uses AAudio on newer Android versions and falls back on older supported versions).
- iOS: Core Audio / AVAudioEngine, with a native render callback or custom audio unit as the output adapter.
- UI and non-real-time work remain in TypeScript: playlist management, track metadata, analysis orchestration, transition choice, user controls and visualization.
- The native core owns sample-clock transport, deck playback, transition envelopes, loop boundaries, effect automation, rate changes and underrun recovery.

This is a prototype recommendation, not a decision to port the entire product before a benchmark. Build the smallest representative two-deck slice and compare it against the current Web Audio implementation on physical devices.

## 1. What the current source actually does

The current engine has two different clocks:

1. **Audio clock:** Web Audio's `AudioContext.currentTime`, used to schedule source starts, AudioParam automation, filter changes, crossfades and rate curves.
2. **JavaScript wall clock:** a `window.setInterval(..., 60)` loop calls `checkAutoTransition()`, snapshots and recorder sampling. Transition completion is also finalized by `window.setTimeout`; pending next-track warmup uses another timeout.

The 12-second lookahead is valuable: it gives JavaScript time to schedule a transition before its musical start. Once scheduled, the audio nodes can execute their parameter automation against the audio clock without the 60 ms interval firing on every audio frame.

However, the source still needs JavaScript to:
- notice the next transition window;
- ensure the next track buffer is ready;
- call `executeTransition()` and construct/schedule the next graph;
- finish a transition in engine state and request/warm the following track;
- plan and schedule subsequent transitions.

The transition-completion callback already checks `ctx.currentTime` and reschedules itself if the context is suspended or has not reached the audio-clock end. This prevents early deck ownership changes, but it does not make the JS callback run while the app is suspended.

**Conclusion:** the current implementation is robust against ordinary timer jitter while the app is active and the AudioContext is running. It is not evidence of continuous automatic mixing for an arbitrary-length background session. If the OS suspends the WebView/JS execution, the graph can only play work already scheduled. After the finite schedule horizon is exhausted, there is no guarantee the next transition will be planned.

## 2. Why an ordinary background plugin is not the answer

Capacitor's Background Runner documentation explicitly says mobile operating systems do not permit persistent always-running background services. On iOS, a background task invocation has a short execution allowance and its timing is not guaranteed. That is unsuitable for a 60 ms transport/planning loop.

Android's Media3 `MediaSessionService` is a sound model for keeping a conventional media player and media session alive in a foreground service. It is not a drop-in replacement for this app's two-deck Web Audio graph. A service that merely owns notification/transport state does not automatically move the DSP graph out of the WebView.

Likewise, AudioWorklet is useful for custom sample processing on a separate Web Audio rendering thread. It does not by itself migrate the app's JavaScript track loader, playlist planner, analysis pipeline and transition scheduler into a native background service. It is a possible short-term Web Audio DSP tool, not the complete background architecture.

## 3. Candidate architectures

| Option | Strengths | Main risk / limitation | Decision |
|---|---|---|---|
| A. Keep Web Audio + add native audio-session/service support | Lowest initial migration; preserves existing DSP and UI | WebView execution and JS transition planner may still be suspended/throttled; native service does not guarantee JS scheduling | Keep as a web path; prototype only as a mobile baseline |
| B. Web Audio + longer pre-scheduled playlist horizon | Could survive short JS stalls if all sources and envelopes are scheduled | Requires future buffers and graph ownership to be ready; finite horizon, memory pressure, dynamic queue/track edits, complex two-deck reuse | Useful resilience improvement, not a guarantee of indefinite background playback |
| C. Native graph with separate Swift/Kotlin DSP implementations | Direct access to platform audio lifecycle and real-time output | Duplicates DSP logic and can drift between platforms | Viable if team accepts two implementations |
| D. Shared C++ DSP/transport core + native output adapters | Shared DSP semantics, deterministic sample clock, real-time callback independent of JS | Largest upfront engineering effort; WASM/Signalsmith and existing Web Audio nodes need migration/parity work | **Preferred prototype** |

## 4. Native output technology

### Android: Oboe

Google recommends Oboe for high-performance, low-latency native audio. Oboe is a C++ wrapper over AAudio on newer Android releases and falls back to OpenSL ES on older supported versions. Google's guidance for latency-sensitive output includes using the data callback, avoiding blocking operations in that callback, and selecting low-latency/performance settings where supported.

The DJ renderer must not do file I/O, decoding, memory allocation, mutex waits, JavaScript bridge calls or unbounded work in the audio callback. Pre-decode and prepare audio on worker threads; transfer bounded commands/buffers to the render thread.

### iOS: Core Audio / AVAudioEngine

Apple's AVAudioEngine provides a real-time audio node graph and scheduled player nodes, and supports custom audio processing. A native iOS implementation must configure the appropriate playback audio session and Background Audio capability, and handle interruptions, route changes and media-services resets.

A Swift/Objective-C++ adapter can expose the shared C++ renderer to the native output callback. The exact AVAudioEngine/AudioUnit integration should be proven with a two-deck prototype before selecting the final wrapper.

## 5. Proposed separation of responsibilities

### TypeScript / React control plane (keep)

- UI, queue and playlist editing.
- Track metadata and analysis orchestration.
- Transition scoring/technique choice.
- Waveforms, meters and explanatory status.
- User commands and non-real-time asset preparation.
- Debug snapshots and telemetry.

### Native real-time engine (new)

- Own the monotonic sample-frame transport clock.
- Two independently addressable decks and source readers.
- Tempo/rate curves, pitch/key-lock playback and beat-aligned starts.
- Crossfader and transition envelopes.
- EQ, crossover, filters and FX send/return graph.
- Loop boundaries, loop handoffs and scheduled source replacement.
- Limiting/headroom policy and output metering.
- Audio-focus/interruption/route recovery.
- A bounded command queue from the UI/control plane.
- A small event queue back to UI (transition started/ended, playhead snapshots, underrun/error).

The UI must send **intent and timestamps**, not ask the JS main thread to execute each audio event at the moment it happens. Example command concepts:
- load decoded PCM or an immutable native asset handle into deck B;
- schedule deck B at sample frame N and source offset S;
- schedule a transition envelope from frame N to M;
- change a parameter at frame N with a specified ramp;
- cancel/replace future commands from frame N;
- pause/resume at the next safe frame boundary.

The native core must reject stale generation IDs so a late async load cannot replace a newer queue decision.

## 6. Signalsmith/key-lock migration risk

The current application uses `signalsmith-stretch` through its JavaScript/WASM integration. Do not assume this package can be called safely from an Oboe/Core Audio real-time callback, or that its WASM build is a suitable native backend.

Prototype choices:
1. Port/integrate the underlying stretch algorithm in the native core if licensing, API and quality permit.
2. Precompute key-locked PCM on a worker before the transition, then pass a ready immutable buffer/asset handle to the native engine. This preserves current preparation semantics but requires enough lead time and bounded memory.
3. Retain the current Web Audio key-lock path only for the web build while native mobile gets a parity-tested native implementation.

Compare transient smearing, stereo stability, pitch accuracy, preparation latency, peak memory and CPU on long tracks. A mobile port is not acceptable if it simply removes background risk but materially degrades sound or causes thermal throttling.

## 7. Prototype plan — do not port everything at once

### Spike 1: platform audio lifecycle only
- Generate native iOS and Android projects using a pinned, mutually compatible Capacitor version.
- Prove audio-session activation, background capability, Android foreground media-service lifecycle, interruptions, route changes and lock-screen controls.
- This spike only proves native app lifecycle; it does not prove the Web Audio mixer survives background suspension.

### Spike 2: native two-deck renderer
Implement a minimal native core with:
- two decoded stereo PCM sources;
- independent playheads and sample-accurate start times;
- constant-power crossfade;
- scheduled gain/rate ramps;
- looped buffer playback;
- output peak and underrun counters.

Keep the browser engine available as the comparison reference.

### Spike 3: representative DSP
Add, in order:
1. EQ and crossover.
2. Transition filter paths.
3. Delay/reverb sends.
4. Chopper and loop handoff.
5. Backspin/reverse and other one-shot effects.
6. Key-lock/time stretch.

Do not add all effects before the two-deck transport is stable.

### Spike 4: control-plane integration
- Define a versioned native command/event schema.
- Use monotonic sample-frame timestamps and generation IDs.
- Make all asset loading and decoding asynchronous off the render callback.
- Add deterministic native offline rendering for regression tests.
- Keep the same golden test fixtures and compare native output with the Web Audio reference.

## 8. Required measurements and acceptance gates

Run on named physical devices, not only simulators or Chromium OfflineAudioContext.

| Metric | Test |
|---|---|
| Continuity | 60-minute screen-locked two-deck session; no unexplained silence, repeated audio or dropped transition |
| Scheduling | At least 20 consecutive automatic transitions with screen locked; no missed or duplicate transition |
| Interruption | Incoming call/assistant/audio focus loss; resume/decline behaviour follows platform policy |
| Routes | Wired headset, Bluetooth connect/disconnect, speaker/headset changes |
| Render health | Count callback underruns, missed deadlines, peak render duration and maximum render duration |
| CPU/thermal | Sustained mix with EQ, filters, delay/reverb, key-lock and loop effects; record CPU and thermal state |
| Memory | Two long decoded tracks, key-lock preparation, cache eviction and repeated deck swaps |
| Audio quality | Sample peak, oversampled true peak, LUFS, stereo correlation, loop seam, pitch/rate accuracy |
| Battery | 60-minute screen-on vs screen-off comparison on same device and track sequence |
| Recovery | App killed/recreated, service teardown, AudioContext/native engine interruption and user-gesture resume |

Use device-specific measured budgets. Do not invent a single CPU or latency threshold before choosing representative minimum-spec devices and measuring the current engine.

## 9. Recommended immediate next implementation

1. Create a native branch separate from the current DSP repair PR.
2. Pin a Capacitor major and generate iOS/Android projects in a reproducible environment; commit platform scaffolding separately.
3. Implement only the platform lifecycle bridge first, without changing the existing browser engine.
4. Add a two-deck native prototype in a separate module/branch, with offline-render tests before UI integration.
5. Compare Web Audio and native paths on the same fixtures and physical devices.
6. Merge into the main app only after quality, lifecycle and performance gates pass.

**Do not add `@capacitor/background-runner` as a supposed always-on DJ engine. Do not add Media3 ExoPlayer as the renderer for the custom DJ mix without proving it can reproduce the two-deck DSP and timing requirements.**

## References

- Capacitor installation and native project setup: https://capacitorjs.com/docs/getting-started
- Capacitor Background Runner limits: https://capacitorjs.com/docs/v8/apis/background-runner
- Android MediaSessionService background playback: https://developer.android.com/media/media3/session/background-playback
- Android high-performance audio / DJ use cases: https://developer.android.com/ndk/guides/audio
- Android Oboe low-latency callback guidance: https://developer.android.com/games/sdk/oboe/low-latency-audio
- Apple AVAudioEngine: https://developer.apple.com/documentation/avfaudio/avaudioengine
- Apple audio background execution modes: https://developer.apple.com/documentation/xcode/configuring-background-execution-modes
- AudioWorklet processing thread: https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet
