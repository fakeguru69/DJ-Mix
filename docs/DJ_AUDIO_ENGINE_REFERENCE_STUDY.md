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


## 10. Expanded browser-DJ code study (2 January 2027)

The first pass identified MochaMix as the closest web-tech reference. A second source-code pass reviewed four additional browser implementations and one further architecture candidate. These are not all equally mature; the point is to extract testable engineering patterns, not to copy feature lists or assume a README proves audio quality.

### G. DJ Rusty — practical Web Audio deck service, loop and headphone routing

Repository: https://github.com/rbenzing/DJRusty

Source inspected:
- `src/services/audioEngine.ts`
- `src/services/cueEngine.ts`
- `src/test/audioEngine-loop.test.ts`
- `src/test/audioEngine.test.ts`
- `src/services/playerRegistry.ts` (architecture entry point)

Useful principles:
- A deck-facing `AudioEngine` interface exposes explicit operations (load, play, pause, stop, seek, rate, trim, EQ, filter, effects, cue send and loop control). The UI need not know the internal graph.
- A shared AudioContext is used for all decks, avoiding independent clocks for each deck.
- Headphone PFL is a separate bus. The cue service documents the exact tap point and owns the shared headphone graph lazily; deck registration can remain bookkeeping-only until cue is actually used.
- Loop tests mock fresh one-shot source nodes and check that a loop restart creates a new source. This is a useful way to test the AudioBufferSourceNode one-shot contract.
- The source includes dedicated tests for loop start/end, folded playhead position and transport behaviour.

Limitations:
- The source is still based on AudioBufferSourceNode rather than a continuously rendering sample cursor. It is a useful reference for a simpler native-Web-Audio design, not proof that an AudioWorklet is unnecessary for scratch/reverse or difficult transport cases.
- Unit tests with Web Audio mocks do not establish physical-device continuity, output routing reliability or audible quality.

### H. MixCN — minimal custom AudioWorklet scratch engine plus native mixer graph

Repository: https://github.com/melromyeah/MixCN

Source inspected:
- `lib/dj/deck-engine.ts`
- `lib/dj/vinyl-worklet.ts`
- `lib/dj/audio-engine.ts`
- `components/dj/deck.tsx`

Useful principles:
- The worklet is responsible for the signed-rate playback cursor, reverse motion, platter hold, scratch, loop and slip ghost position. The downstream native graph handles trim, three-band EQ, filter, fader and crossfader.
- The worklet reports the playhead; it is the source of truth rather than a UI timer extrapolating playback.
- A native-node graph remains appropriate for conventional mixer controls and FX sends. This is a useful hybrid model: custom sample transport in a worklet, conventional mixing in browser-native nodes.
- The project explicitly shows why a worklet is valuable for scratching: AudioBufferSourceNode's normal forward playback abstraction is not designed to act as a signed-rate turntable cursor.

Limitations:
- The vinyl worklet's source shown in the repository uses linear interpolation. That is a simple baseline, not a high-quality resampler for every playback-rate range.
- Do not infer production robustness from a small codebase or feature list. Its code is best used as a compact teaching reference for the worklet boundary.

### I. DJKado — explicit backend abstraction and pure worklet playback core

Repository: https://github.com/koneb71/djkado

Source inspected:
- `src/audio/backends/DeckBackend.ts`
- `src/audio/backends/WebAudioBackend.ts`
- `src/audio/worklets/deck-player-core.ts`
- `src/audio/worklets/deck-player.worklet.ts`
- `src/audio/engine/Deck.ts`
- `src/audio/fx/FxChain.ts`
- `src/audio/workers/AnalysisQueue.ts`

Useful principles:
- Deck is built around a backend interface. A conventional Web Audio backend can coexist with a more capable worklet backend, and capability flags allow the UI/engine to know what a backend supports.
- The worklet's rendering core is deliberately pure: no DOM or Web Audio dependencies, with state and sample-reading functions that can be tested in Node.
- The player state makes transport concepts explicit: source-frame cursor, playing state, loop, slip shadow position, nominal rate, interpolation mode, stems and per-stem gain smoothing.
- A separate FX chain owns insert slots and rewiring; deck transport is not mixed into effect graph management.
- Analysis is queued to workers rather than run in the render callback.

Limitations:
- Its web backend includes a separate time-stretch module with its own loading and latency behaviour; key-lock needs independent testing and should not be treated as a free feature.
- Backend abstraction is useful only if capabilities and fallback behaviour are genuinely tested; otherwise it can become an extra layer without operational benefit.

### J. RIMVO — especially useful lifecycle, frame-command and DSP test patterns

Repository: https://github.com/ardacankyaa/rimvo

Source inspected:
- `src/dsp/transport-kernel.ts`
- `src/audio/transport-processor.ts`
- `src/dsp/frame-command-queue.ts`
- `src/audio/audio-graph.ts`
- `src/audio/audio-engine.ts`
- `tests/audio/audio-graph-lifecycle.test.ts`
- `tests/audio/transport-kernel.test.ts`
- `tests/audio/transport-longrun.test.ts`

Useful principles:
- The transport is a pure DSP kernel with two deck states and frame-based positions. The AudioWorklet wrapper is intentionally thin: it receives commands, applies them on the render clock, calls the kernel and publishes periodic snapshots.
- Commands can carry an exact `applyFrame`; the frame-command queue is bounded and ordered. This is stronger than using wall-clock timers for audible changes.
- Commands are acknowledged with applied frame information. That makes it possible for the control side to distinguish "command sent" from "command actually applied by the audio renderer".
- Track revisions/generations are part of transport position and command identity. This helps prevent stale asynchronous loads or old commands from mutating a newly loaded track.
- Lifecycle tests check node counts, disconnection, stopped sources, failed graph construction, replacement failure and disposal during a tail fade.
- The audio graph exposes explicit diagnostics (node count, active port count, connected-node count), which makes resource ownership testable instead of implicit.
- The DSP includes a polyphase resampler and a frame-based transport kernel, plus separate worklets for transport, pitch and limiter.

Limitations:
- RIMVO's implementation is large and complex; its architecture should be studied selectively. A large worklet design is not automatically the best first step for DJ-Mix.
- The current README describes a local-first browser product; it is not independent evidence of robust operation on every mobile browser/device.

### K. DJKado / RIMVO / MochaMix compared with DJ-Mix

| Design concern | Strongest pattern observed | DJ-Mix action |
|---|---|---|
| One source of truth for playhead | MochaMix DeckPlayback; DJKado pure player core; RIMVO frame kernel | Define a per-deck authoritative cursor contract before migrating |
| Exact command timing | RIMVO bounded frame queue + applied-frame acknowledgements; MochaMix audio render blocks | Keep AudioContext-time scheduling for native graph; use frame commands if a worklet owns transport |
| Scratch/reverse | MixCN and DJKado signed-rate worklet cursor | Do not build scratch on repeated source-node restarts |
| Simple playback and EQ | DJ Rusty native Web Audio chain | Keep native backend as valid baseline |
| Native FX routing | MochaMix EffectUnit; DJRusty cue/PFL bus; RIMVO explicit graph | Formalise insert/send/return and headphone routing separately |
| Loop/slip | MochaMix and DJKado deck-owned frame loops and ghost cursor | Loop bounds and slip state belong to deck transport, not UI timers |
| Lifecycle evidence | RIMVO graph lifecycle tests; MochaMix focused engine tests; DJRusty source recreation tests | Assert node identity, source start/stop, disconnection and generation in browser tests |
| Extensible backend | DJKado DeckBackend capability interface | Prototype only if native and worklet backends need to coexist during measured comparison |

## 11. What to borrow as design principles (not code)

1. **Deck owns transport.** One object/state machine per deck owns track revision, source cursor, rate, play/pause, cue, loop and slip. Transitions request operations; they do not secretly reconstruct a deck.
2. **Renderer owns audible truth.** If playback is moved to an AudioWorklet, the worklet's frame counter/cursor is authoritative. UI position is a periodically published snapshot, not a clock.
3. **Separate command acceptance from command application.** For a worklet backend, use bounded commands with a track/deck generation and return an acknowledgement containing the applied audio frame. A stale command must be rejected or ignored.
4. **Use one shared AudioContext.** Keep decks on one clock. Build headphone cue/PFL as a separate routing bus rather than a second unsynchronised playback system.
5. **Keep conventional mixer controls native initially.** Gain, EQ, filter, delay and convolution can remain native Web Audio nodes unless profiling shows a reason to move them. Worklet transport is not a mandate to reimplement the whole mixer in custom DSP.
6. **Make lifecycle measurable.** Maintain explicit ownership registries and diagnostics for scheduled sources, one-shots, persistent nodes, worklet ports, buffers and workers. Test creation, cancellation, replacement, failed construction and disposal.
7. **Do not overclaim tests.** Pure-kernel tests prove deterministic state math; mocked graph tests prove code paths; OfflineAudioContext proves rendered graph output; real browser capture proves only the measured browser path; physical-device listening and device-route tests remain separate evidence.

## 12. Additional source links and licensing notes

- DJ Rusty: https://github.com/rbenzing/DJRusty
- DJ Rusty audio engine: https://github.com/rbenzing/DJRusty/blob/main/src/services/audioEngine.ts
- DJ Rusty loop tests: https://github.com/rbenzing/DJRusty/blob/main/src/test/audioEngine-loop.test.ts
- DJ Rusty headphone routing: https://github.com/rbenzing/DJRusty/blob/main/src/services/cueEngine.ts
- MixCN: https://github.com/melromyeah/MixCN
- MixCN deck engine: https://github.com/melromyeah/MixCN/blob/main/lib/dj/deck-engine.ts
- MixCN vinyl worklet: https://github.com/melromyeah/MixCN/blob/main/lib/dj/vinyl-worklet.ts
- DJKado: https://github.com/koneb71/djkado
- DJKado pure deck player core: https://github.com/koneb71/djkado/blob/main/src/audio/worklets/deck-player-core.ts
- DJKado Web Audio backend: https://github.com/koneb71/djkado/blob/main/src/audio/backends/WebAudioBackend.ts
- DJKado FX chain: https://github.com/koneb71/djkado/blob/main/src/audio/fx/FxChain.ts
- RIMVO: https://github.com/ardacankyaa/rimvo
- RIMVO transport kernel: https://github.com/ardacankyaa/rimvo/blob/main/src/dsp/transport-kernel.ts
- RIMVO transport worklet: https://github.com/ardacankyaa/rimvo/blob/main/src/audio/transport-processor.ts
- RIMVO frame command queue: https://github.com/ardacankyaa/rimvo/blob/main/src/dsp/frame-command-queue.ts
- RIMVO graph lifecycle tests: https://github.com/ardacankyaa/rimvo/blob/main/tests/audio/audio-graph-lifecycle.test.ts

License review for these additional projects:
- DJ Rusty README advertises MIT, but the inspected default-branch tree did not expose a root LICENSE file. Treat reuse as unapproved until the maintainers clarify the actual license.
- MixCN has a checked-in Apache-2.0 LICENSE. Bundled assets and dependencies still need separate review.
- DJKado has a checked-in MIT LICENSE. Bundled dependencies and model assets still need separate review.
- RIMVO has a checked-in MIT LICENSE. Bundled dependencies and assets still need separate review.

No third-party source was copied into DJ-Mix during this research.


## 13. Commercial DJ software: behavioural references (not source-code references)

The commercial products do not provide the same open implementation source, but their manuals are valuable for defining expected DJ behaviour and acceptance criteria. They should be used as product-semantics references, not as evidence that DJ-Mix should reproduce their proprietary internals.

### Traktor Pro

Official product/manual references:
- Product features: https://www.native-instruments.com/products/traktor-pro
- Manual: https://www.native-instruments.com/fileadmin/ni_media/downloads/manuals/traktor/Traktor-Pro-4-Manual-English-170724.pdf
- Synchronization guide: https://docs.native-instruments.com/online-guides/traktor-play-user-guide/en/beat-matching-and-sync.html

Important behavioural distinctions:
- Beat Sync maintains both tempo and phase alignment, including after transport actions such as scratching and beat jumps.
- Tempo Sync locks tempo but does not guarantee phase; the phase meter and manual nudging remain meaningful.
- Mixer channels, crossfader, headphone cue, FX assignment and master clock are distinct concepts.
- FX are not merely a single wet knob: effect units can be assigned to channels, and beat-synced and parameter-controlled effects have different control semantics.
- Flux/reverse-style behaviours preserve the underlying musical position while a temporary manipulation is performed.

DJ-Mix implication: model sync mode explicitly (tempo-only vs tempo+phase), make slip/flux behaviour a deck transport property, and keep headphone cue and effect routing separate from the master mix.

### rekordbox

Official manual references:
- Performance-mode manual (beat sync): https://cdn.rekordbox.com/files/20261125175011/rekordbox7.3.0_manual_EN.pdf
- Performance-mode manual (Beat FX): https://cdn.rekordbox.com/files/20261125175011/rekordbox7.3.0_manual_EN.pdf#page=184

Important behavioural distinctions:
- Beat Sync depends on analyzed BPM and beat-position/beat-grid information; the user can choose a master deck and change the master.
- Beat FX can be assigned to a deck and has both single and multi modes.
- Multi mode allows up to three simultaneous effects per FX unit, each with an on/off state, effect selection, level/depth and beat/parameter value.
- Beat-based effects (e.g. echo/delay) and parameter-based effects (e.g. reverb size) are not controlled identically.

DJ-Mix implication: a transition planner must not assume that all effects share one beat-duration parameter. Effects need metadata describing whether their timing is beat-relative, free-time, or parameter-based, and their wet/dry and tail behaviour.

### Serato DJ Pro

Official references:
- Product overview: https://serato.com/dj/pro
- Looping guide: https://support.serato.com/hc/en-us/articles/226513188-Looping

Important behavioural distinctions:
- Manual loops, auto loops and saved loops are distinct operations.
- Saved loops persist with the track and can be recalled later.
- Loop-roll is momentary: holding activates a loop and releasing exits it.
- The product treats hardware mappings and controller interaction as first-class workflows, not merely screen controls.

DJ-Mix implication: separate loop region storage from loop activation; distinguish persistent saved loops from temporary loop rolls; ensure press/release semantics are robust when focus changes or a controller disconnects.

These commercial manuals are particularly useful for the later DJ-technique stage, but the current engineering gate remains audio engine correctness. They do not justify moving on to technique logic before F1/F2 and the real-time transport are verified.


## 14. Direct MochaMix source inspection — 2 January 2027

This section records a closer inspection of the checked-in implementation, not only the README or architecture description. Source inspected on the current `main` branch of `monteslu/mochamix`: `deck-playback.ts`, `engine.worklet.ts`, `deck-graph.ts`, `controls/loop-control.ts`, `loop.test.ts`, `loop-roll.test.ts`, `playback-rate.test.ts`, `playback-audio.test.ts`, and the root `LICENSE`.

### What the code actually does

- `DeckPlayback` is a per-deck sample producer. It owns a fractional source-frame position, track sample-rate ratio, playback rate, key-lock scaler/cursor, loop bounds and slip ghost position.
- The linear path reads/resamples at `baseRate * speed`; this supports varispeed, zero-speed and reverse/scratch behaviour. The key-lock path uses a separate scaler cursor while advancing the authoritative reported position by the exact commanded rate. This is an important design distinction: a buffered time-stretcher's internal source consumption is not necessarily a stable musical playhead.
- The AudioWorklet processor owns one `DeckPlayback` per deck and produces deck audio in render blocks. It publishes play position and VU data back to the control bus periodically rather than making the UI the playback clock.
- The renderer-side deck graph retains native Web Audio gain/filter nodes for channel processing and crossfader routing. The source explicitly says that conventional EQ/volume/crossfader processing stays in the graph because native nodes are cheaper for the current design. This supports a hybrid architecture rather than moving every mixer operation into a worklet.
- `LoopControl` translates user/control-bus actions into frame-based loop operations. The actual wrap is performed by `DeckPlayback`, not by JavaScript timers. Loop-roll press/release and slip state are separate control semantics.
- The loop tests cover wrapping, track-end looping, disabling a loop, invalid bounds and slip ghost-position behaviour. Playback tests cover non-zero output, pause silence/no position advance, speed changes, 44.1/48 kHz source-rate conversion and key-lock position-rate accuracy.

### Important review findings and caveats

1. **The no-allocation-in-render-path rule needs a stricter audit.** The worklet header says no allocation in `process()`, but the key-lock branch in `DeckPlayback.process()` constructs a `pull` closure each call. The stem path also has lazy scratch-buffer allocation and lazy scaler creation. These may be cold-path or small allocations, and this inspection does not prove audible glitches; nevertheless, the implementation should not be used as an unquestioned template. A DJ-Mix prototype should preallocate callback adapters and warm all optional DSP state before activation, then instrument allocations/GC and underruns under stress.

2. **SharedArrayBuffer is a real deployment dependency in this path.** The worklet imports a shared control-bus implementation and receives a `SharedArrayBuffer` for controls and progressive audio. A DJ-Mix implementation should either validate cross-origin isolation, hosting headers and third-party resource compatibility end-to-end, or define a tested MessagePort/transferable-buffer fallback. Do not assume the prototype can be dropped into a normal Vercel/browser deployment without checking headers.

3. **The sample data model is planar Float32 PCM.** The worklet wraps a shared sample buffer as per-channel subarrays, avoiding a second copy at that point. This is efficient but makes ownership/lifetime and memory accounting important. DJ-Mix's current decoded `AudioBuffer` and cache policy are different, so a comparison must include decode memory, transfer/copy cost, track replacement and memory reclamation—not only render CPU.

4. **Loop seam handling is explicit but should be measured.** The deck playback code has a fixed 64-source-frame seam-fade constant and performs loop wrapping in the playback read path. At 48 kHz source rate, 64 frames is about 1.33 ms. That number is not proof of click-free looping: test boundary discontinuity, transient smearing, phase, pitch/rate extremes and both channels on representative music.

5. **Key-lock has its own position and latency semantics.** The scaler's buffered cursor and the authoritative musical position are deliberately decoupled. DJ-Mix must test that displayed playhead, cue, loop, transition handoff and audible output remain aligned under key-lock, seek, pause, cancel and immediate retry. A passing arithmetic unit test is necessary but not sufficient.

### What this changes in the DJ-Mix plan

The reference study strengthens the case for a **small per-deck playback prototype**, but not for a wholesale AudioWorklet migration. The prototype should borrow these ideas:
- pure per-deck frame transport, independent of browser nodes;
- explicit source-frame cursor and sample-rate conversion;
- frame-owned loops and slip ghost position;
- a renderer clock as playback truth, with UI snapshots;
- preallocated worklet render state and bounded control messages;
- native Web Audio graph for EQ/gain/crossfader initially.

It should deliberately improve on the inspected reference by:
- avoiding allocations in the steady-state render callback, including closure creation where practical;
- avoiding an unconditional SharedArrayBuffer dependency until deployment/fallback is proven;
- using explicit track/deck generation IDs to reject stale load/seek/loop commands;
- adding measured seam and transient tests;
- measuring actual memory and CPU under two-deck, effects and mobile stress, not only isolated deck throughput.

### Stage 1 CI status discovered during this continuation

The previously running PR #6 head workflow `53219152674` has now completed with **failure**. Typecheck, unit tests, production build, Chromium crossover render, bounded PCM capture, same-context observer checks, no-copy capture checks, readiness-gated phrase-fade capture and capture artifact upload all passed. The subsequent real-engine lifecycle step and the 44.1 kHz, 48 kHz and 4× mobile-emulation steps concluded as failures. This run therefore does not validate F1/F2 or pass Stage 1. The job log was subsequently inspected. The first failing assertion was the F2 auxiliary-source ownership check: after Pause, there were zero active BufferSourceNodes and zero registered transient sources; only the two persistent deck low-cut ConstantSourceNodes (IDs 1 and 2) remained active. The test had incorrectly snapshotted five previously completed/stale auxiliary sources as persistent baseline. PR #6 test commit `70e12c438e7c6143ca13289e639913f4d5574ce4` now captures the two actual deck `lowCut` nodes explicitly and requires exactly those two to remain. This is a test-fixture correction, not a production-code change or Stage 1 pass. Fresh CI run `53221355660` was pending at the time of this update. Do not infer that the old sample-rate/mobile failures are independent: they reran the same failing lifecycle fixture.

PR #7 remains a docs-only draft based on PR #6. No production code was changed in this source-inspection update, and no third-party code was copied.

## 15. Comparative study: mature DJ systems and browser-native implementations — 2 January 2027

This comparison separates source-code evidence from vendor feature claims. Mixxx and MochaMix are the most useful inspectable codebases for implementation details. Velyos Deck is a second browser-DJ implementation worth studying, but its architecture and dependencies differ from DJ-Mix. Traktor, Serato, rekordbox and djay are useful behavioural and product-quality references; their proprietary internals must not be inferred from marketing pages or manuals.

### 15.1 Mixxx — strongest mature open-source engine reference

Sources:
- Engine architecture: https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Engine
- Player pipeline: https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Engine-Player
- Effects framework: https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Effects
- Sync-lock overview: https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-SyncLock
- EngineBuffer source: https://github.com/mixxxdj/mixxx/blob/main/src/engine/enginebuffer.cpp

The documented callback model is a critical lesson: the operating system asks for audio buffers; the engine generates the next buffer on a real-time-sensitive callback thread. Blocking I/O and mutex waits are explicitly discouraged because they risk audible underruns. The mixer processes each active channel, applies channel volume and routing, then handles main/headphone paths and post-processing. Deck processing is separated into player/buffer, pregain, pre-fader effects and metering. The player subsystem has distinct rate, BPM, quantize, looping and sync controls.

**Transferable design lessons for DJ-Mix**
- Keep audio rendering independent of React/UI state and wall-clock timers.
- Model each deck as an audio channel with a well-defined processing order and output routing.
- Keep player transport/rate/loop/sync responsibilities separate from the master mixer.
- Make pre-fader, post-fader and master effects distinct routing choices.
- Treat callback deadlines as hard constraints: no file/network I/O, unbounded work, or waiting for asynchronous key-lock preparation in the audio render path.
- Expose control objects/snapshots to UI and controller adapters rather than letting each surface mutate graph internals.

**Do not copy blindly:** Mixxx is native C++ with a mature OS audio callback and buffering model. Its code is not a direct Web Audio implementation. Port concepts and test semantics, not native threading assumptions.

### 15.2 Velyos Deck — useful second browser implementation, with scope caveats

Sources:
- Repository and feature summary: https://github.com/VELYOS-AI/velyos-deck
- Development architecture: https://github.com/VELYOS-AI/velyos-deck/blob/main/docs/DEVELOPMENT.md

The repository describes a local browser DJ console with dual-deck Web Audio playback, 3-band EQ, morphing filter, echo/reverb/gate, crossfader, pitch/tempo, BPM sync/phase alignment, 1/4–16 bar loops, slip mode and hot cues. It also describes a Python/FastAPI backend, local SQLite library and optional external analysis/stem tooling. This is not a pure browser-only deployment: the primary supported launch path is a local backend, and its documented platform requirements include macOS, Python, Node and ffmpeg.

**Transferable lessons**
- It provides another concrete comparison for the user-visible behaviour of EQ, FX, looping, cues and sync in a browser-facing DJ console.
- Keep expensive analysis/stem dependencies outside the critical playback path; the project itself describes analyzer and stem packages as optional and isolated.
- Document which features are truly verified and which are experimental; a feature list alone is not acceptance evidence.

**Caveat:** It is a different product architecture and has a local-backend/security model. Do not adopt its Python/SQLite/external-tool stack for DJ-Mix's web-first product without a demonstrated need. The repository declares AGPL-3.0-only; no source code should be copied into DJ-Mix without a deliberate licence compatibility review.

### 15.3 Traktor — behavioural reference for transport semantics and FX

Sources:
- Product capabilities: https://www.native-instruments.com/products/traktor-pro
- Flux Mode manual: https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/basic-usage-tutorials.html

Traktor documents flexible beatgrids for tracks with tempo changes, beat-aligned loops and beatjumps, layered beat effects, and Flux Mode. Flux is especially important: while a loop or cue jump is active, a second virtual timeline continues advancing; releasing the temporary action returns to where the track would have been. This is not equivalent to simply storing the original playhead and jumping back to it.

**Transferable lessons**
- Model normal playhead and slip/flux playhead separately.
- Define hold/release semantics for temporary loop/cue actions.
- Test tempo-varying tracks rather than assuming one constant BPM per song.
- Effects need timing metadata: beat-synchronised delay/echo is different from free-time reverb or parameter-driven effects.
- A transition may combine tempo, beat phase, EQ, gain and FX; validate the actual combined audio, not each control in isolation.

### 15.4 Serato — performance workflow and controller robustness

Sources:
- Serato DJ Pro: https://serato.com/dj/pro
- Looping guide: https://support.serato.com/hc/en-us/articles/226513188-Looping

Serato documents separate manual/auto/saved loops and momentary loop-roll behaviour, plus hardware integration as a core performance workflow. It also distinguishes cue/loop/stem pad workflows from the basic deck transport.

**Transferable lessons**
- Store saved loop definitions independently of active loop state.
- Make loop-roll explicitly momentary and guarantee release/cleanup on focus loss, track eject, cancellation and controller disconnect.
- Treat keyboard/touch/MIDI inputs as adapters to the same command model.
- Avoid coupling audio behaviour to a particular UI event lifecycle.

### 15.5 rekordbox — preparation, analysis and power efficiency

Source:
- rekordbox feature overview: https://rekordbox.com/en/feature/overview/

rekordbox describes Intelligent Cue Creation, vocal-position detection, intelligent playlists and a platform refresh reporting reductions in CPU load and power consumption. These are vendor-reported outcomes, not independently comparable benchmarks, but they underline that track preparation and playback are distinct workloads.

**Transferable lessons for later phases**
- Do track analysis before performance where possible; cache versioned analysis results.
- Treat cue suggestions and vocal positions as annotations with confidence/override, not as unquestionable truth.
- Benchmark battery/CPU on real devices and avoid running heavy analysis concurrently with critical playback.
- This is relevant to detection-engine planning only after the audio-engine gate passes.

### 15.6 djay / Algoriddim — mobile hardware-aware DSP and stems

Sources:
- Neural Mix technology: https://www.algoriddim.com/neural-mix
- Neural Mix device compatibility and quality levels: https://help.algoriddim.com/topic/using-djay/neuralmix-compatibility?os=mac
- Sync modes: https://help.algoriddim.com/topic/using-djay/how-does-sync-work
- Neural Mix controls and mute FX: https://help.algoriddim.com/user-manual/djay-ios/neural-mix/overview

djay documents BPM-only sync separately from BPM+beat alignment, which is a useful product-level distinction. Its Neural Mix materials describe device-dependent quality tiers and real-time separation, with Neural Engine acceleration on supported Apple devices. The compatibility documentation explicitly varies quality by device generation; the product is not claiming identical model cost or quality on every phone.

**Transferable lessons**
- Separate tempo matching from beat-phase alignment in both engine API and UI.
- Design analysis/DSP quality tiers around measured hardware capability rather than a single universal setting.
- Treat stem separation as an optional heavy capability with graceful fallback; do not put it on the playback critical path.
- If stem mute triggers an echo tail, the stem fader/mute and effect-tail lifetime need explicit, testable semantics.

### 15.7 Cross-product architecture matrix

| Concern | Strong reference | DJ-Mix design implication |
|---|---|---|
| Real-time callback discipline | Mixxx | Render path must be bounded, non-blocking and independent of UI |
| Deck/player separation | Mixxx | Transport owns playhead, source rate, cues, loops and slip |
| Hybrid browser DSP | MochaMix, Velyos Deck | Benchmark AudioWorklet against current Web Audio graph; do not migrate wholesale |
| Loop-roll and saved-loop distinction | Serato | Separate stored regions from active/momentary loop state |
| Slip/Flux dual timeline | Traktor, MochaMix | Maintain virtual playhead while temporary action is active |
| FX routing and parameter semantics | Mixxx, Traktor | Model pre/post/master routing, beat/free-time controls and tail policies |
| BPM-only vs beat sync | djay | Separate tempo ratio from phase alignment |
| Variable-tempo beatgrid | Traktor | Avoid constant-BPM assumptions in future sync/detection logic |
| Preparation vs live performance | rekordbox, Velyos | Run heavy analysis off the critical playback path and cache versioned results |
| Hardware-aware compute tiers | djay | Profile mobile devices and degrade optional DSP gracefully |

### 15.8 Recommended research-to-implementation sequence

1. **Finish Stage 1 on the existing engine.** Do not let the reference study become an excuse for a rewrite. Capture the existing engine's real audio behaviour and repair verified defects.
2. **Create a behaviour conformance suite.** Use the semantics above to specify pause/seek/eject, transition abort, loop/loop-roll, slip, key-lock, FX tails, and tempo/phase sync. Tests should inspect audio output and state, not only button flags.
3. **Benchmark one isolated AudioWorklet deck against the current source graph.** Use identical PCM, rate curves, loops, gain ramps and FX load. Compare continuity, CPU, memory, latency and recovery on desktop Chromium, Android Chrome and iOS Safari. Retain the current implementation unless the alternative wins on measured criteria.
4. **Only then refactor boundaries.** Extract deck transport, mixer/routing, effect lifetime/routing and transition orchestration incrementally. Preserve tested behaviour at each step.
5. **After Stage 1 passes, work on detection.** Study rekordbox vocal-position preparation and djay hardware-tiered stems, but evaluate lightweight local algorithms first. Heavy neural separation must remain optional and device-profiled.
6. **After detection is robust, improve technique planning.** Use Traktor/Serato/djay behavioural distinctions to build correct loop-roll, slip, beat-phase, effect-tail and controller semantics.

### 15.9 Licensing and evidence discipline

- Mixxx is GPL-licensed; review the exact project licence and compatibility before reusing source.
- MochaMix's root LICENSE declares GPL-3.0-or-later; README wording has been inconsistent, so treat the root licence as controlling pending maintainer clarification.
- Velyos Deck declares AGPL-3.0-only.
- Vendor feature pages and manuals establish advertised/observable product behaviour, not implementation internals or independently measured performance.
- This study copies no third-party source code. Reuse architectural ideas and public behavioural specifications; any code reuse requires separate licence and provenance review.

## 16. Direct Velyos Deck source audit and comparison with DJ-Mix — 2 January 2027

Inspected current public main source files in VELYOS-AI/velyos-deck: dj/audio.js, dj/deck.js, dj/loops.js, plus the repository's tests directory. This is a code-level inspection, not an endorsement of its production readiness. The repository is small and the tests directory lists automix-planner, MIDI mapping and visualizer tests; it does not list dedicated audio-engine transport/loop/FX waveform tests.

### 16.1 Actual audio graph and effects

Velyos builds a per-deck graph with input gain and channel volume; serial low-shelf, peaking-mid and high-shelf EQ; one morphing low-pass/high-pass filter; parallel dry, echo-send and reverb-send paths; a gate gain driven by an oscillator LFO; crossfader gain and master output; and a cue tap after gate/effects that bypasses crossfader attenuation.

Its echo is a DelayNode with feedback loop (default 0.375 s and feedback gain 0.4); its reverb uses a generated 2.5-second stereo noise impulse response. Echo time is set in seconds by a shared setter, rather than intrinsically following each deck's BPM in the inspected implementation. Gate chop frequency is set from the deck's effective BPM by the UI/control layer.

Useful idea: make routing explicit. The cue path, dry path, FX send/return and crossfader position are separate concepts. DJ-Mix already has dedicated deck gain/crossfader stages and post-filter FX sends; its delay/reverb buses are shared. This gives us a meaningful comparison target for tail persistence and deck isolation.

Do not copy blindly: Velyos's FX sends are tapped before the gate and crossfader, which intentionally permits tails to continue after a deck fader cut. DJ-Mix taps delay/reverb after the deck's channel filter and before its channel gain/crossfader stages; this is similar in intent, but the exact master-bus routing and tail behaviour still need PCM tests. A shared FX bus also means deck A/B send isolation and tail ownership must be checked explicitly.

### 16.2 Transport and sample clock

Velyos uses one AudioBufferSourceNode for a normal track, or four synchronised BufferSourceNodes for its four stem buffers. play() starts from startedAtTrack; position() derives position from AudioContext.currentTime - startedAtCtx multiplied by the current rate. Pause/seek stop and disconnect the current source(s), preserve a computed position, and create new source nodes on resume. Playback-rate changes use AudioParam target ramps.

DJ-Mix also uses BufferSourceNodes and the AudioContext clock, but has a different internal model: one source feeds the deck's low and crossover/bass branches; the bass is split by filters rather than a second independently started copy of the same track. DJ-Mix models rate ramps as piecewise curves in playedSeconds() / rateAt() so its reported position can follow scheduled ramps. This is a useful design choice, but it must be validated against recorded PCM during cancellation, pause, loop and transition handoff.

### 16.3 Loop implementation: an important negative example

Velyos dj/loops.js explicitly says its loop is implemented by polling deck position in the animation-frame tick, and calling deck.seek(start) when the playhead crosses the loop end. The source itself acknowledges that this is not sample-accurate and is roughly animation-frame resolution (around 16 ms). Slip mode advances a shadow playhead using elapsed animation-frame time.

