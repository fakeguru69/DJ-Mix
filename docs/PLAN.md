# DJ Player: plan and progress

Last updated: 1 January 2027, about 13:10 Singapore time.

## The plan

Claude and another AI (ChatGPT) develop the same stage **at the same time, each on separate branches**. At the end of a stage the two are compared, and the best parts go into the app.

Stages, in this order:

1. **Audio engine** (the part that plays, mixes and makes effects), with its testing tools
2. **Detection engine** (finds beats, bars, sections, singing and key)
3. **DJ techniques** (song order, cue points, choice of mix)

## Who works where

| Who | Branches | Rule |
|---|---|---|
| Claude | `console-tools` | Changes nothing in ChatGPT's branches |
| ChatGPT | `repair/...`, `fix/...`, `spike/...` | Seen by Claude only to compare |
| Live app | `main` | Changes only when the owner says so |

## How each stage is compared

1. Both sides note the exact version (commit) being judged, and stop changing it.
2. Each side's tests are run on **both** engines.
3. A test that cannot run on the other engine, or favours its author, is marked as such.
4. The report lists, item by item, which is better and what is still unproven.
5. The owner listens on the phone, then chooses what goes into the app.

## Stage 1: audio engine (in progress)

| Done when | Claude's state | How it is checked |
|---|---|---|
| Controls do what their names say | Passing | `tools.py` |
| Manual brake and loop keep the beat position | Passing | `tools.py` |
| Loud overlaps do not distort | Passing on test tones | `tools.py` |
| Key lock keeps the note | Passing on a test tone | `tools.py` |
| The player recovers from pause, seek, phone call, bad file, error | Passing, 12 of 12 | `lifecycle.py` |
| These run on GitHub for every change | Passing (commit `d658d2e`) | `.github/workflows/engine-checks.yml` |
| No sudden loudness jumps in a mix | **Not met**: 2 of 19 test changes | `run.py` |
| Works with the screen off on the phone | **Not checked** | phone |
| A 60 minute set runs without stopping or running out of memory | **Not checked** | phone |
| Effects sound right (scratch, backspin, brakes, key lock) | **Not checked** | phone, by ear |

### Early comparison (not final: ChatGPT is still changing its work)

| Test (written by Claude) | Claude | ChatGPT `repair/audio-engine-stage-1` |
|---|---|---|
| Controls, version `df2a081` | 10 of 10 | 7 of 10: reverb too quiet, brake and loop leave the beat |
| Awkward moments, version `520a7e9` | 12 of 12 | 5 of 12 (one of the 7 failures may come from the test itself) |
| 19 song changes | 7 of 19 | not yet run |

These tests were written by Claude against faults found in Claude's own work, so they favour Claude. ChatGPT's tests pass on ChatGPT's work. They cannot run unchanged on Claude's, because they expect files that only ChatGPT's branch has.

ChatGPT's tester measures things Claude's does not yet: overall loudness, peaks between samples, and clicks at loop joins. Claude's drives the real player; much of ChatGPT's tests a copy of the sound wiring or searches the code for certain lines.

### Next for stage 1

1. Add loudness, peak and click measurements to Claude's tests.
2. Fix the 2 loudness jumps.
3. Phone checks by the owner.
4. Final comparison once ChatGPT says its stage 1 is finished.

## Stage 2: detection engine (not started)

Done when, on songs marked by a person: beat and bar positions, section changes, singing and key each have a measured score; the app says "not sure" when it is not; and listening to one song on the phone takes an acceptable time.

## Stage 3: DJ techniques (not started)

Done when: song order, cue points and choice of mix are judged on those marked songs and by ear, and Auto uses more mix types only where each has been checked.

## Progress log

- 31 December 2026: fixed the effects, manual controls and timing of mixes (details in `GOOD_MIX.md`).
- 1 January 2027: added `lifecycle.py`. The live app failed 6 of 12 cases; all 12 now pass on `console-tools`. Fixed: a later mix never starting, the player stuck on "loading" or "mixing", a mix cut off by a phone call, an unreadable song being re-read for ever, and a loop left running into the next song.
- 1 January 2027: checks run and pass on GitHub. First side-by-side readings recorded above.
