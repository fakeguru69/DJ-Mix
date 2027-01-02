# DJ-Mix Batch 003 — Mixxx audio-engine architecture study

**Date:** 2027-01-02  
**Scope:** Source-backed architecture research to guide the web-first DJ-Mix audio engine. This is a design review, not a claim that Mixxx code can be copied into the browser app, and not a Stage 1 acceptance result.

## Executive finding

DJ-Mix should not invent the conceptual audio-engine architecture from scratch. Mixxx is a mature open-source reference for the *separation of responsibilities* and *signal-flow organisation*: independent deck/channel processing, a central mixer, explicit pre-/post-fader effect stages, separate output buses, and strict real-time callback discipline. Its native C++ engine is not a drop-in implementation for Web Audio, and its callback thread model differs from browser scheduling and AudioWorklet execution.

The right approach is to reuse proven design principles and test cases while retaining DJ-Mix's existing Web Audio implementation unless evidence shows a specific design defect.

## Primary source findings

### 1. Real-time audio callback discipline

Mixxx's engine guide describes the operating system requesting audio buffers hundreds of times per second. The callback thread is real-time-sensitive; blocking I/O and mutex locking are discouraged because they can cause audible skips/underruns. Its processing model uses bounded audio buffers and in-place processing for most engine objects.

Source: [Mixxx Developer Guide — Engine](https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Engine).

**Application to DJ-Mix:** treat every AudioWorklet process quantum as a real-time boundary. No network/file I/O, unbounded work, synchronous waits, logging-heavy paths, or avoidable per-quantum allocation. Keep decoding, track analysis, waveform work, planning and UI state outside the real-time render path. Bound buffers and telemetry. Test under CPU contention and long sessions, not just short happy paths.

**Important difference:** Mixxx owns a native audio callback and can process its own sample buffers directly. A Web Audio application relies on browser-managed graph scheduling; AudioWorklet is the closest real-time processing surface but not an equivalent native device callback. Avoid assuming native callback guarantees transfer unchanged to Safari/Chrome.

### 2. Decks are independent channels; the mixer owns summing and routing

Mixxx's `EngineMixer` registers multiple `EngineChannel` instances, processes active channels, applies channel volume and routes them into main/headphone buses. Decks and samplers share the `EngineDeck` abstraction, while other sources can implement their own channel types.

Source: [Mixxx Developer Guide — Engine](https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Engine).

**Application to DJ-Mix:** preserve independent Deck A/B source and processing state. Do not let a transition reset user-owned physical-channel controls. Treat the master as an explicit summing/routing stage. Any monitoring, recording, analysis or test tap should be an intentional branch with known gain and no accidental feedback into the audible path.

### 3. Effect placement is part of the sound, not merely UI organisation

Mixxx distinguishes pre-fader and post-fader processing. Its effects framework models individual effects, effect slots and chains, and allows chains to be applied to deck channels, master output and headphone output.

