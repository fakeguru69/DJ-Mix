# DJ Audio Engine Reference Study and Architecture Decision

Date: 2 January 2027  
Scope: research for the web-first DJ-Mix product  
Status: research and recommendations; no production audio code changed  
Primary order remains: (1) audio engine/tools, (2) detection engine, (3) DJ technique intelligence.

## Executive decision

**Do not restart DJ-Mix from scratch. Do not continue inventing core audio-engine behaviour in isolation.**

DJ-Mix already has a substantial, working-in-progress Web Audio engine: two deck states, per-deck signal graphs, scheduled transitions, EQ/filter/gain stages, echo/reverb sends, loops, pitch/rate handling, key-lock preparation, track caching, and a large transition catalogue. The current code is not an empty shell.

However, its core playback model and ownership boundaries are materially different from the strongest reference architectures. In the current PR #6 branch, `DjAudioEngine` is the central coordinator and creates/controls `AudioBufferSourceNode` playback and a graph of native Web Audio nodes. It is not yet a dedicated AudioWorklet deck mixer/resampler. The capture worklet used in verification is a measurement path; it should not be mistaken for an AudioWorklet-based production playback engine.

The best next move is **reference-led incremental engineering**:
1. Finish and verify the current Stage 1 defects. Do not abandon fixes or lose regression evidence.
2. Conduct a structured architecture bake-off against a small, isolated AudioWorklet playback prototype inspired by the strongest web-tech reference.
3. Keep native Web Audio nodes where they are a good fit (gain automation, filters, routing, convolution/delay); move only the processing that benefits from a sample-driven engine.
4. Adopt proven deck, transport, effect, and lifecycle ownership patterns from mature software.
5. Decide on migration using measured CPU, memory, latency, gap, and sound-quality evidence on target browsers/devices—not architectural fashion.

## 1. Reference projects reviewed

### A. Mixxx — principal reference for DJ semantics and mature engine separation

Sources:
- Developer guide: https://github.com/mixxxdj/mixxx/wiki/Developer-Guide
- Engine guide: https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Engine
- Player pipeline: https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Engine-Player
- Effects framework: https://github.com/mixxxdj/mixxx/wiki/Effects-Framework
- Engine mixer implementation: https://github.com/mixxxdj/mixxx/blob/main/src/engine/enginemixer.cpp
- Engine buffer implementation: https://github.com/mixxxdj/mixxx/blob/main/src/engine/enginebuffer.cpp
- Feature overview: https://mixxx.org/features/

What matters:
- The operating system asks for audio samples on a real-time callback. The callback path must not block on I/O or mutexes; a delay can cause an audible underrun/xrun.
- A central mixer owns the output mix and asks active channels/decks to render their next block.
- A deck has a defined processing pipeline rather than a collection of unrelated UI actions.
- The player layer owns playback position, rate, looping, hotcues, sync and key-lock.
- Rate/pitch scaling is an explicit interchangeable subsystem. Linear varispeed is used for vinyl/scratch behaviour; time-stretch/key-lock is a separate path.
- Effects are represented by a common processing interface and can be assembled into chains assigned to channels or master/headphone buses.
- Deck output, headphone/PFL, master effects, booth output and routing are distinct responsibilities.

Useful DJ-Mix lesson: define explicit ownership for transport, deck processing, mixer/routing, effects and orchestration. Do not let transition-planning code become the owner of every low-level playback lifecycle detail.

Mixxx is GPL-2.0-or-later. Study its design and algorithms, but do not copy source into DJ-Mix without an intentional licensing decision and legal review.

### B. MochaMix — most directly relevant web-tech architecture to study

Repository: https://github.com/monteslu/mochamix  
Key source paths:
- `packages/audio-engine/src/engine.ts`
- `packages/audio-engine/src/engine.worklet.ts`
- `packages/audio-engine/src/deck-playback.ts`
- `packages/audio-engine/src/deck-graph.ts`
- `packages/audio-engine/src/crossfader.ts`
- `packages/audio-engine/src/controls/loop-control.ts`
- `packages/audio-engine/src/effects/`
- `packages/audio-engine/src/sync/`
- `packages/dsp-wasm/`