This is not an implementation pattern to copy for DJ-Mix. It risks timing jitter, discontinuity, and loop-boundary lateness under UI load or background throttling. It is useful as a contrast because it makes the quality difference between a UI-polled loop and a source/renderer-owned loop very clear.

DJ-Mix's inspected startDeckPlayback() uses the native AudioBufferSourceNode.loop, loopStart and loopEnd fields. The UI playhead is separately calculated from the AudioContext clock and wraps mathematically. This is a stronger starting point than Velyos's RAF-seek loop: the audio engine, not the UI ticker, owns the actual loop boundary. The DJ-Mix loop still needs measured tests for boundary clicks, correct beat/bar alignment, rate ramps, loop exit, track-end validation and cancellation; native loop flags alone do not prove musical quality.

### 16.4 Feature and implementation comparison

| Behaviour | Velyos inspected implementation | DJ-Mix inspected implementation | Decision |
|---|---|---|---|
| Deck playback | BufferSourceNode; recreates on pause/seek | BufferSourceNode; one source fans into filter split | Keep existing path while Stage 1 validates it |
| Playhead | AudioContext clock × rate | AudioContext clock plus explicit rate-curve integration | Compare against captured PCM during ramps |
| Main loop | RAF polls and seeks at end | Native BufferSource loopStart/loopEnd | Keep native loop; add seam/alignment tests |
| Slip | RAF-updated shadow position | Separate finite loop-roll/slip-roll scheduling and preserved source state | Validate true slip timeline and abort/resume |
| EQ | Serial 3-band BiquadFilter chain | Multi-branch low/body/bass split plus mid/high | Test phase/crossover reconstruction and tonal balance |
| Echo/reverb | Per-deck sends to local parallel returns | Per-deck sends to shared delay/reverb buses | Verify independent sends and tail lifetime |
| Crossfader | Equal-power sin/cos gains | Dedicated equal-power stage, neutralised during automated technique envelopes | Test manual-to-automated handoff and abort |
| Cue | Post-gate cue tap to separate media destination | No equivalent full headphone cue system established by this audit | Separate product capability gap from engine Stage 1 |
| Stem playback | Four BufferSourceNodes in sync | Not part of the current audio Stage 1 path | Later detection/stem phase only |

### 16.5 Practical tests to adopt from this comparison

1. Loop boundary test: feed an impulse and a real percussive phrase through a 1/2, 1, 2 and 4-bar loop. Capture PCM around at least 100 wraps; measure boundary discontinuity, peak jump, RMS dip, transient loss and cumulative timing drift.
2. Rate-change loop test: change playback rate during an active loop and confirm the audio loop and UI playhead remain aligned. Verify that loop duration in seconds changes with rate while musical bar length remains correct.
3. Slip/roll test: activate temporary loop-roll, let the underlying timeline advance, release, and compare the resumed source position with the expected virtual playhead. Repeat with pause, track replacement and transition abort.
4. FX tail routing test: send echo/reverb from deck A, cut A's channel gain and crossfader, play deck B, and prove A's tail remains audible only where intended. Then disable sends and confirm no new echoes enter the feedback loop while existing tails decay safely.
5. EQ reconstruction test: with all bands neutral, compare output to bypass for gain/phase deviation; sweep the crossover and check for holes/peaks around the low/body split. This is especially important for DJ-Mix's split bass branch.
6. Source lifecycle test: repeated play/pause/seek/loop exit/eject must leave no stale BufferSourceNodes, feedback graph leaks, or late onended callbacks that mutate the new deck state.

### 16.6 Research conclusion

Velyos is useful as a browser UI and feature comparator, but its current loop implementation is materially weaker than DJ-Mix's native source-loop approach. This directly answers the concern that DJ-Mix must be rebuilt from scratch: there are already areas where DJ-Mix has a more appropriate browser-audio implementation. The right path is targeted verification and repair, not replacing existing code with another project's code.

No third-party source has been copied. Velyos's repository identifies its core as AGPL-3.0; this audit uses only observed architecture and behaviour.


## 17. Browser AudioWorklet constraints: mobile performance implications

Primary references:
- MDN AudioWorkletProcessor process(): https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor/process
- MDN AudioWorkletProcessor: https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor
- Web Audio API 1.1: https://webaudio.github.io/web-audio-api/
- AudioWorklet thread discussion: https://github.com/WebAudio/web-audio-api/issues/2500

AudioWorklet is widely available in modern browsers and moves custom sample processing off the UI thread. That is useful for DJ playback because UI rendering, React updates and scrolling should not directly block a custom renderer. However, AudioWorklet is not a free performance upgrade and does not create one independent real-time CPU thread per deck or per worklet node.

The Web Audio model has one rendering thread per AudioContext. AudioWorkletProcessors associated with that context execute in the same worklet global scope/rendering thread. Two deck processors and several custom FX processors therefore share a deadline budget; creating more AudioWorkletNodes does not parallelise their DSP across additional real-time cores. The render callback is synchronous, pull-driven and must finish quickly. Current common render quanta are 128 frames, but implementations must inspect actual output array lengths rather than hardcode 128 forever.

### Implications for DJ-Mix

1. **Do not move every node into AudioWorklet.** Keep native BiquadFilter, Gain, Delay, Convolver and DynamicsCompressor nodes where they meet requirements. A worklet is justified for custom sample transport, time-stretching, scratch interpolation, or DSP that cannot be expressed adequately with native nodes.
2. **Benchmark total graph load, not a single deck.** Compare two decks + EQ + crossfader + echo/reverb + limiter + metering + UI load. Worklet DSP may compete with all other processors on the same context render thread.
3. **No allocations or blocking in process().** Preallocate typed arrays, ring buffers, interpolation state and scratch space. Avoid closures, object/array creation, dynamic buffer growth, logging, promises, decoding, fetch and locks in steady-state render callbacks.
4. **Keep heavy work outside the render thread.** Decode, waveform generation, BPM/beat analysis, stem separation and key-lock preparation belong on asynchronous workers or ahead-of-time preparation, with bounded handoff to playback.
5. **Use frame-based commands.** The worklet's currentFrame/currentTime/sampleRate provide an audio-render timeline. Schedule seek, loop, rate and transition commands against frame positions or AudioContext time, not Date.now(), setInterval or requestAnimationFrame.
6. **Avoid unnecessary AudioContexts as a parallelism hack.** Separate contexts complicate synchronization, routing, output latency and sample-clock alignment. Do not create one context per deck merely to get more worklet threads.
7. **Validate deployment prerequisites.** AudioWorklet requires a secure context. SharedArrayBuffer additionally requires cross-origin isolation and compatible response headers. Any worklet/SAB design needs a tested fallback if hosting or embedded third-party resources prevent isolation.
8. **Measure on actual phones.** Desktop 4× CPU throttling is a useful stress proxy, not a substitute for iPhone Safari and Android Chrome tests with screen lock, backgrounding, thermal throttling and memory pressure.

### Decision

The research does not justify an AudioWorklet rewrite now. It justifies a controlled prototype after the current engine passes Stage 1. The prototype should initially own only per-deck sample transport and possibly custom time-stretch/scratch processing, while native Web Audio nodes continue to handle the mixer and conventional effects. The benchmark must demonstrate better continuity or lower CPU/memory under two-deck mobile load before any migration is approved.


## 18. Direct Mixxx 2.5 source audit: frame-owned loops, slip and FX chain design

Inspected Mixxx 2.5 source files: src/engine/controls/loopingcontrol.cpp, src/engine/controls/ratecontrol.cpp, src/engine/enginebuffer.cpp, src/engine/channels/enginedeck.cpp, src/engine/effects/engineeffectchain.cpp and src/engine/effects/engineeffectsdelay.cpp. This section records code-level observations; the native C++ threading and buffer APIs are not directly portable to browser JavaScript.

### 18.1 Loop and loop-roll are transport features, not UI timers

Mixxx's LoopingControl is called from the deck engine path and tracks loop start/end as frame positions. It handles quantized beat positions, loop bounds, reverse direction, track-end constraints and loop state changes. The loop-roll controls are separate from ordinary loop activation:
- on loop-roll activation, it stores the prior loop information, enables slip, activates a temporary beat loop and pushes the active loop-roll size onto a stack;
- on release, it removes that size from the active stack, disables the temporary loop and slip when the final roll is released, then restores the previous saved loop or the previous active roll;
- overlapping/multiple loop-roll activations are accounted for rather than treated as one boolean.

Mixxx's EngineBuffer::processSlip() advances the virtual slip position in audio-buffer frame increments. It does not rely on animation-frame time. When slip is disabled, it seeks the real playhead back to the accumulated slip position. If a regular loop or repeat was already active before slip began, it simulates that loop/repeat on the virtual timeline as well.

**DJ-Mix implication:** the current loop-roll implementation should be audited against a richer state machine: previous persistent loop, one or more active temporary rolls, slip enabled by user versus implicitly by roll, and release/cancel ordering. A single activePad label or one saved offset is not enough to describe every overlapping/abort case. This is later technique work, but the transport invariants should be included in Stage 1 regression tests wherever the existing source lifecycle is touched.

### 18.2 Rate control distinguishes pitch, tempo, scratch and reverse

Mixxx RateControl computes playback speed from rate slider, jog/wheel and scratch inputs. It explicitly distinguishes paused scrubbing from playback, can report scratching and reverse separately, and combines these controls with vinyl-control input. EngineBuffer selects different pitch/time scaling behaviour depending on scratch state, extreme speed and keylock. It deliberately disables keylock for some extremes because time-stretching can become poor or reallocate large buffers.

**DJ-Mix implication:** a single playbackRate scalar is enough for straightforward varispeed and scheduled tempo ramps, but it is not a complete model for controller scratching, keylock, reverse, paused jog and independent pitch/tempo. Keep these as separate capabilities and test their interaction before implementing hardware controller support.

### 18.3 Effects have explicit chains, enable state and mix mode

Mixxx's EngineEffectChain stores a list of effects and chain-level state, including enable and dry/wet mix mode/value. The effect framework supports chains assigned to channels and outputs, not just one hard-coded effect bus. The inspected chain reserves capacity to reduce allocations in processing. The native delay implementation maintains a preallocated delay buffer and processes it in audio blocks.

**DJ-Mix implication:** model each effect with an explicit routing point, enable state, parameter schema, mix mode and tail policy. The current shared Web Audio delay/reverb buses are a reasonable lightweight implementation, but they should not become an opaque collection of ad hoc global setters. Per-deck send ownership, tail persistence, and the distinction between disabling new sends and killing an existing tail need explicit tests.

### 18.4 Processing order and metering

EngineDeck's inspected process method runs deck playback, pregain, pre-fader effects and VU metering in a deliberate order. The mixer subsequently handles channel/master routing and other output paths. This reinforces that “EQ before/after fader” and “FX before/after fader” are meaningful routing choices, not merely UI labels.

### 18.5 Concrete conformance tests inspired by Mixxx

- Loop-roll stack: activate 1/4-beat and 1/2-beat roll controls in overlapping order; release in both orders; confirm previous roll/loop state and virtual playhead are restored correctly.
- Slip + existing loop: enable a persistent loop, enable slip, perform a temporary roll, release, then exit slip; compare the resumed playhead with the frame-integrated expected position.
- Reverse and rate changes: verify loop boundaries and slip timeline while rate is negative or changing; test both directions and exact boundary equality.
- Effect chain: enable/disable a chain while wet tail exists; change wet/dry mix; remove or replace effect; verify no stale routing and no discontinuity.
- No-allocation render discipline: preallocate worklet-side buffers and instrument allocation-sensitive stress paths; do not infer safety from a native C++ implementation that uses different allocators and threads.

### 18.6 What we should and should not port

Port the semantics: sample/frame-owned loop state, separate slip timeline, stackable temporary rolls, explicit rate-control dimensions, effect chain routing and mix modes. Do not port the native C++ class hierarchy, Qt control objects, OS callback assumptions or third-party plugin loading. Implement browser-appropriate commands, AudioContext scheduling and tested state snapshots.


## 19. DJ-Mix conformance-test coverage gap identified from repository inventory

A recursive inventory of the repair branch at 70e12c438e7c6143ca13289e639913f4d5574ce4 found five files matching the repository's test/spec naming convention:
- scripts/verification/dj-pcm-capture-worklet.test.mjs
- src/audio/djAudioEngineLifecycle.test.ts
- src/audio/mixRecorder.test.ts
- src/audio/mixRecorderSchedule.test.mjs
- src/audio/trackQueue.test.ts

The browser verification entry is substantial and already checks important behaviours: rendered equal-power crossfader coefficients, seek/restart position, transition envelope writes, source ownership for several transition families, loop-bridge source loop flags, echo delay configuration and reverb-send automation. However, the inspected assertions do not establish a dedicated PCM loop-boundary quality test, a full EQ crossover reconstruction test, or a per-deck FX-tail isolation/decay test.

This is not a criticism of tests that may exist under other naming conventions, nor does it mean those features are absent. It identifies a specific evidence gap in the inspected automated suite: a test that checks that a source has loop=true and valid loopStart/loopEnd is not the same as capturing repeated loop boundaries and proving audible continuity.

### Proposed order for additional tests after the current Stage 1 gate

1. Add an isolated native-loop PCM test with repeated wraps and impulse/percussive fixtures. Test rate changes and loop exit; measure discontinuity and cumulative frame alignment.
2. Add a neutral-EQ reconstruction and bass/body crossover sweep test. Compare bypass and neutral output, phase/gain through crossover, and stereo preservation.
3. Add an FX send/return test with deck A and deck B independently active. Prove that cutting the channel does not accidentally truncate intended tails, that disabling the send stops new excitation, and that tails decay without cross-deck leakage.
4. Extend the lifecycle fixture with pause/eject/reload during an active delay tail, active loop, active loop-roll, and immediate transition abort/retry.
5. Add a combined-technique PCM acceptance test only after individual controls pass. Test EQ swap + crossfade + echo tail and other common combinations; a set of individually passing setters does not prove their combined output is musically correct.

Keep these additions behind the existing engineering priority: finish Stage 1 source lifecycle and production PCM validation first. Do not start a broad detection or technique implementation while those gates remain unresolved.


## 20. Update: Web Audio API render quantum is not a permanent 128-frame contract

The September 2026 Web Audio API 1.1 Working Draft describes a configurable render quantum size via renderSizeHint. Its default remains 128 sample-frames, but the specification allows other supported sizes and requires the render quantum size to remain constant for the lifetime of a given BaseAudioContext. The specification also distinguishes the graph's render quantum from the varying system-level audio callback buffer size. These are not interchangeable.

References:
- Web Audio API 1.1 Working Draft, processing model and render quantum: https://www.w3.org/TR/2026/WD-webaudio-1.1-20260922/
- Current Web Audio API specification: https://webaudio.github.io/web-audio-api/
- MDN AudioWorkletProcessor: https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor

Implementation consequence: any custom AudioWorklet processor must iterate the actual output channel array lengths passed to process(), not assume 128. Tests should explicitly verify the processor handles the current context's render quantum size and does not couple command timing or buffer offsets to a hard-coded 128. The app should also distinguish AudioContext.currentTime/sample-frame scheduling from UI refresh cadence and from the platform callback buffer.

This strengthens the earlier recommendation: a worklet prototype needs explicit render-quantum, sample-rate and callback-load instrumentation. Its deadline is the available audio time, and an underrun occurs when graph rendering takes longer than the corresponding output duration. Do not use a successful OfflineAudioContext render as proof of real-time deadline safety.


## 21. Direct MochaMix source audit: useful renderer patterns and issues to benchmark

Inspected current public main source in monteslu/mochamix:
- packages/audio-engine/src/deck-playback.ts
- packages/audio-engine/src/engine.worklet.ts
- packages/audio-engine/src/deck-graph.ts
- packages/audio-engine/src/controls/loop-control.ts

This is a static source audit, not a runtime benchmark or a claim that the project is production-ready.

### 21.1 Strong patterns worth adapting conceptually

- The AudioWorklet derives numFrames from outputs[d * 2][0].length, rather than assuming a 128-frame quantum. This is compatible with the evolving Web Audio render-quantum model.
- Playback position is stored in source frames, including fractional positions. The resampler returns the new position; the worklet publishes a position together with an AudioContext frame stamp so the UI can detect stale/torn snapshots.
- Linear varispeed and keylock use separate paths. The keylock scaler owns its own source cursor while the authoritative musical position advances by the exact commanded tempo ratio, avoiding the use of buffered scaler consumption as the deck's beat position.
- Loop wrap and seam fade are delegated to a WASM resampler, rather than implemented as UI-timed seeks. The loop state uses source-frame bounds.
- The deck graph explicitly separates EQ, quick FX, volume, crossfader, dry output and pre-crossfader PFL cue routing.
- The control layer translates beatloop/loop-roll commands into engine state; the worklet owns the actual sample processing.

### 21.2 Static-review risks: do not treat comments as proof

The worklet comments say no allocation in process(), but the inspected keylock path creates a pull arrow-function closure inside each process() call for each deck using the scaler. The stem path can lazily allocate stereo scratch Float32Arrays from processStems() when their capacity is insufficient. The general playback path also creates closures around resampler/scaler pulls. These are candidates for profiling and allocation removal, not proof of audible glitches. A strict real-time implementation should pre-bind or use reusable processor-owned state and preallocate every scratch buffer before playback.

The engine worklet also performs a substantial amount of per-block control reading, VU work, sync calculations and optional vinyl-control processing. That may be acceptable, but total two-deck CPU must be measured with all intended features enabled, not inferred from the simplicity of its basic linear path.

### 21.3 Specific rate-unit audit to run before copying slip semantics

DeckPlayback stores position and loop bounds in source-track frames. Its normal linear advance uses baseRate * speed, where baseRate = trackSampleRate / engineSampleRate. Its keylock authoritative advance likewise multiplies by baseRate.

However, the inspected setSlip() ghost-position update advances by abs(speed) * numFrames without visibly multiplying by baseRate. Since the ghost is described as a source-frame position, this deserves a focused 44.1 kHz-track / 48 kHz-engine and inverse-rate test before adopting the implementation. This is a static dimensional-consistency warning; it must be confirmed with a runtime test and should not be presented as an established audible defect.

### 21.4 Loop-roll semantics and state robustness

The loop-control code enables slip on roll press, records whether slip was already enabled, creates a beat loop, then disables the temporary loop on release and restores slip only if it enabled it. The worklet advances the slip ghost by absolute speed and snaps the real position to it when slip is turned off.

This is a useful minimal model, but compared with Mixxx's stack-aware loop-roll handling it appears to model one active roll state (rollReturnFrame, rollSlipWas) rather than a stack of overlapping roll sizes. Before using it as the reference, test repeated press/release, two overlapping roll commands, deck eject during roll, and a persistent loop active before roll.

### 21.5 Comparison decision for DJ-Mix

MochaMix remains the closest architecture reference: a worklet owns per-deck sample transport and a native Web Audio graph owns conventional EQ/fader/crossfader routing. The strongest transferable ideas are source-frame transport, frame-stamped position snapshots, a separate scaler cursor, WASM resampling for custom loops/time-stretch and explicit PFL routing. The implementation details above also show why copying a public project wholesale would be unsafe: even a sophisticated codebase needs static review, sample-rate dimensional tests, allocation audits and measured PCM acceptance.

No source code was copied. MochaMix's repository root license must be reviewed before any code reuse; this study transfers only design observations.


### 21.6 MochaMix test-suite cross-check

Inspected its loop.test.ts, controls/loop-roll.test.ts, playback-audio.test.ts, playback-rate.test.ts and keylock-dsp.test.ts. This is stronger feature-specific unit coverage than a UI-only feature checklist:
- Loop tests cover source-position wrap, end-of-track loop retention, disabling loops, degenerate bounds, slip while looping, stopped slip and reverse-roll return.
- Loop-roll tests cover restoring a pre-existing slip setting and variable-tempo beat-map sizing.
- Playback tests verify non-zero output, pause silence, and position advance.
- Rate tests check exact commanded position advance across sample rates and keylock states.
- Keylock DSP tests exercise the real RubberBand WASM path and estimate output pitch.

But the inspected tests still do not prove repeated seam waveform continuity under real-time load. The loop test uses a ramp fixture and checks the resulting position; it does not assert a click metric or capture hundreds of loop boundaries. The slip tests use 48 kHz source/engine fixtures, so they do not resolve the dimensional concern in section 21.3 for 44.1/48 kHz mismatches. The rate test does cover cross-sample-rate position advancement, but it is not a slip-specific test.

**Reference lesson:** DJ-Mix should adopt the separation of unit-level state tests, DSP-level PCM tests and real-browser real-time tests. Passing one layer must not be used as evidence for the others.


### 21.7 Quantifying the slip-unit concern

For a 44,100 Hz source played by a 48,000 Hz engine, baseRate is 44,100 / 48,000 = 0.91875. At normal tempo, a 128-engine-frame block should advance a source-frame timeline by 117.6 frames. The inspected slip ghost expression advances by 128 frames if it uses only abs(speed) * numFrames. That is 10.4 source frames too far per block, or 8.84% relative to the correct source-frame advance. Over one second of engine time, the difference would be approximately 3,900 source frames (about 88.4 ms).

This calculation is conditional on the code's stated unit model and the normal-speed path. It is a strong reason to add a targeted regression test; it is not a substitute for running the test against the exact shipped build. The reciprocal 48,000 Hz source / 44,100 Hz engine case should be tested too.



## 22. DJ-Mix implementation audit: ordinary loops and EQ coverage

This section records a static audit of the DJ-Mix repair branch as of 2 January 2027. It is a source-coverage finding, not a runtime PCM verdict.

### 22.1 Ordinary deck loops are not the same as Loop Roll

The public `toggleLoop()` path aligns a loop start to a locally fitted beat or the track beat grid, then restarts the active deck with looping enabled. `startDeckPlayback()` configures the native `AudioBufferSourceNode.loop`, `loopStart` and `loopEnd` properties. There is no explicit crossfade, seam search or waveform-continuity test in that ordinary loop path.

The existing rendered-PCM loop-roll check in `run-crossover-browser.mjs` renders one-shot cycle sources with equal-power handoff envelopes. It tests the Loop Roll handoff, not repeated native deck-loop wraps. The lifecycle browser test checks that a one-bar loop is enabled, begins on the aligned beat grid and can be released; these are transport-state assertions, not click/no-click measurements.

**Required next test:** render the actual ordinary loop path (or a test graph with the exact production source/loop semantics) on multiple representative fixtures: tonal bass, sustained pad, transient/percussive material and mixed music. Capture at least dozens of wraps; measure boundary sample discontinuity, short-window RMS/energy dips, peak/clipping and stereo-channel continuity. Include loop starts/ends that are and are not near zero crossings. If quality is inadequate, compare candidate solutions—beat-grid-constrained seam search, short equal-power overlap/crossfade with source-frame correction, or a resampler/worklet loop implementation—without moving transport timing onto UI timers.

### 22.2 Current EQ graph is not a complete manual 3-band mixer

The deck graph contains a 200 Hz low-shelf filter node, a mid peaking filter around 1 kHz, and a high-shelf filter around 4.6 kHz. However, static inspection of the current engine source found the low-shelf gain being cancelled/reset but no active gain scheduling path. Transition techniques instead use a separate sub-150 Hz low-pass/bass gain branch, plus mid peaking and selected high-shelf automation. That bass branch is not equivalent to the low shelf: it changes a low-frequency split path, not a conventional broad low-band EQ control.

The inspected UI components expose the live tension filter, crossfader, loop controls and selected effects, but not user-operable per-deck low/mid/high EQ knobs. Therefore distinguish:
- internal bass/mid/high-related transition automation;
- a full manual 3-band channel EQ with user controls;
- actual measured band response and summed response.

These are separate product and test claims. Do not advertise a full DJ-console-style 3-band EQ based only on internal filter nodes.

**Required next test:** render the production-equivalent deck graph with each band individually at neutral, positive gain and negative gain; sweep logarithmically across the audible spectrum; measure left/right magnitude, phase, boost/cut range, crossover interaction and neutral reconstruction. Also render two-deck EQ swaps and measure the summed output for loudness dips, peaks, clipping and transient discontinuity. Keep any UI implementation as a separately scoped feature after the audio controls and automation have proven correct.

### 22.3 Acceptance-layer distinction

A green CI run establishes that the configured assertions passed; it does not establish untested DSP paths. For ordinary loops and EQ, keep separate evidence for:
1. control/state correctness;
2. rendered PCM response and seam quality;
3. real-time browser behaviour under transition load;
4. physical-device playback and thermal/background behaviour.

No production code was copied from external projects in this study. No production EQ or loop code was changed by this audit.



## 23. Refined DJ-Mix EQ graph and control-surface audit

A follow-up inspection of the current Stage 1 repair branch refines the earlier EQ note. The low-shelf node is not disconnected: it sits in the serial upper/body path. The actual deck routing is:

- The buffer source feeds both a 200 Hz low-shelf node and a separate low-pass crossover branch.
- The low-shelf output feeds two cascaded high-pass/body stages, then the 1 kHz peaking mid filter, the 4.6 kHz high shelf, the vocal gain, and the deck filter.
- The parallel crossover branch uses a low-pass around `BASS_HZ`, a dedicated `bass` gain, and recombines at the deck filter.
- The low-shelf gain is initialized to 0 dB and is cancelled during reset, but no active `low.gain` scheduling was found in the current engine source. Mid/high gains do have technique automation. The `bass` gain is automated extensively, but it controls the parallel bass branch, not the low-shelf node.

This matters: the low-shelf is present in the signal path, but it is not presently an independently controlled/automated low EQ band. The bass crossover automation should not be described as the same thing as a DJ mixer low-EQ knob. Nor should the deck's high-pass/low-pass tension filter be mistaken for three-band EQ.

The UI audit of `PerformancePanel.tsx` finds controls for the live tension filter, crossfader, echo division/feedback, beat-loop lengths, loop-roll rate and performance pads. It does not expose manual per-deck low/mid/high EQ controls. The player/deck display components likewise do not surface those EQ knobs. Thus the present product has automated bass/mid/high-related transition DSP, but not a complete user-operable 3-band channel EQ.

### Correct acceptance matrix

1. **Graph topology:** prove the source is split/recombined with the intended polarity, phase and crossover response; measure the neutral sum across frequency.
2. **Low band:** add a dedicated control only after defining its intended filter topology and gain range; test positive, neutral and near-kill settings.
3. **Mid/high bands:** measure the existing peaking/shelf curves and verify automation range and recovery to neutral after abort, pause, seek and deck reuse.
4. **Two-deck swap:** render both decks and measure summed magnitude, loudness dip/peak, clipping, phase interaction and transient discontinuity around the swap.
5. **Control surface:** verify UI state maps to the intended deck and cannot change the wrong deck during a transition; confirm accessibility and touch response.

No production code changed in this audit. Do not add a low-EQ control by simply wiring a slider to `low.gain` without first validating the current split/filter topology and defining the product's intended low-band behaviour.



## 24. FX send/return audit: Echo is controllable; Reverb is technique-only

The current production engine creates one shared tempo-synced delay bus and one shared convolution reverb bus. Each deck has separate delay and reverb send gains, which is a sound architectural starting point for per-deck routing. The master FX returns feed the shared master chain.

### Echo / delay
- Shared delay uses a 4-second maximum delay, band-pass filtering, and a feedback loop initialized at 0.56.
- Echo time division is user-selectable and glides the delay time with `setTargetAtTime`; Echo Out feedback can be set through the Performance Panel and is constrained below unity for stability.
- Echo Freeze / Echo Out and selected transitions automate each deck's delay send.
- The send is reset to zero on deck reset; cancellation paths explicitly reset outgoing sends in the engine.

### Reverb
- Shared convolver is initialized with a generated 2.4-second stereo impulse and fixed decay exponent 2.6; the impulse uses fixed-seed noise for reproducibility.
- Reverb return wet gain is fixed at 0.75; each deck's reverb send starts at zero.
- Current source search found reverb-send automation in the technique path, but no user-facing manual reverb amount, decay, room, pre-delay or wet/dry control in the Performance Panel. Reverb is therefore a technique automation resource, not a fully user-operable DJ-console reverb effect at present.

### Acceptance gaps
1. Render isolated delay and reverb impulses through each deck's send/return and capture the return independently.
2. Measure echo tap timing, feedback decay, spectral filtering, stereo behaviour and clipping at every supported time division and feedback extreme.
3. Measure reverb pre-delay (currently no explicit control), decay curve, stereo decorrelation and tail energy. Verify the fixed-seed impulse is deterministic and bounded.
4. Test A/B isolation: stopping/ejecting/resetting one deck must not accidentally cut or contaminate the other deck's intended tail. Define whether cancellation should preserve or truncate shared tails; test that policy explicitly.
5. Test simultaneous delay + reverb + two-deck transition at normal and stress gain, including master headroom and peak guard behaviour.
6. Only then add manual reverb controls if product scope requires them; keep all control changes scheduled on the audio clock.

No production code changed in this audit. A successful echo automation assertion alone does not establish a complete, user-operable echo/reverb section or a clean combined FX mix.


## 25. Ordinary native deck-loop seam diagnostic — first measured baseline

The Stage 1 repair branch now contains a diagnostic in `scripts/verification/run-crossover-browser.mjs` that renders the native `AudioBufferSourceNode.loopStart/loopEnd` primitive in a stereo `OfflineAudioContext`. It measures three repeated wraps at 1× and 1.25×, a 1×→1.25× playback-rate change during a loop, and loop release/source replacement. It reports the maximum boundary sample jump, p99 local sample-step baseline, short-window boundary RMS and peak.

CI run [53241679281](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53241679281) passed the diagnostic's finite-measurement assertions. On the synthetic 124 BPM mixed-tone fixture:

| Scenario | Max boundary jump L/R | p99 local step L/R |
|---|---:|---:|
| Repeated wraps at 1× | 0.0919 / 0.0539 | 0.0387 / 0.0387 |
| Repeated wraps at 1.25× | 0.0825 / 0.0482 | 0.0481 / 0.0482 |
| 1×→1.25× rate change | 0.0175 / 0.0333 | 0.0478 / 0.0478 |
| Loop release / source replacement | 0.0133 / 0.0186 | 0.0388 / 0.0388 |

At 1×, the largest seam jump is approximately 2.37× the left-channel p99 local step and 1.39× the right-channel p99. At 1.25×, the left is approximately 1.71× and the right approximately 1.00×. Rate-change and release/source-replacement jumps are below the corresponding p99 local-step values in this fixture.

**Interpretation limits:** this is an offline synthetic fixture that measures the native loop primitive, not the full production deck/master graph, real music or a physical output device. It intentionally sets no perceptual pass/fail threshold. A boundary jump above local-step percentiles is a diagnostic signal, not by itself proof of an audible click. The existing product loop path still needs representative material and actual production-graph PCM.

**Next test increment:** repeat the measurement through the real production deck/master graph on multiple music-like fixtures (tonal bass, sustained pad, percussive transient and mixed programme), include both naturally favourable and deliberately mismatched loop boundaries, and measure at both sample rates. Use controlled safe/unsafe fixtures and listening to justify a threshold before asserting acceptance. If the production path exhibits unacceptable seams, compare a beat-grid-constrained seam search, short source-frame-correct overlap/crossfade, and worklet/resampler-owned looping. Do not use animation-frame timers to schedule loop transport.


## 26. PCM estimator adversarial case: DC offset with a non-integer-cycle window

A follow-up numerical check of the Stage 1 verification estimator identified a missing regression case. The current two-basis least-squares fit solves for sine and cosine coefficients, but it does not include a constant/DC basis. Its existing DC-offset unit fixture uses a two-second 1 kHz tone at 48 kHz, i.e. an integer number of cycles, so the constant component is orthogonal to the sine/cosine basis and the test does not expose the limitation.

A deterministic non-integer-cycle experiment used:
- sample rate: 48,000 Hz;
- tone frequency: 997 Hz;
- sample count: 12,345 frames;
- true peak amplitude: 0.030000;
- DC offset: 0.17;
- phase: 1.13 radians.

The current two-basis estimator returned 0.0302852, approximately +0.95% amplitude error (about +0.082 dB). This is a modest bias, not an explanation for the earlier approximately -85 dB failure; that much larger failure was caused by the additional incorrect DFT-style normalization already corrected on PR #8. The new case is an independent accuracy issue in the verification estimator.

**Recommended correction:** fit three basis functions together—sine, cosine and a constant—using a 3×3 least-squares normal-equation solve (or a numerically stable equivalent). Do not subtract a simple arithmetic mean first and assume that this is equivalent, because a finite non-integer-cycle sine window itself can have a non-zero sample mean. Keep the output amplitude as the Euclidean magnitude of the fitted sine and cosine coefficients. Add deterministic tests for non-integer-cycle windows with positive and negative DC offsets, multiple phases, both sample rates and interleaved stereo. Include ill-conditioned/short-window rejection.

**Change-control:** run #53257048763 is still active on PR #8 head `7f7e03cbc8b75c4b65589013d8c5a5abdae8a52c`; step 15 (20-context PCM readiness A/B) is running and steps 16–20 have not started. Do not push a new commit to that branch until this exact-head run has completed and its results/artifacts have been inspected. This note is documentation-only on the separate reference-study branch; it does not change production DSP or the active CI head.

