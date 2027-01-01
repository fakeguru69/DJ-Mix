# Frozen Native Audio Test-Suite Coverage Audit

Date: 1 January 2027

Status: **static coverage audit only; no cross-run result and no test-suite winner**

## Frozen suite pins

| Candidate | Frozen checkout | Native browser/lifecycle test | File blob |
|---|---|---|---|
| ChatGPT | `35c421bb63bbf0718db69f2d1f9e318e6fb993bd` | `scripts/verification/audio-engine-browser-entry.ts` | `814feec49334841384d8a4b48d1617b877fc2213` |
| Claude | `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b` | `scripts/mixlab/lifecycle.ts` | `915b00f4a5f4f63e96b7cc745f852fed8c3bfc75` |

The frozen files and their assertions have not been edited for this audit.

## What the suites exercise

### ChatGPT native browser suite

The inspected browser entry is 451 lines and contains 64 explicit assertions in one sequential real-engine browser run. Its coverage includes:

- Play, pause, resume/toggle-play and seek position.
- A real scheduled phrase-cut transition; AudioContext suspend/resume; no handoff while audio time is suspended; exactly one handoff after resume.
- Seek, pause and replacement-play aborts during a transition, including no delayed stale handoff.
- Natural end and auto-restart behaviour.
- Repeated seek/play/pause source-count bounds.
- Echo, Slip Roll, loop, Chopper and FX/loop cleanup.
- Deferred wake-lock resolution after pause, with stale lock release.
- Timer registry cleanup and disposal during active transition/scrub/FX work.
- Instrumented BufferSource, oscillator/ConstantSource and graph-node ownership, with exact disconnect accounting and AudioContext close.

The suite uses demo-generated buffers for its lifecycle path. It is not a real-song listening or calibrated audio-quality test.

### Claude native lifecycle suite

The inspected TypeScript lifecycle suite is 107 lines and defines 12 scenario rows, driven by a Playwright Python wrapper. It covers:

- Normal mix handoff.
- Pause during a mix and later play.
- Seek during a mix.
- Pause while the next track is loading.
- “Mix now” while paused.
- Pause while the first track is loading.
- Double “Mix now” trigger.
- Loop activation during a mix.
- AudioContext suspension during a mix (phone-call simulation) and recovery.
- Audio suspension while playing.
- An unreadable next file.
- An injected error while transition setup is in progress.

The suite synthesises three fixture songs and injects them into the engine buffer cache. It is useful for recovery and awkward transport-state cases, but it does not instrument Web Audio graph-node creation/disconnection or prove absence of resource leaks.

The 12 cases are launched with `Promise.all` in one page. That can expose concurrency behaviour, but it can also introduce test interference or resource contention; repeatability should be measured before interpreting an isolated failure.

## Coverage differences — not a ranking

| Dimension | ChatGPT suite | Claude suite |
|---|---|---|
| Transport / seek | Explicit state and position assertions; repeated seek stress | Mix recovery after seek during transition |
| Transition cancellation | Seek, pause and replacement play; stale callback checks | Pause, seek, pending-load and double-trigger recovery |
| AudioContext interruption | Suspend/resume with audio-clock and recorder assertions | Suspend/resume and simulated phone-call timing |
| Fault injection | No explicit unreadable-file or setup-throw case in inspected entry | Explicit unreadable file and setup exception |
| FX / loop | Echo, Slip Roll, Chopper and loop state/cleanup | Loop during mix; fewer FX-specific cases |
| Resource accounting | Active source and graph-node counts, disconnect-once and context close | No equivalent node/resource ledger in inspected suite |
| Wake lock / timers | Deferred wake-lock race and timer cleanup | Not covered in inspected suite |
| Real audio quality / listening | Not covered | Not covered |

Neither suite subsumes the other. ChatGPT has deeper lifecycle/resource accounting in its current browser entry; Claude has explicit bad-file and transition-setup fault cases. These differences identify what the neutral harness must combine.

## Fairness and repeatability risks

- ChatGPT's suite is a sequential scenario chain with shared engine state. A failure can be easier to localise but later assertions may depend on earlier state.
- Claude's suite creates multiple engines concurrently in one page. This may increase coverage of concurrent operation but can also cause scheduling/resource contention. Run it repeatedly and inspect per-case output before treating a failure as a candidate defect.
- Both suites use Chromium/browser emulation. Neither proves physical phone-call, OS audio-focus, Bluetooth route or screen-lock behaviour.
- Neither native suite is a neutral shared signal-quality suite. Both must remain unchanged for the initial cross-run.
- A suite failing against the other candidate is not automatically a candidate defect: adapter support and candidate API semantics must be checked. Report unsupported operations separately and preserve the original assertion.

## Next cross-run matrix

1. Keep each candidate and native suite pinned at the SHAs above.
2. Run ChatGPT engine × ChatGPT suite and ChatGPT engine × Claude suite.
3. Run Claude engine × ChatGPT suite and Claude engine × Claude suite.
4. Add a separate neutral harness run against both candidates, using identical frozen fixtures and scenarios.
5. Repeat each cell at least three times. Record exact candidate SHA, suite SHA, harness SHA, browser/OS, logs, scenario-level results and any unsupported adapter operations.
6. Publish separate candidate-engine and test-suite scorecards. Do not merge, edit thresholds or declare a winner from static test counts.

No cross-run matrix has yet been completed.
