# Mobile audio lifecycle and background playback requirements

**Status:** architecture requirements / implementation gate; no native playback implementation is present in the current repository.

## 1. Repository facts

At branch `fix/audio-engine-stage-1-crossover`:

- The project has a `capacitor.config.ts`, but it is a small hand-written config type/object, not evidence of a generated Capacitor native project.
- There are no checked-in `android/` or `ios/` platform trees.
- `package.json` has no `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/ios`, or `@capacitor/app` dependency.
- The production engine is a browser `AudioContext` / Web Audio graph. Decks, crossover, filters, effects, loop handoffs and transitions are scheduled from JavaScript.
- The engine sets `navigator.audioSession.type = 'playback'` when that browser API exists, requests a **screen** wake lock, schedules the transition graph up to 12 seconds ahead, and reconciles an interrupted AudioContext to paused when it observes a state change.
- These are useful web-runtime measures, not native iOS/Android background-audio configuration.

## 2. What is and is not solved

| Capability | Current evidence | Status |
|---|---|---|
| Audio graph scheduling ahead of main-thread timers | Web Audio nodes scheduled on the AudioContext clock; 12-second auto-transition lead | Implemented; synthetic regression only |
| Screen stays awake | Screen Wake Lock request/release/reacquire lifecycle | Best-effort; not background audio |
| Browser audio interruption detection | AudioContext `statechange` reconciles UI and playhead | Implemented; simulated browser regression |
| iOS silent-switch / lock-screen / background playback | No native AVAudioSession setup or iOS Background Modes project configuration | Not implemented / unverified |
| Android background playback service | No Android project, foreground media service or media session | Not implemented |
| Native audio focus and route changes | No native event bridge or platform handlers | Not implemented |
| Continuous automatic transitions while app is backgrounded | Main-thread ticker still initiates transition planning; Web Audio scheduling is finite-lookahead | Not guaranteed |

Do not describe the current build as having reliable background playback. A screen wake lock is not a substitute for the operating system's audio background entitlement/service.

## 3. iOS requirements

Apple documents that the default audio session can be silenced by the Ring/Silent switch and when the device locks. A media app normally configures `AVAudioSession.Category.playback`; continuing audio while the app moves to the background also requires the `audio` value in `UIBackgroundModes` / the Background Modes capability.

Required implementation work:

1. Generate and check in the iOS Capacitor project and configure its app target.
2. Configure the native shared `AVAudioSession` as `.playback` at the appropriate point in the playback lifecycle; do not activate it at app launch if that would interrupt another app unnecessarily.
3. Add the Audio background mode in the iOS target / Info.plist.
4. Bridge interruption and route-change notifications into the web engine. Distinguish interruption begin/end, route unplug/change and media-services reset; do not blindly auto-resume when the user or OS has not authorized it.
5. Verify lock screen, silent switch, Control Center, Bluetooth disconnect/reconnect, phone call/FaceTime interruption, Siri and app foreground/background transitions on physical devices.

Apple references:
- [AVAudioSession overview](https://developer.apple.com/documentation/AVFAudio/AVAudioSession)
- [AVAudioSession playback category](https://developer.apple.com/documentation/AVFAudio/AVAudioSession/Category-swift.struct/playback)
- [Configuring an app for media playback and Background Modes](https://developer.apple.com/documentation/avfoundation/configuring-your-app-for-media-playback)

## 4. Android requirements

Android's documented media architecture keeps the player and MediaSession inside a `MediaSessionService` for background playback. A media-playback foreground service is declared with `android:foregroundServiceType="mediaPlayback"` and the applicable foreground-service permissions.

Required implementation work:

1. Generate and check in the Android Capacitor project.
2. Decide whether the current Web Audio graph can be kept alive reliably inside the WebView while a native media-playback foreground service owns the app's playback lifecycle. This must be proven on devices; a service that merely exists does not automatically make a WebView AudioContext robust.
3. Implement a native foreground playback service / media session, notification and lifecycle ownership appropriate to the chosen audio backend.
4. Handle audio focus loss/gain, noisy output changes (e.g. headset unplug), Bluetooth route changes, task removal and service teardown.
5. Verify screen lock, app switch, Doze/battery restrictions, notification controls, Bluetooth changes and incoming-call interruptions on physical Android devices.

Android references:
- [Create a basic media player app using Media3 ExoPlayer](https://developer.android.com/media/implement/playback-app)
- [Background playback with MediaSessionService](https://developer.android.com/media/media3/session/background-playback)
- [Media playback foreground-service type](https://developer.android.com/develop/background-work/services/fgs/service-types)

## 5. Architecture decision required before native implementation

The DJ engine is not a simple file player. It performs two-deck real-time mixing, tempo matching, key-lock time stretching, EQ/crossover, filters, loops, delay/reverb, and transitions.

A generic native audio plugin that only plays a URL or file may provide lock-screen/background transport but cannot be assumed to preserve this custom Web Audio graph. Before adopting one, prove it can:
- accept two independently controlled local decoded tracks;
- run sample-timed gain/filter/FX automation and loop handoffs;
- support the existing stretch engine or a compatible native replacement;
- expose deterministic playhead and interruption/route state;
- stay within mobile CPU, memory, latency and thermal budgets.

Two viable paths need a deliberate prototype:

**A. Retain Web Audio in the WebView and add native lifecycle support.** Lower migration cost, but must prove the WebView AudioContext and JS scheduler remain reliable for long background sessions on both platforms. Native background entitlement/service alone does not prove the JS-driven DJ scheduler survives OS suspension.

**B. Move the real-time audio graph to a native audio engine.** Higher cost, but gives explicit ownership of the audio render lifecycle, native interruption/focus handling and lower dependence on WebView scheduling. This is a substantial engine port and needs a parity plan for all techniques and effects.

Do not choose a generic background-audio plugin solely because it advertises background playback. First prototype the existing two-deck graph under screen lock on a representative iPhone and Android device.

## 6. Recommended implementation sequence

1. Add the compatible Capacitor core/CLI/platform dependencies and generate both native projects; preserve the existing browser/Vercel build.
2. Add a small typed native lifecycle bridge for app state, audio interruptions, route changes and audio-session/service state.
3. Implement the iOS audio session + background capability and Android foreground media service/session for the selected architecture.
4. Make transition planning resilient to delayed JS callbacks: maintain a scheduled-ahead queue, re-check the AudioContext clock after every resume, and recover from missed transition windows without double-firing.
5. Add deterministic integration tests for interruption during idle playback, scheduled-but-not-started transition, active crossfade, loop handoff, key-lock preparation and disposal.
6. Profile physical devices for CPU, memory, thermal behaviour, battery, glitches, background duration and recovery. Keep the native work behind a feature flag until both platforms pass.

## 7. Acceptance criteria

- 60-minute screen-locked playback on supported iOS and Android devices without unexplained silence or duplicate transitions.
- Automatic handovers remain musically on-grid after background/foreground cycles and interruptions, or fail safely with an explicit paused state.
- No double playback, stale deck source, leaked wake lock/service, or silent state divergence between UI and audio.
- Interruption and route-change behaviour is deterministic and user-respecting.
- CPU, memory, thermal and battery budgets are recorded on named devices; no acceptance based only on simulator or OfflineAudioContext output.

**Bottom line:** the current code has better browser-level interruption detection and audio-clock scheduling, but the repository is not yet a configured native Capacitor app. Native background playback is a separate platform milestone, and the Web Audio DJ graph itself must be proven to survive background execution before it can be called supported.
