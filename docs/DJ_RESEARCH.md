# What the auto-DJ is built on

A bar is 4 beats. A phrase is a block of 8 bars (32 beats). The drop is where the full beat and bass hit.

> What counts as a good mix, and how it is measured: [GOOD_MIX.md](GOOD_MIX.md). Where this page disagrees with it, GOOD_MIX.md is current.

## Basics of a good mix

| Finding | Source | In the app |
|---|---|---|
| DJs changed tempo by less than 5% for 86.1% of songs, and rarely changed key (2.5%) | Kim et al. 2020 | Song order now marks down tempo gaps above 5% |
| Mix points and mix lengths cluster every 32 beats | Kim et al. 2020 | Mixes start on phrase boundaries |
| Good switch points sit at a clear change, on the first beat of a 4-bar block, with enough music after | Zehren et al. 2020 | Exit choice favours a clear change |
| Bass is swapped quickly so only one song's bass is heard | Vande Veire and De Bie 2018 | Bass swap is the only automatic blend, and it starts at the first phrase rather than the chorus |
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

## What the later specifications add

Two engineering specs (an AI DJ system specification and a DJ mixing intelligence manual) plus the working practice in Native Instruments, Mixxx, Roland and ordinary phrasing guides. Most of that writing describes a studio pipeline this player is not: stem separation, a rendered preview, a listener study, a learned ranker. The parts that change how this player behaves are below. The rest is deliberately not built, because guessing it from a brightness meter is what kept making the mixes wrong.

| Rule | Where it comes from | In the app |
|---|---|---|
| Start the next song at its intro, on a phrase. Do not hunt the chorus. | Native Instruments phrase mixing; DJ.Studio and rekordbox automix both mix outro into intro | Auto no longer moves the entry onto the loudest section |
| A blend is 8 bars when the tempos are within about 4% and the keys agree. Otherwise a cut on the 1 | Native Instruments: within about 5 BPM for a beatmatch. VirtualDJ's smart mix is 4–8 seconds. The spec: do not force a long blend | Auto is a bass swap or a phrase cut. Nothing else is guessed |
| An unreliable beat grid is a cut, not an effect | Spec, section 6.3 | A blend whose downbeat cannot be found becomes a cut, not an echo |
| Keep half-time and double-time as hypotheses. A reading above 165 BPM is usually the same groove at twice the count | Spec, section 3.2. The 185 BPM brake was this | Set order uses the halved tempo. Playback still uses the analysed grid |
| Order the whole path. Energy is a wave, not a ramp. Do not play the same artist twice | Roland, "The Wave". Spec, section 7 | DJ Set order looks several songs ahead, prefers a rise then a breath, and splits repeated artists |
| Match loudness, then leave headroom. Two full faders clip | Mixxx gain staging. Spec, section 8 | Tracks are gain-trimmed at analysis. The incoming song is only nudged within about 2 dB at the join |
| Say why, from the numbers, not from a label | Spec, section 15 | The mix line states the key relation, the tempo gap, and whether it is a swap or a cut |
| Do not overlap two lead vocals. Effects are optional | Both specs, and every practical guide | Not detectable here. `barVocal` is mid-band energy, not a singer. That is why Auto will not attempt a mashup, a filter or an echo |

## What was read and not built

Stem separation (Demucs, rekordbox STEMS, djay Neural Mix) is the only method in these sources that can actually remove a vocal. It needs a model, a licence check, and a render pass. It is not a Web Audio filter. A psychoacoustic consonance score (Gebhardt, Davies and Seeber 2016) needs the spectrum of the actual overlap, which this player does not render ahead of time. Listener preference training is a later phase in the spec, and it needs a corpus. Building any of those on top of the current meter would repeat the failure the specs warn about: a high score that is not the sound.

## Sources added from this pass

- Native Instruments, phrase mixing: https://www.native-instruments.com/blogs/blog/phrase-mixing
- Native Instruments, five basic transitions: https://www.native-instruments.com/blogs/blog/dj-transitions
- Mixxx, gain staging: https://mixxx.org/manual/2.2/en/chapters/djing_with_mixxx.html
- Roland, crafting a set (the ramp and the wave): https://articles.roland.com/crafting-a-great-dj-set/
- Gebhardt, Davies and Seeber 2016, psychoacoustic harmonic mixing: https://www.mdpi.com/2076-3417/6/5/123
- Vande Veire and De Bie 2018, already cited above
- Essentia rhythm extractors and librosa beat tracking, named in the spec as the analysis tools. Not linked into this app.
- EBU R 128, named as a measurement reference. This player does not master to broadcast loudness.

## The algorithmic manual, and what was left out

