# What the auto-DJ is built on

A bar is 4 beats. A phrase is a block of 8 bars (32 beats). The drop is where the full beat and bass hit.

## Learning notes: how a good DJ mixes (December 2026)

### Basics, in the order they matter

1. **Choose the song.** A good order does most of the work: close tempo, keys that agree, energy that rises and rests. No effect rescues a bad pair.
2. **Loudness.** Set each song's level once, so a mix changes the song and not the volume.
3. **Tempo and downbeat.** Both songs run at one speed and their 1s land together. In 20,765 real transitions, 86.1% of songs were moved by less than 5% (Kim et al. 2020).
4. **Phrasing.** Change on the first beat of an 8-bar (32-beat) block. Real mix points and lengths cluster there (Kim et al. 2020). Count back from where the new section should land.
5. **One bass, one lead.** Bring the new song in with its bass cut, swap the bass on a 1, then turn the old song down.
6. **The groove never stops.** Do not leave from a fade-out, and do not bring in a thin intro on its own.

### How long to blend

- 32 bars or more for long, even dance music; 16 is an everyday default; 8 or fewer for busy, vocal songs (Setflow).
- Pop and open-format sets often cut on the beat when there is no usable intro (Setflow).
- Clashing keys or vocals: keep the overlap short (Setflow). Key matters least when what overlaps is percussion (Native Instruments).

### 1990s dance and pop (the hard case)

Radio edits often open on a shout or a stab, run verse, rap, big chorus, and have short intros (DJ Najade on Eurodance). Practical rules: let the chorus finish, mix out over drums, leave before the next vocal starts, and expect short blends. Extended 12-inch versions with 16 to 32 bars of drums mix far better than radio edits.

### Advanced techniques, and what makes each one work

| Technique | Works when | Fails when |
|---|---|---|
| Echo out | Tempos cannot lock. The echo is timed to the **new** song, repeats a few times, and the new song has a strong beat from its first bar (Digital DJ Tips) | The echo runs at the old tempo, or the new song starts thin |
| Filter blend | Keys agree and the middle of the sound is crowded | It is used to hide a key clash |
| Loop the intro or outro | The loop is drums only and a whole number of bars | A vocal is inside the loop |
| Loop roll into a drop | The drop that follows is bigger than what was playing | The "drop" is only a chorus |
| Drop swap | The new drop lands on the 1 as the old bass leaves | The new drop is weaker than the old groove |
| Double drop | Same key, nearly the same tempo, both drops real | Two choruses on top of each other |
| Scratch, backspin, brake | Used once, on purpose | Used to "add energy": they stop the music |
| Key change up 2 steps | Once or twice near the peak | Used on every mix |
| Acapella over instrumental | The voice is separated from the music | Not possible here: this app cannot separate voices |

## Audit, December 2026

The screen recording of a 20-song 1990s playlist was made on a build older than the newest one, so it shows moves Auto no longer picks. It had near-silent gaps and missing bass around several mixes, and jumps in loudness between songs.

Faults found in the newest code, and what was changed:

1. **Loudness jumped.** The new song's level was matched to its own quiet intro (up to +5 dB), kept for the whole song, then snapped back at the next mix. Now one level per song.
2. **Almost every mix was a hard cut.** Auto blended only when both songs had the same Camelot number. Now it bass-swaps whenever tempos are within 5.5%, short if the keys clash.
3. **The new song could not be heard during a blend.** It sat about 15 dB under, then jumped to full. It now rides at about 3 dB under, with bass cut and mids down.
4. **Big tempo gaps were bare cuts.** They now echo out.
5. **Thin intros.** The new song now starts at its first section with a real beat (no further than 32 bars in).

Still not good enough, and why:

- **Keys, vocals and drops are estimates.** Nothing lets the listener correct them.
- **Beat grid:** one tempo per song. Corrections over 30 ms at the mix point are ignored, so a slightly wrong grid can flam.
- **No key lock.** Changing speed changes pitch.
- **No voice separation**, so no acapella mixes.
- Mixes have not been judged by ear.

## Basics of a good mix

