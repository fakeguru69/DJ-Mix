# Independent Claude second audit prompt — DJ-mix audio engine

**Audit target:** repository `FakeGuru69/DJ-mix`, branch `repair/audio-engine-stage-1`, current tested commit `48c10464072f3e2fca734e87a81c262e7695a58c` (short SHA `48c1046`).

## Role and independence

Act as an independent, adversarial senior audio-engineering auditor of the current implementation. Your job is to find defects, invalid assumptions, missing tests and overstated claims—not to praise the work or build a competing implementation.

Do not modify files, push commits, open a competing implementation branch, or redesign the engine. Do not treat ChatGPT's comments, prior Claude audit, test names, or documentation as proof. Inspect the current branch source and tests directly. If the branch has advanced beyond the target SHA, identify the exact SHA you actually inspected and do not silently mix evidence from different revisions.

The current CI workflow for `48c1046` passed: TypeScript, unit tests, production build, Chromium crossover render, real-engine lifecycle, and the 4× CPU mobile-emulation lifecycle/rapid-fader probe. The rapid-fader fixture now mutes normal programme input and injects a calibrated 1 kHz tone after the programme-gain stage into the production crossfader-gain node. Production DSP and thresholds were not changed. Verify this independently; a green synthetic fixture is not proof of musical or physical-device behaviour.

## Required audit areas

### 1. Re-check the earlier defects against current source

Independently trace each item through implementation and regression tests:

1. Outgoing programme gain dipping before a scheduled transition.
2. Global playing state becoming false when the outgoing source ends during a mix.
3. Repeated retries of an unreadable/unavailable next track.
4. Mix Now while paused leaving preparation stuck.
5. Manual brake playhead position diverging from audible source time.
6. Incoming deck inheriting stale loop state.
7. Pause during first-track loading leaving initialization/loading stuck.
8. Wake-lock reacquisition after foreground return and stale async wake-lock races.
9. Transition setup exceptions leaving the engine stuck in mixing/preparation state.
10. Manual loop starting off-beat.
11. Mix Now resume/retry behaviour and any related cancellation races.

For every item, report: current code path, whether the defect is actually fixed, exact regression test and what it asserts, untested edge cases, and confidence. Explicitly distinguish a source-level guard from a behavioural test.

### 2. Audit the production Web Audio graph

Trace the complete signal path for both decks and the shared output/FX graph. Assess at minimum:

- Programme trim/gain versus independent crossfader gain ownership.
- Equal-power crossfader law, smoothing, endpoint behaviour, rapid movement, and interaction with transition automation.
- Three-band EQ implementation and crossover/filter topology, including phase, magnitude, crossover summation, channel consistency and gain staging.
- Bass swap and EQ swap: whether the intended spectral bands actually hand over without a hole or excessive overlap.
- Filter blend and filter sweeps.
- Echo/delay: tempo division, feedback stability, filtering, send/return routing, tail behaviour and freeze/hold/release semantics.
- Reverb: impulse design, wet/dry routing, decay, headroom and tail cleanup.
- Loops, loop roll, slip/roll and loop state through transition, abort, seek, pause and deck replacement.
- Scratch, backspin, brake, chopper and one-shot source lifecycle.
- Combined operation: simultaneous EQ + crossfader + echo/reverb + loop or transient technique.
- Master compressor/peak guard: actual peak protection, pumping, clipping, inter-sample peak limitations and whether claims about oversampling are justified by the implementation.

Identify any Web Audio API scheduling mistakes, AudioParam cancellation/anchoring errors, graph disconnections, races, stale callbacks, source ownership problems, leaks, unbounded feedback, clicks or unintended gain jumps. Do not infer audible quality from code shape alone.

### 3. Challenge the rapid-fader regression

Inspect the exact test fixture, injection point, graph topology, analyser window, sample-rate assumptions, 4× CPU profile, fader positions, settling time and assertions.

Answer:
- Does injection after the programme-gain stage isolate the crossfader while still traversing the intended production nodes?
- Is the analyser connected at a valid tap point and does it observe only the intended deck?
- Are RMS/peak/click metrics calibrated and mathematically appropriate?
- Can the analyser window span multiple fader positions or include startup/stop transients?
- Does the test exercise both deck identities and both directions?
- Could it pass while real programme audio still clicks, clips or dips?
- What additional deterministic PCM test would close the gap?

Do not recommend weakening thresholds unless you demonstrate that the existing bound is invalid using a documented reference signal and calculation.

### 4. Audit the technique matrix and test evidence

There are 24 declared transition techniques and 24 direct schedule probes in the browser harness. Treat that as schedule-level coverage only. Rendered-PCM technique acceptance is currently 0/24.

Check whether every probe genuinely calls the production transition path, verifies technique-specific events and expected values, checks early/late handoff, abort cleanup and stale automation, and whether the inventory can drift from the actual type union.

Design a minimum viable rendered-PCM acceptance plan for the first seven high-priority techniques:
- phrase_fade
- phrase_cut
- bass_swap
- filter_blend
- long_eq_blend
- breakdown_swap
- harmonic_fade

Specify how to capture the real production graph, both deck directions, 44.1 and 48 kHz, unity and non-unity trims, multiple BPM pairs, and synchronized AudioContext event traces. Define objective metrics for programme RMS/envelope, first audible incoming sample, bass-band transfer, peak/true-peak estimate, adjacent-sample discontinuity, FX tails and post-abort silence/state. State what requires listening tests rather than numeric assertions.

### 5. Phone-class feasibility

Review CPU, allocation, memory, decoding, key-lock, reverb impulse generation, analyser use, timers and source/node lifecycle for realistic mobile constraints. Distinguish 4× desktop CPU emulation from physical Android/iOS evidence. Identify likely performance cliffs when multiple effects and transitions run together. Propose measurable target-device tests: CPU, memory, audio latency, underruns/dropouts, thermal/long-session stability, foreground/background and interruptions.

### 6. Prioritised findings

Return a concise but rigorous report with:

- **P0 / P1 / P2 / P3** severity.
- Exact file paths and line ranges for every finding.
- Affected user-visible/audio behaviour.
- Concrete reproduction steps or a deterministic test proposal.
- Why existing tests do not catch it.
- Recommended minimal fix (do not implement it).
- Whether it blocks Stage 1 audio-engine acceptance.

Separate confirmed defects from risks, hypotheses and missing evidence. Do not claim a defect solely because a physical-device test is absent; label that as an evidence gap.

## Required final verdict

Give explicit answers:

1. Is the audio engine structurally sound enough to proceed to rendered-PCM acceptance testing? Why?
2. Are any P0/P1 defects still present?
3. Which existing tests are misleading, incomplete or vacuous?
4. What are the five highest-value next engineering actions, in order?
5. Is it defensible to begin detection-engine work now, or must Stage 1 remain the priority?

Do not implement changes. Do not recommend moving to detection until the audio-engine acceptance gates are met. Be direct and evidence-based; challenge both the code and the claims in `docs/CLAUDE_AUDIT_DISPOSITION.md` and `docs/TECHNIQUE_ENVELOPE_ACCEPTANCE_MATRIX.md`.
