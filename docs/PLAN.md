# DJ Player: plan and progress

Order, set by the owner: **1. audio engine robust, 2. detection engine robust, 3. DJ technique robust.** A stage is done only when its checks pass and it has been heard on the phone.

ChatGPT is working on the audio engine in the `repair/...`, `fix/...` and `spike/...` branches. Claude works only on `console-tools` and does not change those branches. When both are finished they are compared with the same checks, and the better one is used.

## Stage 1: audio engine (in progress)

The part that plays, mixes and makes the effects.

| Done when | State | How it is checked |
|---|---|---|
| Controls do what their names say (bass, mid, high, filter, echo, reverb) | Passing | `tools.py` |
| Manual brake and loop keep the beat position | Passing | `tools.py` |
| Loud overlaps do not distort | Passing on test tones | `tools.py` |
| Key lock keeps the note | Passing on a test tone | `tools.py` |
| The player recovers from pause, seek, phone call, bad file, error | Passing, 12 cases | `lifecycle.py` |
| These run on GitHub for every change | Added, first run not yet confirmed | `.github/workflows/engine-checks.yml` |
| No sudden loudness jumps in a mix | **Not met**: 2 of 19 test changes | `run.py` |
| Works with the screen off on the phone | **Not checked** | phone |
| A 60 minute set runs on the phone without stopping or running out of memory | **Not checked** | phone |
| Effects sound right (scratch, backspin, brakes, key lock) | **Not checked** | phone, by ear |

Open ideas from the other branches: finer joins in the loop roll, a last safety stage against distortion, stereo bass, choice of echo timing.

## Stage 2: detection engine (not started)

The part that finds beats, bars, sections, singing and key.

Done when, on songs marked by a person: beat and bar positions, section changes, singing and key each have a measured score; the app says "not sure" when it is not; and listening to one song on the phone takes an acceptable time.

## Stage 3: DJ technique (not started)

Done when: song order, cue points and choice of move are judged on those marked songs and by ear, and Auto uses more moves only where each has been checked.

## Progress log

- 1 January 2027: fixed the effects, manual controls and move timing (details in `GOOD_MIX.md`). 
- 1 January 2027: added `lifecycle.py`. The live version failed 6 of 12 cases; all 12 now pass on the `console-tools` branch. Fixed: a later mix never starting, the player stuck on "loading" or "mixing", a mix cut off by a phone call, an unreadable song being re-read for ever, and a loop button left looping the next song. Automatic mixes now also wait briefly for the key lock copy.