Its published architecture and source are unusually relevant:
- `Engine` on the renderer side creates the AudioContext, loads the worklet, builds deck graphs, connects the UI control bus and sends decoded track data to the worklet.
- `EngineProcessor` is the AudioWorkletProcessor. It owns one `DeckPlayback` per deck and renders each deck block-by-block.
- The worklet reads controls from a shared control buffer and publishes play-position/meter information back.
- `DeckPlayback` owns the authoritative fractional source-frame position, linear resampling, key-lock scaler, looping and slip-position state.
- Resampling is moved to WASM rather than relying on per-sample JavaScript in the UI thread.
- The code has dedicated tests for playback, sample-rate conversion, looping, slip, cue controls, rate, sync, effects and mixer buses.

Especially interesting patterns:
1. **Audio engine vs UI/control separation.** The UI changes a control model; the audio engine consumes a stable control interface. The React/UI layer does not own the sample loop.
2. **Per-deck render state.** Each deck's source cursor, loop bounds, scaler state and transport state are explicit.
3. **Block processing.** The worklet renders output blocks and keeps hot-path state allocated rather than creating objects/buffers on every process call.
4. **Loop/slip semantics.** The playback layer owns loop wrapping and a ghost/slip position; loop behaviour is not approximated by delayed UI timers.
5. **DSP separation.** WASM resampling/time-stretching is distinct from the graph's gain/EQ/filter/routing.
6. **Testable pure playback logic.** Deck playback and much of the transport logic can be tested without a browser or UI.

Important caveats:
- MochaMix describes itself as pre-1.0 / actively developing. Its architecture is a strong candidate to study, not proof that every feature is production-hardened.
- Its worklet uses SharedArrayBuffer for the control bus. SharedArrayBuffer requires a secure, cross-origin-isolated page (typically COOP: same-origin and COEP: require-corp or credentialless). That deployment requirement and third-party asset compatibility must be considered. DJ-Mix should not make SAB a hard requirement without a supported fallback and deployment test.
- The GitHub repository's checked-in LICENSE file states GPL-3.0-or-later, while some project descriptions have described the project's own code differently. Treat the checked-in license as the operative warning and obtain clarification before copying any code. The controller mappings and bundled DSP components have their own licenses.

### C. Velyos Deck — browser DJ product reference

Repository: https://github.com/VELYOS-AI/velyos-deck

Its README describes a local browser-based dual-deck workstation using Web Audio, three-band EQ, morphing filter, echo/reverb/gate effects, crossfader, pitch/tempo, BPM sync/phase alignment, loops, slip mode, hot cues and an automix planner.

Useful comparison areas:
- UI-to-audio command separation;
- browser-native graph topology;
- transport and loop control;
- effect routing;
- actual feature status and tests.

Caution: its repository is AGPL-3.0-only. Use it for study and black-box behaviour comparison unless licensing review explicitly approves code reuse.

### D. xwax — low-level performance and transport reference

Project: https://xwax.org/  
Overview: https://xwax.org/overview.html

xwax is a C-based Linux DVS focused on accurate vinyl feel, scratching, spinbacks, pitch changes and low-latency audio. Its architecture is useful for understanding the importance of predictable real-time scheduling, small buffers and efficient transport state. It is not a browser implementation and is therefore a reference for DSP/transport concepts rather than a direct code transplant.

### E. Tone.js — browser scheduling reference, not a DJ engine

Sources:
- https://tonejs.github.io/guides/basics/transport/
- https://tonejs.github.io/guides/tutorials/scheduling/

Tone.js distinguishes the AudioContext clock from a musical timeline. Its Transport schedules callbacks ahead of time and passes the exact AudioContext time into callbacks so that Web Audio nodes can schedule events accurately. This is a useful pattern for beat/bar-aligned events, but Tone.js is not a substitute for a deck engine, DJ mixer, key-lock scaler or tested FX chain.

### F. LMMS — audio-engine change coordination reference

Architecture: https://github.com/LMMS/lmms/wiki/LMMS-Architecture

LMMS describes an audio render engine with worker jobs and a mechanism for applying model changes at safe engine boundaries rather than allowing arbitrary UI-thread mutation of live audio state. This is relevant to track replacement, deck deletion and effect/graph reconfiguration: state changes need an explicit hand-off protocol to the render engine.

## 2. What the reference architectures imply for DJ-Mix

