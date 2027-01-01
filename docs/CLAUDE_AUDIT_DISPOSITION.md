# Claude adversarial audit disposition

**Source:** audit/AUDIT.md on branch claude/audit-audio-engine (1 January 2027). The report compared the ChatGPT snapshot bda1e2c, repair snapshot 30385b5, live app 3b2a317, and Claude benchmark 7c6cbd4, using shared test kit ac891062 in Chromium 159.

The audit is valuable adversarial evidence, but its findings are tied to those exact snapshots. The current repair branch has moved substantially since the tested repair snapshot. The following disposition is based on current source and the browser verification fixture; it is not a claim of full audio acceptance.

## Findings and disposition

| Claude finding | Current disposition | Remaining proof |
|---|---|---|
| 1. Old song drops before mix begins (Critical) | Gain anchoring at transition start and separate programme/crossfader gain stages are present. Real-engine fixture asserts the matched outgoing gain anchor. | Repeat isolated outgoing-deck PCM level probes from 3 seconds before every transition type through handoff. |
| 2. Playing state becomes false when outgoing song ends during a mix (High) | Source-end callback preserves global playback state while transition owns handoff. Browser fixture forces source end during a transition. | Full rendered and device lifecycle test. |
| 3. Unreadable next song is retried endlessly (High) | Engine marks unavailable IDs; app callback excludes them from automatic selection. | Add/retain a repeated-failure attempt-count test proving the next readable song is selected. |
| 4. Pause during first-track loading leaves loading stuck (Medium) | Fixed in e5236f1: pause clears initializing and loadingLabel; stale decode is invalidated by generation. Browser regression added. | CI pass and browser run. |
| 5. Wake lock not reacquired after returning to foreground (Medium) | Fixed in e5236f1: visibility listener reacquires while playing; release event clears stale reference. | Physical iOS/Android foreground/background test. |
| 6. Setup error leaves player stuck mixing (Medium) | Fixed in e5236f1: public transition wrapper aborts and restores state on exceptions. Forced-exception browser regression added. | CI pass plus failure injection at multiple setup stages. |
| 7. Manual loop starts off-beat (Medium) | Fixed in e5236f1: locally fitted beat is preferred; analysed grid is fallback. Browser regression added. | CI pass and real-track beat alignment measurement. |
| 8. Mix Now while paused blocks later mixes (High, repair-only) | Request is rejected before preparation while paused; regression checks no stuck preparation state. Resume-then-Mix-Now path is also covered. | CI pass and UI-level manual check. |
| 9. Manual brake leaves playhead inaccurate (Medium, repair-only) | Existing real-engine browser fixture measures playhead advance against slowed source time. | More rates, seek/pause combinations and device timing. |
| 10. Loop button during mix leaves incoming song looping (Medium, repair-only) | Existing browser fixture seeds stale incoming loop state and asserts that it is cleared on new source installation. | CI pass and interruption/restart variants. |

## Test interpretation

- A source guard is not an audible regression test.
- AudioParam scheduling coverage is not rendered-PCM acceptance.
- Synthetic browser audio is not representative commercial-track listening.
- Desktop/mobile-emulated CI is not physical iOS/Android CPU, memory, wake-lock, audio interruption or long-session validation.
- Claude's benchmark results are not a winner selection. In particular, Echo Freeze showed a material spectral difference between frozen candidates; compare impulse/broadband response, time-domain decay, release semantics and blind listening before choosing either design.

## Next work

1. Wait for full CI on browser regression commit 9c4d2c1a4f6dff9cf781db9757fc4d5708e81182.
2. Add the explicit repeated-bad-track bounded-attempt regression for finding 3.
3. Render isolated old-deck PCM for all transitions, then rendered full production deck/FX graph.
4. Run phone-class foreground/background, wake-lock, interruption, memory and long-session checks.
5. Continue Stage 1 technique-envelope and PCM matrix; only after the audio gate passes move to Detection, then DJ technique.

PR #5 remains draft/unmerged. Do not merge to main without the user's explicit approval.
