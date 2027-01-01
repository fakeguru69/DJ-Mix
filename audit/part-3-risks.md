# Audio engine audit, part 3: other problems and biggest risks

1 January 2027. Auditor: Claude. ChatGPT engine means commit `bda1e2c`.

## Additions to part 1 (confirmed by the shared tests)

| Fault | Severity | Where it happens |
|---|---|---|
| Manual loop starts where you pressed, not on the beat (3.30 seconds, beats are every 0.5 seconds) | Medium | ChatGPT engine and repair branch |
| After a manual brake, the app has the song position wrong by 0.7 seconds | Medium | Repair branch only |
| "Mix now" while paused blocks later mixes | High | Repair branch only |
| Loop button during a mix leaves the next song looping | Medium | Repair branch only |
| **Correction to part 1:** fault 6 (stuck "mixing") also happens on the repair branch | Medium | Repair branch |

**Manual loop fix:** in `toggleLoop` (lines 1255 to 1261) start the loop on the beat just passed, not at the press position.

## Suspected, not proved

| # | Suspected problem | Severity if true | How to confirm | Suggested correction |
|---|---|---|---|---|
| A | Wrong pitch after pause or seek soon after a mix. The pitch-corrected copy of the song keeps playing, but at normal speed (`keyLock.ts`; `togglePlay`, lines 1209 to 1221). | Medium | Mix at a changed speed, pause, resume, measure the pitch of a tone | Go back to the original song whenever speed returns to normal |
| B | No sound after a phone call or voice assistant. Nothing watches for the phone interrupting the audio. | Medium | Ring the phone during a set; try iPhone too | Watch the audio state and resume, or show a Resume button |
| C | Late or missed mixes with the app in the background, where phones slow the app's timers | Medium | One-hour set with the screen off | Schedule further ahead when hidden |
| D | Memory pressure: about 100 MB for each decoded 5-minute song, and several are held at once | Medium | Watch memory over a 30-song set on the phone | Release the finished song's audio after each mix |
| E | Touching the record platter as a mix starts may override the mix volume (`endScrub`, lines 1925 to 1935) | Low | Hold the platter across a mix start | Ignore platter release during a mix |
| F | Extra battery use from the peak meter, which runs while music plays | Low | About 1 millisecond per reading on my test computer; measure on the phone | Run it only around mixes |

## Tried and not found

- Stacked volume from pressing Slip Roll twice.
- Sound hanging on after pause: the echo fades within about 3 seconds.
- A mix starting while you tap another song: my experiment did not set it off, so this is still open.

## Five highest-risk areas, most important first

1. **Volume fades scheduled ahead of time.** Fault 1 lives here. Test every mix type and button from before it starts to after it ends.
2. **The playing, loading and mixing markers.** Faults 2, 4 and 6 are all a marker left wrong. Test random repeated presses and failures at every step.
3. **Life on a real phone:** interruptions, screen off, switching apps. Fault 5 and suspicions B and C. Computer tests cannot settle these.
4. **Position, speed and pitch after pause, seek, loop and brake.** Suspicion A and the manual loop fault.
5. **Long sets:** memory, battery, bad files. Fault 3 and suspicions D and F.

## Best parts to take from each side (for later)

- **From my engine:** clearing the "loading" and "mixing" markers after pause and errors, skipping unreadable songs, and starting loops on the beat. Each passes the shared tests, but none has been tried inside ChatGPT's code.
- **From ChatGPT's engine:** locking buttons during a mix, shutdown and clean-up checks, and checking left and right sound separately.

## What you need to do

1. Give parts 1, 2 and 3 to ChatGPT. Suggested order of fixing: faults 1, 2, 3, then the rest.
2. Tell me which ChatGPT branch is the real one: `chatgpt/audio-engine-stage-1-20270101` or `repair/audio-engine-stage-1`.
3. On your phone, when convenient: ring it during a set, and play a long set with the screen off.