| Responsibility | Mature reference pattern | DJ-Mix direction |
|---|---|---|
| Deck transport | Per-deck authoritative playback state/cursor | Extract transport ownership from the central coordinator; preserve one authoritative playhead per deck |
| Audio rendering | Central mixer callback / AudioWorklet blocks | Prototype an AudioWorklet playback path; compare before migrating |
| UI control | Control bus / messages / atomic control state | Introduce typed commands and snapshots; do not let UI timers own audio truth |
| DSP | Separate scaler/effect modules | Keep EQ/filter/gain as graph nodes where efficient; isolate custom DSP |
| Pitch/rate | Separate varispeed and key-lock scalers | Benchmark current key-lock copy strategy against streaming/block scaler |
| Loops | Frame-based loop bounds and render-thread wrap | Move exact loop boundaries into deck playback state; avoid wall-clock timeout dependence |
| FX | Defined insert/send/return chains and ownership | Formalise per-deck insert, send, shared return and tail policy |
| Cancellation | Commands applied against current engine state | Every transition gets a generation/token; abort invalidates scheduled work and restores deck state atomically |
| Resource lifetime | Engine owns sources/scalers/buffers | Explicitly own every source, buffer, node, scheduled event and worker result |
| Verification | Unit + rendered audio + integration tests | Keep source tests, add deterministic PCM and real browser lifecycle/device tests |

## 3. Current DJ-Mix source assessment

Reviewed the PR #6 branch `fix/f1-f2-transition-cancel-effects`, commit `c00114537fa917af0d3494848e3f728d6de0b818`, including `src/audio/djAudioEngine.ts`, `src/audio/transitionEngine.ts`, `docs/ENGINEERING_ROADMAP.md` and `docs/AUDIO_GAIN_STAGE_REFACTOR.md`.

### Existing strengths — preserve these

- This is not a blank project. There is a real dual-deck Web Audio engine, not just a UI mock.
- The deck graph already separates multiple roles: programme gain, crossfader gain, chopper gate, EQ/filter paths, bass path and FX sends.
- Transition planning and technique definitions already exist separately in `transitionEngine.ts`.
- Audio-clock scheduling helpers exist for timing-sensitive work.
- Key-lock work is prepared asynchronously and the transition path waits for the specific render when required.
- Track cache limits are already considered for memory-constrained phones (`MAX_CACHED_SONGS = 3`).
- There are regression tests for audio engine lifecycle, transition scheduling, recording, track queue and crossover response.
- The roadmap explicitly distinguishes source inspection, unit tests, offline rendering, browser PCM and physical listening. Keep that evidence discipline.

### Architectural weaknesses / questions to investigate

1. **Central coordinator is carrying too many responsibilities.** `DjAudioEngine` contains deck state, source lifecycle, graph creation/management, track loading/caching, key-lock orchestration, transition scheduling, effect ownership and callbacks. It is becoming difficult to reason about every cancellation path.
2. **Playback source is node-lifecycle driven.** The engine uses `AudioBufferSourceNode` sources and schedules source stops. This can work well for pre-decoded in-memory tracks, and Web Audio source scheduling is sample-accurate; however each source is one-shot and must be recreated for restart. The F1 defect is an example of the complexity created when a scheduled source stop and higher-level transition cancellation disagree.
3. **UI/control and playback-state ownership need a sharper boundary.** A single transition coordinator should not be responsible for reconstructing the current audible deck after every interruption.
4. **Memory and scaling strategy need measurement.** Full decoded buffers are convenient and often fast, but large tracks, simultaneous key-lock copies and multiple decks can increase memory pressure. The current three-song cache limit is a good explicit constraint, but it is not a measured mobile memory budget.
5. **Timer use needs classification.** Timers are acceptable for UI updates, background preparation and coarse orchestration. Beat-accurate or sample-accurate audible events should be scheduled on the AudioContext clock or executed in the audio render path. Every timer-driven transition must be checked for late/background-tab behaviour.
6. **FX ownership and tail semantics are not yet fully formalised.** One-shot sources, persistent effect nodes, feedback loops and shared tails have different lifetimes. Pause, seek, track deletion, transition abort and disposal need explicit policy for each category.
7. **Capture gaps are not yet explained.** The current PCM investigation shows readiness-gated measurement can improve the armed measurement window, but does not prove physical output continuity. An AudioWorklet capture tap is not the same thing as a worklet-based playback engine.

## 4. Web Audio constraints and what not to assume