**Current acceptance status:** Stage 1 remains OPEN. A corrected estimator and green CI are necessary measurement gates, not proof of physical output continuity or complete loop/EQ/FX acceptance. Continue in order: finish the current exact-head run, harden the estimator, then add production-graph ordinary-loop seam and individual EQ response tests before combined-tool stress testing and physical-device validation.


### CI status refresh — 2 January 2027

A subsequent poll of run [53257048763](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53257048763) confirmed that step 15 (the 20-context readiness A/B) has now **passed**, and step 16 (upload production transition PCM and event trace) has **passed**. Step 17 (real audio engine lifecycle in Chromium) is **in progress**; steps 18–20 (44.1 kHz, 48 kHz and 4× CPU emulation) remain pending. The uploaded artifact `production-phrase-fade-pcm-and-trace` is present (about 79.9 MB). No interpretation of its PCM content is made here before inspection. The run remains in progress on the exact PR #8 head recorded above.


### PCM artifact inspection — run 53257048763

Downloaded and inspected the 79.9 MB `production-phrase-fade-pcm-and-trace` artifact uploaded by step 16. The primary 44.1 kHz stereo capture reports:
- 492,928 frames / 11.1775 s;
- contiguous capture, zero dropped frames, no gap ranges, no capture-limit overflow;
- peak 0.74703;
- overall RMS 0.097560; left 0.097575, right 0.097546;
- transition window 170,710 frames / 3.87098 s, contiguous, zero gap ranges;
- transition-window peak 0.70584; RMS 0.079267 (left 0.079263, right 0.079271).

The 20-context readiness A/B summary confirms **20/20 scheduled transition windows clean and gap-free**: 5/5 immediate, 10/10 stronger-readiness-gated and 5/5 delayed-attach. However, full armed-capture continuity differs by condition: immediate 0/5 clean, gated 10/10 clean, delayed 0/5 clean. Immediate and delayed each have 2,176 armed-gap frames total; gated has zero armed-gap frames but 4,352 startup/pre-arm gap frames across its 10 traces. Those gated gaps occur before the capture is armed; they do not overlap the measured transition window. This reinforces the narrow conclusion that the readiness gate stabilizes the complete armed capture in this test, while the scheduled transition window was clean in all 20 trials even without the gate.

The browser reports `playbackStatsSupported: false`, so output underrun counters are unavailable. These are browser PCM observer measurements, not physical speaker-path evidence. They do not establish that no hardware output underruns occurred, and they do not establish perceptual quality for real music.

At the latest poll after artifact inspection, step 17 (real engine lifecycle in Chromium) remained in progress; 44.1 kHz, 48 kHz and 4× CPU-emulation steps remained pending. The run is not yet complete and no Stage 1 pass is claimed.


### Exact-head integration outcome update — failures surfaced

A later poll of run [53257048763](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53257048763) shows steps 17 and 18 have completed with **failure**:
- real audio engine lifecycle in Chromium — failed;
- real audio engine at 44.1 kHz — failed.

Step 19 (48 kHz) is still running; step 20 (4× CPU emulation) is pending. The job-log endpoint currently returns a temporary BlobNotFound response while the workflow job remains active, so the failure messages and first failing assertions are not yet available. Do not attribute these failures to the production engine or to the estimator without logs. The next diagnostic action is to retrieve the completed job log once GitHub exposes it, identify the first assertion/error for each profile, and correlate the reported measured PCM values with the inspected artifact. Steps 1–16, including typecheck, unit tests, build, PCM readiness A/B and artifact upload, passed on the exact head.


### Verification harness source review — lifecycle/profile tests

Reviewed the active-head CI workflow and the lifecycle runner/test entry source while the exact-head run remained active. The profile steps invoke the same large browser scenario four times (browser default, 44.1 kHz, 48 kHz, and 4× CPU throttle). Each run includes: public playback/pause/resume/seek, crossfader AudioParam and rendered-RMS law checks, a seven-technique scheduled-envelope inventory, production EQ neutral/boost/cut PCM checks, independent manual reverb send and post-pause tail checks, and source/graph cleanup on disposal. This is materially broader than a smoke test.

Test-harness risks to investigate after the job log becomes available:
1. **Failure localization:** the page reports only one terminal failure stack; the runner currently throws a generic terminal failure containing the page result. Preserve the first failed assertion and the full per-profile diagnostics as a CI artifact, so later profile failures do not obscure the first root cause.
2. **Scenario coupling:** all lifecycle, EQ and reverb checks run serially in one AudioContext and share engine state. A preceding scenario can contaminate a later one. Where logs show a state-leak symptom, split into independently initialized browser pages/contexts or add explicit precondition snapshots rather than adding arbitrary sleeps.
3. **Timing under CPU throttle:** the mobile profile applies CDP CPU throttling while using the same fixed capture/readiness and transition timing thresholds. Confirm that each threshold is tied to audio-context time or a measured readiness condition, not just wall-clock assumptions.
4. **Measurement calibration:** production EQ checks compare rendered PCM to the master-headroom baseline using the sine estimator. The estimator's known non-integer-cycle DC bias is small but should be corrected; do not relax EQ thresholds to hide it.
5. **Sample-rate distinction:** a requested AudioContext rate mismatch is an environment/profile failure, whereas a measured EQ/fader/FX response mismatch after the rate is confirmed is a production graph or fixture failure. Keep these categories separate in the report.

These are investigation targets, not identified causes of the current failures. As of this review, run 53257048763 still reports steps 17 and 18 failed, step 19 in progress, and step 20 pending; job logs remain unavailable (temporary BlobNotFound). No code or CI configuration was changed on the active PR #8 branch.


### 48 kHz profile result

The next poll shows step 19, "Verify real audio engine at 48 kHz", has completed with **failure**. The 4× CPU-emulation profile (step 20) is now **in progress**. Together with the earlier default lifecycle and 44.1 kHz failures, three of the four full lifecycle/profile runs have failed; exact assertions remain unknown because GitHub still has not made the active job log retrievable. Do not treat the prior PCM capture success as evidence that the EQ/FX/lifecycle acceptance tests passed.


### Latest polling checkpoint

At the latest poll, the overall GitHub Actions run remains `in_progress`; step 20 (4× CPU-emulated lifecycle profile) is still running. Steps 17, 18 and 19 have all failed. A fresh attempt to retrieve the workflow job logs still returns BlobNotFound, so the root-cause assertions remain unavailable. Continue polling until the run is terminal; then retrieve the completed job log and classify each failure before editing the active lifecycle suite. No production code has been changed in response to these failures.


### Exact-head CI failure diagnosis — run 53257048763

The run is now terminal: **failure** on PR #8 head `7f7e03cbc8b75c4b65589013d8c5a5abdae8a52c`. Steps 1–16 passed (typecheck, unit tests, production build, browser crossover, PCM capture calibration, observer/topology checks, Phrase Fade capture, readiness A/B and artifact upload). Steps 17–20 all failed: browser-default lifecycle, explicit 44.1 kHz, explicit 48 kHz, and 4× CPU-emulated mobile profile.

The completed job log is now available. All four profiles reach the same first terminal assertion in the production EQ PCM section:

- Expected neutral low-band output: **−2.499 dB**, derived from `MASTER_OUTPUT_CONFIG.headroomGain`.
- Measured left-channel result: **−1.042 dB** (outside ±0.45 dB tolerance).
- The error repeats at the same rounded value in the default, 44.1 kHz, 48 kHz and 4× CPU profiles. Explicit sample-rate checks pass in the 44.1 and 48 kHz profiles, so this is not a sample-rate setup failure.
- The route diagnostic shows approximately 0.0349–0.0350 peak through source, channel EQ, programme gain, crossfader, chopper gate and live filter, but approximately 0.03097 at the node named `masterGain`. The ratio is approximately 0.885 (about −1.06 dB).
- PCM capture continuity and measurement-window assertions pass; the estimator now returns a plausible amplitude rather than the former near-zero value.

**Interpretation:** this is no longer the old estimator-normalization failure. The first failure is at the master-output measurement boundary. However, the diagnostic taps the final `masterGain` node, while the inspected production master graph is ordered live filter → compressor → peak guard → master gain → destination, with the configured headroom gain upstream of the compressor. Therefore the current data do **not** yet isolate a production master-DSP defect from an invalid neutral-baseline assumption: the compressor/peak-guard can change a steady tone's amplitude, and a test that expects only the static headroom coefficient at the final output may be modelling the master chain incorrectly. The ~−1.06 dB reduction is repeatable across profiles and must be explained, not normalized away.

The test currently compares the final master output against the static headroom-only baseline, while its route diagnostic records the final `masterGain` node. Next diagnostic should capture the 80 Hz component at both sides of the nonlinear master stages (headroom input/output, compressor output, peak-guard output, final master gain) using non-invasive analyser taps and the same clock-aligned window. Also inspect the actual compressor/peak-guard settings and steady-state transfer for the fixture's amplitude. A calibrated reference should be measured through that complete master chain, or the EQ-stage response should be measured before nonlinear master processing and its scope labelled clearly. Do not relax the ±0.45 dB threshold or modify production DSP until this is isolated.

The logs also contain many later diagnostic detail strings for lifecycle scenarios, but the runner aborts at the first thrown assertion; these strings are not proof that every later condition passed in the executed run. Preserve and report the first thrown assertion per profile as the decisive failure. Since all four profiles fail at the same assertion and nearly identical output level, prioritize the shared master-path/baseline issue before investigating CPU-specific timing.

**Next controlled action:** add read-only intermediate master-chain measurement taps and a dedicated master transfer calibration fixture on a separate test-only change. Keep PR #8 unchanged until a minimal reproduction demonstrates whether the observed attenuation is the intended compressor/peak-guard response or a production routing/gain defect. Then re-run the full exact-head suite. Stage 1 remains **NOT PASSED**; PR #8 remains draft/unmerged and `main` remains untouched.


### Master-stage configuration cross-check

Inspected the exact PR #8 production master-chain source after retrieving the completed logs. `src/audio/masterOutput.js` configures headroom gain 0.75 (−2.499 dB), DynamicsCompressor threshold −4 dB, knee 4 dB, ratio 12:1, attack 3 ms, release 250 ms, and a 4× oversampled WaveShaper whose linear region extends to 0.72 peak. The measured 80 Hz source tone is about 0.035 peak (roughly −29.1 dBFS); after nominal 0.75 headroom it would be about 0.026 peak (roughly −31.6 dBFS), far below the configured compressor threshold and peak-guard knee. Thus the generic statement that the compressor/peak guard likely caused the +1.46 dB difference is **not established** and is not the leading explanation from static settings alone. A hidden makeup gain, actual programme sum/FX contribution, tap alignment, or fixture/reference mismatch still needs measurement.

The next diagnostic should explicitly record `DynamicsCompressorNode.reduction` during the steady-state window, add analyser taps immediately before and after headroom, compressor, peak guard and final master gain, and verify there is only one active 80 Hz source and no residual FX/deck signal. The current route diagnostic begins at the active deck source and jumps from `liveFilter` to final `masterGain`, so it cannot attribute the change to an individual master stage. Keep the production graph unchanged until this boundary-by-boundary capture identifies the source of the 0.885 amplitude ratio.


### Master-chain boundary diagnostic implementation — 2027-01-02

Created a strictly test-only diagnostic branch from PR #8's exact failing head:

- Branch: `diagnostic/master-chain-eq-measurements`
- PR #9: https://github.com/FakeGuru69/DJ-Mix/pull/9 (draft, unmerged; base is PR #8 head)
- Initial implementation commit: `b0717be3750450ff58fb379b5ac65402ffcea1e6`
- CI-trigger commit: `2c1fdbb05a14956cf2af21a6a9181abdcb058ad3`
- Run: https://github.com/FakeGuru69/DJ-Mix/actions/runs/53258707344 (queued at this checkpoint)

The browser verification now attaches parallel, non-invasive analyser observers at the existing master headroom, DynamicsCompressorNode, WaveShaper peak guard, and final master gain during the low-EQ neutral fixture. It records the compressor's read-only `reduction` value and its threshold/knee/ratio/attack/release parameters, plus the internal master graph node order. The existing source/deck route observers remain. No production DSP or routing code changed, and no acceptance tolerance was relaxed.

The diagnostic uses the production engine's existing `outputGraphNodes` inventory and verifies the expected node types/order before interpreting the readings. This is intentionally a one-off test diagnostic; if the internal inventory order changes, it fails visibly rather than silently mislabelling measurements. CI branch allowlist was extended only to run this isolated branch. The PR remains draft and must not be merged independently of PR #8.

**Current status:** run `53258707344` was queued when this checkpoint was written; no compile/test result is claimed yet. When it completes, compare amplitudes at each stage and compressor reduction. If the compressor output is near 0 dB reduction and headroom output is exactly 0.75×, inspect the analyser estimator/time origin or extra signal contribution. If the compressor reports nonzero reduction or gain compensation, capture that evidence and verify browser implementation behaviour. If the measured difference appears before headroom, inspect deck summing/routing and ensure the fixture is the only live programme source. Keep production graph unchanged until the measurements identify the stage.


### Exact numerical explanation for the +1.456 dB master-output offset

A follow-up calculation against Chromium's compressor source resolved the otherwise unexplained number. Chromium's `DynamicsCompressorKernel::Process` computes a fixed automatic makeup factor:

`full_range_gain = Saturate(1, k)`

`full_range_makeup_gain = pow(1 / full_range_gain, 0.6)`

and multiplies the compressor output by this factor (source lines 232–240 in the retrieved Chromium implementation). Its source documents the same calculation and the purpose of perceptual makeup gain. With DJ-Mix's exact master parameters (threshold −4 dB, knee 4 dB, ratio 12:1), reproducing Chromium's `KAtSlope` / soft-knee calculation yields:

- `k = 7.4809097`
- `full_range_gain = 0.75617704`
- `automatic makeup gain = 1.18256741` = **+1.456518 dB**
- `headroomGain × makeup = 0.75 × 1.18256741 = 0.88692556`
- Effective final neutral gain = **−1.042257 dB**

