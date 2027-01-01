# Candidate Adapter Contract v1

## Required boundary

A candidate adapter is glue only. It must not implement or repair mixing, DSP, scheduling, recovery or policy on behalf of the candidate.

~~~ts
export interface AudioBakeoffAdapter {
  readonly candidate: {
    name: string;
    branch: string;
    commit: string;
    adapterVersion: string;
  };
  create(options: { sampleRate: number; channels: 1 | 2 }): Promise<EngineHandle>;
}
export interface RenderRequest { fixture: AudioFixture; }
export interface EngineHandle {
  loadTrack(slot: 'A' | 'B', fixture: AudioFixture): Promise<void>;
  play(slot?: 'A' | 'B'): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(slot: 'A' | 'B', seconds: number): Promise<void>;
  startTransition(plan: CommonTransitionPlan): Promise<void>;
  cancelTransition(): Promise<void>;
  setControl(control: CommonControl, value: number | string | boolean): Promise<void>;
  render?(request: RenderRequest): Promise<AudioRender>;
  snapshot(): Promise<CommonSnapshot>;
  dispose(): Promise<void>;
}
~~~

The harness supplies immutable fixture data. Normalised objects:
- AudioFixture: PCM, sample rate, channel count, duration, deterministic ID and labels.
- CommonTransitionPlan: source/destination fixture IDs, duration, beat grid, phrase start, target gain, technique ID and explicit FX settings.
- CommonControl: bass, mid, high, crossfader, masterGain, echoMix, echoFeedback, reverbMix, loopBars, loopRollRate, keyLock and stereoBass.
- CommonSnapshot: transport state, active fixture IDs, positions, transition state, context state, resource counts where available and error state.
- AudioRender: interleaved Float32 PCM, sample rate and channel count.

An unavailable operation is UNSUPPORTED, never silently skipped. The adapter may observe and normalise; it may not emulate missing candidate functionality.

## Common scenario matrix

1. Transport: load, play, pause, resume, seek, natural end and replay.
2. Transition: normal mix, pause during mix, seek during mix, pause while next track loads, pause while first track loads, manual mix while paused, double trigger, cancel and loop activation during mix.
3. Interruption: simulated AudioContext suspend/resume; physical visibility/background/audio-focus tests.
4. Fault recovery: unreadable next track, decode failure, setup exception, stale async completion and cancellation during key-lock preparation.
5. FX: EQ, echo divisions/feedback/tail, reverb decay, loop/roll, chopper, filter sweep, scrub/brake/backspin and FX interruption.
6. Signal: untouched transparency, frequency response, stereo/anti-phase, bass swap, gain matching, correlated overlap, peak/true-peak, click/discontinuity, DC and noise floor.
7. Resource: repeated play/pause/seek/transition, dispose while active, recorder start/stop, pending wake-lock resolution and 60-minute soak.

## Provisional frozen thresholds

Freeze and review these before running candidates; do not tune them after seeing candidate results.
- Untouched-path RMS deviation <= 0.10 dB.
- EQ response absolute error <= 1.5 dB against a declared target curve.
- Transition loudness jump <= 3 dB for level-matched fixtures.
- Protected output true peak <= -1.0 dBTP. Report unprotected sample peak and crest factor too.
- Click test reports max adjacent-sample delta and 99.9th percentile; use fixture-specific limits.
- Stereo reports channel RMS, correlation and mid/side energy; preserve anti-phase content unless mono is explicitly selected.
- Echo/reverb report beat-window RMS and decay slope. Loudness preference is a separate listening judgement.
- Deterministic beat/transition boundary error target <= 10 ms.
- No retained active source after stop/dispose; owned graph nodes disconnected exactly once or documented as persistent until disposal.
- Run each scenario at least 3 times; report every outcome.

## Result row

Candidate, branch, SHA, harness SHA, scenario ID, fixture IDs, run index, status, raw measurements, assertions, duration, browser/OS and notes. Keep PASS/FAIL/UNSUPPORTED/INCONCLUSIVE separate.


## Adapter outcome signalling

For scenario operations that cannot be judged, throw an Error carrying one of these exact codes:

~~~js
const error = new Error('operation not exposed by this candidate');
error.code = 'UNSUPPORTED';
throw error;
~~~

Use `UNSUPPORTED` only when the candidate genuinely lacks the capability. Use `INCONCLUSIVE` when the candidate may support the operation but the test cannot produce a valid judgement (for example, an unavailable browser measurement). Any other error is FAIL. Never classify a known defect, assertion mismatch or adapter implementation bug as unsupported/inconclusive.


## Fixture ownership and mutation

The canonical fixture is owned by the harness. Before handing PCM to an adapter, the runner creates an isolated copy of the sample buffer. An adapter may receive a mutable typed array because JavaScript cannot portably freeze non-empty typed arrays; it must not mutate the copy intentionally. Any mutation cannot affect the canonical fixture or another adapter's copy. Hashes and signal measurements are always calculated from canonical bytes, never an adapter-mutated buffer.


## Reproducibility pins

Candidate metadata must provide non-empty `name`, `branch`, `commit` and `adapterVersion` strings. `commit` must be a full 40-character Git SHA, not a branch name or abbreviated hash.

Every runner invocation must supply `--harness-sha <40-character-git-sha>`. The result report records this exact value as `harness.commit`, alongside `candidate.commit`. Do not compare reports unless both hashes are present and refer to the exact source versions under test.


## Initial render smoke scenario

If the candidate exposes offline rendering, `render({ fixture })` returns an `AudioRender` with a non-empty interleaved `Float32Array`, sample rate and channel count. The initial runner checks structural validity and reports RMS, peak, DC, stereo correlation and adjacent-sample metrics. It does not yet grade transparency or DSP quality; those thresholds belong to the later frozen signal scenario suite. If rendering is genuinely unavailable, report UNSUPPORTED.


## Tone response measurement primitive

The metrics module now exports `measureToneAmplitude(audio, frequencyHz)`, a Hann-windowed single-frequency projection that returns per-channel fundamental amplitude and dBFS, plus `measureResponseErrorDb(measured, reference)` for relative gain error. Tests include non-bin-centred frequencies, independent stereo channel amplitudes, exact 0 dB and -6.02 dB ratios, and invalid inputs.

This is a measurement primitive, not a calibrated or standards-certified frequency-response analyser. It does not yet provide a complete sweep, octave/third-octave aggregation, uncertainty bounds, phase/group-delay analysis or BS.1770 true-peak/loudness. Do not use it alone to declare an engine transparent or compliant.