A later manual states the same craft as formulas: Camelot scores, a bass swap where the two low ends add up to one, an equal-power fade, a tempo step of about 5 BPM, and no long run of peak records. Those are in the player. The decision table in that manual was not taken as written, because it assumes club records with long instrumental intros and a way to hear a vocal.

| Its instruction | Why it was not applied |
|---|---|
| Blend for 64 beats whenever the keys agree | On a sung record that is two hooks at once. The blend stays a bass swap, and the old song leaves within a bar of the new one taking over |
| Echo out when the keys clash or the tempo gap is over 10 BPM | An echo of a sung line repeats the lyric. The mix cuts on the 1 |
| Only mix out of an outro or a breakdown, on a 32-beat line | These are radio edits. Waiting for the outro plays the whole song, which this player is not for. The exit is still a phrase, while the kick is there |
| Hard-cut into a detected drop | The loudest section of these songs is the chorus, and the detector has called that a drop before |
| Normalise every file to −8 LUFS | Needs a fresh analysis of the library. Tracks are already gain-trimmed. The master bus is already held back so two songs cannot slam the output |

## The technique catalogue

Three further manuals catalogue every club trick (blends, echo, loop rolls, brakes, scratches, stem mashups, wordplay, half-time bridges) and a formula for choosing among them. The formula's conclusion is already the policy: reject a trick when the grid, the vocal or the bass makes it unsafe, then prefer the simplest move that passes. On this library that is a bass swap or a cut.

| Its instruction | Decision |
|---|---|
| Half-time or double-time may be blended by playing one song at twice the speed | Not on a sung record. That is an octave of pitch. Ordering may treat them as the same groove. Playback cuts |
| Echo, brake, loop roll, filter or drop when the keys or the tempo do not agree | Not chosen automatically. Each one is still in the list when it is picked by hand. A dry cut does not repeat a lyric |
| Long EQ blend with both songs loud for most of the overlap | The new song stays very quiet until the swap, then the old one leaves within a bar. Two hooks at full level is the failure these manuals also name |
| Wordplay, acapella mashups, key-shift to force a blend | Need a transcript or a stem, which this player does not have |
| Scratching, juggling, crab, transform | Performance gestures. The app can play a scratch pattern when that move is chosen. It does not invent one |

The manuals themselves are in [docs/references](references/README.md). That folder is the source. This file is the decision.

A short listen is not a club night. The order keeps songs together when their keys are the same, relative, or one step apart and their tempos are within about 6%, instead of climbing from a warm-up. Each song is about four phrases. The blend is a bass swap. A cut is only for a pair that still cannot share a bar.







## How other DJ apps and research systems mix automatically (29 December 2026)

| Source | What it does |
|---|---|
| djay Pro 6, Automix 2.0 ([Dubspot](https://blog.dubspot.com/djay-pro-6-2026), [user tutorial](https://community.algoriddim.com/t/tutorial-automix-2-0-and-song-structure-editor/44264)) | Labels each song's sections (intro, verse, drop, outro and others) and shows where the singing is. Mixes across section boundaries. According to the user tutorial, a mix lasts no longer than the shorter of the two sections involved, and sections and mix points can be edited by hand and are kept. |
| Mixxx 2.3 Auto DJ, open source ([notes](https://mixxx.org/news/2020-07-09-intro-outro-sections)) | Each song has an intro and an outro. The mix length is the shorter of the outgoing outro and the incoming intro. |
| VirtualDJ Automix ([manual](https://virtualdj.com/manuals/virtualdj/interface/browser/sideview/automix.html)) | "Smart" picks the mix point from the outro of one song and the intro of the next. |
| Zehren and others, cue point study ([paper](https://arxiv.org/pdf/2007.08411)) | A change point is where rhythm, loudness, sound or harmony changes clearly, on the first beat of a 4-bar group, and what follows can stand on its own. |
| Vande Veire and De Bie, automatic drum and bass DJ ([paper](https://asmp-eurasipjournals.springeropen.com/track/pdf/10.1186/s13636-018-0134-8)) | Finds sections, marks each as high or low energy, and picks one of three moves from that. Checks for clashing singers. |

What they share, compared with this app:

| Method | This app today |
|---|---|
| Find sections first, mix at their edges | Only 8-bar groups and one "drop" point |
| Mix length follows the intro and outro | Almost always 8 bars |
| User can correct a mix point and it is kept | Not possible |
| Do not overlap two singers | Done (Spleeter) |
| Fade with echo when two songs suit each other badly | Done |

Next step: a section map for each song (intro, build-up, drop, breakdown, outro) made from the measurements the app already has, then mix points and mix length taken from it.
