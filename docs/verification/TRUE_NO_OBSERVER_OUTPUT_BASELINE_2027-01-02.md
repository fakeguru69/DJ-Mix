# True No-Observer Output Baseline — 2027-01-02

## Purpose

The earlier `DJ_TRANSITION_TIMELINE_ONLY=1` mode was not a true no-observer baseline: it attached a diagnostic AudioWorklet timeline probe to the production master output. This experiment adds a separate mode that exercises the real production `DjAudioEngine.executeTransition()` phrase-fade path without attaching a PCM capture tap, timeline probe, analyser, or other diagnostic audio node.

## Measurement design

- Uses the production engine and its normal demo-track playback and phrase-fade transition.
- Adds zero diagnostic AudioWorkletNodes and zero PCM capture taps.
- Does not connect any diagnostic node to the production graph.
- Samples `AudioContext.state`, `currentTime`, `getOutputTimestamp()`, latency metadata, and `playbackStats` when exposed by the browser.
- Polls at approximately 250 ms from the main thread; this is lightweight telemetry, not a real-time callback observer.
- Stores the sampled evidence as `artifacts/dj-pcm-no-observer/no-observer-baseline.json`.

## Interpretation limits

A passing run establishes that the production transition completed while the AudioContext clock advanced and the browser-reported context/output telemetry did not regress. If `playbackStats` is unavailable, it does **not** establish absence of device-output underruns or audible glitches. Browser output timestamps are not an independent physical loopback recording.

The existing timeline-only, no-copy PCM and copy-enabled PCM modes remain separate observer conditions. Compare their results against this no-observer baseline; do not infer causation from one run. Randomize and repeat conditions before attributing a failure to the production graph or observer.

## Acceptance

- The test must report zero diagnostic audio-graph observers.
- The production phrase-fade must complete and hand off to the incoming track.
- The AudioContext must remain running and its clock must advance.
- Any available output timestamp samples must be non-regressing.
- Missing playbackStats is reported as unavailable, not treated as a pass for physical output continuity.

## Next experiment

Run randomized repeated trials of (A) no observer, (B) timeline-only observer, (C) PCM tap with sample copying disabled, and (D) PCM tap with copying enabled. Repeat at 44.1 kHz and 48 kHz, then under CPU throttling. A real hardware output-loopback test remains necessary to establish audible continuity.
