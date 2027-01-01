# Shared Audio Bake-off v1 — Implementation Record

Date: 1 January 2027

## Why this exists

The interim Claude/ChatGPT comparison identified two incompatible test suites: Claude's real-player fault scenarios and ChatGPT's rendered-output measurements. The previous ChatGPT suite could not start on Claude because it imported a ChatGPT-only helper file. That is a harness portability failure, not evidence against Claude.

This work creates a third, neutral verification workstream. It is isolated from both engine implementations and owns the shared contract, fixtures, measurements and scorecard.

## Branch

- Branch: `verification/shared-audio-bakeoff-20270101`
- Base: `repair/audio-engine-stage-1` at `1962e98a1486783cc89a607cab602690decb4737`
- Current head at this record: `0d2413aaf27e0c6e3e429ea5d330a4d2ce3d17f6`
- `main` is not modified and no PR has been merged.

## Implemented

- `scripts/shared-audio-bakeoff/README.md`: neutral test architecture, layers and fairness rules.
- `scripts/shared-audio-bakeoff/ADAPTER_CONTRACT.md`: common adapter boundary and scenario matrix.
- `scripts/shared-audio-bakeoff/audio-metrics.mjs`: candidate-neutral PCM metrics for RMS, peak, 4x linear-interpolation peak estimate, DC, channel RMS, stereo correlation and adjacent-sample discontinuity.
- `scripts/shared-audio-bakeoff/audio-metrics.test.mjs`: deterministic tests for sine metrics, correlated/anti-phase stereo, DC/discontinuity, invalid PCM and dB calculations.
- npm test now includes the new pure metric tests.
- CI is configured to run on this verification branch.

## Important measurement limitation

The 4x peak value is explicitly an interpolation-based estimate, not a standards-compliant BS.1770 true-peak measurement. The harness must not label it dBTP or claim broadcast-grade true peak. A standards-compliant oversampling implementation remains a required next step. Similarly, loudness weighting and gated programme loudness are not yet implemented.

## Not yet implemented

This is the first foundation, not a completed bake-off engine:
- no candidate adapters yet for Claude, ChatGPT or main;
- no shared fixture corpus/fixture byte hashes yet;
- no executable browser scenario runner yet;
- no automated capture/normalisation of real-player fault scenarios;
- no complete frequency-response, phase, echo/reverb-window, transition loudness, click and clipping report pipeline;
- no phone/device, screen-off, audio-focus or 60-minute soak automation;
- no scorecard generator.

## Next implementation sequence

1. Freeze common fixture format and generate deterministic tone, impulse, noise, correlated/anti-phase stereo, kick/bass, vocal/transient and synthetic-song-pair fixtures. Publish SHA-256 for every fixture.
2. Implement a browser runner that loads adapters by explicit module path and executes a common scenario registry.
3. Add adapters for ChatGPT candidate, Claude candidate and live app. If a public operation differs, map it in adapter glue only. Never import candidate-private helper modules from the common runner.
4. Port Claude's 12 awkward-moment cases into common scenarios, including real-player fault injection where possible. Add equivalent cases missing from Claude's list.
5. Port ChatGPT's spectral and output measurements into shared metric code; add calibrated true-peak, loudness, phase, click and decay metrics.
6. Run the exact same harness commit against pinned candidate SHAs, at least three runs each, then publish raw JSON and dimension-level scorecards.
7. Add a physical Android phone listening/soak protocol; report it separately from CI.

## Current CI

The first CI run is queued for head `0d2413aaf27e0c6e3e429ea5d330a4d2ce3d17f6`:
https://github.com/fakeguru69/DJ-Mix/actions/runs/53093141031

No test result is claimed until this run completes.


## Fixture foundation update — 1 January 2027

- Added `scripts/shared-audio-bakeoff/fixtures.mjs`: deterministic tone, impulse, seeded-noise and stereo (mono/correlated/anti-phase/right-only) fixture generators.
- Added `fixtures.test.mjs`: determinism/hash repeatability, PCM metadata, RMS/peak, impulse sparsity, stereo correlation and invalid-parameter checks.
- Updated `npm run test:shared-audio` to run both metrics and fixture tests.
- Fixture commit sequence currently ends at `4e38ad0363b440e08c944afb84c64203947e4ff2`; this is still a fixture-generation foundation, not yet a frozen corpus. Exact per-fixture hashes and committed fixture binaries/metadata registry remain to be added.
- CI for the fixture branch is running; no result is claimed yet.