- AudioWorklet runs custom processing on a separate Web Audio rendering thread and is the browser's modern mechanism for low-latency custom DSP. It is available in secure contexts in current major browsers.
- AudioWorklet is not magic: its `process()` must remain predictable. Avoid blocking, waiting, promise work, file I/O, large allocations and unpredictable garbage collection in the hot path. Reuse buffers/state.
- AudioBufferSourceNode is appropriate for in-memory decoded audio and accurate scheduled playback. It can only be started once; replays require a new source node while reusing the AudioBuffer. That is normal API usage, not itself a design flaw.
- AudioParam automation is scheduled against AudioContext time and is appropriate for fades/filter sweeps. Cancellation needs careful handling: `cancelScheduledValues()` can create discontinuities; `cancelAndHoldAtTime()` is not uniformly available in all browsers. Provide a tested fallback rather than relying on it unconditionally.
- SharedArrayBuffer requires a secure, cross-origin-isolated document. It usually means configuring COOP/COEP headers and checking all external assets/embedded resources. Do not assume this is available on every hosting setup or that it can be enabled without side effects.
- Browser output latency varies by device and platform. `baseLatency` and `outputLatency` are estimates, not a guarantee of gap-free physical output.
- A successful OfflineAudioContext render proves the graph's deterministic output for that render; it does not prove that real-time scheduling, browser lifecycle, backgrounding, device route changes or physical hardware will behave identically.

## 5. Recommended DJ-Mix architecture — incremental, not a rewrite

### Layer 1 — Deck transport (one per deck)

Own:
- loaded track identity and decoded sample storage;
- source frame / playhead position;
- play, pause, stop, cue, seek;
- playback rate and pitch mode;
- loop bounds, loop enable, slip/ghost position;
- track replacement/eject;
- deck generation number.

Expose commands and immutable snapshots. No React/UI state should be the authoritative playback clock.

### Layer 2 — Playback/DSP backend

Keep two interchangeable backends during the bake-off:

**Backend A: current native Web Audio source graph**
- AudioBufferSourceNode for decoded-buffer playback;
- native GainNode/BiquadFilterNode/DelayNode/ConvolverNode;
- AudioContext-time automation.

**Backend B: AudioWorklet deck renderer prototype**
- AudioWorkletProcessor renders deck samples per block;
- per-deck playback cursor and loop wrap;
- a linear resampler first; add key-lock only after base playback is verified;
- native Web Audio nodes may remain downstream for EQ, gain, crossfader and sends;
- optional WASM SIMD resampler only if profiling demonstrates a benefit.

Do not migrate all features at once. Start with a single deck playing the same decoded PCM fixture through both backends.

### Layer 3 — Mixer and routing

Own:
- deck summing;
- independent programme gain, channel fader/crossfader and master gain;
- EQ/isolator and filter ownership;
- cue/PFL and output routing if required;
- headroom and clipping/limiting policy.

Maintain separate gain responsibilities. Never reuse one AudioParam for trim and crossfader coefficients.

### Layer 4 — Effects graph

Define each effect's category and lifetime:
- insert effect (serial processing);
- send effect (parallel send/return);
- persistent feedback effect (echo/delay);
- convolution/reverb tail;
- one-shot triggered source (riser, roll, scratch sample, impact).

Define what Pause, seek, track deletion, transition abort and engine disposal do to each category. Use explicit ownership and cancellation tokens.

### Layer 5 — Transition orchestration

Transition planner chooses *what* should happen and *when in musical time*. It should submit a plan to the engine, not manipulate low-level nodes in an ad hoc way.

The engine executes a plan with:
- a unique generation/token;
- explicit start/end AudioContext times;
- preconditions (track IDs, deck states, buffers/key-lock ready);
- cancellation/rollback;
- deterministic completion result;
- no stale async preparation allowed to mutate a newer deck generation.

### Layer 6 — UI and control surface

UI issues commands and displays snapshots. MIDI/keyboard/touch controls should all route through the same command model. UI animation cadence must not determine audio timing.

## 6. A fair AudioWorklet bake-off

Do not replace the existing engine based on a README or code review. Build a small isolated prototype and compare the two backends using identical input PCM, output level and test windows.

### Phase A — minimum prototype

- One deck, stereo PCM fixture.
- Start, stop, pause, resume, seek.
- Linear resampling at 44.1 and 48 kHz.
- Stable playhead reporting.
- Loop in/out with click-resistant boundary handling.
- One simple gain ramp.
- AudioWorklet output connected to the same capture tap used for the native backend.

Do not add key-lock, stems, beat detection, automix or all 24 transition techniques to the first prototype.

### Phase B — measurements