| Finding | Source | In the app |
|---|---|---|
| DJs changed tempo by less than 5% for 86.1% of songs, and rarely changed key (2.5%) | Kim et al. 2020 | Song order now marks down tempo gaps above 5% |
| Mix points and mix lengths cluster every 32 beats | Kim et al. 2020 | Mixes start on phrase boundaries |
| Good switch points sit at a clear change, on the first beat of a 4-bar block, with enough music after | Zehren et al. 2020 | Exit choice favours a clear change |
| Bass is swapped quickly so only one song's bass is heard; the next drop is timed to the swap | Vande Veire and De Bie 2018 | The next drop now lands on the bass swap |
| Two or more bars of overlapping vocals count as a clash | Vande Veire and De Bie 2018 | Exit choice avoids it (vocals are only estimated) |
| The low EQ is the most prominent control in transitions; old song only fades down, new only up | Kim et al. 2022 (the direction of fades is their modelling assumption) | Bass swap on every blend |
| Removing vocals or drums from a song improved listener ratings | Sowula 2024 | Not built: needs stem separation |

## Creative effects and why they work

The idea is delay then payoff: take something away, build expectation, give it all back.

| Effect | Why it works (Solberg and Dibben 2019) | In the app |
|---|---|---|
| Remove bass and kick | Their return marks the drop | Loop Build, Drop Swap |
| Riser getting louder, drum roll getting faster | Signals that something is coming | Riser and roll now follow the measured beat |
| Short silence before the drop | Seen in one of their strongest examples; not tested on its own | Not used: it was tried in Loop Build and Drop Swap, then removed because it sounded like the music had stopped |
| Full-strength drop | The drop gave the strongest body response | Automatic mode only builds up if the next drop is strong enough |

Loop Build's loop halving comes from the user's DJ manual; these studies did not test it.

## Sources

- User's "DJ Technique & Transition Manual"
- Kim et al. 2020, A Computational Analysis of Real-World DJ Mixes: https://arxiv.org/pdf/2008.10267
- Kim et al. 2022, DJ mix gain curve estimation: https://mac.kaist.ac.kr/pubs/KimYangNam-dafx2022.pdf
- Zehren et al. 2020, Automatic Detection of Cue Points for DJ Mixing: https://arxiv.org/pdf/2007.08411
- Vande Veire and De Bie 2018, From raw audio to a seamless mix: https://asmp-eurasipjournals.springeropen.com/track/pdf/10.1186/s13636-018-0134-8
- Sowula 2024, Mosaikbox: https://repositum.tuwien.at/bitstream/20.500.12708/212628/1/Sowula-2024-Mosaikbox%20Improving%20Fully%20Automatic%20DJ%20Mixing%20Through%20Rule-ba...-vor.pdf
- Solberg and Dibben 2019, on build-ups and drops: https://eprints.whiterose.ac.uk/145911/1/Solberg%26Dibben2019.pdf

Limits: the drum and bass study and the listening studies used small groups or one style. No full DJ books were read.

## What makes a mix work or fail (and how the app checks it)

A dramatic move still has to pass these. Each planned mix is marked **Works**, **Works, with care** or **Risky** (`src/audio/mixCheck.ts`).