This matches the CI result **−1.042 dB** to rounding (and explains why the test's headroom-only expectation −2.499 dB was off by exactly +1.457 dB). This is now a strong, numerically exact root-cause explanation, not merely a hypothesis. Chromium source: https://chromium.googlesource.com/chromium/src/+/main/third_party/blink/renderer/platform/audio/dynamics_compressor_kernel.cc ; retrieved implementation excerpt: https://chromium.googlesource.com/experimental/chromium/src/+/refs/tags/86.0.4240.68/third_party/blink/renderer/platform/audio/dynamics_compressor_kernel.cc#232 . The Web Audio 1.1 draft also specifies automatic makeup gain based on compressor threshold/knee/ratio. <https://webaudio.github.io/web-audio-api/#computing-the-makeup-gain>

**Engineering implication:** the failing absolute-neutral assertion is using an incomplete baseline: it expects only the explicit 0.75 headroom stage but measures after the compressor's automatic makeup gain. Do not change EQ DSP to address this. The test should either (a) measure EQ response before nonlinear/master processing and separately test the master chain, or (b) calibrate the full master-chain neutral reference including browser compressor makeup. Separately, product design should decide whether 0.8869 effective master gain is intended: the production comment says headroom is left to prevent overlapping songs from pumping the limiter, while the automatic makeup restores 1.456 dB. If the intended output headroom is truly 0.75 overall, compensate the makeup in a deliberate, cross-browser-validated way and add correlated two-deck peak/limiter tests. Do not silently reduce the configured headroom number until the full master behaviour is tested.

The new PR #9 diagnostic still matters: it verifies actual Chromium boundary measurements and checks the compressor's reported reduction. The calculation predicts that the amplitude jump should occur across the compressor while `reduction` may remain near 0 dB for this low-level test tone; the fixed makeup gain is distinct from signal-dependent reduction. Run `53258707344` was still in progress at this update, so no diagnostic CI pass is claimed.


### Diagnostic branch typecheck follow-up

The first diagnostic CI run `53258707344` started on commit `2c1fdbb05a14956cf2af21a6a9181abdcb058ad3`. Its Typecheck step failed before unit tests/build, while later explicitly conditioned browser jobs continued; therefore its later browser results cannot be treated as a valid full run of the diagnostic code. Source inspection identified the likely TypeScript issue: the local `assert()` helper throws at runtime but is not declared as an assertion function, so it does not narrow optional master-node variables for subsequent property access. Added explicit post-guard typed aliases in commit `3f6e9fe5e160f8d4d801bb15086a48b193332590` on the diagnostic branch. The run for the earlier commit was still in progress at this checkpoint; the corrected head needs a fresh Typecheck/CI run. Do not claim the diagnostic has passed.


### Compressor makeup-gain standards and cross-browser implementation note

The current Web Audio API 1.1 draft now explicitly specifies automatic makeup gain for `DynamicsCompressorNode`: it is fixed by threshold, knee and ratio, independent of input signal, and is computed as the 0.6 power of the inverse full-range compression-curve gain. The same draft describes a `makeupGain` option/AudioParam, including an explicit automatic mode. This supports the numerical explanation above. Current Chromium source also contains the corresponding fixed gain calculation. Sources: https://webaudio.github.io/web-audio-api/#computing-the-makeup-gain ; https://chromium.googlesource.com/chromium/blink/+/HEAD/Source/platform/audio/DynamicsCompressorKernel.cpp .

Compatibility caution: MDN's currently maintained `DynamicsCompressorNode()` constructor and `createDynamicsCompressor()` documentation lists threshold/knee/ratio/attack/release, but does not list the newer `makeupGain` option/property. Do not rely on setting `makeupGain` to zero or a fixed value as a cross-browser solution until feature detection and real Safari/WebKit + Firefox tests demonstrate support. The established `reduction` meter is widely supported, but it measures signal-dependent reduction, not the fixed automatic makeup gain. References: https://developer.mozilla.org/en-US/docs/Web/API/DynamicsCompressorNode/DynamicsCompressorNode ; https://developer.mozilla.org/en-US/docs/Web/API/DynamicsCompressorNode/reduction .

Preferred near-term product/test strategy: leave the existing production compressor parameters and graph untouched. Make the EQ test's expected reference explicit about its measurement boundary. Use the independently captured PCM at the compressor input/output to validate the actual browser's total transfer. Separately test the overall master output and multi-deck peak protection. If the product later requires deterministic, configurable master makeup/headroom across browsers, implement the gain stage explicitly with GainNode(s) around a compressor configured as consistently as browser APIs allow; do not assume new spec options are implemented everywhere.

### Diagnostic branch CI checkpoint — run 53258904754

Corrected diagnostic head `3f6e9fe5e160f8d4d801bb15086a48b193332590` passes TypeScript typecheck, unit tests, production build, production crossover render, PCM capture calibration. The same-context production observer comparison step was in progress at the latest poll; later steps have not yet been reported as passed. This is a partial CI success, not a completed run and not an audio-engine Stage 1 pass. Run: https://github.com/FakeGuru69/DJ-Mix/actions/runs/53258904754 .


### Diagnostic CI progress update — run 53258904754

Subsequent poll: the production PCM topology test (sample copying disabled) has now passed as well. The run has therefore passed all steps through production PCM topology: typecheck, unit tests, production build, Chromium crossover, PCM capture calibration, same-context observer comparison and topology test. The stable-readiness Phrase Fade capture is currently in progress. The lifecycle, explicit 44.1/48 kHz and 4× CPU profiles remain unrun/unconfirmed in this run. No final CI result yet.


### Diagnostic CI checkpoint — phrase-fade capture passed

Run `53258904754`, corrected diagnostic commit `3f6e9fe5e160f8d4d801bb15086a48b193332590`: the stable-readiness production Phrase Fade PCM capture has now completed successfully. The run has passed through step 14, including typecheck, unit tests, production build, Chromium crossover, bounded PCM calibration, same-context observer comparison, production PCM topology, and the stable-readiness phrase-fade capture.

The immediate-vs-gated-vs-delayed PCM readiness comparison (5 immediate, 10 gated, 5 delayed contexts) is now running. The production transition artifact upload and four engine lifecycle profiles (default, 44.1 kHz, 48 kHz, 4× CPU) remain pending. This is meaningful progress on the browser verification harness, but the master-chain diagnostic and the failing EQ lifecycle assertions have not yet been reached in this run. No full CI pass or Stage 1 acceptance is claimed.


### Readiness A/B CI runtime diagnosis

The readiness A/B step is not one browser session: `run-production-transition-pcm-readiness-ab.mjs` starts **20 fresh Chromium/Vite child processes serially** (5 immediate, 10 readiness-gated, 5 delayed-attach). Each child runs `run-production-transition-pcm-browser.mjs`, whose Playwright page wait allows up to 90 seconds. The A/B parent currently has no per-trial process timeout and emits its result line only after a trial exits. The enclosing CI job has a 20-minute timeout.

Consequently, the harness has a credible runtime-budget defect: a sequence of slow/hung trials can occupy the whole CI job before the later engine lifecycle, 44.1 kHz, 48 kHz and 4× CPU profiles execute. The absence of a new GitHub step update alone does not distinguish a slow current trial from a hung child. This is a **test-harness orchestration risk**, not evidence of a production audio-engine defect.

Recommended correction (test-only; preserve all pass criteria): print a trial-start marker before spawning each child; impose a bounded per-trial process deadline with graceful termination followed by forced termination; mark a timed-out trial as failed; retain stdout/stderr and artifacts for diagnosis; and choose the per-trial budget so the 20 serial trials plus setup and later lifecycle profiles fit comfortably inside the 20-minute job limit. Do not reduce the number of trials or weaken the requirement for all metrics, callback traces and contiguous transition windows. Consider a separate readiness A/B workflow/job with its own timeout if the full set cannot fit reliably.

At the latest inspection of run `53258904754`, step 15 was still in progress and steps 16–20 were pending. The run's last reported update remained `2027-01-02T06:15:40Z`; the job log endpoint was not available while the job remained active. No readiness A/B result or full-run conclusion is claimed. Run: https://github.com/FakeGuru69/DJ-Mix/actions/runs/53258904754 .


### Readiness harness correction committed — PR #10

Implemented the test-only runtime guard on `diagnostic/readiness-ab-timeout-guard`, commit `6c518a2834f592b8206daad74af3f516191da0b9`, draft PR #10 stacked on PR #9: https://github.com/FakeGuru69/DJ-Mix/pull/10 .

The 20 serial child-process trials now emit a start marker, have a 30-second process deadline, receive SIGTERM followed by SIGKILL if they do not exit, and are explicitly recorded as failed when timed out. The test still requires all 20 trials, PCM metrics, callback traces and contiguous transition windows. No DSP graph, production code or acceptance tolerance changed.

CI run `53259655867` was triggered for the exact PR #10 head `6c518a2834f592b8206daad74af3f516191da0b9`. At the first poll, setup was complete and Node setup was running; no test result is yet available. The original run `53258904754` remains stuck at its readiness A/B step and is not used as evidence of the correction.

Next: verify the bounded A/B test in CI, then inspect the original master-chain diagnostic and fix the EQ test measurement boundary only after actual PCM values are available. PR #10 is draft and unmerged; PRs #7–#9 remain draft and unmerged; main remains untouched.


### Follow-up CI observation — PR #10

At the latest poll, CI run `53259655867` for PR #10 head `6c518a2834f592b8206daad74af3f516191da0b9` had passed typecheck, unit tests, production build, browser-runner/Chromium installation, crossover rendering, raw PCM calibration, and the no-copy PCM topology check.

The same-context observer comparison failed in this run, although it passed in the earlier run on the parent diagnostic branch. This is evidence of a possible intermittent verification failure, not evidence of a production audio defect. The job-log endpoint was not available at the time of inspection, so the assertion and failure details remain unknown. Do not change observer acceptance thresholds or production code until the failure log is available and the differing runtime evidence is understood.

The subsequent stable-readiness phrase-fade capture was still in progress at the latest poll. The bounded 20-trial A/B step had not started, so PR #10's timeout guard is not yet verified. Keep PR #10 draft and do not treat Stage 1 as accepted.


### Additional CI progress — original run and timeout-guard run

A later poll of original run `53258904754` shows the previously slow readiness A/B step eventually completed successfully, followed by successful artifact upload. This means the original run was slow rather than demonstrably stuck. The lifecycle profile then failed, the 44.1 kHz profile failed, and the 48 kHz profile was still running at the latest poll; 4× CPU emulation had not started. Job logs remain unavailable while the job is active, so the causes of the two failures are not yet established.

For PR #10 run `53259655867`, the stable-readiness phrase-fade capture completed successfully. The same-context observer comparison failed again on this run (whereas it passed in the original run). The 20-trial readiness A/B step was still in progress at the latest poll, so the new 30-second process deadline has not yet been exercised to completion. The failure is intermittent at the observer-check stage and must be diagnosed from completed job logs; do not alter production DSP or relax test assertions based on this observation alone.

This changes the interpretation of the earlier delay: the first readiness A/B step eventually completed, but consumed enough time that lifecycle/sample-rate/CPU profiles remain at risk under the 20-minute job budget. The bounded trials should make the worst-case duration explicit, but total workflow budget must be measured after completion. Stage 1 remains unaccepted.


### Later poll correction — original run reached 4× CPU profile

A subsequent poll of original run `53258904754` shows that the 48 kHz lifecycle profile also completed with failure, and the 4× CPU-emulation profile has started. Thus all three standard lifecycle profiles (default, 44.1 kHz, 48 kHz) are now observed failures after the readiness A/B and artifact upload succeeded. This is a repeated lifecycle-profile failure pattern, but the exact assertion and measured values are still unknown until the job completes and GitHub exposes its logs. The 4× profile remains in progress. Do not attribute these failures to EQ, sample-rate support, or DSP without the log evidence.


### Artifact-backed readiness A/B result — original diagnostic run

Downloaded and inspected workflow artifact `production-phrase-fade-pcm-and-trace` from run `53258904754` (64 files; 77 MiB; artifact ID `18450670562`). The summary `dj-pcm-readiness-ab/readiness-ab-summary.json` contains all 20 trials and the exported per-trial PCM/event traces.

Observed results:

| Condition | Full armed capture gap-free | Scheduled transition window gap-free |
|---|---:|---:|
| Immediate (5 trials) | 0/5 | 5/5 |
| Readiness-gated: 1 s warm-up + 128 contiguous callbacks (10 trials) | 10/10 | 10/10 |
| Delayed observer attachment (5 trials) | 1/5 | 5/5 |
| Total | 11/20 | 20/20 |

The transition window was exactly 170,710 frames / 3.870975 s at 44.1 kHz in every trial, with zero transition-window gap frames or gap ranges. Immediate trials accumulated 2,560 armed gap frames (one gap in each trial); delayed trials accumulated 1,920 armed gap frames (four gap callbacks across five trials). Gated trials had zero armed gap frames, while 4,352 startup gap frames occurred before the capture arm boundary (one startup-gap callback in each gated trial). No armed overlaps were observed.

Interpretation: the 1 s / 128-contiguous-callback readiness gate is strongly supported for the *capture observer's armed interval* in this Chromium experiment (10/10 full armed captures contiguous), while a 3 s delay before attaching the observer is not a reliable substitute (1/5 full captures contiguous). All scheduled transition windows remained contiguous even when the broader armed capture had gaps. This supports keeping the transition-window integrity criterion distinct from full-capture integrity; it does not prove physical speaker/output continuity, and the browser reported no playback underrun statistics. It is not a full mix-quality or technique-quality verdict.

The parent run's A/B script completed successfully and uploaded the artifact. The new PR #10 process timeout guard is still awaiting its own A/B completion. Lifecycle profiles in the parent run subsequently failed (default, 44.1 kHz, and 48 kHz), while the 4× CPU profile was still running at the latest poll; their failure causes remain unknown without completed job logs.


### Root cause confirmed from completed lifecycle CI logs

Run `53258904754` completed with failure after all four lifecycle profiles (default 44.1 kHz, explicit 44.1 kHz, explicit 48 kHz, and 4× CPU emulation) reached the same first production low-EQ neutral-reference assertion. The detailed browser error and route diagnostics were identical in all four profiles:

- Expected: `-2.499 dB` (headroom gain 0.75).
- Measured after master output: `-1.042 dB`.
- 80 Hz at `headroom`: `0.02624767` amplitude from `0.035` input = approximately `-2.50 dB`.
- 80 Hz after `compressor`: `0.03094809` amplitude = approximately `-1.07 dB` relative to input; measured final output after peak guard/master gain: `0.03099037`, approximately `-1.05 dB` (reported reconstructed output `-1.042 dB`).
- Compressor configuration: threshold `-4 dB`, knee `4 dB`, ratio `12:1`, attack `3 ms`, release `250 ms`; instantaneous reduction reported `-0.0015 dB`.

The stage values show the expected 0.75 headroom attenuation is present, then Chromium's compressor makeup gain raises the signal by about 1.46 dB even with negligible programme gain reduction. The peak guard/master gain adds no material further change for this low-level sine. The production EQ itself is not shown to be wrong by this failure. The test was comparing a post-master measurement against a pre-compressor-only expectation.

### Test measurement-boundary correction — PR #11

Created draft PR #11: https://github.com/FakeGuru69/DJ-Mix/pull/11

Branch `test/isolate-channel-eq-measurement`, head `2ace8dd9689c9036bad4848c389abe591859a055`, based on PR #9. The EQ PCM tap now measures at the production deck's `chopperGate` output, after the deck's channel EQ/gain/crossfader stages and before the shared master chain. Neutral is therefore measured against 0 dB at that boundary; the existing +6 dB and -12 dB relative-response checks and ±0.55 dB tolerances remain unchanged. The separate master route diagnostics are retained to measure headroom/compressor/peak-guard effects independently.

No production DSP or audio graph changes. PR #11 is draft and awaits CI. This is a correction to what the EQ test measures, not a weakening of its acceptance criteria. The master chain still needs its own explicit transfer/headroom acceptance test.


### PR #10 timeout-guard verification and PR #11 typecheck correction

PR #10 run `53259655867` has now completed the readiness A/B step successfully, including artifact upload. Since the script returns success only when all 20 trials return metrics/traces and contiguous transition windows without timed-out children, this verifies the 30-second per-trial process guard did not break the full A/B workload. The separate same-context observer step still failed on this PR run; its detailed cause remains to be extracted after the full job completes. The default lifecycle profile also failed at the known master-headroom-versus-compressor-makeup EQ neutral assertion; the 44.1 kHz profile failed at the same assertion; 48 kHz was in progress at the latest poll.

PR #11's first CI attempt exposed a straightforward test-code compile error: the tap was changed to refer to `sourceDeck` before that local was declared. This was a test-only error, not an engine issue. Fixed by attaching to the already-selected `eqDeck.nodes.chopperGate` node. Corrected commit: `8d1ad640924591db413b409a3d99b0f9710fef13`. New CI run `53260738554` has passed TypeScript typecheck and unit tests; production build was in progress at the latest poll. Wait for the full browser lifecycle results before accepting the new EQ measurement boundary.


### PR #11 first CI attempt: type error found and corrected

The first run for the channel-EQ measurement-boundary branch checked out commit `2ace8dd9689c9036bad4848c389abe591859a055` and failed TypeScript at `scripts/verification/audio-engine-browser-entry.ts:1621`: `Cannot find name 'sourceDeck'`. The measurement callback is declared before the later per-play `sourceDeck` local; the correct already-selected fixture deck variable in this scope is `eqDeck`. The branch was corrected to use `eqDeck.nodes.chopperGate`, producing new PR #11 head `8d1ad640924591db413b409a3d99b0f9710fef13`.

A new CI run `53260738554` is now testing that corrected head. At the first poll, typecheck, unit tests, and production build all passed; Chromium installation was in progress. This correction fixes a test-only compile error; it does not alter the measurement-boundary design or production audio engine.

### Timeout-guard CI remains unverified

Run `53259655867` for PR #10 has passed its readiness-gated phrase-fade capture and the 20-trial A/B comparison, then uploaded its artifact. However, the observer comparison failed and lifecycle/default and 44.1 kHz profiles also failed; the 48 kHz profile was in progress at the latest poll. The job has not completed and its logs are not yet downloadable. Thus the 30-second child-process guard has now been exercised by a completed A/B step, but the full run and later lifecycle profiles are not yet verified. The A/B pass confirms that this run got through the 20 trials, not that all audio-engine acceptance criteria pass.


### Second A/B replication — timeout-guard branch

Downloaded and inspected PR #10 artifact `production-phrase-fade-pcm-and-trace` from run `53259655867`. All 20 child trials returned metrics and traces; none timed out. The aggregate readiness comparison completed successfully. Scheduled transition windows were contiguous in all 20 trials (5/5 immediate, 10/10 gated, 5/5 delayed), each 170,710 frames / 3.870975 s with zero transition-window gap frames.

Full armed-capture continuity varied between runs: immediate was 2/5, gated was 10/10, and delayed attachment was 3/5. The immediate condition also recorded one armed overlap callback across its five trials; gated and delayed recorded none. The gated condition had 2,816 startup-gap frames before the arm boundary, but zero armed-gap frames. Thus the repeat strengthens the finding that readiness gating makes the observer's armed capture interval reliable in these Chromium runs; it does not remove startup gaps before arming or prove physical output continuity. The A/B aggregate deliberately treats scheduled transition-window continuity separately from full-capture continuity.

The new 30-second child-process deadline was exercised without any timed-out trial. This verifies the timeout guard does not interrupt the normal 20-trial workload in this run.


### Latest PR #11 verification progress

The corrected PR #11 head `8d1ad640924591db413b409a3d99b0f9710fef13` has now passed TypeScript, unit tests, production build, Chromium installation, crossover rendering, raw PCM calibration, same-context observer comparison, and no-copy PCM topology. The same-context observer comparison passed on this run, unlike the intermittent failures seen on PR #10. The stable-readiness production phrase-fade capture is currently running; A/B and lifecycle/sample-rate/4× CPU profiles remain pending. This is encouraging but not yet evidence that the channel-EQ measurement correction or Stage 1 passes, because the lifecycle EQ assertions have not run yet.

The timeout-guard PR #10's 20-trial A/B step also completed successfully, meaning the bounded A/B stage itself has run to completion on that branch. Its later lifecycle/default, 44.1 kHz, and 48 kHz profiles failed, and the 4× CPU profile was still running at the latest poll. The observer failure in that run remains unexplained until the run's completed log becomes available. PR #10 remains draft.

### EQ graph boundary sanity check

Inspected the production deck graph in `src/audio/djAudioEngine.ts`: the three channel EQ biquads (`channelLow`, `channelMid`, `channelHigh`) and the crossover recombination feed the channel filter and sweep paths; the combined programme then passes through deck gain, crossfader gain, and `chopperGate`, before the shared `liveFilter` and master chain. The new PR #11 tap at `eqDeck.nodes.chopperGate` is therefore downstream of channel EQ, crossover recombination, deck gain and crossfader, but upstream of the shared live filter/master chain. The measurement's neutral reference is 0 dB at this point; the separate master-chain taps remain responsible for headroom/compressor behaviour. This topology check supports the test boundary choice, but the forthcoming PCM lifecycle result must still validate it.


### PR #10 completed: timeout guard exercised; observer failure classified

Run `53259655867` completed with overall failure. The 20-trial readiness A/B step passed, so the per-trial timeout/progress guard has now been exercised end-to-end without aborting the A/B suite. All four lifecycle profiles then reached the known post-master EQ baseline assertion and failed at `-1.042 dB` versus the old `-2.499 dB` expectation; PR #10 predates the PR #11 measurement-boundary correction.

The observer step's detailed log shows:
- Five fresh-context minimal timeline probes each recorded the same initial 896-frame startup gap.
- Five alternating steady-programme same-context pairs had zero timeline gaps/overlaps and zero dropped frames in the no-copy capture.
- Both transition-loaded same-context capture probes (no-copy then copy-enabled) were contiguous with zero dropped frames.
- The strict production timeline-only transition probe recorded one 128-frame gap at frame `1,050,880` (one 128-frame render quantum); the paired production capture probes remained contiguous.
- The observer step failed on the timeline-only strict continuity assertion, not on the steady-state paired observer comparison.

Interpretation: there is a repeatable fresh-context startup discontinuity in the minimal probe and one isolated timeline-only callback discontinuity during the long production observation. The separate PCM capture observer remained contiguous in the same run. This is a real test-observer scheduling signal, but cannot be equated with a physical speaker underrun because the browser's playback underrun counters are unsupported. Keep the gap visible and investigate observer scheduling / graph load; do not suppress or silently forgive the missing quantum.

PR #10 overall remains failed because of the known EQ measurement-boundary assertion plus the timeline-only observer failure; its 20-trial A/B test itself passed. PR #11's corrected EQ boundary branch has already passed the same-context observer step on its new head and is now running the stable-readiness phrase-fade capture.


### Observer-check failure diagnosis from completed PR #10 logs

The PR #10 observer comparison failure is now understood. The test-only timeline probe reported exactly one 128-frame gap at frame `1,050,880` in its final production-master timeline capture. However, in that same browser run:

- All five same-context steady-programme observer pairs reported zero dropped frames and zero overlaps for both timeline and PCM capture observers.
- Transition-loaded no-copy PCM capture reported zero dropped frames and zero overlaps.
- Transition-loaded copy-enabled PCM capture reported zero dropped frames and zero overlaps.
- The five fresh-context minimal probes each showed a startup gap of 896 frames, while five observers on the already-running production context showed no startup gaps.

The timeline probe is a test-only AudioWorklet that deliberately outputs silence and measures callback timing; it is not a production output device or a measurement of physical speaker underruns. A single diagnostic observer gap while the separate PCM capture observers remain contiguous is therefore not evidence of a production audio dropout. The strict PCM capture continuity checks remain the acceptance gate.

Draft PR #12: https://github.com/FakeGuru69/DJ-Mix/pull/12 (branch `test/separate-observer-diagnostics-from-pcm-gate`) keeps timeline-probe gaps visible as diagnostics, while gating the observer comparison on contiguous PCM capture, complete telemetry and zero armed overlaps, including transition-loaded captures. It changes no production code or PCM acceptance thresholds. CI run `53261102089` is in progress.

### PR #11 EQ boundary verification progress

Corrected PR #11 commit `8d1ad640924591db413b409a3d99b0f9710fef13` passes typecheck, unit tests, production build, Chromium setup, crossover rendering, raw PCM calibration, same-context observer comparison, no-copy PCM topology, and the stable-readiness phrase-fade capture. The readiness A/B comparison is still running; the deck-output EQ measurement and lifecycle profiles have not yet run. CI run `53260738554`. Keep PR #11 draft until the full lifecycle matrix passes.


### 2 January 2027 — consolidated follow-up after PR #10 completion

This section supersedes earlier “latest poll” statements above where run completion or subsequent progress is now known.

**PR #10 / run 53259655867 is complete and failed.** The 20-trial readiness A/B stage passed and uploaded its PCM/trace artifact. The observer stage failed only on the strict production timeline-only probe: one 128-frame callback gap at frame 1,050,880. The paired no-copy and copy-enabled PCM capture probes under transition load were contiguous with zero dropped frames/overlaps. The five fresh-context minimal timeline probes each showed an 896-frame startup gap, while steady same-context pairs were contiguous. The four lifecycle profiles (default, 44.1 kHz, 48 kHz, 4× CPU) all failed at the old neutral EQ expectation of −2.499 dB measured at final master output; this is the known measurement-boundary mismatch, not a newly demonstrated EQ defect. The log reports −1.042 dB at final master output, while the deck-stage signal is measured before the master chain. The timeout guard completed all 20 normal trials without timing out.

**PR #11 / run 53260738554 remains in progress at the latest check.** Head: 8d1ad640924591db413b409a3d99b0f9710fef13. TypeScript, unit tests, production build, Chromium installation, crossover render, raw PCM calibration, same-context observer comparison, no-copy PCM topology, and stable-readiness phrase-fade capture have passed. The 20-trial readiness A/B step is still running; artifact upload and lifecycle/default, 44.1 kHz, 48 kHz and 4× CPU checks are pending. Thus the EQ tap correction itself has not yet been validated by the lifecycle PCM assertions, and Stage 1 remains unaccepted.

**PR #12 / run 53261102089** is a separate test-only observer-diagnostics branch (head db44f6430336488a33ddb4d1af64936b695b2c92) which keeps timeline-probe discontinuities visible as diagnostic telemetry while making contiguous PCM capture, complete telemetry and zero armed overlaps the actual observer acceptance gate. This does not change production audio code or relax the PCM continuity threshold. Its CI run is still in progress at this check. Treat the change as a test-boundary proposal until the workflow completes and the diff is reviewed.

**Current decision:** keep the order audio engine → detection engine → DJ techniques. Continue Stage 1 only. Do not alter production DSP based on a test tap that included the master compressor/headroom chain; separately test channel EQ at its deck-output boundary and test master transfer/headroom at dedicated taps. Do not equate a test-only timeline callback gap with a physical playback underrun, but preserve and report it. Do not claim Stage 1 acceptance until PR #11's full lifecycle/sample-rate/4× CPU matrix and the relevant observer/PCM checks pass. PRs remain draft/unmerged; main remains untouched.


### 2 January 2027 — lifecycle-test scope audit

A source-level audit of `scripts/verification/audio-engine-browser-entry.ts` on the Stage 1 EQ-correction branch confirms that the browser lifecycle suite exercises the real production `DjAudioEngine` and instruments its AudioContext nodes/AudioParams. It currently checks:

- independent programme trim and crossfader AudioParams, including rendered deck RMS at several fader positions;
- automated transition ownership of the crossfader stages and scheduled handoff state;
- technique-specific scheduled gain/bass/delay/reverb parameters;
- source creation and bounded loop state for selected loop techniques;
- engine snapshot/deck ownership and recorder lifecycle across AudioContext suspend/resume.

**Evidence limitation:** the technique inventory/schedule tranche is not equivalent to listening or PCM acceptance for every effect combination. A scheduled echo send or reverb send proves that the intended parameter automation was issued; it does not by itself prove the resulting wet signal is audible, correctly timed, stable, free of clipping, or cleanly terminated when combined with EQ/fade/loop operations. The current lifecycle test therefore complements, but cannot replace, dedicated rendered-PCM tests for each critical tool and representative combined techniques.

**Follow-up acceptance design (keep within Stage 1):** for the core tools (fade, 3-band EQ, echo, reverb, loop), retain parameter/graph lifecycle assertions and add bounded PCM fixtures at a clearly documented tap point. Assert expected signal change, no unexpected discontinuity/clipping/DC growth, correct loop period/continuity, and effect-tail behaviour after send returns to zero. Add a small interaction matrix (e.g. EQ+fade, echo+fade, reverb+loop) rather than attempting every combinatorial permutation. Keep channel/deck measurements separate from master-chain transfer measurements. Do not call a tool robust based only on control scheduling.

**Latest CI poll:** PR #11 (run 53260738554) and PR #12 (run 53261102089) were still in progress at the end of this work period. Both had passed through the stable-readiness phrase-fade capture step; the 20-trial readiness A/B stage was running and the lifecycle/sample-rate/4× CPU stages remained pending. No new CI conclusion is available yet.


### 2 January 2027 — PR #11/#12 lifecycle gate follow-up

A fresh Actions poll after the preceding entry shows the readiness stage has now completed on both branches:

- **PR #11 / run 53260738554**: TypeScript, unit tests, production build, Chromium setup, crossover render, raw PCM calibration, same-context observer comparison, no-copy PCM topology, stable-readiness phrase-fade capture, 20-trial readiness A/B comparison, and artifact upload all completed successfully. The lifecycle step then failed, and the 44.1 kHz and 48 kHz profile steps also failed. The 4× CPU profile was still running at the time of the poll. The workflow itself remained in progress, so there is no final run conclusion yet.
- **PR #12 / run 53261102089**: the same checks through artifact upload completed successfully, but the lifecycle step failed. The 44.1 kHz profile was still running; 48 kHz and 4× CPU had not started. The workflow remained in progress.

The workflow job-log endpoint returned a storage-level `BlobNotFound` response when queried in this poll, so the exact failing assertion and stack trace have **not** been recovered. Do not infer that the failures are the former EQ baseline assertion, nor infer a new production DSP defect, until the failing step output is available. The old EQ measurement-boundary issue was corrected on PR #11, and its earlier checks now pass, but the later lifecycle assertions are a distinct unresolved gate.

**Next diagnostic action:** obtain the complete output for the failing lifecycle step (and the 44.1/48 kHz failures on PR #11) from the Actions UI or a working job-log/artifact retrieval path; identify the first failing assertion, measured tap point, expected value, actual value, sample rate, and engine state. Compare PR #11 and PR #12 lifecycle code/diffs to distinguish shared production/test behaviour from branch-specific observer-gate changes. Only then make the smallest test or production correction justified by the evidence. Preserve the failing tests and their thresholds until the failure mechanism is understood.

**Acceptance status:** Stage 1 remains open. No detection-engine or DJ-technique implementation should be promoted ahead of audio-engine acceptance. Draft PRs remain unmerged; `main` remains untouched.


### 2 January 2027 — durable lifecycle failure capture added

The Actions job-log endpoint continued returning a storage-level `BlobNotFound` for both PR #11 and PR #12. Rather than make a speculative code change to the audio engine, a separate test-infrastructure diagnostic change has been opened:

- **Draft PR #13:** https://github.com/FakeGuru69/DJ-Mix/pull/13
- Branch: `diagnostic/persist-lifecycle-failure-reports`
- Based on PR #11's test branch; it does not target or modify `main`.
- Runner now writes a per-profile JSON report containing the thrown assertion/error, stack, profile (default / 44.1 kHz / 48 kHz / mobile 4×), browser/server diagnostics and timestamp.
- CI uploads those reports with an `always()` condition, so a failed lifecycle step should not discard its diagnostic evidence.
- No production DSP code, test thresholds or assertions are changed.

The diagnostic branch push triggered Actions run `53262293818`, which was in progress at this check. The next useful result is the uploaded JSON report from a failing profile. Until that arrives, the exact lifecycle assertion remains unknown. This is a deliberate observability improvement, not a claim that the underlying lifecycle failure has been fixed.

**CI caveat:** PR #11 / run `53260738554` and PR #12 / run `53261102089` were still reported as in progress in the latest poll, despite their lifecycle steps already showing failures. Their job-log downloads remained unavailable. Preserve their failure evidence and do not treat either workflow as green.

**Decision unchanged:** continue Stage 1 audio-engine verification only. Do not modify production DSP or begin detection/technique implementation based on an unidentified failure. Draft PRs remain unmerged; `main` untouched.


### 2 January 2027 — exact lifecycle disposal failure recovered from Actions logs

The GitHub Actions job-log endpoint is now returning the full logs for PR #11 and PR #12. This supersedes the preceding entries that said the exact lifecycle assertion was unavailable.

**PR #11 / run 53260738554 / head 8d1ad640924591db413b409a3d99b0f9710fef13:**
- The primary lifecycle profile fails at `scripts/verification/audio-engine-browser-entry.ts:1925`.
- The failing assertion is `transition and scrub fixtures both have live sources immediately before disposal`, with `activeSourceNodes.size === 1` when the test expects at least 2.
- The assertion runs immediately after `engine.startScrub(); engine.scrubMove(1.1);`.
- Source inspection shows `scrubMove()` creates a short-lived BufferSource, starts it, and schedules it to stop after 150 ms. The test's `createBufferSource` instrumentation correctly tracks started sources and removes them on disconnect.
- The immediately preceding manual-reverb fixture calls `engine.pause()` and does not resume the deck before the final scrub assertion. Pause stops the deck playback source. Therefore the old assertion's assumption that both a long-lived transition/deck source and the scrub source must be active is not established by the fixture setup. The one active source is consistent with the newly created scrub source alone.
- This is presently classified as a **test-fixture precondition defect**, not a demonstrated production disposal leak. The subsequent disposal assertion (all started BufferSourceNodes disconnected) is not reached, so disposal cleanup remains unverified by this run.
- Correct follow-up: make the fixture explicitly resume/establish a persistent deck source before starting scrub, assert that source is live, then start scrub and assert both are live; alternatively, if the intent is only scrub cleanup after pause, change the test description/precondition to require the scrub source alone and retain the post-disposal zero-active-source assertion. Prefer the first option if the stated goal is to test simultaneous deck + scrub disposal. Do not change production DSP to satisfy a test whose preconditions are false.

**PR #11 sample-rate and CPU profiles:** the 44.1 kHz, 48 kHz and 4× CPU lifecycle runs also fail at the same final source-count assertion (one active source), rather than at the old EQ baseline. The deck-output EQ PCM checks earlier in the run pass: low band at 80 Hz measures neutral 0.000 dB, +5.839 dB, −11.606 dB; mid at 1 kHz measures 0.000 dB, +5.998 dB, −11.987 dB; high at 10 kHz measures 0.000 dB, +5.849 dB, −11.630 dB (both channels within the existing tolerances). These measurements support the test-boundary correction, but do not yet establish all other lifecycle acceptance criteria.

**PR #12 / run 53261102089:** its branch is based on the pre-PR-11 diagnostics branch and does not contain the deck-output EQ tap correction. Its lifecycle failure remains the known `-2.499 dB` final-master expectation versus measured `-1.042 dB`. Do not compare this as evidence of a new engine failure; PR #12 must be rebased or its observer proposal evaluated on top of the corrected measurement branch before it can provide meaningful full-suite evidence.

**Next action:** make a narrowly scoped test-fixture correction on a branch based on PR #11, run the full browser suite, and inspect the durable per-profile reports being added by draft PR #13. Keep production audio code unchanged unless the corrected fixture exposes a genuine cleanup or lifecycle defect. Stage 1 remains open; PRs remain draft/unmerged and `main` untouched.


### 2 January 2027 — disposal-fixture correction and CI trigger audit

Draft PR #14 (`test/fix-disposal-scrub-fixture`, head `d093d4c84854545f38ee03528529c8c8c2bb8b80`) now explicitly resumes the paused deck before the final scrub/disposal check. It asserts the deck source is live, then asserts both deck and scrub sources are live, and retains the original post-disposal zero-active-source requirement. This corrects the test setup rather than changing production audio behaviour.

A CI trigger audit found the repository workflow's push allowlist did not include the PR #14 branch, and the workflow's pull_request trigger is restricted to PRs targeting `main`; PR #14 targets the PR #11 test branch. I added `test/fix-disposal-scrub-fixture` to the push branch allowlist in `.github/workflows/ci.yml` (commit `be92a403436672cfd7b709461d7ee38736bc1079`). The GitHub run list has not yet surfaced a verification run for that commit, so the test correction is **not yet CI-verified**. Investigate Actions trigger delivery before interpreting a missing run as a test result. Vercel preview deployment succeeded, but it is not a substitute for the browser audio-engine suite.

PR #13 run `53262293818` is still in progress. Typecheck, unit tests, build, Chromium setup, crossover render, raw PCM calibration, sample-copy-disabled PCM topology, and stable-readiness phrase-fade capture have passed. The observer comparison failed; the readiness A/B comparison is running. Lifecycle, sample-rate, 4× CPU and durable-report upload steps remain pending. The log storage endpoint again returned BlobNotFound, so no new exact observer failure detail or lifecycle JSON report is available yet.

**Next:** get the PR #14 branch through the actual repository CI workflow; then inspect the corrected lifecycle result and all profile reports. Keep observer continuity separate from PCM continuity, preserve the observer failure as diagnostic evidence, and do not relax PCM thresholds. Stage 1 remains unaccepted. No detection-engine or DJ-technique work is promoted. All PRs remain draft/unmerged; `main` untouched.


### 2 January 2027 — PR #14 CI is now executing the full browser verification path

A fresh poll of GitHub Actions run `53262641701` for PR #14 / branch `test/fix-disposal-scrub-fixture` confirms the CI trigger correction worked and the workflow has progressed beyond the earlier observer bottleneck.

**Newly completed successfully in this run:**
- TypeScript, unit tests and production build.
- Browser test runner and Chromium installation.
- Production crossover render.
- Bounded raw PCM capture calibration.
- Same-context production observer comparison under transition load.
- Production PCM topology with sample copying disabled.
- Production phrase-fade PCM capture after the stronger 1-second / 128-contiguous-callback readiness gate.

**Currently running:** the 20-context immediate / stronger-readiness / delayed-attachment A/B experiment (5 immediate, 10 gated, 5 delayed).

**Still pending after that experiment:** PCM/event-trace artifact upload, production engine lifecycle disposal, 44.1 kHz, 48 kHz and 4× CPU-emulation profiles. Therefore this is materially better evidence than the prior poll, but it is not yet a Stage 1 pass. In particular, the disposal fixture correction has not yet been exercised by the lifecycle step in this run.

The separate PR #13 run `53262293818` has reached the same readiness A/B step; its same-context observer comparison remains failed, while no final A/B summary, lifecycle result or diagnostic artifact is available yet. Do not conflate PR #13's failure with PR #14's observer pass: the runs are separate branches/heads.

The job-log download endpoint again returned a storage-level `BlobNotFound`, so this update relies only on GitHub's structured per-step status. No exact readiness A/B trial metrics are claimed.

**Decision:** continue to hold Stage 1 open. Keep the observer continuity result distinct from PCM capture integrity and from actual audible technique quality. Wait for PR #14 lifecycle and sample-rate/CPU profiles before deciding whether the disposal fixture is fixed. No production DSP changes, no acceptance-threshold relaxation, no detection/technique promotion. All PRs remain draft/unmerged; `main` remains untouched.


### 2 January 2027 — PR #14 lifecycle passes; PR #13 exposes a separate PCM capture gap

A further structured Actions poll and the available PR #13 job log provide two important, distinct results.

**PR #14 / run 53262641701 / head `be92a403436672cfd7b709461d7ee38736bc1079`:**
- Passed: TypeScript, unit tests, production build, browser runner/Chromium setup, production crossover render, bounded raw PCM calibration, same-context production observer comparison, sample-copy-disabled PCM topology, stable-readiness phrase-fade capture, 20-context immediate/strong-readiness/delayed A/B, PCM/event-trace artifact upload, and the real engine lifecycle/disposal test.
- 44.1 kHz profile is now running. 48 kHz and 4× CPU emulation remain pending.
- This is the first observed pass of the corrected simultaneous deck + scrub disposal fixture. It verifies the lifecycle step on this branch, but does not yet pass the complete multi-profile suite or Stage 1.

**PR #13 / run 53262293818 / head `5a63ecee1d84cff8136a68a18a7015d9a17d9692`:**
- The durable lifecycle diagnostic artifact was successfully uploaded (artifact ID `18450554527`; 66,501 bytes). The Actions job log now reveals an earlier failure in the production EQ PCM measurement, before the lifecycle fixture:
  `production low EQ PCM capture is contiguous (gain=0 dB, dropped=128)`
  at `measureProductionEqTone` in `scripts/verification/audio-engine-browser-entry.ts:1729`.
- This is one missing 128-frame render quantum in the bounded PCM capture. The log does not establish that the EQ filter produced incorrect audio; it establishes that this particular capture was not contiguous and must not be used as valid EQ response evidence.
- The same run's transition observer, sample-copy-disabled topology, stable-readiness phrase-fade capture, and 20-context readiness A/B steps completed successfully; lifecycle/default, 44.1 kHz and 48 kHz profiles failed downstream because the run was already marked failed by the earlier EQ capture gate. 4× CPU was still running when polled.
- This run is not equivalent to PR #14: PR #14 has since passed the lifecycle step and is still progressing through sample-rate profiles. The one-quantum EQ capture gap is therefore recorded as an intermittent/fixture-capture integrity failure pending reproduction, not diagnosed as a production EQ defect and not silently waived.

**Interpretation and next action:**
1. Keep PCM continuity as a hard validity condition. Never calculate or report an EQ dB response from a capture containing a dropped quantum.
2. Compare the failing PR #13 EQ capture's readiness/observer telemetry and PCM trace against PR #14's successful full lifecycle run artifacts. The PR #13 artifact `production-phrase-fade-pcm-and-trace` and diagnostic artifact `dj-engine-lifecycle-diagnostics` are retained by Actions; the log-download endpoint remains unreliable for some runs.
3. Wait for PR #14's 44.1 kHz, 48 kHz and 4× CPU results before considering the fixture correction or full suite accepted.
4. After sample-rate/CPU checks, add/verify bounded PCM assertions for audible echo/reverb wet output, loop periodicity/continuity and effect-tail decay, plus combined EQ+fade, echo+fade and reverb+loop cases. Control scheduling alone is not proof of audible tool quality.

**Acceptance remains:** Stage 1 open; audio engine first; no detection-engine or DJ-technique implementation promoted. Draft PRs remain unmerged and `main` remains untouched.


### 2 January 2027 — PR #13 diagnostic artifact inspected (all four lifecycle profiles)

Downloaded and inspected Actions artifact `dj-engine-lifecycle-diagnostics` (artifact ID `18450554527`) rather than relying only on the job summary. It contains four per-profile JSON reports:

- **Default, 44.1 kHz, 48 kHz:** all three reach the final disposal fixture and fail at the same old assertion: `transition and scrub fixtures both have live sources immediately before disposal (active=1)`. This confirms the PR #13 branch still contains the pre-PR-14 fixture precondition defect. It is not evidence that the production disposal cleanup leaks; the test stops before the post-disposal zero-active-source assertion. PR #14's later pass of this exact lifecycle step is the relevant correction evidence.
- **Mobile 4× CPU:** the report fails earlier in the production low-EQ PCM capture because it records `dropped=128`. This is a single missing render quantum in that captured PCM and invalidates that particular measurement. It must remain a hard capture-validity failure until explained or shown to be intermittent under controlled repeats. It is not by itself proof of a low-EQ filter response defect.
- In the default / 44.1 / 48 kHz profiles, the report records passing channel-EQ response checks on the deck-output tap, passing manual reverb tail-presence check, independent deck reverb-send ownership, equal-power crossfader checks, and extensive source-count bounds across repeated play/pause/seek cycles. The manual reverb wet RMS decays across the four observed windows (default: approximately 0.00295, 0.00221, 0.00141, 0.00055; 48 kHz: approximately 0.00267, 0.00200, 0.00135, 0.00055). Decay-shape thresholds are still diagnostic, not yet formal acceptance thresholds.
- The lifecycle JSON's final error strings identify the disposal fixture assertion explicitly for default/44.1/48, and the dropped-128 EQ capture explicitly for mobile 4×. The separate top-level job log's low-EQ dropped-128 message corresponds to the mobile 4× report, not a general failure across every sample-rate profile.

**Revised next actions:** first obtain PR #14's complete default/44.1/48/4× run result. If its mobile 4× EQ capture passes, repeat that profile enough times to distinguish a one-off scheduling gap from a reproducible load sensitivity; do not relax continuity checks. If it fails, instrument the PCM observer callback sequence and capture readiness at the exact missing quantum, and compare copy-enabled versus no-copy capture under the same CPU profile. Stage 1 remains open until the multi-profile suite and tool-specific audible PCM tests pass.


### 2 January 2027 — PR #14 standard and sample-rate lifecycle profiles pass

The latest structured poll of PR #14 run `53262641701` confirms the following steps are now completed successfully:
- Default Chromium production lifecycle/disposal.
- 44.1 kHz production lifecycle.
- 48 kHz production lifecycle.

The mobile CPU-emulation profile (4× throttle) is currently running. All earlier setup, crossover, PCM calibration, observer, no-copy topology, stable-readiness phrase fade, readiness A/B, and PCM/event-trace upload steps remain successful. This is the strongest Stage 1 lifecycle result so far, but the workflow is still in progress and Stage 1 remains open until the 4× profile and the separate audible-tool PCM acceptance matrix are complete.


### 2 January 2027 — production technique graph audit and PCM acceptance design

A source-level pass of `src/audio/djAudioEngine.ts` and the browser harness identifies exactly what the current Stage 1 browser test proves, and what it does not yet prove. This is a test-design addition; no production DSP was changed.

**Production graph facts confirmed**
- Each deck has its own channel EQ nodes, programme gain, equal-power crossfader gain, chopper gate, bass gain, delay send, transition reverb send and independent manual reverb send.
- Deck delay and reverb sends are fed from the deck filter branch, while programme output proceeds through deck gain → crossfader gain → chopper gate → shared live filter. The code comment explicitly intends FX tails to persist after deck gain cuts. This makes the routing point important: a fade test must separately observe dry programme and wet return, not assume a master-level fade removes the effect tail.
- The shared delay graph uses one DelayNode and feedback/filter path; each deck contributes through its own delay send. Existing echo timing is beat-derived and echo-out computes a finite tail schedule. Echo Freeze sets feedback and ramps the selected deck's delay send down over four beats.
- Standard loop uses the production transport restart path and a bounded supported bar-length set. Loop-roll/transition-loop sources are separately managed with audio-clock schedules and gain envelopes. Those mechanisms must not be conflated in tests.
- Manual reverb currently has production PCM evidence for a wet post-pause tail, and per-deck send independence. The four-window decay measurements are diagnostic only; no stable cross-browser decay acceptance band has yet been established.

**What the current harness genuinely verifies**
- Channel EQ: production public `setDeckEq()`, three bands, neutral/+6/-12 dB response, stereo channels, measured at a deck-output tap before the shared master chain; capture continuity is required.
- Manual reverb: production public per-deck send, independent deck ownership, wet-vs-dry post-pause PCM tail presence, and contiguous capture.
- Fade: stable-readiness production phrase-fade PCM capture and transition-observer trace are present. This is not yet a complete quantitative envelope test of every fade/crossfader mode or a test of wet-tail behaviour during a simultaneous fade.
- Echo and standard loop: their production scheduling/control code exists, but this harness does not yet demonstrate a valid wet echo PCM response or standard-loop PCM periodicity/edge continuity. A scheduled AudioParam change or a green technique-state assertion is not audible proof.

**Next PCM acceptance work (test-only branch, no DSP changes until a failing measurement demonstrates a production defect)**

1. **Echo / delay return.** Use a deterministic, short, broadband transient or tone burst in a test AudioBuffer. Set the public echo division to a known beat subdivision, silence the competing deck and other sends, capture the shared delay return/master with stable readiness, and verify:
   - the dry event is present at the expected time;
   - delayed energy appears at the calculated delay within a bounded tolerance derived from sample rate and render quantum;
   - at least the expected repeat is measurable, with feedback decay bounded and no runaway energy;
   - wet capture is contiguous, finite, non-clipping and free of a sustained DC offset;
   - after send returns to zero, the tail decays and no new repeats are injected.
   Test Echo Freeze separately from Echo Out: Freeze is a live pad gesture; Echo Out is a transition schedule with a different timing/ownership path.

2. **Standard loop.** Use a deterministic buffer with a known beat grid and non-identical samples around the candidate loop boundary. Start playback through public `playTrack()`, engage `toggleLoop()` at a known aligned position, and capture the deck output. Assert:
   - the selected loop window is within the decoded buffer and matches the supported musical length;
   - output phase/sample sequence repeats at the expected period;
   - boundary discontinuity is bounded against the unlooped reference and does not create a click-sized transient;
   - playback position remains bounded and the loop releases to the expected forward position;
   - PCM capture has zero dropped/duplicated frames.
   Do not substitute loop-roll source tests for this standard-loop test.

3. **Effect tail + fade.** Run a two-deck production phrase fade with an echo send on the outgoing deck. Capture the outgoing dry deck tap and wet return separately where possible. Assert dry programme follows the expected fade envelope, wet tail survives the deck-gain fade for its designed finite duration, then decays; the incoming deck remains free of unintended outgoing FX routing. Repeat with manual reverb.

4. **EQ + fade.** Apply a known EQ boost/cut to the incoming deck during the transition and verify the measured band response remains within its calibrated tolerance while both deck envelopes follow the transition schedule. This guards against shared-gain/EQ automation collisions.

5. **Reverb + loop.** Enable manual reverb on a looped deck and verify the loop's dry periodicity remains stable while the wet tail is continuous and bounded. This detects accidental FX re-triggering, stale sends, or discontinuities at each loop boundary.

**Measurement rules:** attach the PCM tap only after its stable-readiness gate; retain the hard `contiguous && droppedFrames === 0 && !limitExceeded` condition; record source start, capture arm frame, sample rate and expected AudioContext event times; use separate taps for deck pre-master response and shared post-FX return. A failed capture is a failed measurement, not a DSP pass/fail result. Keep the 4× CPU profile because it is the phone-chip stress proxy, but report it separately from normal sample-rate coverage.

**Current CI status at this update:** PR #14 run `53262641701` has passed the default, 44.1 kHz and 48 kHz lifecycle profiles. Its 4× CPU-emulation step remains `in_progress` on the latest poll. The run's last-updated timestamp has not advanced, so do not infer a result from elapsed wall time. The full Stage 1 gate remains open until a final workflow conclusion and the tool-specific PCM matrix above are evidenced.


### 2 January 2027 — PR #14 full CI passed, including 4× mobile CPU profile

Final Actions result for run `53262641701`:
- Run conclusion: **success**.
- Head: `be92a403436672cfd7b709461d7ee38736bc1079`.
- Default lifecycle/disposal, 44.1 kHz, 48 kHz and 4× CPU-emulated mobile profile all completed successfully.
- TypeScript, unit tests, production build, Chromium setup, crossover render, PCM calibration, same-context observer comparison, sample-copy-disabled PCM topology, stable-readiness phrase-fade capture, 20-context readiness A/B, and PCM/event trace upload all passed.

**4× profile evidence inspected in the actual job log**
- Mobile emulation: 390×844 viewport at 3× device scale, Chromium CPU throttle 4×, AudioContext 44.1 kHz.
- It passed the same public production-engine lifecycle suite, including the full three-band stereo EQ measurements with contiguous PCM captures and zero dropped frames.
- Echo Freeze wet tail remained measurable after Deck B dry output was cut: dry RMS 0.0000000, wet RMS 0.013973.
- Convolution reverb tail remained measurable after dry output was cut: dry RMS 0.0000000, wet RMS 0.002304.
- Rapid fader automation remained within the fixture's click-bound metric under the 4× profile (reported 4× interpolated peak 0.02500 in the checked fixture).
- Disposal completed with 242/242 AudioBufferSourceNodes disconnected exactly once, 15/15 oscillator/constant sources disconnected exactly once, 444/444 graph nodes disconnected, no late scheduled handoff, and engine-owned AudioContext closed.

**Interpretation:** the earlier PR #13 4× capture gap (one missing 128-frame quantum) was not reproduced in PR #14's successful 4× run. Do not erase the earlier failure; classify it as a prior invalid capture not reproduced in this run. The current CI now establishes a clean successful 4× run for the checked suite.

**Stage 1 status:** the full existing browser CI suite passes on PR #14. This is a major milestone, but not yet blanket proof that every DJ control is robust. The harness still needs a dedicated standard-loop PCM periodicity/boundary/release test and combined-technique PCM checks (especially EQ+fade, echo+fade, reverb+loop). Echo Freeze and convolution reverb tails are now evidenced under 4×; this does not automatically validate Echo Out or all echo divisions/feedback settings. Keep Stage 1 open until those missing audible acceptance cases are covered and reviewed. No production DSP changes were made in this verification turn.


### Follow-up harness inventory correction — existing Echo Freeze and loop-control coverage

A final source inspection of `scripts/verification/audio-engine-browser-entry.ts` (PR #14 head) refines the remaining-test list. The current harness already includes more non-PCM technique coverage than the earlier summary implied:

- It calls the public `setEchoDivision()`, `setEchoFeedback()`, and `setLoopRollRate()` APIs and checks their snapshots.
- It triggers Slip Roll and verifies scheduled production one-shot sources and their cleanup.
- It engages a one-bar standard loop, checks activation, checks that the start is on the locally aligned beat grid, and checks release when the same loop length is toggled again.
- It checks loop-bridge ownership of the outgoing production source and bounded loop state.
- It verifies technique-specific automation/source scheduling for loop_build, loop_tighten, intro_loop, loop_roll, dub_brake and other transition techniques.
- The production PCM portion separately verifies an Echo Freeze wet tail after dry output is cut, and the 4× log confirms it passes under CPU throttling.

**What is still missing is not basic loop activation/release or Echo Freeze existence.** It is audible, quantitative acceptance:
1. Standard one-bar loop PCM repeats with the expected sample period, has a bounded loop-edge discontinuity/click, and releases at the expected position. The current standard-loop assertions are state/grid/release checks, not a PCM waveform-periodicity check.
2. Echo Out's transition-scheduled wet signal is audible at the expected beat division, repeats/decays within its finite schedule, and remains correctly isolated from the incoming deck. Echo Freeze's wet-tail test does not substitute for Echo Out.
3. Quantified combined-operation PCM checks: EQ while fading, echo while fading, and reverb while looping. Existing separate EQ, fade, Echo Freeze and reverb checks do not prove these combinations remain clean together.

The earlier 5-item PCM acceptance plan should be read with this correction. Do not duplicate existing state checks; focus new engineering effort on the missing waveform-level proof. PR #14 full CI is green, but the complete Stage 1 audible-tool matrix remains open.


### 2 January 2027 — PR #15 adds the first waveform-level standard-loop test

Created draft PR #15: `test: verify standard loop PCM periodicity`, based on the successful PR #14 lifecycle branch (no production changes).

The new browser fixture:
- attaches the existing bounded `PcmCaptureTap` to the active deck's post-channel-EQ/chopper-gate output;
- waits for 32 consecutive stable AudioWorklet callbacks before the test starts;
- activates the public one-bar standard loop and checks its actual AudioBufferSourceNode loop window;
- lets the loop run for more than two periods to avoid measuring the initial filter/loop-start transient;
- captures more than two periods, requiring `ready`, `contiguous`, zero dropped frames and no capture-limit overflow;
- compares corresponding left/right samples one loop-period apart and requires normalized RMS period error below 5%;
- releases the loop through the public control after capture and preserves the existing state/grid/release assertions.

The 5% periodicity bound is a new test hypothesis, not a production audio threshold. It must be validated against the actual Chromium result and repeated across default, 44.1 kHz, 48 kHz and 4× profiles before acceptance. If it fails, inspect measured error and fixture readiness before changing the bound; do not weaken it just to get green.

CI workflow push allowlist now includes this test branch, and full Actions run `53264302531` is in progress. The PR remains draft/open/unmerged. No production DSP/audio routing was changed; `main` is untouched.


### Echo Out audit — implementation path and missing evidence (2 January 2027)

Source inspection of `src/audio/djAudioEngine.ts` and `src/audio/echoOutSchedule.js` confirms Echo Out is not the same operation as Echo Freeze:

- The transition starts the incoming deck at the transition's audio-clock start, ramps its programme gain from near-silence to 60% over 40 ms and then to its matched level over four incoming beats.
- The outgoing deck's dry programme gain is ramped down over half an incoming beat; its bass is removed over 0.35 beat and kick is cut.
- The outgoing delay send is scheduled to peak at 1.3, then close over half an incoming beat. The throw is scheduled one outgoing beat before the transition start (bounded by current context time).
- Delay feedback is held at the configured echo-feedback value for two incoming beats, then ramps to 0.05 by the eight-beat tail end.
- Delay division is derived from the incoming beat duration and selected echo division.

Existing browser coverage only verifies that Echo Out schedules its delay-send AudioParam and configures a positive delay time. Existing Echo Freeze PCM coverage proves that a wet echo tail can survive a dry crossfader cut, but does not prove Echo Out's particular throw timing, repeat interval, feedback envelope, decay, incoming-deck isolation, or absence of runaway feedback.

Proposed Echo Out PCM acceptance fixture (not yet implemented):
1. Use deterministic outgoing programme audio with a short isolated transient/burst and an incoming deck with a distinguishable continuous tone.
2. Capture outgoing pre-fader/deck output and shared wet-return/master output separately with the bounded PCM recorder; arm only after stable worklet readiness.
3. Execute a real public-API `echo_out` transition with a known incoming BPM and configured delay division. Record the AudioContext start frame and all scheduled automation times.
4. Confirm the outgoing dry signal reaches its scheduled fade/cut, while the wet-return signal contains repeat peaks at the selected beat subdivision after the dry cut.
5. Measure repeat-peak spacing against the configured delay time (allowing a small audio-clock/frame tolerance), and measure a finite declining tail through the scheduled eight-beat end.
6. Confirm incoming tone remains present and is not routed into the outgoing echo send; confirm outgoing send closes and feedback decays to its specified end value; confirm no sustained or increasing tail after the scheduled tail end.
7. Require contiguous PCM, zero dropped frames, complete capture and separate dry/wet evidence. Repeat at 44.1 kHz, 48 kHz and 4× CPU profile.

Important test design issue: the current delay is a shared bus, so the incoming deck's dry and wet contributions must be separated by routing/tap strategy or by an explicit controlled source fixture. A single master RMS measurement cannot prove outgoing/incoming FX ownership. Do not claim Echo Out acceptance from schedule snapshots or Echo Freeze alone.


### PR #15 CI progress — 2 January 2027

Replacement full run `53264386535` has advanced beyond the initial browser checks. Confirmed completed successfully in the latest Actions job record:
- TypeScript, unit tests and production build;
- Chromium installation and production crossover render;
- bounded raw PCM capture calibration;
- same-context production observer comparison under transition load;
- production PCM topology measurement with sample copying disabled.

At the latest poll, stable-readiness phrase-fade PCM capture was still running; immediate-vs-gated readiness comparison, artifact upload, lifecycle, 44.1 kHz, 48 kHz and 4× CPU profile had not yet completed. Therefore PR #15's standard-loop PCM result is still unverified. Do not infer it passed from earlier pipeline steps.

This run is materially stronger than a typecheck/build result: it has completed the real-browser capture and observer stages. Continue to wait for the full run and inspect the loop diagnostics/artifact before deciding whether the periodicity hypothesis is sound.


### Echo Out PCM fixture — routing decision and acceptance design (2 January 2027)

A source-graph review on the PR #15 test branch confirms a useful measurement boundary for a real Echo Out test:

- Each deck's `filter` node feeds its independent `delaySend` GainNode.
- Both sends feed the shared `DelayNode`; the shared chain is DelayNode → band-pass `delayFilter` → feedback GainNode (back to DelayNode) and wet output (to `liveFilter`).
- The deck dry path instead continues through programme gain → crossfader gain → chopper gate → `liveFilter`.
- Therefore a tap on the shared `delayFilter` output measures delay wet-return audio without mixing in the dry programme path. A second tap at the outgoing deck's `chopperGate` measures its dry deck output before the shared master.
- The delay feedback loop is shared, not independently instantiated per deck. The test must explicitly control both deck sends and begin from a flushed/known delay state; a master-output RMS alone cannot establish which deck caused a repeat.

Proposed deterministic production-API fixture:
1. Start from a stable AudioWorklet/PCM capture state and flush the delay line with feedback and both deck sends at zero.
2. Inject a known transient or short multi-tone burst into the outgoing deck's upstream filter path; inject a different continuous tone into the incoming deck's equivalent path. Keep both fixture signals bounded and ensure the incoming deck's delay send is zero.
3. Execute the real public `echo_out` transition at known outgoing/incoming BPM and selected echo division. Do not hand-schedule the production send/feedback envelopes in the test.
4. Capture contiguous stereo PCM at outgoing `chopperGate` and shared delay wet output (delayFilter output), recording sample rate, AudioContext frame/time, transition start, delay division and actual scheduled AudioParam events.
5. Assert the outgoing dry signal decays to the production fade/cut envelope; wet output has repeat peaks separated by the selected incoming-tempo delay within a sample-rate-derived tolerance; repeat energy decays over the finite scheduled tail; and there is no sustained/increasing feedback.
6. Assert incoming tone remains audible on its dry path while no incoming-origin signal is added to the outgoing echo. Use controlled signal identity / a separate reference capture or cross-correlation, not merely a positive wet RMS threshold.
7. Require stable worklet readiness, contiguous capture, zero dropped frames, no capture-limit overflow and complete capture. Repeat at 44.1 kHz, 48 kHz and 4× CPU emulation.

Important boundary: the wet-return tap is shared and can include residual energy from any prior send. The fixture must prove the delay bus has flushed before arming, and it must keep non-fixture sends disabled. If source separation cannot be made robust, the test should first validate the wet-return against an isolated outgoing-only reference capture, then run the incoming-isolation assertion separately. Do not loosen thresholds or call Echo Out verified based on Echo Freeze's existing tail test.

### PR #15 CI status — latest poll

Run `53264386535` remains `in_progress`. It has now passed the stable-readiness production phrase-fade PCM capture in addition to the previously recorded build, browser, PCM calibration, observer and no-copy topology stages. The immediate-vs-gated readiness comparison is currently running. Artifact upload, lifecycle, 44.1 kHz, 48 kHz and 4× CPU checks remain pending. The standard-loop periodicity result is still not verified until the run completes and its diagnostics are inspected.


### PR #15 CI checkpoint — 2 January 2027, 15:14 Singapore time

A fresh poll of Actions run `53264386535` (head `40a9457193ba16d8f4665caea5045820bf173503`) confirms the run remains `in_progress`. The following job steps are now completed successfully: TypeScript, unit tests, production build, browser runner/Chromium setup, production crossover render, bounded PCM capture calibration, same-context production observer comparison under transition load, no-copy PCM topology measurement, and stable-readiness production phrase-fade PCM capture. The immediate-vs-gated readiness comparison (5 immediate, 10 gated, 5 delayed contexts) is currently running. PCM/event artifact upload, lifecycle, 44.1 kHz, 48 kHz and 4× CPU-emulation steps remain pending. The standard-loop periodicity result is not yet available and must not be reported as passing.

**Interpretation / next action:** this is progress in the test harness and phrase-fade evidence, not proof of the standard-loop periodicity assertion. Wait for the readiness comparison and later steps; if the run fails, inspect the exact failed step and raw log before changing code. If it succeeds, inspect the uploaded PCM diagnostics and confirm the loop's measured period error at each profile. Keep the proposed 5% bound unchanged unless a controlled reference fixture demonstrates that the metric itself is biased.

**Echo Out implementation constraint:** the production graph has separate per-deck delay sends but a shared delay/feedback/return bus. The next test must avoid confusing a shared wet-return measurement with per-deck ownership. Prefer two controlled captures (outgoing-only reference, then incoming-isolation trial) if cross-correlation cannot reliably identify both sources in one simultaneous capture. This is test design only; do not change production routing merely to simplify measurement.

### PR #15 CI stall and Echo Out schedule source audit — 2 January 2027

A subsequent poll still reports Actions run `53264386535` as `in_progress`, with its readiness A/B comparison still marked `in_progress` and all later steps pending. The run's `updated_at` remains `2027-01-02T07:10:08Z` despite repeated polls. Attempting to retrieve the current job log returned GitHub's temporary-log-storage `BlobNotFound` (404), so there is no newer raw output to inspect. Treat this as a stalled/undeliverable CI run, not a pass and not evidence of a loop defect. Next action is to determine whether GitHub has terminated the runner; if the run remains stuck, cancel/re-run only after confirming its state and preserving the exact head SHA. Do not push speculative test changes or relax the periodicity threshold to unstick it.

A direct source audit of the production `echo_out` branch confirms the relevant schedule values are actually applied to AudioParams: delay time uses the selected incoming-tempo division; feedback is set to the configured value at the throw and transition start, held through two incoming beats, then linearly reduced to 0.05 at the eight-beat tail end; outgoing delay send rises to 1.3, is held at transition start, then closes over half an incoming beat; outgoing dry gain falls to 0.0001 over half an incoming beat; incoming dry gain rises to 60% over 40 ms and reaches its target over four incoming beats. The test must assert rendered output against the *selected* echo division (not assume one beat), since `resolveEchoDelaySeconds(newBeat, this.echoDivision)` is used in the Echo Out branch. This is source-level schedule confirmation only; it is not audible/PCM acceptance.

The Echo Out fixture remains the next test-only task after the loop CI status is resolved. Measure outgoing dry at its deck `chopperGate` and wet return at `delayFilter`; keep the incoming deck's send disabled for the outgoing-tail trial, then run a separate incoming-isolation trial after confirming the shared delay line is flushed. Preserve zero-drop contiguous PCM gates and repeat at both sample rates and 4× CPU.


### PR #15 readiness A/B CI hang — root cause found and bounded

Inspection of `run-production-transition-pcm-readiness-ab.mjs` explains why Actions run `53264386535` sat in one step: it launches 20 Chromium/Vite trials sequentially, but the parent previously had no per-child timeout. Each child runner itself waits up to 90 seconds for the browser fixture, so a hung child could hold the whole job until the 20-minute workflow timeout; 20 sequential 90-second waits alone would total 30 minutes before setup/teardown. This is a test-harness orchestration defect, not an audio-engine or loop-periodicity failure.

On PR #15, added a 30-second timeout per A/B trial. A timed-out child receives SIGTERM and then SIGKILL after a 3-second grace period; timeout status is included in each trial record and in the per-condition summary. The experiment still runs all 20 ordered trials and retains its existing hard acceptance conditions: every trial must return metrics and a trace, and every transition window must be contiguous. A timeout is reported as a failed/incomplete trial; it is not silently skipped or counted as a pass. This caps the worst-case A/B loop at roughly 10 minutes plus process startup/cleanup, leaving room inside the 20-minute job for downstream lifecycle and sample-rate checks. Commit: `1f8df4ca9c4b6d5a086814163752d46a835cbd70`.

The original run remains unresolved/stalled and is not retroactively considered a pass. The new commit triggers a fresh CI run; inspect that run's actual logs and artifacts before claiming standard-loop periodicity acceptance.


### PR #15 corrected-run checkpoint — 2 January 2027

The bounded-trial fix is on PR #15 head `1f8df4ca9c4b6d5a086814163752d46a835cbd70` and triggered Actions run `53265156797` (run 2238). Latest poll: dependency installation, TypeScript, unit tests, production build and browser-runner installation passed; Chromium installation was in progress. The readiness A/B experiment and loop PCM fixture have not yet run in this attempt. This is not an acceptance result.

The 30-second child timeout is shorter than the browser fixture's 90-second internal wait. A hung trial becomes a visible failed/incomplete trial; all 20 ordered trials remain scheduled, and the final gate still fails if any metrics, trace or contiguous transition-window evidence is missing. No periodicity threshold was changed.

Current source audit of `resolveEchoOutSchedule`: `throwAt` is bounded by contextNow and one outgoing beat before transition start; send peaks 20 ms after throw and closes half an incoming beat after transition start; feedback holds for two incoming beats; tail ends after eight incoming beats. Delay time is resolved separately from the selected echo division and incoming beat. This remains source-level evidence only; Echo Out rendered PCM is still untested. Keep separate outgoing dry and shared wet-return measurements; a master RMS cannot establish per-deck ownership.


### PR #15 corrected CI run — observer checkpoint (2 January 2027)

Fresh run `53265156797` on head `1f8df4ca9c4b6d5a086814163752d46a835cbd70` has now passed the previously troublesome **same-context production observer comparison under transition load**. This is direct workflow-step success after the per-child readiness A/B timeout fix. The next step, production PCM topology measurement with sample copying disabled, is currently in progress. Phrase-fade capture, readiness A/B, artifact upload, lifecycle, 44.1 kHz, 48 kHz and 4× CPU checks remain pending. The run has not completed and the standard-loop PCM diagnostics have not yet been produced; do not infer loop acceptance from the observer comparison.

The step order matters: the observer comparison is a separate timeline-only diagnostic and is not the standard-loop waveform capture. Keep the distinction in reporting. Continue to inspect the actual run state and final artifact before changing the 5% periodicity gate or treating Stage 1 as complete.


### PR #15 CI polling note — stable-readiness capture (2 January 2027)

Run `53265156797` remains reported as `in_progress`. The same-context observer comparison and no-copy PCM topology steps are completed successfully. The next step, stable-readiness phrase-fade PCM capture, remains `in_progress`; readiness A/B and all later lifecycle/sample-rate/mobile checks remain pending. Repeated GitHub job polling has not advanced the step state, and the job-log endpoint currently returns an unavailable/missing log blob, so there is no defensible evidence yet to classify this as a test failure or success. Do not infer a hang solely from the absent log endpoint. Next action is to poll the run again; if it completes or fails, inspect its artifacts/logs before changing the harness. No thresholds have been relaxed and no production DSP code changed.


### PR #15 strict phrase-fade capture failure surfaced (2 January 2027)

The same CI run `53265156797` has advanced: step 14, **stable-readiness phrase-fade PCM capture (1s warm-up + 128 contiguous callbacks)**, is now marked failed. Earlier checks remain successful: typecheck, unit tests, production build, Chromium install, crossover render, bounded PCM calibration, same-context observer comparison, and no-copy PCM topology. The workflow proceeds to the 20-trial immediate/gated/delayed readiness A/B step, which is currently running. No artifacts are available yet and the job-log download currently returns BlobNotFound, so the failure's exact assertion/error is not recoverable from the current API response. Treat it as a real failed strict gate, not as a pass and not yet as a diagnosed DSP defect. The A/B step may provide useful independent evidence; after it finishes, retrieve artifacts/logs and diagnose the failing capture's retained metrics/error before modifying test setup. Do not weaken continuity checks or alter production DSP based on this incomplete evidence.


### Follow-up review: loop PCM fixture and readiness A/B (2 January 2027)

Reviewed the committed standard-loop PCM test in `scripts/verification/audio-engine-browser-entry.ts`. It attaches the bounded PCM tap to the active deck's post-channel-EQ/chopper-gate output, waits for 32 stable callbacks, activates the public one-bar loop control, waits more than two loop periods, and captures slightly more than two periods. It refuses invalid/non-contiguous/overflowed captures, compares stereo samples one period apart, and uses fractional-period interpolation to avoid a systematic one-frame phase error at sample rates where the bar length is fractional. The 5% normalized-RMS criterion is still an unvalidated acceptance threshold until a clean reference/browser baseline is available; do not weaken it to make CI green. This test proves periodicity only, not click-free loop-boundary quality, beat-grid correctness across varied BPMs, or slip/roll behavior.

Readiness A/B remains sequential: 20 fresh Chromium trials, each child bounded at 30 seconds (plus a 3-second termination grace). The current CI step is still marked in progress; step 14 remains failed; no artifacts are listed; job-log retrieval returns BlobNotFound. Since the workflow run's updated timestamp has not advanced, classify this as a likely stalled/slow experiment requiring diagnosis, not as a completed result. Next obtain run logs/artifacts when available; if the step eventually fails, inspect each trial's exit/timedOut/metrics/trace and separate browser startup failures from capture gaps. Do not alter the production engine or relax continuity gates before that evidence.


### Readiness A/B runner observability correction (2 January 2027)

Reviewed `run-production-transition-pcm-readiness-ab.mjs` and its child browser runner. The experiment executes 20 fresh Chromium trials sequentially (five immediate, ten 1s/128-callback gated, five delayed-attach). Each child has a 30-second parent timeout plus a 3-second SIGTERM-to-SIGKILL grace period, so the theoretical worst-case trial wall time is about 11 minutes before setup/teardown overhead. The workflow had no explicit per-trial start line, so a slow first trial could look like a frozen step even while the process was legitimately inside its timeout. Added `READINESS_AB_TRIAL_START` before each spawn and elapsed milliseconds/port in each completion record. This is test-runner observability only: trial order, timeout, 20-trial count, PCM continuity gates and experiment pass conditions are unchanged. Commit: `d38df564d32bb09a964e0c0f9e98e272d50ebb07` on PR #15 branch. Existing run `53265156797` uses the prior commit and cannot validate this logging change; its A/B step remains in progress with no artifacts/logs available. A new CI run is needed to exercise the updated runner after the current run resolves.


### Phrase-fade failure and readiness experiment evidence recovered (2 January 2027)

Recovered artifact `production-phrase-fade-pcm-and-trace` from Actions run `53265156797` (artifact ID `18452756072`). The primary phrase-fade fixture did not fail on its scheduled transition-window waveform: that window is frame-aligned and contiguous (170,710 stereo frames, 3.87098 s; peak 0.70584; RMS 0.07927). It failed the stricter full-capture callback timeline because the recorder observed one armed callback frame overlap/regression, and the full capture also had one 128-frame gap at absolute frames 558,592–558,720. Therefore the full capture is invalid for whole-recording continuity, while the isolated scheduled transition window remains contiguous; neither result alone proves a DSP/phrase-fade sound defect. Preserve both findings and do not weaken the whole-capture gate.

The paired readiness A/B run was cancelled when the newer push superseded it; it did not complete all 20 trials and must not be reported as a completed experiment. Artifact evidence contains only five immediate, five gated, and two delayed trials. Immediate: 1/2 complete full-capture continuity passes; gated: 5/5 passes; delayed: 2/2 passes. All 9 available trials had contiguous scheduled transition windows and no PCM limit overflow. One immediate trial failed with 384 dropped frames at frames 34,176–34,560; the other passed. These small, incomplete samples are suggestive that stronger readiness/attach delay may reduce startup capture gaps, but are insufficient to establish a reliable condition comparison. Also note one primary phrase-fade run had an armed callback overlap despite a separate transition-window capture being contiguous. Next experiment must complete all 20 trials and report whole-capture gaps, callback overlaps, and transition-window continuity independently. No DSP or thresholds changed.


### New readiness-logging CI run — phrase-fade still fails strict whole-capture gate (2 January 2027)

Run `53265735079` on PR #15 head `d38df564d32bb09a964e0c0f9e98e272d50ebb07` confirms the new per-trial start/duration logging code is in the workflow. Typecheck, unit tests, production build, browser setup, crossover render, PCM calibration, observer comparison and no-copy PCM topology passed. Stable-readiness phrase-fade capture PASSED on this new run; the 20-trial readiness A/B step is currently in progress. This is a meaningful improvement over the prior run's failed capture, but it is one successful strict capture, not yet full Stage 1 acceptance. At the latest poll, no new artifacts are listed and job-log retrieval returns BlobNotFound. Do not infer the exact cause of this new failure from the prior run's artifact; its trace is a different execution. The recovered prior artifact establishes a concrete capture-integrity issue (one armed callback overlap and one 128-frame full-capture gap) while its scheduled transition window itself was contiguous. Keep the hard continuity gate. The earlier A/B artifact was incomplete (12/20 trials) because its run was cancelled after supersession; its observed immediate 1/2, gated 5/5, delayed 2/2 full-capture passes are exploratory only. Next inspect the fresh run's artifact and complete all 20 trials before drawing conclusions about readiness gating. No production DSP or acceptance thresholds changed.


### Latest PR #15 polling checkpoint — phrase-fade recovered, A/B still active (2 January 2027)

At the latest poll, Actions run `53265735079` remains `in_progress` on head `d38df564d32bb09a964e0c0f9e98e272d50ebb07`. Step 14 (stable-readiness phrase-fade PCM capture) is now **success**. Steps 1–14, including typecheck, unit tests, production build, crossover rendering, PCM calibration, observer comparison and no-copy topology, are successful. Step 15 (20-trial immediate/gated/delayed readiness A/B) remains active. No artifact is listed yet; job-log retrieval currently returns BlobNotFound while the job is active. The A/B runner's 20 trials are sequential and individually bounded at 30 seconds plus a 3-second termination grace, so its theoretical child-timeout ceiling is about 11 minutes plus setup/teardown. Do not label the step stalled solely from missing live logs or the run's unchanged update timestamp; poll for completion and inspect its summary/artifact. If it fails, use per-trial exit/timedOut, capture metrics, callback gap/overlap counts and transition-window continuity to distinguish startup readiness from armed-capture integrity. No source, DSP, or acceptance-threshold changes made at this checkpoint.


### Readiness A/B runner hardening — process-tree timeout and incremental evidence (2 January 2027)

The 20-trial readiness A/B step in run `53265735079` remained active without live logs or artifacts for an extended period after the single stable-readiness phrase-fade capture passed. The experiment runner spawned a Node browser-test child with piped stdout/stderr and killed only that child on timeout. A Chromium descendant retaining inherited pipes could prevent the parent's `close` event and therefore prevent the sequential experiment from advancing or uploading artifacts. This is a harness-level hang hypothesis supported by the process topology, not a confirmed root cause for that particular run.

PR #15 now changes the A/B runner to launch each child in a detached process group and terminate the complete group with SIGTERM/SIGKILL. It adds a hard finalization fallback so a missing `close` event cannot block the parent forever. Each completed trial is appended immediately to `readiness-ab-progress.jsonl`, preserving condition, elapsed time, timeout/exit status, capture metrics, callback gap/overlap counts, transition-window continuity and bounded stdout/stderr. Thus a later trial timeout or experiment failure still leaves prior trial evidence for the always-run artifact upload. The original 20-trial order, 30-second child timeout, 3-second SIGKILL escalation, capture thresholds and transition-window integrity gate are unchanged. No production DSP changes.

Commits: `9f9d0f3731c8894be49f2303aea72a4514cb5493` (process-group cleanup and bounded finalization), `488738679609bd8a824f02786e45e00ea023bb91` (newline-delimited incremental trial records). CI run `53266379577` is active on the latest commit. Earlier run `53265735079` was cancelled by the subsequent push before its A/B experiment completed; its phrase-fade step 14 had passed, but it did not establish A/B results or complete Stage 1. Inspect the new run's artifacts and per-trial JSONL before changing readiness policy.


### Echo Out: production source audit and missing audible acceptance (2 January 2027)

A fresh review of `src/audio/djAudioEngine.ts` confirms the production `echo_out` branch does more than set a delay: it derives delay time from the incoming track BPM and selected echo division; schedules the outgoing deck's delay send to peak at the transition; holds feedback at the configured `this.echoFeedback` through the two-incoming-beat hold window; ramps feedback down to 0.05 by the eight-incoming-beat tail end; cuts outgoing dry gain over half an incoming beat; and starts/rises the incoming deck. The graph is a shared delay bus: each deck has its own `delaySend`, both feed one DelayNode → band-pass filter → feedback loop, with wet return routed to the shared live filter/output. The schedule resolver currently fixes `feedbackStart: 0.62` in its returned object, while the production branch uses the engine's `this.echoFeedback` value; do not describe that resolver field as the effective configured feedback without checking its caller.

The existing browser engine test for `echo_out` is not an audible acceptance test. It only asserts that the delay node and feedback node exist and that delayTime is positive. Existing Echo Freeze PCM evidence does not substitute for Echo Out: its trigger, send envelope, feedback timing and outgoing/incoming ownership are different. Therefore Echo Out remains unverified at the rendered-audio level.

Next test should use production public transition controls and deterministic two-deck source material, not hand-authored replacement automation:
1. Flush the shared delay bus with both deck sends and feedback at zero; wait for residual wet energy to fall below a measured noise floor.
2. Run a known outgoing transient/tone and incoming distinct signal through the public `echo_out` plan with fixed BPMs and echo division.
3. Capture outgoing dry at the post-channel-EQ deck tap and wet return at the delay-filter/wet-return tap. Check outgoing dry fade, first repeat timing against the selected incoming-beat subdivision, repeat decay/finite tail, and absence of runaway feedback.
4. Verify the incoming deck is not unintentionally injected into the outgoing tail. Because the delay bus is shared, use separate controlled captures/correlation with identifiable source signals; master RMS alone cannot establish ownership.
5. Require stable AudioWorklet readiness, contiguous PCM, zero dropped frames, no overflow; repeat at 44.1 kHz, 48 kHz and the existing 4× CPU-emulated profile.

Do not alter production routing just to make the test easier. First establish whether the existing test harness can observe both deck dry output and the shared wet return without changing production graph behavior. No production DSP or acceptance thresholds were changed in this audit.


### Latest CI checkpoint for hardened A/B runner

Run `53266379577` on PR #15 commit `488738679609bd8a824f02786e45e00ea023bb91` has now passed steps 1–13, including typecheck, unit tests, production build, Chromium installation, crossover rendering, bounded PCM calibration, same-context observer comparison, and production PCM topology measurement with sample copying disabled. Step 14 (stable-readiness phrase-fade PCM capture, 1s and 128 contiguous callbacks) is currently active; the 20-trial A/B is step 15 and has not started. This is progress, not a completed Stage 1 gate. Continue polling; inspect artifacts and all downstream lifecycle/sample-rate/4× CPU steps before making acceptance claims.


### Hardened runner validation checkpoint — phrase-fade capture passed; A/B underway (2 January 2027)

CI run `53266379577` on PR #15 head `488738679609bd8a824f02786e45e00ea023bb91` has now completed the stable-readiness phrase-fade PCM capture (step 14) successfully. The next 20-trial readiness A/B step (step 15) is active. It has not yet completed; no artifacts are available while it runs, so individual trial metrics and the JSONL incremental record have not yet been inspected. This is the first validation of the hardened A/B runner in CI, but it is not yet evidence that all 20 trials complete or that a particular readiness policy is superior. Steps 16–20 (artifact upload, lifecycle, 44.1 kHz, 48 kHz and 4× CPU profile) remain pending. Keep Stage 1 open until the run completes and artifacts are reviewed.


### Standard-loop acceptance: periodicity is necessary, not sufficient

The PR #15 one-bar loop PCM check compares stereo waveform samples one loop period apart after two settled wraps and requires normalized RMS error below 5%, with fractional-frame interpolation. This establishes repeatability of the captured periodic waveform if the capture is contiguous; it does not establish that the loop boundary itself is click-free. A source can repeat exactly and still click identically on every wrap if the last sample and first sample are discontinuous.

Recommended next diagnostic (initially report-only; do not invent a pass threshold): identify each wrap boundary in the captured PCM using the known AudioBufferSourceNode loop period and audio-clock frame origin. Measure per-channel absolute sample jump across the boundary, short-window RMS/peak around the boundary, and compare these with the distribution of ordinary adjacent-sample differences away from the boundary (e.g. median, p95, p99 and max). Keep the existing periodicity, capture-contiguity and zero-dropped-frame gates. Use representative musical material including sustained tones, transients and vocal tails; test both zero-crossing and non-zero-crossing loop endpoints. Establish acceptable bounds against a controlled reference / listening-verified fixture before making this diagnostic a hard gate. Also test activation/release click transients separately; periodicity does not cover those control edges.

This is a measurement proposal only. No loop DSP, fade, threshold or acceptance result is changed by this note.


### Echo Out: production schedule audit (source-level, not audible acceptance)

A fresh line-by-line audit of the `echo_out` branch in `src/audio/djAudioEngine.ts` confirms the production path currently:

- Resolves delay time from the incoming track beat and selected `echoDivision`; invalid timing aborts the transition.
- Starts incoming playback at transition time, ramps incoming deck gain to 60% over 40 ms, then to its target over four incoming beats.
- Sets the shared delay feedback to the configured `this.echoFeedback` at the throw and transition start, holds it through `feedbackHoldUntil`, then ramps it to the schedule's `feedbackEnd` at the tail end.
- Opens the outgoing deck delay send to `sendPeak`, holds it at transition start, then closes it by `sendEnd` (half an incoming beat after transition start).
- Reduces outgoing bass over 0.35 incoming beats and outgoing dry deck gain over 0.5 incoming beats; the scheduled tail end is the transition's `endAfter`.

This confirms the intended automation exists in source, but not that the browser renders the intended repeats, decay, or isolation. The generic schedule test currently checks only that a delay node and feedback node exist and delay time is positive. It is not an audible acceptance test. In particular, do not infer outgoing-only ownership from the schedule: the delay bus is shared, so the PCM fixture must explicitly flush it and prove incoming programme material does not contaminate the outgoing echo tail. Echo Freeze measurements are not a substitute for this technique.

Proposed Echo Out fixture remains: deterministic outgoing-only burst; capture outgoing dry deck tap and wet delay-return tap; execute the public `echo_out` transition; assert delay spacing against selected subdivision, finite decaying wet repeats, outgoing dry attenuation, and bounded tail; flush and repeat with incoming-only signal to verify isolation. Keep contiguous/zero-drop/ready/overflow gates and repeat at 44.1 kHz, 48 kHz and 4× CPU. No production code or acceptance thresholds changed.


### CI polling checkpoint — A/B remains active; do not supersede the run

At the latest poll on 2 January 2027, GitHub still reports run `53266379577` on PR #15 head `488738679609bd8a824f02786e45e00ea023bb91` as `in_progress`, with the same last-updated timestamp `2027-01-02T07:29:51Z`. Steps 1–14 remain successful; step 15 (20-trial immediate / gated / delayed readiness A/B) remains active; artifact upload and steps 17–20 remain pending. Job logs currently return BlobNotFound and no artifacts are listed. The run has not reported a failure or completion.

The hardened runner's explicit per-trial timeout is 30 seconds, followed by 3 seconds before SIGKILL and a further 6 seconds before forced finalization. For 20 sequential trials this gives a rough upper bound of 13 minutes of trial timeout handling, plus browser/server setup, teardown and report writing. An unchanged timestamp or absent live logs alone does not prove a deadlock. The next reliable checkpoint is the actual job/run conclusion or the workflow-level timeout. Do not push to PR #15 while this run is active because a new head would cancel/supersede the evidence collection. If it eventually fails, inspect its uploaded JSONL progress file and per-trial stdout/stderr before changing the harness again.

No new test pass is claimed here. No production code, test thresholds, or CI configuration changed in this checkpoint.



### CI checkpoint — readiness A/B, lifecycle and sample-rate steps completed; 4× CPU profile active (2 January 2027)

GitHub Actions run `53266379577` on PR #15 head `488738679609bd8a824f02786e45e00ea023bb91` has advanced beyond the previous A/B checkpoint. The latest job-step report shows steps 1–19 completed successfully: typecheck, unit tests, production build, Chromium setup/render, bounded PCM calibration, observer comparison, no-copy topology measurement, stable-readiness phrase-fade capture, the 20-trial immediate/gated/delayed readiness comparison, transition PCM/event-trace artifact upload, lifecycle exercise, and the 44.1 kHz and 48 kHz runs. Step 20, the 4× CPU-emulated mobile profile, is still `in_progress`; the overall workflow remains `in_progress` with no conclusion yet.

One artifact is currently listed: `production-phrase-fade-pcm-and-trace` (about 79.9 MB). Workflow job-log retrieval still returns a temporary BlobNotFound response while the job is active. The A/B step itself reports success, but its individual trial metrics and the separate JSONL progress artifact have not yet been inspected; therefore do not yet claim that every trial met all capture criteria or that one readiness mode is superior. The current artifact listing is not evidence of the standard-loop PCM periodicity result unless that result is explicitly present in the artifact contents or job summary.

Next actions after the run concludes: inspect the complete job log and all uploaded artifacts; verify all 20 A/B records, per-condition trial counts, timeout/exit status, contiguous frame counts, dropped frames, callback gaps/overlaps and transition-window continuity; inspect phrase-fade PCM/event trace; and verify the 4× CPU step. Then record the actual standard-loop periodicity metric and any failure reason. Keep Stage 1 open until the remaining audible acceptance gaps (notably standard-loop boundary clicks and Echo Out PCM behavior) are addressed. No production DSP or acceptance thresholds changed in this checkpoint.



### Echo Out PCM fixture feasibility audit — existing test harness can observe the production wet return (2 January 2027)

A targeted inspection of the current PR #15 browser harness and production graph identifies a low-disruption route for the missing Echo Out audible test:

- The current `echo_out` schedule case in `scripts/verification/audio-engine-browser-entry.ts` (around lines 452 and 527–530) checks only that the production delay and feedback nodes exist and that delay time is positive. The surrounding extended-technique harness aborts the transition after roughly 25 ms, so it cannot establish audible repeat timing or tail behavior.
- The production graph in `src/audio/djAudioEngine.ts` creates a shared DelayNode, band-pass `delayFilter`, feedback GainNode, and `liveFilter`. The verified connections are DelayNode → delayFilter; delayFilter → delayFeedback → DelayNode; and delayFilter → liveFilter. Each deck's delaySend feeds the shared DelayNode.
- The browser harness already accesses private engine internals via a narrow test-only structural cast (for example `delayFeedback`, per-deck `delaySend`, and `liveFilter`). It already uses `PcmCaptureTap.attach(ctx, sourceNode, options)` on production graph nodes. Therefore a wet-return PCM observer can attach directly to the production `delayFilter` without adding a production node, changing routing, or tapping only the post-master mix.
- The existing Echo Freeze / reverb diagnostic uses AnalyserNodes and timed RMS windows. For Echo Out, prefer the existing PCM capture tap so repeat intervals, transient peaks, decay envelope, and capture continuity can be measured from actual rendered samples. Keep a separate outgoing deck tap at its post-channel-EQ `chopperGate` to verify dry attenuation. Since both deck sends share one delay bus, source isolation must be demonstrated with distinct controlled signals and a flush/noise-floor check; a wet-return tap alone cannot identify which deck injected a repeat.
- The manual-reverb PCM fixture provides a nearby lifecycle pattern: zero both deck delay sends and shared feedback, wait for residual energy to flush, assert the observer is ready, start capture, run the production send/transition, then inspect captured samples and dispose the tap in `finally`.

Proposed next implementation after the current PR #15 run is complete: add a separate test-only Echo Out PCM fixture that (1) flushes both sends and feedback and measures residual wet noise floor; (2) establishes deterministic outgoing-only content; (3) attaches contiguous, stable-readiness PCM taps at outgoing `chopperGate` and shared wet `delayFilter`; (4) calls the public production transition API with a fixed incoming BPM and echo division; (5) measures first-repeat timing against the configured beat subdivision, subsequent repeat decay/finite tail, and outgoing dry attenuation; and (6) repeats with incoming-only identifiable content to detect unintended injection into the outgoing echo. Avoid a hand-built replacement delay schedule. Preserve hard capture-validity gates (ready, contiguous, zero dropped frames, no overflow). Repeat sample-rate and 4× profile only after the base fixture is deterministic.

This is a harness-feasibility audit, not an audible acceptance result. No production graph, DSP, or threshold changed.


### Completed CI evidence review — PR #15 run 53266379577 (2 January 2027)

The previously active run has completed successfully. GitHub reports conclusion `success`; all 20 workflow steps completed, including typecheck, unit tests, production build, Chromium checks, readiness A/B, artifact upload, lifecycle, 44.1 kHz, 48 kHz, and the 4× CPU-emulated mobile profile. This is a CI pass for the tested fixtures, not blanket Stage 1 acceptance.

The uploaded `production-phrase-fade-pcm-and-trace` artifact (79.9 MB) was downloaded and inspected. Its `readiness-ab-summary.json` contains all 20 trials and no timeouts:

| Capture mode | Trials | Full armed-capture integrity passes | Transition-window integrity passes |
|---|---:|---:|---:|
| Immediate attach | 5 | 0/5 | 5/5 |
| 1 s + 128 contiguous callback readiness gate | 10 | 10/10 | 10/10 |
| 3 s delayed attach | 5 | 2/5 | 5/5 |

All 20 scheduled transition windows are 170,710 frames (3.870975 s) and have zero gaps. However, the full armed capture is materially different: immediate mode has 2,304 dropped frames across five trials (one 512-frame gap in each trial); delayed mode has 1,536 dropped frames across three of five trials; the gated mode has zero armed gap frames, zero armed gap callbacks, and 10/10 full-capture integrity passes. No armed overlaps were reported.

Interpretation: the stronger readiness gate is supported for *full armed-capture continuity* in this Chromium experiment. The A/B workflow's overall pass is weaker than that statement because its explicit success gate is transition-window integrity, which passed even in immediate and delayed modes despite their full-capture gaps. Do not describe all three modes as equivalent, and do not infer physical speaker/output continuity from worklet PCM. The experiment does not establish that a one-second delay is universally necessary across browsers/devices; it establishes the observed result under this fixture/runtime.

The production phrase-fade transition window was present and complete in every trial. The artifact is useful evidence for test-observer readiness, but this experiment is not a comprehensive listening test or acceptance of all fade types.

The production standard one-bar loop PCM fixture also passed in the same run at both tested sample rates:
- 48 kHz: period 1.9355 s / 92,903.23 fractional frames; capture 195,328 frames, zero dropped frames; normalized RMS periodicity error 0.0265 (2.65%).
- 44.1 kHz: period 1.9355 s / 85,354.84 fractional frames; capture 179,072 frames, zero dropped frames; normalized RMS periodicity error 0.0247 (2.47%).
Both are below the existing 5% periodicity criterion. This supports steady-state periodic repeat under the fixture; it does **not** prove click-free loop entry/exit or transient-free boundaries. The boundary transient diagnostic remains outstanding and no new threshold is proposed.

Other inspected log evidence:
- Three-band production channel EQ was measured on both stereo channels at the post-channel-EQ deck-output boundary; captures were contiguous with zero dropped frames. At 80 Hz low, 1 kHz mid, and 10 kHz high, +6 dB commands measured +5.839, +5.998, and +5.849 dB; -12 dB commands measured -11.606, -11.987, and -11.630 dB respectively. These meet the existing ±0.55 dB checks.
- Production manual reverb send at 0.7 produced a measurable decaying post-pause wet tail while dry output was zero: wet RMS windows 0.002947 early, 0.002199 short, 0.001406 middle, and 0.000553 late. The test explicitly labels decay-shape thresholds diagnostic, not accepted thresholds.
- Echo Freeze retained a measurable wet tail after Deck B dry output was cut (dry RMS 0; wet RMS 0.014077). This remains distinct from Echo Out.
- Rapid fader automation retained the existing click-bound metric in the logged fixture, including 4× interpolated peak 0.02500.
- Lifecycle disposal disconnected all 244 started AudioBufferSourceNodes, all 15 oscillator/constant sources, and all 446 created graph nodes exactly once; the engine-owned AudioContext closed.

Remaining Stage 1 gaps are unchanged: Echo Out needs audible PCM timing/decay/isolation acceptance; standard-loop entry/exit boundary clicks need a listening-grounded transient diagnostic; combined EQ+fade and echo+fade need rendered PCM acceptance; broader browser/device and real handset validation remain distinct from desktop Chromium CPU emulation. Do not move to detection-engine implementation until the audio-tool acceptance gate is complete. No production DSP or acceptance thresholds changed in this evidence-review commit.


### Readiness-gate enforcement follow-up and Echo Out fixture design — 2 January 2027

A follow-up test-only commit on PR #15 changes the A/B runner's final exit condition. The previous successful run showed that transition-window continuity alone is insufficient: immediate capture was 0/5 and delayed capture 2/5 for full armed-capture integrity, while the gated condition was 10/10. The new runner now requires all 20 trials to return metrics/traces, avoid timeout, and have contiguous transition windows; additionally, all 10 gated trials must pass full armed-capture integrity with zero armed gap frames and zero armed overlap callbacks. Immediate and delayed arms remain control/diagnostic conditions. No production code or thresholds changed.

A new CI run for commit `a7e8452a9619af500196b0140a51119c62cedcba` is active (run 53268162601). At the latest inspection, typecheck, unit tests, production build, Chromium installation, crossover rendering, and raw PCM calibration passed; the same-context production-observer comparison was running. The strengthened A/B condition has not yet executed, so its outcome is pending.

Echo Out production-source audit (no code change):
- The `echo_out` branch computes delay from the incoming track beat and configured `echoDivision`; invalid timing aborts the transition.
- Incoming deck starts at the transition and rises to 60% over 40 ms, then to target over four incoming beats.
- Outgoing deck send ramps to `sendPeak`, holds through transition start, then closes by `sendEnd`; outgoing dry gain falls to 0.0001 over half an incoming beat. Bass reduction/cut is scheduled over 0.35 incoming beats.
- Shared feedback uses the configured `this.echoFeedback` through the hold point and ramps to the schedule's low tail value by the two-bar tail end.
- The shared delay bus is fed by both deck sends. Therefore a single master-output RMS trace cannot prove outgoing-only ownership or incoming-deck isolation. A proper PCM fixture must separately observe the outgoing deck dry tap and delay wet-return tap, flush the shared delay line before the trial, execute the public production `echo_out` transition, and verify repeat spacing against the selected incoming-beat subdivision, decay/finite tail, outgoing dry fade, and incoming isolation. Use a deterministic identifiable outgoing signal and a separate incoming-only phase after flushing the delay state.
- Existing Echo Freeze PCM results are not a substitute: Echo Freeze and Echo Out use different triggers and envelopes. The current Echo Out browser assertion only establishes graph/configuration presence, not audible repeat timing/decay/isolation.

Implementation should wait until run 53268162601 completes so no push supersedes the active CI. Afterward, implement the isolated Echo Out PCM fixture on a dedicated draft branch and keep it test-only until actual captures demonstrate the required behavior. Loop boundary click diagnostics remain a separate task; steady-state periodicity is not boundary acceptance.


### Echo Out test coverage gap confirmed against current browser harness — 2 January 2027

A direct search of the current PR #15 browser fixture confirms that its Echo Out-specific assertion is only:
- production delay node and feedback node exist;
- delayTime is positive after scheduling.

The broader technique inventory additionally observes an outgoing delay-send parameter write and source presence. Neither assertion renders or captures an Echo Out tail. Therefore Echo Out is not yet audible-PCM accepted, despite passing the generic technique scheduling suite. This distinction is now explicit in the test plan.

Suggested isolated test structure (test-only, do not alter DSP before capture):
1. Create a deterministic outgoing signal with a distinctive short pulse train and an incoming signal with a different tone/frequency signature.
2. Flush the shared delay line with both deck sends closed and feedback zero; wait at least the measured delay-line decay horizon.
3. Attach two bounded PCM taps: outgoing deck post-channel-EQ/chopper-gate dry output and shared delay wet return at `delayFilter`. If the tap cannot be attached without changing production graph routing, add test-only observation at the existing node, not a parallel synthetic effect chain.
4. Invoke the public production transition with `technique: 'echo_out'`, known incoming BPM and non-default echo division; do not manually schedule the production gain/send automation.
5. Assert outgoing dry RMS falls below a calibrated noise floor, wet peaks recur at the selected `resolveEchoDelaySeconds` interval within a tolerance derived from sample rate/windowing, and the tail decreases to the noise floor by the production tail end without runaway feedback.
6. After flushing again, run incoming-only playback and assert the wet-return correlation with the incoming signature remains below a separately calibrated isolation bound. The shared delay bus otherwise makes deck attribution ambiguous.
7. For every capture require stable worklet readiness, contiguous frames, zero dropped frames and no overflow; repeat at 44.1/48 kHz and 4× CPU profile.

Do not invent numeric RMS/decay/isolation limits: first collect clean-path and intentionally-open-send reference distributions, then set bounds that distinguish expected signal from leakage/noise. Test repeat spacing and decay independently. A nonzero wet RMS alone is insufficient.

### Active CI checkpoint

Run `53268162601` for PR #15, head `a7e8452a9619af500196b0140a51119c62cedcba`, remains in progress. At the latest poll the observer comparison step was active; the stricter A/B step had not yet run. No new commit was pushed to the PR branch, preserving this run.


### Echo Out fixture wiring audit — exact production observation points

The source-level audit now identifies concrete test taps in the existing graph:
- Outgoing dry programme: outgoing deck `nodes.chopperGate` output. This is after channel EQ/crossover recombination, programme gain, crossfader gain and chopper gate, but before the shared master/FX return.
- Echo wet signal: engine's shared `delayFilter` output. The production graph connects this node both to the feedback gain (which returns to the DelayNode) and to `liveFilter`; attaching the existing `PcmCaptureTap` in parallel observes the actual wet signal without replacing either connection. The tap's worklet output is silence and it disconnects only its own observer edge.
- The engine currently exposes these graph nodes as private members; the established browser harness already uses narrowly scoped test-only structural casts to observe private deck nodes. Keep any additional cast local to the verification fixture rather than exposing test APIs in production.

The public transition entrypoint used by the existing harness is `engine.executeTransition(nextTrack, { ...transitionPlan, technique: 'echo_out' }, 1.2)`. The production Echo Out branch itself:
- derives delay from incoming BPM and selected `echoDivision`;
- schedules incoming deck playback and gain ramp;
- schedules outgoing send and shared feedback automation;
- reduces outgoing bass and dry programme gain;
- leaves the effect tail scheduled through `endAfter = tail`.

This yields a clean fixture plan:
1. Establish a deterministic, audible outgoing deck signal, with incoming deck signal either stopped or held silent during the first measurement.
2. Attach stable-readiness taps to outgoing `chopperGate` and shared `delayFilter` before arming capture. Start both taps on a common AudioContext timeline as closely as the harness permits; retain their worklet frame metadata so timing offsets are measured rather than assumed equal.
3. Invoke the public Echo Out transition and retain its actual `transitionStartCtx`, `transitionDurSec`, BPM and selected division. Calculate expected repeat interval from the same public resolver used by production, but independently verify measured peak spacing from PCM.
4. Because the delay bus is shared and feedback is part of the wet signal, do not infer deck ownership from wet RMS alone. First perform outgoing-only throw; then wait for the production tail to decay and flush the delay state before a separate incoming-only isolation trial.
5. Do not attach a tap after `delayFilter` and then claim it represents only the first echo repeat: it includes the feedback repeats by design. Analyze repeat peaks and decay from the complete wet trace.
6. Keep each tap's capture validity independent: ready, contiguous, zero dropped frames, no telemetry overflow, no frame-limit overflow. If either observer is invalid, the paired trial is invalid, not a DSP failure.

A remaining fixture design decision is the signal source. Reuse the existing deterministic production demo-buffer playback and establish a stable capture baseline; do not inject a synthetic signal into a production FX node or create a parallel mock delay chain. Distinct incoming/outgoing signatures can be supplied by the fixture buffers only if they are decoded and routed through the real deck playback path. This preserves the test's ability to catch routing and gain-envelope defects.

### PR #15 CI update — 2 January 2027

The latest poll of run `53268162601` shows:
- same-context production observer comparison: passed;
- production PCM topology measurement with sample copying disabled: passed;
- phrase-fade capture after stable AudioWorklet readiness: in progress;
- readiness A/B, artifact upload, lifecycle, 44.1 kHz, 48 kHz and 4× CPU steps remain pending.

The run is still in progress. This is a step-level checkpoint only; no overall CI pass is claimed.


### PR #15 latest live CI checkpoint — 2 January 2027 (second poll)

Run `53268162601` has advanced:
- production phrase-fade capture after the 1 s + 128-contiguous-callback readiness gate: **passed**;
- immediate vs gated vs delayed 20-context readiness A/B: **in progress**;
- earlier observer comparison and PCM topology steps remain passed;
- artifact upload, lifecycle, 44.1 kHz, 48 kHz and 4× CPU steps remain pending.

The phrase-fade step pass is not the final readiness A/B result and does not yet establish the stricter 10/10 gated armed-capture continuity gate. Wait for the A/B metrics and the complete matrix before deciding whether the capture readiness policy is accepted.


### Readiness A/B runner acceptance-contract audit — 2 January 2027

Inspected `scripts/verification/run-production-transition-pcm-readiness-ab.mjs` directly while PR #15's A/B job is running. The runner has two distinct levels of acceptance:

**All 20 trials (valid experiment):**
- exactly 20 ordered trials are run (5 immediate, 10 gated, 5 delayed);
- each must return metrics and callback trace;
- no trial may time out;
- every trial must have a contiguous transition-window capture.

**Gated condition (actual stronger readiness acceptance):**
- exactly 10 gated trials and 10 metrics;
- all 10 full armed captures must be contiguous with zero dropped frames and no capture-limit overflow (via `metrics.contiguous`, `droppedFrames`, `limitExceeded`);
- all 10 traces must have zero armed gap frames and zero armed overlap callbacks.

Immediate and delayed trials are comparison controls; their full armed capture can be discontinuous without invalidating the gated policy, provided each still returns complete metrics/trace and a contiguous transition window. Their gap statistics remain diagnostic.

A small reporting-contract inconsistency exists in the JSON `scope` string: it says “only transition-window integrity gates A/B success,” but the final `process.exitCode` condition also requires the stricter 10/10 gated full-armed-capture integrity. The actual executable gate is stricter than that scope string. Do not interpret the scope label as authoritative; the explicit final predicate is. Correct this wording in a follow-up test-only commit after run `53268162601` finishes, so the active PR #15 run is not cancelled/superseded.

This is an acceptance-description defect only; it does not weaken or change the current executable checks.


### Stage 1 acceptance matrix and stop/go rule — 2 January 2027

This matrix separates evidence already captured from the remaining proof required before calling the browser audio engine robust. “Observed” means the current browser fixture measured a production signal or lifecycle property; it does not imply every browser/device or musical programme is accepted.

| Capability | Current evidence | Remaining acceptance gap | Stage 1 status |
|---|---|---|---|
| Three-band channel EQ | Stereo production PCM at deck tap; neutral, +6 dB and -12 dB response in all three bands within ±0.55 dB; contiguous captures in completed prior CI | Repeat on the current PR #15 full matrix and verify EQ during simultaneous fade/FX load | Partial |
| Phrase fade | Production PCM capture after readiness gate passed in current PR #15 run | Full A/B strict gate and combined-operation measurements | Partial |
| Manual reverb | Production wet tail measured after dry pause; decaying tail windows in prior completed run | Validate settings range, deck isolation and coexistence with loop/fade | Partial |
| Echo Freeze | Production wet tail measured with dry output cut; prior 4× profile passed | Validate broader feedback/decay range and simultaneous techniques | Partial |
| Echo Out | Scheduling/topology checks only | Audible repeat timing, dry fade, decay, runaway bound and incoming-deck isolation | Not accepted |
| Standard loop | Prior steady-state PCM periodicity below 5% at 44.1 and 48 kHz | Boundary transient/click measurement on entry and release; musical content fixtures | Partial |
| Rapid fader automation | Existing click-bound metric passed, including prior 4× profile | Combine with EQ and wet effects; verify on physical devices | Partial |
| Lifecycle/disposal | Prior full matrix showed exact-once disconnection and context close; corrected scrub fixture passed | Reconfirm in current PR #15 run and test interrupted/rapidly repeated technique sequences | Partial |
| Slip Roll / loop roll / loop bridge | Scheduling, state and source ownership checks | Audible PCM for timing, continuity and release behavior | Not yet fully accepted |

**Stop/go:** do not declare Stage 1 complete while Echo Out has no audible PCM test, loop entry/release transient behavior is unmeasured, the current strict readiness A/B is unresolved, or combined EQ/fade/FX captures are missing. Detection-engine work may be researched in parallel, but do not make it the implementation priority or use it to bypass the audio-engine gate.

**Combined-operation minimum set (production graph, no mocked FX):**
1. EQ + phrase fade: capture both deck dry taps; prove commanded band response remains within the calibrated EQ tolerance while both deck envelopes follow the intended transition.
2. Echo Out + fade: paired outgoing dry and shared wet-return taps; prove outgoing dry falls while wet repeats continue and decay; incoming-only control after delay flush.
3. Reverb + loop: prove loop-period comparison on dry deck output while reverb return remains measurable and bounded; do not allow the wet tail to contaminate the dry periodicity metric.
4. Repeat each pair with contiguous captures and zero dropped frames; invalidate incomplete captures rather than interpreting them as audio defects or passes. Run 44.1 kHz, 48 kHz and the 4× CPU profile before browser-harness acceptance.

This is a deliberately conservative readiness checklist. A browser-emulated 4× CPU profile is a stress proxy, not a substitute for testing representative physical phones/tablets and their audio output paths.


### Echo Out PCM fixture implementation notes — 2 January 2027

A second source-level pass compared the production Echo Out branch with the existing browser harness and PcmCaptureTap contract. This narrows the next implementation step without pretending the current schedule-only test is audible acceptance.

**Production schedule facts (from src/audio/djAudioEngine.ts):**
- Incoming tempo determines the echo subdivision: resolveEchoDelaySeconds(60 / toTrack.bpm, this.echoDivision).
- The outgoing deck's delay send is opened to sendPeak, held at transition start, then ramped near zero at sendEnd.
- Shared feedback uses the engine's configured this.echoFeedback, is held through feedbackHoldUntil, then ramps to feedbackEnd at tailEnd.
- Outgoing dry programme gain ramps to near zero over half an incoming beat; outgoing bass is reduced separately.
- Incoming programme starts at near zero, reaches 60% in 40 ms, then reaches target over four incoming beats.
- The delay bus is shared. Therefore, wet-return RMS alone cannot prove which deck contributed the signal.

**Existing harness facts:**
- PcmCaptureTap.attach(context, source, options) adds a parallel AudioWorklet tap without disconnecting the source's existing route. It has a bounded frame buffer, readiness promise, callback telemetry, dropped-frame/gap accounting and explicit stop/dispose lifecycle.
- The harness already obtains production deck internals for test-only assertions, and captures deck output at nodes.chopperGate for dry-channel measurements.
- Existing echo_out coverage only checks that delay and feedback nodes exist, delay time is positive, a send automation is written, and a scheduled source is created. It does not render or inspect the audible echo.

**Recommended fixture, in implementation order:**
1. Use a fresh engine/context and wait for the same stable AudioWorklet readiness policy used by the accepted PCM fixtures. Start with both deck delay sends and shared feedback explicitly zero; allow the shared delay line to flush before the trial. If a fresh context is not used, measure a quiet baseline before arming and reject residual wet energy above the baseline bound.
2. Attach separate bounded taps to the outgoing deck's nodes.chopperGate (dry programme) and the shared delay wet-return node (delayFilter, before it is mixed into the live/master path). Confirm the exact graph node identity in the fixture; do not silently substitute final master output.
3. Arm both taps before invoking engine.executeTransition() with the public echo_out plan. Do not hand-write delay/feedback/send automation in the test; the objective is to observe the production scheduler. Use deterministic fixture tracks with known BPM and a known non-silent outgoing passage. Record transitionStartCtx, incoming BPM, selected echo division, and expected delay period.
4. Capture through the scheduled send close and several feedback repeats. Verify outgoing dry energy falls on the scheduled envelope, wet energy has repeat peaks separated by the selected delay period (within a sample-rate-derived timing tolerance), and late wet windows decay rather than grow. Keep thresholds diagnostic until measured against deterministic reference signals; do not invent a decay percentage.
5. Run a separate incoming-only isolation control after flushing the shared delay: keep outgoing send/feedback at zero, play a known incoming-only signal, and show that it does not appear as a delayed outgoing echo. A paired capture or signal correlation is required; aggregate master RMS is insufficient.
6. Require both captures to be ready, contiguous, zero dropped frames, and not limit-exceeded. Include capture metadata and traces in the artifact. Repeat at 44.1 kHz, 48 kHz and the 4× CPU profile.

**Important fixture risk:** Echo Out's schedule starts the incoming source and uses a shared delay feedback bus. A test that simply observes nonzero wet RMS after the transition could pass because of residual delay-line content, incoming-deck send leakage, or unrelated programme material. The flush/baseline and incoming-only control are essential. Echo Freeze's existing PCM proof is not a substitute.

**Implementation sequencing:** wait for PR #15's active CI run to finish before changing its branch. Echo Out PCM should be added as a separate test-only change based on the completed loop/readiness branch, then run the full existing matrix. No production DSP modification is justified by the present schedule-only evidence alone.


### Readiness A/B report wording correction prepared — 2 January 2027

The stale JSON `scope` description in `scripts/verification/run-production-transition-pcm-readiness-ab.mjs` has been corrected in draft PR #16 (branch `test/readiness-ab-scope-wording`, commit `532f54f236d0694d7ac81c50fd86bd9d911a254c`). The revised description now states both executable layers: all 20 trials must return valid metrics/traces with contiguous transition windows, and all 10 stronger-readiness-gated trials must additionally pass full armed-capture continuity with zero dropped frames, zero armed gaps and zero armed overlaps. Immediate and delayed trials are identified as diagnostic controls. This changes report wording only; it does not change the runner predicate, thresholds, production DSP or acceptance criteria.

At the latest poll, PR #15 run `53268162601` remains `in_progress` at the 20-context A/B step, with 14 of 22 workflow steps completed and no final conclusion. The run's updated_at value has not advanced since the earlier poll; workflow logs remain unavailable while the job is active. Treat this as an apparently stalled/long-running experiment, not as a pass or a confirmed failure. Do not push to the PR #15 head while it is active.


PR #16 was retargeted to `test/standard-loop-pcm-periodicity`, its exact parent commit. A commit comparison now confirms it is one commit ahead and changes only `scripts/verification/run-production-transition-pcm-readiness-ab.mjs` (one insertion, one deletion). This removes unrelated PR #15 changes from its review diff. PR #15's active run has progressed from the A/B step to `Verify real audio engine at 48 kHz`; it remains `in_progress`, while the reported run `updated_at` timestamp is still unchanged. Fetching the job log again returned GitHub `BlobNotFound`, so no fresh detailed trace is available. Do not infer a failure or success from that response.


### Echo Out source-audit refinement — 2 January 2027

A fresh read of `src/audio/djAudioEngine.ts` on the PR #15 head confirms several details the future PCM fixture must explicitly account for:

- The shared transition setup first cancels delay-time automation and sets a generic delay of one incoming beat for `echo_out`; the technique branch subsequently schedules the effective delay using `resolveEchoDelaySeconds(60 / toTrack.bpm, this.echoDivision)`. The audible repeat period must therefore be asserted against the effective `echoDivision` result, not the generic one-beat setup value or the schedule helper's unrelated timing fields.
- The branch uses `this.echoFeedback` at `throwAt` and transition start, holds it until `feedbackHoldUntil`, then ramps toward `feedbackEnd`. The helper's returned `feedbackStart: 0.62` is not the effective source of the configured feedback value. The fixture must capture the AudioParam event timeline or otherwise verify the actual effective value, rather than treating that helper field as the public control setting.
- The outgoing deck's `delaySend` opens from zero, ramps to `sendPeak`, is held at transition start and closes by `sendEnd`; the outgoing dry programme gain fades to near-zero over half an incoming beat. The shared `delayFilter` is the wet-return tap point; the outgoing deck's `nodes.chopperGate` is the pre-shared-FX dry programme tap.
- Since the delay node, feedback gain and wet-return filter are shared between decks, a wet RMS increase alone is not sufficient. The fixture needs a known outgoing-only signal, flushed/baselined shared delay state, separate dry/wet PCM captures, and an incoming-only negative control after the outgoing send and feedback are zero.

The active PR #15 run is still `in_progress`; its latest visible step is 4× CPU-emulated mobile exercise. The run-level `updated_at` timestamp remains unchanged and job logs are not available. No test code was pushed to the active branch. The source-audit findings above are documentation only and do not imply Echo Out has passed audible verification.


### PR #15 strengthened readiness A/B — artifact evidence from run 53268162601

Downloaded and inspected artifact `production-phrase-fade-pcm-and-trace` (artifact ID `18453617987`, created 2027-01-02 07:57 UTC) while the workflow continued into the 4× CPU-emulation stage. The embedded `readiness-ab-summary.json` contains all 20 trial results:

| Condition | Trials with metrics/traces | Full armed-capture continuity | Transition-window continuity | Armed dropped frames | Timeouts |
|---|---:|---:|---:|---:|---:|
| Immediate attach | 5/5 | 0/5 | 5/5 | 2,304 | 0 |
| 1 s + 128 contiguous callback readiness gate | 10/10 | 10/10 | 10/10 | 0 | 0 |
| 3 s delayed attach | 5/5 | 0/5 | 5/5 | 2,048 | 0 |

Every trial returned metrics and callback traces. All 20 scheduled transition windows were 170,710 frames (3.870975 s) and had zero gap frames. All 10 gated trials returned `exitCode: 0`, `contiguous: true`, `droppedFrames: 0`, no capture overflow and zero armed overlaps. Immediate and delayed trials correctly failed their own full-capture check; the gap counts remain visible (immediate 2,304 frames; delayed 2,048 frames). This is the first artifact from the strengthened predicate run and supports the exact 10/10 gated full-capture requirement. It remains a Chromium fixture result, not a universal browser/device guarantee.

The artifact's `scope` string still contains the old wording (“only transition-window integrity gates A/B success”) because it was generated by the PR #15 commit before PR #16's report-wording-only correction. PR #16 is the isolated one-line correction; it does not change this run's metrics or final runner predicate.

At artifact inspection time, workflow run `53268162601` was still `in_progress` at “Exercise audio engine under mobile CPU emulation (4x)”. Therefore the readiness A/B artifact is available and its metrics are inspectable, but the overall PR #15 workflow is not yet a completed pass. The remaining 4× lifecycle/browser verification is still a hard acceptance gate.


### PR #15 full workflow result — 2 January 2027

Workflow run `53268162601` has completed with conclusion `success`; job `164962325602` completed all 22 steps successfully. Verified the actual job log, not only the green summary. It includes typecheck/lint, unit tests, production build, browser crossover/PCM checks, phrase-fade capture, 20-trial readiness A/B, lifecycle verification, 44.1 kHz, 48 kHz and 4× CPU-throttled mobile-profile verification.

| Check | 44.1 kHz | 48 kHz | 4× CPU profile (44.1 kHz) |
|---|---:|---:|---:|
| Standard one-bar loop contiguous PCM | pass, 0 dropped | pass, 0 dropped | pass, 0 dropped |
| Loop steady-state periodicity error | 2.47% | 2.65% | 2.47% |
| Low/mid/high EQ boost and cut, stereo | pass | pass | pass |
| Echo Freeze wet tail after dry cut | measurable | measurable | measurable |
| Manual reverb post-pause tail | measurable | measurable | measurable |
| Lifecycle graph disposal | pass | pass | pass |

The 4× CPU log shows loop capture 179,456 frames at 44.1 kHz, 0 dropped, 2.47% periodicity error. At 48 kHz it captured 195,328 frames, 0 dropped, 2.65% error. The 44.1 kHz normal run captured 178,944 frames, 0 dropped, 2.47% error. EQ measurements remained inside the existing ±0.55 dB tolerance: low +5.839/−11.606 dB at 80 Hz; mid +5.998/−11.987 dB at 1 kHz; high +5.849/−11.630 dB at 10 kHz (4× high +5.832/−11.589 dB), on both channels. Echo Freeze wet RMS after dry mute was 0.014127 in the 4× run; manual reverb early tail RMS was 0.002947, with later windows decaying to 0.000553 in the detailed standard run. Disposal: 244/244 buffer sources, 15/15 auxiliary sources and 446/446 graph nodes disconnected exactly once; AudioContext closed.

**Scope limitation:** this does not prove click-free loop entry or exit; periodic steady-state repeat only. Echo Freeze is not Echo Out. No Echo Out audible PCM test or combined EQ/fade/effect acceptance is present yet. The Stage 1 priority remains to close those evidence gaps before starting detection-engine implementation.


### Stage 1 exit-gate decision and next implementation sequence — 2 January 2027

PR #15's full success supersedes the earlier interim status paragraph above that described run `53268162601` as still in progress. The run is now complete and successful; the interim note is retained as a historical observation from the time it was written, not the current status.

**Stage 1 is not yet accepted.** The current evidence establishes real browser PCM for channel EQ, manual reverb tail presence, Echo Freeze tail presence, rapid fader automation, standard-loop steady-state periodicity, phrase-fade readiness and disposal. It does not establish all DJ tools as console-grade or their combined operation. The following order is the next work queue; do not begin detection-engine feature work until these audio-engine gates have evidence:

1. **Echo Out audible PCM, isolated from Echo Freeze.** Add a test-only production-engine fixture using public `executeTransition(... technique: 'echo_out' ...)`, with separate outgoing dry (`deck.nodes.chopperGate`) and shared wet-return (`delayFilter`) PCM taps. Record the effective `resolveEchoDelaySeconds(60 / incomingBpm, echoDivision)` delay, configured feedback, transition start, send-open/close and tail-end events. Require both taps ready and contiguous with zero dropped frames/no overflow. Measure repeat peaks against the selected musical delay within a sample-rate-derived tolerance; verify late wet windows decay without asserting an uncalibrated absolute decay curve. Include an incoming-only negative control after outgoing delay send and shared feedback are zero, with delay-line flush/baseline, so the shared bus cannot create a false positive. Exercise both 44.1 and 48 kHz and the 4× CPU profile.
2. **Loop boundary transient evidence.** Extend the current steady-period loop fixture to capture activation and release separately. Use the actual production `toggleLoop(1)` API, compare each boundary's per-channel sample jump and short-window peak/RMS against matched non-boundary regions of the same signal, and preserve contiguous capture. Start as diagnostic-only until listening-verified fixtures define a defensible hard threshold. Include sustained tone, transient and vocal-tail material; a periodic steady state alone is not click-free proof.
3. **Combined tool interactions.** Add paired dry/wet PCM checks for (a) channel EQ during phrase fade, (b) Echo Out during fade with outgoing dry envelope and surviving/decaying wet tail plus incoming isolation, and (c) reverb during loop playback with stable dry loop periodicity and bounded wet tail. Avoid using aggregate master RMS as sole evidence; retain per-deck and shared-return tap identities.
4. **Repeatability and resource budget.** Run the same acceptance set at 44.1/48 kHz and under existing 4× CPU throttling. Preserve the current capture validity hard gates (readiness, contiguous callbacks, zero dropped frames, no overflow) and disposal accounting. A failed capture invalidates that measurement; it is not evidence that the DSP itself failed or passed.
5. **Only then assess Stage 1 sign-off.** Review the measured evidence and known gaps against the feature inventory; do not advance to detection or technique logic based on UI controls, AudioParam writes, or a single passing browser profile.

**Fixture implementation guardrails:** the engine's delay line and delay feedback are shared. The outgoing deck send is independent, but wet return at `delayFilter` can include residual or incoming material. Reset/baseline shared state before each trial; explicitly zero both deck sends and feedback for the incoming-only negative control; do not infer the actual feedback from `resolveEchoOutSchedule().feedbackStart` (the production branch uses `this.echoFeedback`). The actual delay period is the resolved `echoDivision`, not the generic one-beat delay scheduled earlier in shared transition setup. These details were checked against `src/audio/djAudioEngine.ts` and `src/audio/echoDivision.js` on the successful PR #15 head.

No production DSP change is currently justified by the remaining test gaps. Next code change should be test-only Echo Out PCM acceptance, on a new branch based on the completed PR #15 head, with the acceptance predicates introduced alongside the fixture rather than retrofitted after observing results.


### Follow-up verification and Echo Out harness source audit — 2 January 2027

**PR #15 workflow status rechecked:** run `53268162601` is `completed / success`; its single job completed all 22 steps. The final steps include real-engine verification at 44.1 kHz, 48 kHz, and the 4× CPU-emulated mobile profile. The PR remains draft/open and unmerged. This confirms the test branch CI, not Stage 1 as a whole.

**PR #16 check discovery:** the readiness-report wording branch is based on PR #15 rather than `main`; querying workflow runs for its head commit returned no runs. The repository CI workflow's pull-request trigger targets `main`, so the absence of a PR #16 run is not a passing test result. A Vercel preview comment reports the free-plan daily deployment limit; that is a preview deployment quota, not a CI result and not an audio-engine failure.

**Additional production source audit for the next Echo Out fixture:**

- `setEchoFeedback(value)` validates and stores the setting for the next Echo Out activation; it intentionally does not mutate a running feedback envelope. The accepted range is 0.20–0.78, rounded to two decimals.
- `setEchoDivision(division)` updates the live setting and glides the shared DelayNode toward the selected division using the currently active deck's BPM. The Echo Out transition branch then schedules its own delay value at `throwAt` from the **incoming** track BPM and selected division. The fixture must assert the transition-time value, not assume the earlier live-control glide is the Echo Out timing.
- The Echo Out branch schedules the shared feedback GainNode from the engine's configured `this.echoFeedback`, holds it through `feedbackHoldUntil`, then ramps to the low tail value. It does not use the helper's `feedbackStart` field as the effective configured value.
- The outgoing deck has its own `delaySend`; the DelayNode, band-pass `delayFilter`, feedback loop and wet return are shared. The dry deck path reaches `nodes.chopperGate`; the shared wet return reaches `delayFilter` before `liveFilter`. These are the two PCM observation points for dry-vs-wet isolation.
- The fixture should use the existing engine-owned demo buffers and transition-plan path rather than injecting a synthetic oscillator into the shared wet bus. It must identify outgoing/incoming decks from the engine snapshot and verify both taps attach to the expected node identities.
- Since the delay bus is shared and can retain prior energy, the incoming-only negative control must begin only after outgoing sends are zero, feedback is disabled, and the wet bus baseline/flush is demonstrated. A wet RMS reading alone is not sufficient proof of outgoing Echo Out.
- `PcmCaptureTap` is a parallel observer: it leaves the original graph connection intact, writes to a bounded preallocated worklet buffer, and returns readiness, callback telemetry, dropped-frame/gap and overflow fields. Both dry and wet captures must independently pass readiness, contiguous, zero-drop and no-overflow checks; invalid capture means invalid measurement, not a DSP pass/fail.

**Implementation decision:** no production DSP edit is justified by this source audit. The next code PR remains test-only. Build the Echo Out PCM fixture first, run the existing full browser CI at 44.1/48 kHz and 4×, then add loop-boundary transient diagnostics and combined-operation PCM fixtures. Do not start detection-engine work until those audio-engine gates have been reviewed.


### Echo Out test fixture sequencing refinement — 2 January 2027

A second pass over the existing browser harness identified why its current Echo Out assertion is strictly a schedule probe:

- The `extendedCases` matrix calls `executeTransition(..., 1.2)`, inspects that the outgoing delay-send AudioParam was written and that a production source was created, then calls the private test-only `abortTransition()` after approximately 25 ms.
- Its current Echo Out assertion checks only that the shared DelayNode/feedback nodes exist and that `delayTime.value > 0`. It does **not** let the send envelope, audible repeats, outgoing dry fade or wet decay render. Do not count this test as audible Echo Out coverage.
- The public `executeTransition(toTrack, plan, mixAtSec?)` starts asynchronous preparation and schedules the transition; `mixAtSec` is a position in the outgoing track and is used only when it is more than 0.3 s ahead of the current playhead. A PCM fixture must therefore capture the actual chosen `transitionStartCtx` and source/deck identities after scheduling, rather than treating the passed position as an AudioContext timestamp.
- The production Echo Out branch starts the incoming deck at `now`, fades incoming programme gain to 60% over 40 ms and to target over four incoming beats, opens the outgoing delay send, cuts outgoing dry programme over half an incoming beat, and retains the shared delay tail until `tailEnd = now + 8 * incomingBeatSec`.

For a deterministic 124 BPM incoming fixture, the expected delay values are:
| Echo division | Beats | Delay |
|---|---:|---:|
| 1/2 | 2 | 0.967742 s |
| 1/4 | 1 | 0.483871 s |
| 1/8 | 0.5 | 0.241935 s |
| 1/8D | 0.75 | 0.362903 s |
| 1/8T | 1/3 | 0.161290 s |
| 1/16 | 0.25 | 0.120968 s |

These values must be computed from the **incoming** BPM in the fixture; use sample-rate-derived timing tolerance, not a fixed frame count.

**Fixture sequencing requirement:** use a fresh engine for the audible Echo Out case; select and record one explicit division and feedback value before scheduling; wait for the worklet readiness gate; attach independent outgoing-dry and shared-wet taps; invoke the public transition; capture until after the scheduled tail end; then verify (a) outgoing dry envelope falls, (b) wet energy contains repeat peaks at the selected delay interval, (c) later wet windows decay, and (d) both captures are contiguous with zero dropped frames and no overflow. Run a separate fresh-engine incoming-only negative control after setting outgoing sends to zero and proving the wet path baseline is at its noise floor. Do not reuse the same shared delay bus between positive and negative controls unless a measured flush interval is included.

The transition schedule is not itself a guaranteed audible fixture: if the production demo buffers or transition plan cannot produce a stable non-silent outgoing signal at the chosen throw position, fail fixture setup explicitly rather than lowering signal thresholds. Keep positive PCM thresholds provisional until a listening-verified reference recording establishes repeat amplitude and decay envelopes.

**Status remains unchanged:** current PR #15 schedule assertion is not audible Echo Out acceptance. No DSP defect has yet been demonstrated. Stage 1 remains open; Echo Out PCM is the next test-only implementation target.


### Echo Out audible PCM fixture implementation — PR #17 — 2 January 2027

A first test-only audible Echo Out fixture is now implemented in draft PR #17:

- Branch: `test/echo-out-audible-pcm`
- PR: https://github.com/FakeGuru69/DJ-Mix/pull/17
- Implementation commit: `0efebfbd097bad3d8df0c733a5dfb06ad2460518`
- CI trigger wiring commit: `edb416cba9a4793bb4821c813dd1a631d4700238`
- PR is stacked on `test/standard-loop-pcm-periodicity` to keep its diff limited to the browser harness and workflow trigger.

**What the fixture now does:** it pauses the engine, zeros both deck delay sends and shared feedback, waits 4.3 seconds for the bounded delay line to clear, restarts a known demo outgoing track, selects quarter-note Echo Out at 0.68 feedback, and attaches independent bounded AudioWorklet PCM taps to the outgoing deck's post-fader dry/chopper-gate output and the shared delay wet-return filter. After both observers pass the 32-callback readiness gate, it invokes the public production `executeTransition()` path and captures through the scheduled eight-incoming-beat tail.

**Hard assertions added:** both captures must be ready, contiguous, zero-drop, non-overflow and telemetry-complete; outgoing dry programme must be measurable before the transition and substantially reduced after its scheduled fade; the first and second predicted quarter-note wet-repeat windows must contain measurable signal. The fixture logs sample rate, BPM, delay interval, transition/throw/tail times, capture frames and RMS values.

**Limitations deliberately retained:** repeat-decay shape remains diagnostic, not a hard pass threshold, until listening-verified reference fixtures establish expected amplitude envelopes. This first positive fixture does not yet include the planned separate incoming-only negative control. It proves more than the prior 25 ms schedule probe if CI and PCM values pass, but it is not full Echo Out acceptance until repeat timing/decay and incoming isolation are independently demonstrated.

**CI:** run `53270828330` was observed in progress at the Chromium production-crossover step during this update. No result is claimed yet. The branch was added to the workflow's push trigger so subsequent updates on this test branch also receive CI. Vercel's separate free-plan deployment quota message is not a GitHub Actions failure.

**Next:** inspect the completed run logs and artifacts. If the PCM fixture fails, diagnose the measurement window or production schedule from the traces; do not weaken capture-integrity or signal assertions without evidence. Then add incoming-only isolation and repeat-decay diagnostics, followed by loop entry/release transient and combined-tool tests. Stage 1 remains open.


### Echo Out first CI result and harness correction — 2 January 2027

The first Echo Out PCM implementation (run `53270828330`) did render audible production Echo Out successfully in the browser configurations that reached the fixture. Observed values included:

- Outgoing dry RMS before fade: approximately `0.20944`.
- Outgoing dry RMS after fade: approximately `0.0000012`.
- Quarter-note wet repeat-window RMS examples: `0.00345`, `0.00431`, `0.00205`.
- Both dry and wet captures reported contiguous, zero dropped frames, and no overflow.

These are actual fixture measurements, not a complete acceptance result. The run failed overall for harness integration reasons:
1. Echo Out's deck-source lifecycle left no active source for the later disposal fixture (`active=0`). The transition test had unintentionally invalidated that later fixture's setup precondition.
2. One browser configuration hit the PCM tap's 18-second wall-clock timeout. The first version also allocated only nine seconds of PCM, which was insufficiently conservative for the future-scheduled transition plus eight-beat tail, especially under CPU emulation.

Correction committed on `test/echo-out-audible-pcm`:
- `30c8de2e716ba52e6e3788695922231fa4feb74c` — restore a known playing deck after Echo Out before the disposal fixture; expand PCM capacity to 16 seconds and tap timeout to 35 seconds.
- The original zero-drop/contiguous/overflow assertions and audible signal thresholds are unchanged. This is a test-harness correction, not a production DSP fix.
- Follow-up CI run `53272762207` was started for the corrected head and was still in progress at the time of this log update. No pass is claimed.

This evidence is encouraging for Echo Out: the real wet return produced distinct measurable repeats while outgoing dry programme was almost fully attenuated. However, we still need a clean full run at all configured rates/CPU profiles, the incoming-only negative control, repeat timing/decay characterization, and listening-verified references before marking Echo Out accepted.


### Echo Out capture-bound follow-up correction — 2 January 2027

A second source review found the first timeout correction was only half-applied: the outgoing dry tap had been expanded to 16 seconds / 35 seconds, but the independent wet-return tap still retained its original 9-second / 18-second bounds. This asymmetric setup could still truncate or time out the wet recording, so the previous correction was incomplete.

Corrected both taps to identical 16-second frame capacity and 35-second timeout:
- Commit: `ccb28f93dfd5f8b8b3add596c50ff963ba077132`
- CI run: `53272876060` (pending when recorded).
- Original PCM continuity, no-drop, no-overflow and signal-presence assertions remain unchanged.
- No production DSP changes.

The earlier corrected-head CI run `53272762207` had reached the same-context production-observer comparison step without reporting a failure at the last poll, but it was still running. The newer run is the relevant verification for the latest head. Do not mark Echo Out accepted until this exact commit completes the full configured matrix and its PCM diagnostics are reviewed.


### Echo Out repeat-window timing audit — pending refinement

A source-level cross-check of the new PCM fixture against `resolveEchoOutSchedule` and the production transition scheduler found a timing caveat worth resolving before treating the repeat-window RMS values as a timing-accurate acceptance test.

Production computes the Echo Out throw time as:

`throwAt = max(ctx.currentTime at transition scheduling, transitionStartCtx - outgoingBeatSec)`

The fixture currently approximates this with:

`max(captureStartCtx, transitionStartCtx - outgoingBeatSec)`

Those two reference times are not guaranteed to be identical: `executeTransition` may perform asynchronous preparation before it schedules the transition, and the transition lead is at least 0.35 seconds. This does not invalidate the current hard assertions that captures are contiguous and that dry fade / wet-return energy exists. It can, however, shift the diagnostic repeat windows and weaken conclusions about exact repeat timing.

Next correction should use a timing reference captured at the actual scheduling boundary, or search for repeat energy around the predicted window with a bounded tolerance and report the measured peak offset. Do not tighten timing or decay thresholds until this reference is validated. The Echo Out CI run `53272876060` was still in progress when this note was added.


### Echo Out expanded-capture CI status — 2 January 2027

Latest-head run `53272876060` is still **in progress** for commit `ccb28f93dfd5f8b8b3add596c50ff963ba077132`.

Observed at the latest poll:
- Typecheck, unit tests, production build, browser setup, production crossover, PCM calibration, same-context observer comparison, sample-copy-disabled topology, phrase-fade capture, readiness A/B, and PCM/trace upload all completed successfully.
- The default-rate **“Exercise real audio engine lifecycle in Chromium”** step completed with **failure**.
- The 44.1 kHz verification step is currently running.
- 48 kHz and 4× CPU-emulation steps have not started at this poll.
- GitHub's job-log download endpoint currently returns a temporary BlobNotFound response while the overall job is still active, so the exact failing assertion has not yet been recovered.

Interpretation: this is not a passing CI run and Echo Out is not accepted. The successful earlier PCM measurements remain encouraging but do not override the lifecycle failure. Do not change production DSP or weaken any PCM thresholds based on this incomplete evidence. Once the run finishes, retrieve the full job log, identify the exact failed assertion, and correct only the fixture precondition or production defect actually demonstrated. Then rerun the complete configured matrix on the corrected head.

The Vercel deployment quota notification is separate from GitHub Actions and does not explain the lifecycle test failure.


### Echo Out CI matrix follow-up — 2 January 2027

A later poll of run `53272876060` shows the matrix has advanced:
- Default-rate lifecycle step: **failed**.
- 44.1 kHz verification step: **failed**.
- 48 kHz verification step: **in progress**.
- 4× CPU-emulation step: not yet started.
- The run itself remains `in_progress`; no final conclusion is available.

The job-log endpoint still returns `BlobNotFound` while the run is active, so neither failure has an identified assertion/root cause yet. Do not infer that both failures share a cause. Wait for the run to complete, retrieve the logs, and diagnose each failing configuration independently. A successful 48 kHz or 4× result cannot erase the default/44.1 kHz failures. Echo Out remains unaccepted, and no production DSP change or threshold relaxation is justified until the logs identify the defect.


### Echo Out expanded-capture CI result and diagnostic correction — 2 January 2027

Run `53272876060` completed with **failure** on exact test head `ccb28f93dfd5f8b8b3add596c50ff963ba077132`. All four configured engine lifecycle variants failed: default sample rate, 44.1 kHz, 48 kHz, and 4× CPU emulation. The earlier report that 48 kHz was still running was superseded by this completed result.

Recovered job log identifies the failing assertion at `scripts/verification/audio-engine-browser-entry.ts:2086`: the aggregate Echo Out dry/wet capture-integrity gate. Both taps returned 133,952 frames and zero reported dropped frames, but the assertion also requires readiness, continuity, no frame-limit overflow, and no telemetry overflow. The old failure text printed only dropped-frame counts, so it did not reveal which remaining flag failed. This is not enough evidence to call it a production audio-engine defect or merely a fixture defect.

Diagnostic-only follow-up committed to the Echo Out branch:
- Commit: `193b45e16b977702cc72d3dd3cccbd76993a6b3c`.
- The assertion now emits each tap's readiness, continuity, dropped frames, frame-limit/telemetry overflow, frame count, callback counts, arm frame, and captured frame range.
- It adds a structured integrity log before the unchanged hard gate.
- No acceptance condition was relaxed; no production DSP was changed.

Next: inspect the structured fields from the rerun, determine whether the failing condition is telemetry accounting, frame continuity, capture limit, or readiness, then correct only the demonstrated cause. Do not add the incoming-only negative control or accept Echo Out until both capture integrity and audible signal assertions pass across all four configurations. This completed run is a failure, not a pass.


### Echo Out integrity-diagnostic rerun status — 2 January 2027, 16:53 Singapore

The diagnostic-only head `193b45e16b977702cc72d3dd3cccbd76993a6b3c` is being checked by CI run `53274627135`:
https://github.com/FakeGuru69/DJ-Mix/actions/runs/53274627135

At this poll the run is still **in progress**. Typecheck, unit tests, production build, production crossover rendering, bounded raw-PCM capture calibration, same-context observer comparison, and sample-copy-disabled PCM topology have completed successfully. The phrase-fade PCM capture step is currently running. The readiness A/B, artifact upload, default-rate lifecycle/Echo Out fixture, 44.1 kHz, 48 kHz, and 4× CPU-emulation steps have not yet completed.

The new commit is intended to expose each independent capture-integrity field (readiness, continuity, dropped frames, frame-limit overflow, telemetry overflow, callback/frame counts, and capture range) in the diagnostic output and assertion. The hard integrity gate is unchanged. Do not infer the specific failed flag from the earlier aggregate error, and do not mark Echo Out accepted until the new structured output is inspected and the complete matrix passes. No production DSP change and no threshold relaxation.


### Echo Out diagnostic rerun progress — 2 January 2027, 16:55 Singapore

A fresh poll of CI run `53274627135` (head `193b45e16b977702cc72d3dd3cccbd76993a6b3c`) shows continued progress:
https://github.com/FakeGuru69/DJ-Mix/actions/runs/53274627135

The phrase-fade production PCM capture has now completed successfully. The workflow has advanced to the 20-context readiness A/B comparison (5 immediate, 10 readiness-gated, 5 delayed), which is currently running. Earlier typecheck, unit tests, production build, Chromium crossover, PCM calibration, same-context observer comparison, and sample-copy-disabled topology steps remain passed. The Echo Out lifecycle and sample-rate/4× matrix steps have not yet started.

The GitHub job-log endpoint currently returns a temporary-blob 404 while the job is active, so no new fixture assertion output can be inspected yet. Do not interpret that as a test failure. The next evidence checkpoint is the readiness A/B result, followed by the Echo Out fixture's per-tap integrity report. No production DSP change or acceptance-threshold change.


### Echo Out negative-control coverage added — 2 January 2027, 17:00 Singapore

Created draft stacked PR #18:
https://github.com/FakeGuru69/DJ-Mix/pull/18

Branch `test/echo-out-negative-control`, head `cedd7e4ef94059aca5fc6f9b6fe71c86754efe2e`, based on Echo Out fixture head `193b45e16b977702cc72d3dd3cccbd76993a6b3c`.

The new fixture runs before the positive Echo Out transition, after both deck delay sends and shared feedback have been set to zero and the previous delay tail has been given 4.3 seconds to flush. It captures:
- A playing outgoing deck's dry programme at its production channel output.
- The production shared delay wet-return filter.

Both captures require stable readiness, contiguous PCM, zero dropped frames, no frame-limit overflow and no telemetry overflow. The dry signal must be measurable; the wet return must remain below max(1e-6, 0.5% of dry RMS). This is a negative control for unintended wet-return programme leakage, not proof of Echo Out repeat timing or decay. It adds no production DSP changes and does not relax the positive-control assertions.

PR #18 is draft and stacked on PR #17. CI evidence is not yet available for this new control. The existing run `53274627135` remains reported as in progress, with the 20-context readiness A/B step active and Echo Out lifecycle / sample-rate / 4× steps pending. The GitHub run metadata timestamp appears unchanged across polls, so this is not treated as a fresh completion signal.


### Echo Out CI failure diagnosis and harness correction — 2 January 2027, 17:08 Singapore

The previously running workflow `53274627135` has completed **failure**, not success:
https://github.com/FakeGuru69/DJ-Mix/actions/runs/53274627135

The general checks, phrase-fade PCM capture, 20-context readiness A/B and artifact upload passed. The four real-engine lifecycle/sample-rate/mobile-profile steps failed at the Echo Out PCM fixture. The captured failure report is decisive: at 44.1 kHz both dry and wet taps hit their exact 16-second buffer cap (705,600 frames), reported 133,568 dropped frames and `limitExceeded=true`. Thus the fixture invalidated its own measurement by requesting a longer capture than its configured bound. This is a test-harness capacity failure; it does not establish an Echo Out DSP failure. Because capture integrity is a hard gate, the result remains failed.

Corrective changes are on the draft stacked PR #18 branch:
- Increase both Echo Out dry and wet PCM buffers from 16 to 24 seconds.
- Increase their readiness/capture timeout from 35 to 45 seconds.
- Add `test/echo-out-negative-control` to the CI push branch allowlist so pushes to this branch actually trigger the workflow.

Commits:
- Capture-bound correction: `64039c0ce538f93084a7fd701917f4056b742a15`
- CI branch trigger: `77ea26be5d8dcba491238ff00cf3e4c5b2f370f2`

This is a capacity correction based on observed frame counts, not a relaxation of PCM integrity or audible-signal assertions. No production DSP changed. The branch query has not yet returned a new workflow run, so the correction and negative control are not verified. Next step: confirm a CI run starts, then inspect whether the negative-control baseline and extended positive Echo Out capture both pass at default, 44.1 kHz, 48 kHz and 4× CPU.


### Deeper root-cause analysis: why Echo Out capture exceeded 16 seconds — 2 January 2027

This is a source-level explanation, not just a buffer-size guess. The evidence now strongly indicates that the fixture's **fixed mix position became stale before it was used**, causing the engine to schedule the transition at the next eight-bar phrase boundary. The PCM tap was already recording during that long musical lead-in.

#### Evidence chain

1. The fixture starts the two positive-control taps, then calls:
   `await engine.executeTransition(nextTrack, echoPlan, 1.2)`.
   Thus the recording includes all time spent preparing/scheduling the transition, not only the audible transition and tail.

2. In `executeTransitionInternal`, the supplied `mixAtSec` is accepted only when:
   `mixAtSec > outPos + 0.3`.
   Otherwise it falls back to:
   `nextBlockSec(outDeck, 0.6, mixAtSec === undefined ? 4 : 8)`.
   Since this fixture supplies a mix position (1.2), a stale value selects the **8-bar** phrase path, not the 4-bar path.

3. `nextBlockSec(..., 8)` first searches `phraseBoundaries(track)`. In `src/audio/transitionEngine.ts`, when the fixture track has no measured sections, phrase boundaries are generated every eight bars. The fixture track is 124 BPM, so:
   - one bar = `240 / 124 = 1.93548 s`;
   - eight bars = `15.48387 s`.
   Its duration is 61.94 s, consistent with a 32-bar / four-phrase fixture.

4. The fixture deliberately spends time after `playTrack(track)` before calling the transition: it waits 300 ms, attaches two taps, waits for each tap's 250 ms warmup plus 32 contiguous callbacks, and runs a 350 ms negative-control capture. That is already roughly 0.7 s plus setup/runner overhead. The fixed `mixAtSec=1.2` is therefore close to the current deck position. If current position reaches 0.9 s or later, the strict condition `1.2 > outPos + 0.3` is false and the engine selects the next eight-bar phrase, around 15.48 s, rather than the intended 1.2 s point.

5. Echo Out then intentionally captures an eight-incoming-beat tail. At 124 BPM that is `8 * 60 / 124 = 3.87097 s`, plus the fixture's 250 ms post-tail margin. A roughly 14.5–15 s phrase lead plus the 3.87 s tail gives a total capture around 18.6–19.1 s. The observed capture was 19.03 s. This closely matches the failure without requiring a 15-second decode or a production audio stall.

6. The two taps both filled exactly 705,600 frames (16 s) and both reported exactly 133,568 dropped frames. This is consistent with the shared test timeline ending after about 19.03 s. It is not evidence of two separate DSP faults or necessarily an AudioWorklet rendering underrun.

#### Confidence and remaining uncertainty

- **High confidence:** the capture exceeded its configured bound because the fixture's recording window was longer than 16 s; exact counters prove this.
- **Strong, source-supported leading cause:** the fixed 1.2 s mix position became stale during the negative-control/readiness setup, causing the engine to fall back to its next eight-bar phrase boundary. The 15.48 s phrase interval plus 3.87 s tail explains the measured duration closely.
- **Not yet proven from the failed run:** the exact `outPos`, `planned`, `startPos`, `transitionStartCtx - contextNow`, and time spent in `ensureBuffer`. Those values were not logged before the integrity assertion. The next run should log all of them before waiting for the tail.

#### Correct fix — do not merely keep enlarging the buffer

The 24-second capacity correction is a safe guard against this fixture's observed maximum, but it masks the stale-position setup and wastes PCM memory/copy work. Keep it temporarily so the next CI run can reach the diagnostics, then correct the fixture itself:

- Prewarm/await the incoming buffer and analysis before arming the positive-control taps.
- Read the outgoing deck's current audio-clock position immediately before scheduling; choose a future mix position with deliberate margin, rather than hardcoding `1.2`.
- Record `outPos`, `mixAtSec`, whether the supplied position was accepted, the selected phrase boundary, `startPos`, `ctxNow`, `transitionStartCtx`, and `leadSec`.
- Arm the PCM taps only after the public transition has successfully scheduled, while confirming the scheduled start still has enough lead to capture the pre-transition dry RMS window (the engine recalculates a minimum 350 ms lead).
- Derive capture stop from the actual Echo Out `tailEnd` schedule and retain a bounded margin. Do not weaken zero-drop/contiguous/overflow gates.

The 24-second buffer and 45-second timeout remain a capacity guard, not the root-cause fix. No production DSP change is justified by this failure.

#### Platform research relevance

Web Audio's render thread processes worklet callbacks in render quanta; MDN documents the callback model and warns that code must use the actual block length rather than assume it forever. The W3C Web Audio specification describes graph rendering in sample-frame blocks. Mozilla's engineering guidance explains the real-time deadline and recommends bounded, preallocated work in the audio callback. Those sources support retaining strict capture-integrity checks; they do not suggest that a 16-second bounded-buffer overflow is evidence of an audio DSP fault:
- MDN AudioWorkletProcessor.process: https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor/process
- W3C Web Audio API: https://www.w3.org/TR/webaudio/
- Mozilla AudioWorklet real-time guidance: https://hacks.mozilla.org/2020/05/high-performance-web-audio-with-audioworklet-in-firefox/


#### Important interpretation of `droppedFrames`: recorder overflow, not necessarily audio-render gaps

A further source inspection of `scripts/verification/dj-pcm-capture-worklet.js` found that `droppedFrames` has two increment paths:
- A positive gap between `currentFrame` and the previous processed frame increments it and records a `gapRanges` entry.
- When the fixed capture buffer is full, `keepFrames !== frames` sets `limitExceeded=true` and also increments the same `droppedFrames` counter for samples the recorder could no longer store.

The 44.1 kHz failure explicitly has `limitExceeded=true`, exactly 705,600 stored frames (the full 16-second allocation), and 133,568 excess frames. Therefore the reported 133,568 are at least explained by recorder-capacity overflow; they must **not** be described as 133,568 frames of audio-engine underrun or AudioWorklet render gaps. The capture is invalid because it is truncated, but this counter alone does not establish that playback itself skipped audio.

The recorder should eventually expose separate counters such as `timelineGapFrames` and `bufferOverflowFrames`, while keeping the strict capture-validity gate as:
- no timeline gaps;
- no capacity overflow;
- contiguous stored sample timeline;
- no telemetry overflow.

That reporting improvement would make future failures much easier to classify. Do not weaken the current hard gate.


### Fixture correction plan refined from the actual engine implementation

A source review confirms the stale-position branch exactly:

```ts
const planned =
  mixAtSec !== undefined && mixAtSec > outPos + 0.3
    ? mixAtSec
    : this.nextBlockSec(outDeck, 0.6, mixAtSec === undefined ? 4 : 8);
```

The fallback helper's eight-bar path searches `phraseBoundaries(track)`; for a track with no measured sections, `phraseBoundaries` returns every eight bars. This makes the fixture's fixed 1.2s position a brittle dependency on how long the two observer attachments and negative control take.

The correction should be implemented in the browser fixture (not production engine):
1. Extend the fixture's test-only engine inspection to call the existing private `getDeckPosition(activeDeck)` through a narrow test cast, so the position is read using the engine's own rate/curve accounting rather than a duplicated approximation.
2. Explicitly call and await `engine.ensureBuffer(nextTrack)` before starting the positive PCM taps. Assert the buffer is available. This prevents incoming decode/demo rendering and analysis from consuming the scheduled lead after capture starts.
3. Immediately before `executeTransition`, read the outgoing deck position and choose a target with a deliberate future margin (initial candidate: current position + 2 seconds; assert it remains > outPos + 0.3 immediately before invoking).
4. Keep the positive taps armed only across that bounded lead plus the actual tail; log current position, requested position, accepted/fallback decision, actual `transitionStartCtx`, context time before/after setup, throw time and tail end.
5. Keep the 24s/45s bound temporarily until the new fixture proves the capture is short and valid at 44.1/48 kHz and 4x. Then reduce it to the minimum evidence-based capacity with headroom.

Do not add a production-engine test hook just for this fixture. The source-level private cast remains test-only. Do not change any Echo Out send/feedback automation or acceptance thresholds.

### Platform evidence refreshed

MDN confirms that `AudioWorkletProcessor.process()` runs synchronously on the audio rendering thread for each render block, and explicitly says implementations must inspect actual array lengths rather than assume 128 frames forever. The Web Audio specification describes render quanta and distinguishes rendering-thread deadlines from ordinary main-thread work. This supports the current policy: preallocate bounded capture memory, inspect real frame lengths, and fail invalid recordings rather than silently dropping data:
- https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor/process
- https://www.w3.org/TR/webaudio/


### Position-aware Echo Out fixture implementation opened — PR #19

- Draft PR: https://github.com/FakeGuru69/DJ-Mix/pull/19
- Branch: `test/echo-out-position-aware-capture`
- Fixture commit: `cc124d16d8f09ecfeca612fa972e26fa1d0b6835`
- CI trigger commit: `d789fc2a341bc856f8ca42b253fe1d9d6ba5a988`
- Based on PR #18 branch; not merged.

Test-only changes:
- Explicitly prewarm and analyze the incoming demo buffer before positive PCM capture.
- Inspect the outgoing playhead through the engine's existing `getDeckPosition` method (test-only cast, no production API).
- Request a mix position 2 seconds ahead of the live playhead rather than fixed 1.2 seconds.
- Log playhead, requested point, context timestamps, transition start and calculated lead.
- Assert the scheduled transition lead is under 4 seconds. This catches a distant phrase fallback before recording a long invalid capture.
- No DSP automation, capture integrity checks, or signal thresholds changed. The 24s/45s bound remains until evidence justifies reducing it.

The branch was added to the workflow push allowlist because this PR targets the PR #18 test branch, while the workflow's pull-request trigger is limited to PRs targeting `main`.

Validation run `53276899649` was queued and then started at 09:13:28Z UTC on the CI trigger commit. At the time of this note it was still in progress, with no result yet. Do not count it as a pass.


### Standard-loop entry/release transient coverage opened — PR #20

- Draft PR: https://github.com/FakeGuru69/DJ-Mix/pull/20
- Branch: `test/loop-boundary-transient-diagnostics`
- Fixture commit: `1b7e78a54b7dd37f6cb08287883fa7b3770cbe81`
- CI trigger commit: `a8db671c4b6fe5739e22a56a3bb7beb5e70d9918`
- Based on the successful standard-loop periodicity branch PR #15; not merged.

The existing loop test proves beat-grid placement, bounded loop configuration, release state, and steady-state waveform repetition (<5% normalized RMS error). It does not prove that restarting the source at loop entry or release is click-free.

PR #20 adds a separate diagnostic-only capture:
- 300ms baseline before activation;
- first 500ms after public loop activation;
- 350ms after release;
- maximum stereo adjacent-sample jump in 40ms windows around entry and release, compared with a baseline window;
- capture must be ready, contiguous, zero dropped frames, and no buffer overflow.

No pass/fail transient threshold is imposed yet. An arbitrary threshold could either reject clean musical transients or hide audible clicks. First gather repeatable metrics across default, 44.1 kHz, 48 kHz and 4x CPU-emulated Chromium, then establish controlled sine/transient/vocal-tail references and listening correlation. This PR does not change production loop DSP.

CI run `53277305889` was queued on the workflow trigger commit at the time of this note. No result yet; do not count as verified.


## 2027-01-02 follow-up — active CI and loop capture clock audit

- Rechecked CI runs 53276899649 (PR #19, Echo Out position-aware capture), 53277305889 (PR #20, loop boundary diagnostic), and 53276397083 (PR #18, Echo Out negative control). All three remain `in_progress` at this review. PR #19 has passed typecheck, unit tests, production build, browser setup, crossover, PCM calibration, same-context observer comparison, topology, and production phrase-fade capture; its 20-trial readiness A/B is still running, with lifecycle and sample-rate/4× checks pending. PR #20 has passed the initial checks and browser setup; production phrase-fade capture is running, with the later stages pending. PR #18 has reached lifecycle verification; 44.1/48 kHz and 4× checks are pending. No new Echo Out or loop-boundary result is yet accepted.
- Audited the loop boundary capture clock mapping against `scripts/verification/dj-pcm-capture-worklet.js`: the tap sets `firstFrame` to the AudioWorklet global `currentFrame` on the first captured render quantum, and the captured stereo samples are interleaved L/R. Therefore `(eventContextTime * sampleRate) - firstFrame` is the correct coordinate conversion for a context-time marker, subject to the marker being an approximate pre-call timestamp rather than the exact internal source-restart sample. The existing calculation is algebraically equivalent. This confirms the clock origin and layout, not the exact transient location or click-free behaviour.
- The loop boundary test remains diagnostic-only: it records baseline, entry-window and release-window maximum adjacent-sample jumps, but intentionally has no pass threshold until reference fixtures and listening correlation exist. Keep the capture integrity gates (ready, contiguous, zero dropped frames, no overflow) strict. Revisit the event marker placement if CI logs show the measured transient is displaced from the expected window.
- Stage 1 remains unpassed. Do not begin detection-engine or DJ-technique implementation on the strength of these in-progress runs.


## 2027-01-02 CI regression note — loop boundary diagnostic branch

- A later recheck of PR #20 run 53277305889 shows the `Typecheck` step completed with `failure`; unit tests, production build, and early browser steps are marked skipped. The workflow is still in progress because its diagnostic readiness A/B step is running under the job's continuation conditions. The job-log download endpoint currently returns 404/BlobNotFound, so the TypeScript diagnostic has not yet been identified. Do not interpret the active A/B step as an overall pass.
- Immediate next action: obtain the completed job log or inspect the Typecheck output once GitHub exposes it, fix the exact source error on the PR #20 branch, then rerun the full matrix. Do not change or relax audio acceptance thresholds to address a compile failure.
- PR #19 run 53276899649 remains in its readiness A/B step with no later lifecycle/sample-rate/4× results yet. PR #18 run 53276397083 remains in lifecycle verification. All three are still unaccepted.


## 2027-01-02 follow-up — Echo Out and loop diagnostic CI regressions

- PR #20 run 53277305889: the `Typecheck` step is failed; unit tests, build and dependent browser checks are skipped. The workflow continues some independent diagnostics, including the readiness A/B, but that does not make the job successful. Check-run annotations report zero annotations, and the job-log download endpoint currently returns 404/BlobNotFound. Exact compiler output is therefore unavailable in this inspection. Do not guess the error or mark the PR green.
- PR #18 run 53276397083: the production lifecycle step has now also completed with `failure`; 44.1 kHz verification is running under continuation conditions. Job-log download currently returns 404/BlobNotFound. This is a new unresolved lifecycle regression in the Echo Out negative-control branch, not evidence that Echo Out itself passed or failed audibly.
- PR #19 run 53276899649 remains in the readiness A/B step; no full-matrix result has appeared. No Echo Out acceptance is recorded.
- Required recovery: obtain the actual logs for the failed Typecheck and lifecycle steps once available, identify each exact failing assertion/compiler diagnostic, then make narrowly scoped test-fixture or type fixes. Keep capture integrity, PCM thresholds and all sample-rate/4× gates unchanged. Re-run complete workflows and inspect artifacts before deciding whether any Stage 1 function is accepted.


## 2027-01-02 17:23 SGT — CI recheck (corrected live step state)

Rechecked the three active workflow runs and their latest job-step states. The run-level status is still `in_progress` for all three, so none is an overall completed result.

- PR #19 / run `53276899649` / head `d789fc2a341bc856f8ca42b253fe1d9d6ba5a988`: typecheck, unit tests, production build, browser setup, crossover, PCM calibration, observer comparison, topology, phrase-fade capture, and the 20-trial readiness A/B have all completed successfully. The real-engine lifecycle step is currently running; 44.1 kHz, 48 kHz and 4x CPU-emulation steps have not started. This is materially better than the previous snapshot, but it is not Echo Out acceptance.
- PR #18 / run `53276397083` / head `77ea26be5d8dcba491238ff00cf3e4c5b2f370f2`: typecheck, unit tests, production build and earlier browser checks passed. The real-engine lifecycle step failed, and the 44.1 kHz step also failed; 48 kHz is currently running, with 4x pending. The job-log download still returns 404/BlobNotFound, so exact failure diagnostics remain unavailable. Do not infer whether the failures are fixture, environment, or production defects.
- PR #20 / run `53277305889` / head `a8db671c4b6fe5739e22a56a3bb7beb5e70d9918`: typecheck failed; unit tests, production build and dependent browser checks were skipped. The independent 20-trial readiness A/B is still running. The job-log download still returns 404/BlobNotFound, leaving the exact TypeScript error unknown. This branch must not be treated as passing because the independent diagnostic continues.

Attempted fresh log retrieval for all three jobs (IDs `164990361911`, `164988744376`, `164991678634`); GitHub returned 404/BlobNotFound for each. No source changes are made based on an unknown error. Next actions: re-fetch logs after completion; isolate PR #18 lifecycle and 44.1 kHz failures from their exact output; repair PR #20's exact compiler error; then rerun complete matrices and inspect uploaded PCM artifacts. Preserve all existing capture-integrity, signal, sample-rate and 4x gates. Stage 1 remains unaccepted; detection and technique work remain blocked by the agreed sequence.


## 2027-01-02 17:26 SGT — follow-up CI step progression

A further poll shows that the workflow jobs are still running, but additional individual steps have completed since the 17:23 note:

- PR #19 / run `53276899649`: the 20-trial readiness A/B has completed successfully, but the real-engine lifecycle step has now failed. The 44.1 kHz step is currently running; 48 kHz and 4x remain pending. Thus the earlier broad checks remain successful, but this branch has an unresolved lifecycle failure and is not accepted.
- PR #18 / run `53276397083`: lifecycle, 44.1 kHz, and now 48 kHz steps have all failed. The 4x step is running. This broadens the failure beyond the lifecycle step; exact assertions remain unknown. A workflow artifact named `production-phrase-fade-pcm-and-trace` (79,893,660 bytes) is now listed, but it is only the phrase-fade artifact and does not by itself expose the missing lifecycle/44.1/48 failure output or establish Echo Out acceptance.
- PR #20 / run `53277305889`: Typecheck remains failed; the independent readiness A/B remains running. Check-run output has no annotations, and job-log retrieval still returns 404/BlobNotFound. The changed TypeScript block was inspected, but without compiler output it would be unsafe to guess which expression fails typecheck or make a speculative patch.

Retried check-run metadata and job logs. Check-run annotations count is zero for each job; job-log downloads still return 404/BlobNotFound. No source changes are justified until exact diagnostics are available. Keep all three PRs open and unmerged. Next work remains: obtain logs/artifacts containing the actual failure details, correct only evidenced causes, and rerun the complete matrix. Stage 1 remains unaccepted; detection and DJ technique remain out of scope until audio-engine gates pass.


## 2027-01-02 — source-level failure analysis and first corrective patch

This section separates source-proven defects from hypotheses that still require the missing browser logs.

### PR #20: identified TypeScript ordering defect (high confidence)

In the failing head `a8db671c4b6fe5739e22a56a3bb7beb5e70d9918`, the new boundary diagnostic referenced `loopPcmContext` and `loopPcmDeck` at lines 1072–1073 and 1085/1090, but their `const` declarations were below the diagnostic at lines 1144–1145. There were no earlier declarations of these identifiers in the file. TypeScript block-scoped declarations cannot be used before declaration (temporal dead zone / TS2448), so this is a direct, source-supported explanation for the Typecheck failure; the exact compiler output remains unavailable, so the precise emitted diagnostic number is not claimed.

Corrective patch committed on the PR #20 branch: `430e6596726604c0628ba81af50e664471514f73`. It moves the existing test-only `loopPcmInternals`, `loopPcmDeckId`, `loopPcmDeck`, `loopPcmContext`, and active-source precondition block above the boundary capture, without changing the PCM diagnostic, DSP, capture limits, or acceptance criteria. The old duplicate declaration block is removed. The previous workflow run was still active against the older head when checked; a new completed typecheck result has not yet been observed. Do not call this fix verified until a run against the new SHA completes.

### PR #18 / #19: what the failures do and do not prove

The failing step name is `Exercise real audio engine lifecycle in Chromium`, but that step runs the entire long browser-entry scenario, not only the final `dispose()` assertions. The same applies to the 44.1 kHz and 48 kHz steps: each reruns the same full scenario with a requested AudioContext sample rate. Therefore the step conclusion alone does not localize the failure to disposal, sample-rate support, Echo Out, or any individual assertion.

PR #18 and PR #19 both show a lifecycle-step failure, despite PR #19 adding incoming-buffer prewarming and a live-playhead-relative Echo Out mix point. That common result suggests the shared browser scenario / shared Echo Out fixture path is a stronger investigation target than the old fixed-position scheduling defect alone. It does not establish a production lifecycle defect. PR #18's 44.1 and 48 kHz failures could be the same shared assertion repeated at each rate; no per-rate cause can be assigned without the missing result JSON/stack.

The most important shared test boundary is the Echo Out fixture at `scripts/verification/audio-engine-browser-entry.ts` (around lines 2016–2225): it pauses the engine, zeroes both deck sends and shared feedback, waits 4.3 seconds, restarts playback, captures dry and wet nodes, runs Echo Out, waits for the calculated tail, checks capture integrity and RMS windows, then restores playback before disposal. The final lifecycle step also asserts exact source and graph-node disconnection counts and AudioContext closure. Any earlier assertion in this sequence fails the whole job with the same step label.

### Ranked PR #18 / #19 hypotheses (not confirmed)

1. **Shared Echo Out fixture assertion / scheduling / capture-window mismatch — medium confidence as the investigation target, low confidence as a specific root cause.** The fixture combines several asynchronous stages and derives expected wet-repeat windows from observed transition context time. PR #19's 2-second live-position lead is intended to eliminate the known stale 1.2-second / eight-bar fallback, but its lifecycle step still fails. The next log must show whether the failure is schedule lead, capture integrity, dry fade RMS, repeat RMS, or a later cleanup assertion.
2. **Lifecycle instrumentation / cleanup assertion — plausible, unconfirmed.** The lifecycle wrapper counts every started AudioBufferSourceNode until its patched `disconnect()` is called and every tracked graph node until disconnected. The final assertions require exact one-for-one counts. Echo Out changes deck source ownership and later calls `playTrack(track)` before the final scrub/dispose check. A source that is stopped but whose disconnect callback has not run, or a node created through an uninstrumented factory path, could fail the fixture's bookkeeping. Only the stack/result JSON can distinguish this from an actual leak.
3. **Sample-rate-specific capture/index issue — plausible, unconfirmed.** Echo Out RMS windows translate AudioContext seconds to captured-frame offsets using `armFrame`; the worklet sets that to the first captured render quantum, so the basic coordinate origin is coherent. Nevertheless, the exact first/second repeat windows and their nonzero thresholds need to be checked against captured PCM and actual automation times at both 44.1 and 48 kHz. Prior PR #14 passed its sample-rate matrix, so a general Chromium inability to construct those rates is less likely.

### Source facts relevant to Echo Out

- The production transition setup uses the outgoing deck's shared delay send and delay feedback; the Echo Out branch schedules the send peak, outgoing dry fade, incoming deck ramp, feedback hold and tail release on the AudioContext clock.
- `resolveEchoOutSchedule` rejects non-finite/invalid timing and defines an eight-incoming-beat tail. At 124 BPM that tail is about 3.871 seconds. This schedule itself does not explain a multi-minute or 24-second capture; the earlier stale-position fallback can, because it moves transition start to the next eight-bar phrase.
- `executeTransition()` catches transition-setup errors, aborts and returns after reporting a banner; the fixture then detects the absence of an active Echo Out mix through its following assertion. A failed transition may therefore surface as a fixture assertion rather than an uncaught browser exception.

### Evidence needed before changing PR #18 / #19 production code

- Retrieve the complete browser-entry result JSON and stack from each failed run, plus the per-rate output; job log downloads previously returned 404/BlobNotFound while jobs were still active.
- Preserve the actual failing assertion text, sample rate, capture integrity counters, schedule diagnostics, and last successful `details` entry.
- If the failure is capture invalidity, inspect `droppedFrames`, `limitExceeded`, `telemetryOverflow`, `firstFrame`, `armFrame`, and `lastFrameExclusive` before interpreting RMS.
- If the failure is lifecycle, compare started/disconnected source IDs and graph-node counts before changing production cleanup.
- If the failure is wet-repeat timing, compare expected `throwAt` / `tailEnd` with actual scheduled AudioParam automation and the captured PCM envelope; do not relax the RMS thresholds without listening-validated reference evidence.

No PR #18 or #19 production change is made from the present evidence. PR #20's source-order defect has been corrected in a test-only commit, pending CI verification. Stage 1 remains unaccepted.


## 2027-01-02 17:29 SGT — recovered failure log and fixture correction

The completed PR #18 job log is now available. This supersedes the earlier “exact failure unknown” note for PR #18.

### Confirmed PR #18 root cause

The browser-entry scenario completed the Echo Out checks successfully, then failed at the final disposal-fixture precondition. The actual error was:

```text
Error: deck playback source is live after resuming the paused disposal fixture (active=0)
    at run (.../audio-engine-browser-entry.ts:2237:3)
```

The fixture sequence proves the state mismatch:
1. After Echo Out, `await engine.playTrack(track)` restores playback and the test confirms `activeSourceNodes.size >= 1`.
2. It then calls `await engine.togglePlay(null)` while the deck is already playing.
3. `togglePlay(null)` therefore pauses playback, stopping/disconnecting the deck source.
4. The next assertion incorrectly expects a live deck source and sees `active=0`.

This is a test-fixture precondition error. It is not evidence of a production disposal leak or Echo Out DSP failure.

The same job log shows the Echo Out assertions passed before that failure:
- Negative control: dry RMS `0.0403253298`, wet RMS `0` with sends and feedback zeroed.
- Positive dry/wet capture: both ready and contiguous, zero dropped frames, no buffer overflow, no telemetry overflow; 812,800 frames each at 44.1 kHz.
- Outgoing dry RMS before/after fade: `0.18924123` / `0.0000037943`.
- Wet repeat RMS: first `0.0196819`, second `0.0202872`, third `0.0000040`; the required first two repeats passed.
- The fixture restored a live deck source (`active=1`) immediately before it accidentally toggled playback off.

The same incorrect assertion and stack were observed four times in the PR #18 job log: default Chromium (44100 Hz), explicit 44.1 kHz, explicit 48 kHz, and mobile-emulated 4x CPU. This explains all four failed matrix steps; they were not independent sample-rate or CPU failures.

### Corrective fixture patch on PR #18 and #19

Both branches contained the same stale assumption/comment and erroneous toggle. Updated both test files to remove the toggle and assert the actual precondition instead: `latest?.isPlaying === true && activeSourceNodes.size >= 1`. The scrub source is then created while the restored deck source remains active, preserving the intended two-source disposal test.

- PR #18 branch commit: `5aae5443868fd7d950bdb16aa4c73e637e2b9463`; run `53278283966` is queued, not yet verified.
- PR #19 branch commit: `ed3301c4d701c47457357017855d1492892b4bc9`; a new run against this SHA has not yet appeared in the run list at this check. The older run remains in progress and has not exposed its logs.

Do not mark either branch accepted until the full matrix and artifacts pass. PR #19's exact previous lifecycle failure remains unconfirmed until its own log becomes available, although its shared fixture contains the same proven defect.

### PR #20 typecheck fix

The source-order correction is committed as `430e6596726604c0628ba81af50e664471514f73`. New run `53278170222` is now in progress against that exact SHA; its typecheck step has not yet started (dependencies are installing). The old run `53277305889` was cancelled when the new commit triggered CI. No typecheck pass is claimed yet.

### Updated diagnosis

- PR #18: confirmed test-fixture state bug; Echo Out negative and positive PCM assertions passed in the captured 44.1 kHz run before the later fixture error.
- PR #19: same fixture defect is present in source and has been corrected, but its previous failure log is still unavailable; do not retroactively claim its Echo Out positive test passed.
- PR #20: confirmed declaration-before-use defect from source; corrected and awaiting CI.
- Production audio engine: no production DSP change is justified by these failures. Stage 1 remains unaccepted pending rerun evidence, combined-tool coverage, and full matrix results.


## 2027-01-02 17:31 SGT — follow-up after first corrective commits

- PR #18's completed log confirms the accidental toggle bug across all four profiles: default Chromium, explicit 44.1 kHz, explicit 48 kHz and 4x mobile CPU emulation all fail at the same final assertion with `active=0`. This is one repeated fixture-state failure, not four independent rate/CPU regressions.
- PR #18 correction commit `5aae5443868fd7d950bdb16aa4c73e637e2b9463` removes the erroneous `togglePlay(null)` after `playTrack(track)` and asserts the restored playback state instead. New workflow run `53278283966` is queued.
- PR #19 correction commit `ed3301c4d701c47457357017855d1492892b4bc9` applies the same fixture correction. The old PR #19 workflow is still active; no new run for this head was visible at the latest poll. The exact old failure remains to be confirmed from its log.
- PR #20 correction commit `430e6596726604c0628ba81af50e664471514f73` moves the loop PCM declarations above first use, but new run `53278170222` has already reported Typecheck failure. Therefore the declaration-order defect was real, but it was not the only remaining compiler blocker or the compiler is reporting an additional error. The new job log is still unavailable (404/BlobNotFound); do not claim the fix passed and do not make a second speculative patch.
- The latest PR #20 run's independent phrase-fade capture step is running despite Typecheck failure. That independent step does not make the job green or validate the loop boundary change.

Next: obtain the exact PR #20 compiler output when GitHub publishes logs; inspect the PR #18 rerun for whether the disposal fixture now passes and whether any later independent assertion appears; allow PR #19's previous run to finish and retrieve its failure output, then validate its correction. Preserve all capture integrity and signal thresholds.


## 2027-01-02 17:32 SGT — corrective CI run start

- PR #18 rerun `53278283966` is now in progress against corrected head `5aae5443868fd7d950bdb16aa4c73e637e2b9463`. Typecheck has passed; the same-context observer comparison is running. Full browser/lifecycle/sample-rate/4x results remain pending.
- PR #19 rerun `53278289027` is now visible and in progress against corrected head `ed3301c4d701c47457357017855d1492892b4bc9`. No result accepted yet.
- PR #20 run `53278170222` remains in progress against `430e6596726604c0628ba81af50e664471514f73`, but Typecheck has failed again. The exact compiler log remains unavailable while the independent phrase-fade step runs. The declaration-order patch is not sufficient to clear typecheck; wait for the full diagnostic before editing again.


## 2027-01-02 17:35 SGT — PR #20 compiler and measurement-method review

### Likely second TypeScript failure after declaration-order correction

The CI check is `npm run lint`, which runs `tsc --noEmit`. The branch lockfile resolves TypeScript `7.1.2`; the repository tsconfig does not set `strict: false`. TypeScript 7 adopts TypeScript 6's strict-by-default behavior (official TypeScript 7 announcement: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/; compiler options: https://www.typescriptlang.org/docs/handbook/compiler-options.html).

The new diagnostic reads `boundaryPcm.firstFrame` in arithmetic twice. The imported `PcmCaptureResult` interface explicitly declares `firstFrame: number | null`. The preceding runtime assertion checks `boundaryPcm.contiguous`, but the local `assert(condition: unknown, ...)` helper has no TypeScript assertion signature, and TypeScript cannot infer that a separate boolean property makes `firstFrame` non-null. Under strict null checking this is a direct likely TS18047 (“possibly null”) at the entry and release frame calculations. This is the strongest source-level explanation for the second Typecheck failure after moving declarations; exact CI diagnostics are still unavailable, so label it highly likely rather than confirmed compiler output.

Corrective commit pushed: `f8ae130fad980a6f49a09d4d07436e8adb1ce2e2`. It snapshots `firstFrame`, explicitly throws if null, and uses the narrowed local for both calculations. This is also a meaningful runtime guard: a malformed/incomplete capture cannot silently generate invalid frame coordinates. Workflow run `53278622891` was created against this SHA and was pending at the latest poll; no Typecheck result yet.

### PR #20 measurement-method findings (separate from TypeScript)

1. **It does not capture the internal loop wrap.** The diagnostic waits 300ms, activates a one-bar loop, waits 500ms, releases, then waits 350ms. At 124 BPM a bar is about 1.935s, so the loop's first wrap occurs well after the 500ms hold. The diagnostic measures source-restart transients on activation and release, but not the actual repeated loop seam. The existing periodicity test compares repeated periods; a seam discontinuity repeated identically every cycle can still produce a low period-to-period difference. To claim loop-boundary quality, add a separate wrap event window.
2. **The baseline and event windows have different durations.** Baseline max jump is measured across 200ms (0.05–0.25s); entry and release use 80ms each (±40ms). A maximum statistic tends to increase with the number of samples, so these maxima are not directly comparable. Use equal-duration windows or report a distribution statistic such as RMS/p99.9 adjacent difference alongside max.
3. **Stereo is collapsed.** The helper iterates L/R but returns one maximum. The PR description says per-channel metrics; emit left and right separately so one bad channel is not hidden and asymmetry remains visible.
4. **Window clipping can look like a zero transient.** `adjacentJumpMax` clamps indices to the captured range and returns 0 if the requested window lies outside the data. Assert that every requested baseline/entry/wrap/release window is fully inside the captured frame range before computing metrics. Otherwise a bad event-to-frame mapping could produce a false zero.
5. **Event timestamps are pre-call estimates.** They are sampled immediately before `toggleLoop`; the engine then calls `restartActive` and `startDeckPlayback`, whose `AudioBufferSourceNode.start` uses the AudioContext current time at the call. The difference should be small, and ±40ms likely covers it, but log the new deck source's `startedAtCtx`, loop endpoints, and playback rate after activation. Derive first-wrap time from `startedAtCtx + (loopEnd-loopStart)/playbackRate` and capture around that audio-clock event rather than assuming wall-clock waits.

### Web Audio reference implications

The Web Audio specification defines loop body as `[loopStart, loopEnd)`, supports subsample-accurate loop endpoints, and interpolates the loop splice as if the loop occurred in sequential non-looped regions. Loop property changes take effect on the next rendering quantum. See https://www.w3.org/TR/webaudio-1.0/#Looping and MDN's loop property https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode/loop. These are platform semantics, not proof that a specific source loop is perceptually click-free: fixture PCM must still measure the actual app output, including the internal wrap and start/release restarts.

### Recommended next PR #20 scope

Keep the current diagnostic-only/no-threshold stance, but make its evidence complete: (a) explicit nullable frame guard (now committed), (b) equal-duration baseline/event windows, (c) separate L/R metrics, (d) assert window coverage, and (e) add first internal wrap capture based on actual source schedule. Then retain logs and PCM artifacts for default, 44.1kHz, 48kHz and 4x CPU. Only after controlled sine, transient and vocal-tail references are correlated with listening should a hard transient acceptance threshold be proposed. No production DSP changes are justified by PR #20 at this stage.


## 2027-01-02 17:38 SGT — PR #20 nullable guard verified; diagnostic expanded

- Run `53278622891` for commit `f8ae130fad980a6f49a09d4d07436e8adb1ce2e2` completed the Typecheck step successfully. This confirms that the explicit nullable `firstFrame` guard, together with the prior declaration move, clears the previously failing Typecheck in that commit. It does not validate the later expanded diagnostic.
- Expanded the PR #20 diagnostic in commit `6a43a52b5046d68452e3b150f32520224e189b61`:
  - Captures the first internal loop wrap in addition to activation and release, using actual `startedAtCtx`, `loopStart`, `loopEnd`, and `playbackRate` to estimate the audio-clock wrap time.
  - Extends bounded capture to six seconds to cover a one-bar wrap even at slower fixture tempos.
  - Uses equal 80ms windows for baseline, entry, first wrap, and release.
  - Emits separate left/right maximum adjacent-sample jumps.
  - Asserts every event window lies fully within captured PCM, preventing clamped/out-of-range windows from silently reporting zero.
  - Keeps the diagnostic-only/no hard threshold rule and makes no production DSP changes.
- New workflow run `53278744580` was created for the expanded head and was pending at the latest poll. The prior Typecheck pass belongs to the earlier `f8ae130` head only; the new commit still needs its own Typecheck and full matrix.


## 2027-01-02 17:40 SGT — expanded PR #20 Typecheck result

Run `53278744580` for expanded head `6a43a52b5046d68452e3b150f32520224e189b61` has now passed Typecheck. Browser runner/Chromium installation is in progress; PCM topology, loop diagnostic, sample-rate and 4x checks are not yet complete. This validates TypeScript compilation of the expanded diagnostic only, not runtime correctness or audible loop quality.


## 2027-01-02 17:43 SGT — align loop boundary measurements to actual source starts

Further review of `startDeckPlayback()` showed it records `deck.startedAtCtx` at the exact AudioContext time passed to `AudioBufferSourceNode.start()`, and records `deck.startOffset` as the actual safe source offset. The previous diagnostic used `ctx.currentTime` sampled immediately before `toggleLoop()` for entry/release. Since `toggleLoop()` synchronously calls `restartActive()` and creates a replacement source after some JS work, pre-call time is only an estimate.

Corrected in PR #20 commit `f9991c054c1919ac1e7f2b6779b30e94dbe248d1`:
- Entry window is now centered on the replacement source's actual recorded `startedAtCtx` after loop activation.
- Release window is centered on the replacement source's actual recorded `startedAtCtx` after loop release.
- First wrap is computed as `startedAtCtx + (loopEnd - startOffset) / playbackRate`, explicitly using the first pass from the actual start offset. In this engine, loopStart is set to that same safe start offset, so this is also one loop period at the current constant rate.
- This removes avoidable pre-call timing error and makes the measured event centers align with the engine's own source scheduling metadata.

A new workflow run `53278916632` was created for this commit and was pending at the latest poll (jobs not yet published). Prior run `53278744580` is still testing commit `6a43a52b...`, not the latest code. No runtime/full-matrix result is claimed for `f9991c0` yet.

Current loop diagnostic status remains diagnostic-only. The Web Audio spec treats loopEnd as exclusive, loop endpoints are subsample-accurate, and interpolation occurs at the splice; nevertheless the app-level source restart/seek path and browser output still require direct PCM evidence. References: https://www.w3.org/TR/webaudio-1.0/#Looping ; https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode/loopEnd .


## 2027-01-02 17:46 SGT — TypeScript follow-up on actual loop source offset

The first CI run for source-clock alignment (`53278916632`, commit `f9991c054c1919ac1e7f2b6779b30e94dbe248d1`) reported the Typecheck step as failed. GitHub's job-log download was not yet available, so the exact compiler diagnostic could not be retrieved. A direct source audit identified a concrete mismatch introduced by the correction: the test-only structural cast for each deck exposed `startedAtCtx` and `playbackRate`, but not the already-existing `startOffset` field that the new first-pass calculation reads. This would produce a TypeScript property-not-found error.

Corrected in PR #20 commit `0e5fdc089d7bdab36820a45fe2adaf2c418cb0df` by adding `startOffset: number` to both deck shapes in that diagnostic-only cast. This is a test typing correction, not a production engine change. New workflow run `53279061848` was pending at the time of this update. The previous run's Typecheck failure remains a recorded failure; the new commit must pass its own Typecheck and runtime matrix before acceptance.

The failed run continued its independent AudioWorklet readiness/capture diagnostic steps despite the Typecheck failure. Do not treat those partial diagnostic steps as an overall pass or as a substitute for the gated Chromium lifecycle matrix.


## 2027-01-02 17:49 SGT — Echo Out corrected fixtures advance through readiness checks

Latest workflow polling for the corrected Echo Out fixture commits:
- PR #18 commit `5aae5443868fd7d950bdb16aa4c73e637e2b9463`, run `53278283966`: Typecheck, unit tests, production build, and the 1-second / 128-contiguous-callback production PCM capture step have passed. The 5-immediate / 10-gated / 5-delayed AudioWorklet readiness A/B step was still running. Chromium engine lifecycle and the 44.1 kHz, 48 kHz and 4× CPU profiles had not yet run.
- PR #19 commit `ed3301c4d701c47457357017855d1492892b4bc9`, run `53278289027`: same observed status — compile/build and gated phrase-fade capture passed; readiness A/B remained in progress; lifecycle and sample-rate/CPU matrix pending.

These are useful preliminary green checks, not Echo Out acceptance. The A/B step is a separate capture-integrity/readiness experiment and the full audio-engine profiles are still required. No claims are made about the Echo Out tail metrics from the corrected fixtures until the full run and uploaded PCM evidence are available.

PR #20 follow-up commit `0e5fdc089d7bdab36820a45fe2adaf2c418cb0df` has a new workflow run `53279061848`; it had entered job setup, with Typecheck not yet started at the latest poll. The preceding `f9991c0` run's Typecheck failure is not considered fixed until this new commit passes.
