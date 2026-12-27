# What the auto-DJ is built on

A bar is 4 beats. A phrase is a block of 8 bars (32 beats). The drop is where the full beat and bass hit.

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