Sources: [Mixxx Effects Framework](https://github.com/mixxxdj/mixxx/wiki/Effects-Framework), [Mixxx Developer Guide — Engine](https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Engine).

**Application to DJ-Mix:** document and test where EQ, filter, channel FX, transition FX, reverb/delay sends and master processing sit relative to channel fader and crossfader. A send that should tail after a channel fader closes must be routed deliberately; a pre-fader effect and post-fader effect must not be treated as interchangeable. Transition-owned FX automation should remain separate from manual channel send controls. Verify both deck directions and abrupt transition cancellation.

### 4. Mixing EQ is not just three generic gain knobs

Mixxx supports multiple mixing equalizer types, including isolator-style EQ and adjustable shelf/band boundaries. Its documented default low/mid/high regions and available EQ topologies illustrate that different EQ designs have different phase and CPU characteristics.

Sources: [Mixxx Features — EQ and Crossfader Control](https://mixxx.org/features/), [Mixxx manual EQ section](https://denis.elib.ru/wp-content/uploads/2023/09/mixxx-manual-2.3-en.pdf#page=111).

**Application to DJ-Mix:** verify actual frequency response, crossover interaction, phase behaviour, centre detent unity, kill attenuation, gain compensation and combined EQ+filter+fader response. Do not infer quality from knob movement or a single tone. Keep the current implementation until a measured response shows a defect; compare response against an explicit target rather than copying an arbitrary EQ curve.

### 5. Feature inventory is not proof of implementation quality

Mixxx's user-facing feature list describes EQ, crossfader curves, loops, quantization, beat rolls and cueing as distinct capabilities. These are implemented across engine components rather than as a single generic “DJ effect.”

Source: [Mixxx Features](https://mixxx.org/features/).

**Application to DJ-Mix:** keep a capability matrix that separates (a) UI exposed, (b) API/state implemented, (c) real-time graph connected, (d) rendered PCM verified, and (e) representative-track listening/device verified. A feature must not be marked complete based on its UI or type declaration alone.

## Proposed architecture checks for DJ-Mix

These are review criteria, not instructions to rewrite the current graph:

1. **Deck isolation:** prove Deck A/B EQ, filter, trim, fader, sends and source lifecycle are independent.
2. **Explicit signal-flow contract:** document node order and branch points for each deck, transition routing, master, and any monitor/record/test taps.
3. **Ownership boundaries:** distinguish persistent user channel controls from temporary transition automation and from track/deck lifecycle state.
4. **Effect-tail policy:** specify whether each effect is pre/post fader, whether it may ring after stop/abort, and exactly which lifecycle event clears it.
5. **Real-time safety:** keep heavy detection, stem separation, file operations and control-plane orchestration outside the render quantum.
6. **Headroom:** test worst-case combined deck gains, EQ boosts, effects feedback and master summing with peak and true-peak measurements; do not rely on normalized demo tracks.
7. **Regression matrix:** run tests at both supported sample rates, both transition directions, simultaneous tool combinations, repeated deck reuse, and constrained CPU.
8. **Device truth:** treat Chromium CPU emulation as a screening test only. Confirm actual iPhone Safari and Android Chrome behaviour before Stage 1 sign-off.

## What not to copy

- Do not port Mixxx's native C++ callback architecture wholesale into a Web Audio app.
- Do not add a custom DSP AudioWorklet for features already correctly handled by native Web Audio nodes unless measurements justify it.
- Do not move track analysis, AI planning or expensive transforms onto the real-time render thread.
- Do not equate a passing Mixxx feature checklist with DJ-Mix implementation evidence.
- Do not replace the current graph wholesale just because a mature reference uses a different architecture.

## Decisions and next actions

- Keep DJ-Mix web-first and retain the current Web Audio engine while Stage 1 defects are diagnosed.
- Use Mixxx as the primary open-source reference for channel ownership, bus routing, effect placement and real-time discipline.
- Add explicit graph-routing and channel-isolation assertions to the Stage 1 verification matrix.
- Prioritise the current phrase-fade PCM CI failure and its readiness A/B traces; do not start a parallel engine rewrite.
- After the audio-engine gate passes, research and validate the detection and transition-planning architecture separately.

## Evidence limitations

This review uses Mixxx's public developer documentation, effects framework documentation, user-facing feature page and EQ manual description. It does not claim to have built or run Mixxx, benchmarked its DSP against DJ-Mix, or established browser-device performance. Mixxx source code should be inspected at the relevant implementation files before any algorithm or signal-flow detail is copied.

## References

- [Mixxx Developer Guide — Engine](https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Engine)
- [Mixxx Effects Framework](https://github.com/mixxxdj/mixxx/wiki/Effects-Framework)
- [Mixxx source: EngineMixer](https://github.com/mixxxdj/mixxx/blob/main/src/engine/enginemixer.cpp)
- [Mixxx Features](https://mixxx.org/features/)
- [Web Audio API specification](https://webaudio.github.io/web-audio-api/)
- [Mixxx manual — Equalizers](https://denis.elib.ru/wp-content/uploads/2023/09/mixxx-manual-2.3-en.pdf#page=111)