| Check | Works | Fails |
| --- | --- | --- |
| Tempo | Beats match while both songs play, or the old beat stops first | Two songs more than 8% apart play together |
| Key | Keys agree, or the songs do not overlap | A long overlap of clashing keys |
| Phrasing | Changes start where an 8-bar section starts, or the next drop lands on the handover | The change starts in the middle of a section |
| Bass | One bass line at a time | Two bass lines at once (the app's blends always swap the bass) |
| Vocals | One vocal or lead melody at a time | Both sing for 2 bars or more |
| Energy | A build is followed by a drop at least as strong as what came before | A build with a weak drop after it |
| Groove | The outgoing kick is still playing at the cue-out | The cue-out is in the fade, where there is nothing left to swap |

The percentage limits are the app's own working numbers, not figures from the sources.

Play order: **Best Blend** keeps neighbouring songs compatible. **DJ Set** follows the stages below.

Sources:
- [DJ.Studio: anatomy of a great DJ mix](https://dj.studio/blog/anatomy-great-dj-mix-structure-energy-flow-transition-logic)
- [The Ghost Production: fixing bad DJ transitions](https://theghostproduction.com/fix-bad-dj-transitions)
- [Digital DJ Tips: where to transition](https://www.digitaldjtips.com/how-pro-djs-know-where-to-transition-plus-a-big-cheat/)

## Planning a whole set (DJ Set order)

Set guides describe a warm-up, a build, a peak about two thirds to three quarters in, and a controlled finish, with most songs playing about two and a half to three and a half minutes.

| Stage | Share of the running order | Songs | Big moves (loops into a drop) |
| --- | --- | --- | --- |
| Warm-up | first quarter | moderate energy | none |
| Build | to about 60% | energy and tempo rise | after two blends |
| Peak | to about 85% | the strongest songs | every other mix |
| Closing | the rest | strong finish | none |

Which move belongs to which stage is the app's own judgement; the sources do not assign moves to stages. The Showcase setting uses big moves whenever they pass the checks.

- **No pauses in Auto.** Backspin, scratch, fake-out, space drop and brake moves pause or slow the music on purpose, so they are used only when picked (or with the Turntablist style).
- **Keep the energy.** If the next song would still be quiet when it takes over, it starts nearer its drop.
- **Songs without a drop.** Many songs have none. The app then uses blends and loop rolls instead of build-ups.
- **Not possible in this app:** separating vocals from the music (stems), and changing speed without changing pitch.

Sources:
- [Mixgraph: DJ set planning guide](https://www.mixgraph.io/learn/dj-set-planning-guide)
- [DJ Learn: how to build a DJ set](https://djlearn.de/en/how-to-build-a-dj-set)
- [Digital DJ Tips: doing nothing between transitions](https://www.digitaldjtips.com/doing-nothing-between-transitions/)
- [Digital DJ Tips: echo out at any tempo](https://www.digitaldjtips.com/echo-out-any-bpm/)
- [Crossfader: DJ looping guide](https://wearecrossfader.co.uk/blog/dj-looping-guide/)

## Criteria the mixer now enforces

A move is only chosen when the records can pay for it. The check is on the actual cue, not the song as a whole.

**What Auto chooses:** a bass swap when tempos are within 5.5% (4 bars with the new melody held down if the keys clash), an echo out when they are further apart, a cut on the 1 when the old kick has gone. The rules below apply to moves you pick yourself.

**Basic blend** (bass swap, filter, loop, intro loop):

- Tempos within 6% (or a true half/double). No key-lock, so a bigger nudge changes the key and is refused.
- Sounding keys are the same, relative, ±1, or a +2 boost. Otherwise it is a cut.
- The exit is a phrase boundary while the outgoing kick is still playing, and not in the last fifth of the song. An outro fade is not a mix point.
- The incoming track is already moving by the time it takes over. A quiet intro is skipped forward toward the groove.
- One bass at a time: incoming lows stay out until a downbeat, then the outgoing lows are gone inside one beat.
- Two bars of both vocals is a failed mix. One bar is tolerated.

**Harmonic blend** adds: sounding keys are the same or the relative major/minor, tempo within 4%, and the new melody stays down until that same downbeat. It is not a long crossfade of two hooks.

**Echo handoff:** a cut, not a second song. Dry signal is gone inside one beat. One hit is thrown on the new tempo and dies in about four beats. The new song is already at full level on the 1. If the exit is a sung line, a phrase cut is preferred so the lyric is not repeated.

**Phrase cut:** outgoing ends on the 1, incoming starts on its 1, no overlap. Used when tempo or key cannot be blended, or when a blend would leave from a fade.

**Drop swap, loop into a drop, spiral, tease:** only if the next moment is a real drop — the low end arrives, energy lifts, and at least three phrases of the song remain after it. The old groove stays until the last two beats. There is no hole and no long filter-out before the drop.

**Double drop:** same or relative key, tempos within 3%, and both drops are real. Otherwise it is two choruses on top of each other, which is not a technique.

**Brake, backspin, space:** still last. They stop the beat, so they are not used to keep a set moving.

## Booth notes in the app

The same rules are written as booth notes in the app (More → Mix notes), in `src/data/mixNotes.ts`. They are the criteria, not a second mixer. The player still decides in `transitionEngine.ts`.

Added from the same pass:

- Digital DJ Tips (Phil Morse): a beatmix is tempo, downbeat and phrase together. About ±4% is the practical window. Leave from a beats section, or enter on one, so two vocals are not the mix. Shorter plays move the energy faster.
- DJcity: bass swap on a structural 1, after the incoming low end has been kept out.
- Setflow, DJ Learn, Help4Party: echo is the move when tempos should not overlap (dry cut, short throw, new song already full). A drop swap only counts if the drop is the payoff.


Added for the December 2026 notes:

- [Kim et al. 2020, analysis of real DJ mixes](https://arxiv.org/abs/2008.10267)
- [Setflow: when to start a transition](https://www.setflow.app/blog/when-to-start-a-dj-transition)
- [Digital DJ Tips: echo out at any tempo](https://www.digitaldjtips.com/echo-out-any-bpm/)
- [Native Instruments: harmonic mixing rules](https://www.native-instruments.com/blogs/blog/harmonic-mixing-rules-and-how-to-break-them)
- [DJ Najade: what is Eurodance](https://djnajade.com/what-is-eurodance/)
