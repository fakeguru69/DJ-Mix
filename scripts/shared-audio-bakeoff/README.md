# Shared Audio Engine Bake-off Harness

Candidate-neutral verification for Claude, ChatGPT and the live app. Each candidate uses an adapter; the adapter translates public operations but must not implement DSP, repair behaviour, change fixtures or weaken assertions.

## Layers
1. Deterministic offline render: EQ, crossover, stereo, gain, echo/reverb decay, peak, DC and clicks.
2. Real browser integration: transport, transition, cancellation, load failures and interruption.
3. Lifecycle: source/graph cleanup, recorder, wake-lock, repeated cycles and 60-minute soak.
4. Device/listening: physical phone, screen-off, calls/audio focus, real songs and blind listening. CI cannot replace this.

## Run pure metrics
~~~sh
node --test scripts/shared-audio-bakeoff/audio-metrics.test.mjs
~~~

Pin candidate SHA, harness SHA, browser, OS and sample rate. Use identical fixture bytes, scenario order, timeouts and thresholds. Run each scenario at least three times and report every result. Status values are PASS, FAIL, UNSUPPORTED or INCONCLUSIVE. Never turn unsupported into pass or infrastructure failure into candidate failure.

Thresholds are frozen in the shared contract before the bake-off. Publish raw JSON and dimension-level scorecards; do not hide trade-offs in one aggregate number.