| Measure | Required comparison |
|---|---|
| Correctness | sample alignment, playhead, rate and loop boundaries |
| Continuity | callback gaps, underruns if observable, discontinuity and silence windows |
| Latency | AudioContext base/output latency and control-to-audible response |
| CPU | average and worst-case under 1× and 4× CPU emulation |
| Memory | decoded PCM, WASM heap, key-lock buffers, cache eviction |
| Stability | repeated play/pause/seek/load/eject; tab background/foreground; device route changes |
| Quality | null/AB comparison, clicks, loop seam, pitch artefacts, stereo preservation |
| Mobile | real iOS Safari and Android Chrome, not just desktop emulation |

### Phase C — decision gate

Adopt the worklet backend only if it demonstrates a material improvement in one or more critical areas (continuity, CPU, memory, lifecycle determinism) without unacceptable regressions in latency, sound quality, browser compatibility or implementation complexity.

If native AudioBufferSourceNode playback passes the same tests and has lower complexity, keep it. AudioWorklet should be used where it gives a measurable benefit, not because it is fashionable.

## 7. Immediate research and engineering priorities

1. Finish the current F1/F2 browser lifecycle investigation. Do not discard the existing fix/test work.
2. Repair the CI experiment timeout budget so the 20-context readiness experiment can finish inside the job limit.
3. Audit the current engine by responsibility: deck lifecycle, transport, transition scheduler, gain/EQ graph, FX ownership, cache/memory, key-lock.
4. Read MochaMix's deck playback, worklet, control bus, scaler, loop and effect tests in detail; map each pattern to an equivalent DJ-Mix test.
5. Read Mixxx's EngineBuffer, EngineMixer and effects framework for expected DJ semantics and lifecycle contracts.
6. Build the one-deck AudioWorklet prototype and run the A/B bake-off.
7. Decide the production architecture from measurements.
8. Only after the audio engine is accepted should the team proceed to detection robustness, followed by DJ technique intelligence.

## 8. Licensing and reuse rules

Reference code is not automatically safe to copy:
- Mixxx: GPL-2.0-or-later.
- MochaMix: the repository LICENSE file currently states GPL-3.0-or-later; README descriptions and bundled dependencies need reconciliation.
- Velyos Deck: AGPL-3.0-only.
- xwax: GPL (review the exact source version and license).
- Tone.js: review its repository LICENSE and version before any reuse.

For now, use these projects as design references. Prefer independently implementing documented algorithms and interfaces. Before copying or adapting source, record the exact file, copyright notice, license, dependency implications and compatibility with DJ-Mix's distribution model. This is an engineering risk-control note, not legal advice.

## 9. Primary sources

1. Mixxx engine guide — https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Engine
2. Mixxx player pipeline — https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Engine-Player
3. Mixxx effects framework — https://github.com/mixxxdj/mixxx/wiki/Effects-Framework
4. Mixxx engine mixer source — https://github.com/mixxxdj/mixxx/blob/main/src/engine/enginemixer.cpp
5. Mixxx engine buffer source — https://github.com/mixxxdj/mixxx/blob/main/src/engine/enginebuffer.cpp
6. MochaMix repository — https://github.com/monteslu/mochamix
7. MochaMix AudioWorklet engine — https://github.com/monteslu/mochamix/blob/main/packages/audio-engine/src/engine.worklet.ts
8. MochaMix deck playback — https://github.com/monteslu/mochamix/blob/main/packages/audio-engine/src/deck-playback.ts
9. MochaMix deck graph — https://github.com/monteslu/mochamix/blob/main/packages/audio-engine/src/deck-graph.ts
10. Velyos Deck — https://github.com/VELYOS-AI/velyos-deck
11. xwax overview — https://xwax.org/overview.html
12. Tone.js Transport — https://tonejs.github.io/guides/basics/transport/
13. MDN AudioWorklet — https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet
14. MDN AudioWorklet processing guide — https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Using_AudioWorklet
15. W3C Web Audio API — https://www.w3.org/TR/webaudio/
16. MDN AudioBufferSourceNode — https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode
17. MDN SharedArrayBuffer — https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer
18. MDN AudioContext baseLatency — https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/baseLatency
19. MDN AudioContext outputLatency — https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/outputLatency
20. LMMS architecture — https://github.com/LMMS/lmms/wiki/LMMS-Architecture

---
This document is a research and architecture decision record. It does not certify any third-party implementation as correct, does not change production code, and does not mark Stage 1 passed.
