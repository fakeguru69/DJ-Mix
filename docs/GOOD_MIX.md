# What a good mix is, and how this app is tested for it

For a 30 to 60 minute set of 20 to 40 pop and dance songs. A set is judged by its worst change, so each change passes or fails.

## A change passes only if all of these hold

| What the listener notices | Measured as |
|---|---|
| One singer at a time | Both voices audible for no more than 1.5 beats |
| One bass line | Both basses audible for no more than 2.5 beats |
| No sour notes | Notes that disagree, or are detuned by a speed change, overlap for no more than 4.5 beats |
| Kicks land together | Typical gap between the two kicks 25 ms or less |
| The beat never stops | No gap in the kick longer than 1.5 beats |
| No hole, no slam | No dip over 5 dB. Energy falls no more than 3.5 dB and lifts no more than 6 dB |
| Same loudness song to song | The two songs' usual loudness within 2 dB as played |
| It happens on the phrase | The new song takes over on the first beat of an 8-bar phrase of both songs |
| No chopped line | The old singer is not cut off in the middle of a section |
| A blend starts on a groove | The new song has drums and no singer where a blend begins. A cut may land on a first word, because nothing else is playing |
| The new song is heard coming | In a blend, audible for at least 4 beats before it takes over |
| Voices sound natural | Speed changed by no more than 8%, with key lock holding the pitch |

## Points where a DJ differs from "score 90 and never cut"

- A cut or an echo out is correct when tempos are more than 8% apart, or when even a 2 bar blend would put a second voice over notes that clash. Forcing a blend there is the fault.
- A score worked out from the app's own plan proves nothing: the plan always agrees with itself. The score has to come from the sound.
- Matching keys on paper stop matching when the speed changes by more than about 3%.

## How the loop works

`npx vite --port 3200` then `python3 scripts/mixlab/run.py round-name`.

The lab builds 20 test songs from separate drum, bass, chord and voice parts, with the tempos and keys of the real playlist. It runs the app's own analysis, planner and mixing engine, renders every change, then checks each part separately. Reports go to `reports/mixlab-round-name.md`.

## Results

| Version | Changes passing all checks |
|---|---|
| Before (28 December 2026, afternoon) | 0 of 19 |
| With the singing model (29 December 2026) | 13 of 19: 5 volume jumps, 1 pitch change. See `reports/mixlab-listening.md` |

The lab now gives the planner the true voice part, as if the singing model had listened perfectly.

## How the app hears singing

After analysis, each phone song is split into voice and music by Spleeter (two-part model, MIT licence, `public/models/voice/`), running on the phone. On three real songs it agreed with a much larger separation model on 96 to 99% of bars; the threshold was chosen on those same three songs. Until a song has been listened to, singing is only a weak guess, so it does not force an echo out.

## Key lock

When the next song has to be sped up or slowed down by more than about 2% to match the beat, the app makes a pitch-corrected copy of it before the mix (Signalsmith Stretch, MIT licence, `src/audio/keyLock.ts`), so it keeps its own notes. Measured with a test tone at 5% faster and slower: the note stayed within 1 Hz of 440, timing within about 2 thousandths of a second (`scripts/mixlab/keylock.html`). If the copy is not ready in time, the mix plays as before. The mix lab does not use key lock yet.

## Reading the waveform

Colours per bar, as DJ software does: red has bass, green has singing (only after listening), blue has no bass.

## What this test cannot tell you

- The test songs are synthetic. Real singers, real drum fills and fade-outs are harder.
- Keys are given to the lab, so key detection is not tested.
- The lab assumes the singing model is perfect, and does not test its speed on a real phone.
- A pass means no measured fault. Whether a change is exciting still needs an ear.

## What the app's report holds

The mix plan report (sent to GitHub from any tab, whenever it changes, when a token is saved; or Playlists tab, then Copy) has three parts:

1. The plan: order, moves, cue points and scores. These are estimates made before anything is heard.
2. Song measurements: bar by bar energy, bass and singing, so a plan can be replayed away from the phone.
3. Mixes actually played: the level of the whole mix and of the bass for each second around every change. This shows gaps and jumps in the real music. It does not show whether two singers overlapped.

The last 40 changes are kept on the phone. Nothing records the sound itself.

## Phrases follow the song's own sections (2026-12-30)

Pop songs often have a verse or chorus of 6, 9, 11 or 13 bars, so counting fixed 8-bar blocks from the
start drifts off the song. While the app listens to a song it now also runs the All-In-One model
(`src/audio/voice/sectionModel.ts`), which gives the section changes and the first beat of each bar.
The 8-bar count restarts at every section change, mix points prefer a change, and where the model
clearly disagrees with the analyser's bar lines (Soul II Soul: half a beat) the model's are used.
Tested on 8 songs; section times have not been checked against a person's ears.
Not done yet: looping a short intro, and drum fills before the first beat.

## Beats and key (2026-12-30)

- Beats and downbeats (the first beat of each bar) come from the small "Beat This!" model (`public/models/beats/`). Its downbeats correct the analyser's bar lines when most bars agree on a shift of more than 0.04 s. Speed (BPM) still comes from the analyser.
- On 8 songs, against the large "Beat This!" model: small model 99 (beats) and 97 (downbeats), analyser 96 and 95, BeatNet 93 and 72.
- A second key detector, S-KEY (`public/models/keys/`), checks the analyser's key. When the two disagree the key is shown with a question mark, counts as neither matching nor clashing, and no long melodic overlap is allowed.
- Songs already listened to are listened to once more for beats and key only.

## A handover you can hear (2026-12-31)

Measured in the mix lab, each song's level against its level on its own, per quarter of a blend (0 dB = as on its own):

| | 1st | 2nd | 3rd | 4th |
|---|---|---|---|---|
| Leaving song, before | 0 | 0 | 0 | 0 |
| Leaving song, after | 0 | 0 | -15 | -20 |
| Arriving song, before | -22 | -20 | -19 | -17 |
| Arriving song, after | -22 | -18 | -2 | -2 |

- The bass changes on the downbeat half way (on the last 1 if the next song has no bass there yet). The leaving song is then turned down and is gone two beats after the phrase ends.
- Loudness is matched on the stretches that meet, within 3 dB of each song's own level.
- Because both songs are now audible, keys that clash are audible too. Key jumps get 4 bars, a lower next-song mid and a faster exit.
- A song already played waits until the others have had their turn.
- The report's `P` line says why a listen left something out.

## Every move played and measured (2026-12-31)

`python3 scripts/mixlab/audit.py` plays each move on one matched pair of synthetic songs and shows each song's level against its own level. `tools.py` checks the controls (bass, mid, high, filter, echo, reverb, manual brake and loop, limiter, key lock) and `trace.py` shows every move beat by beat. They judge levels and timing, not how an effect sounds.

Faults found and fixed:

- Loops and the drop tease played without bass.
- The echo died after one beat; the reverb was too quiet to hear.
- The mid control only cut a narrow note.
- The next song was turned down during a bass swap whenever voices might clash.
- Filter sweeps changed the sound before the move began.
- Slip roll played on top of the song instead of replacing it.
- The manual brake and loop went off the beat; the crossfader ignored matched loudness.
- Backspin, scratch and brake moves ran at the wrong length or time.

Still open:

- The mid control is not a full cut (about 10 dB at 300 Hz, 26 dB at 1 kHz).
- Scratch, backspin, brakes and key lock need a person to listen.
- Auto still mostly uses bass swap, filter blend and echo out.
- On the 19 test changes, 7 pass every check (the previous live version passes 5). This test does not use key lock, so it may overstate clashing notes.
