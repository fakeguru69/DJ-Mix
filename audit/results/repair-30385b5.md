# Shared engine tests: repair-30385b5

Commit 30385b5. Test kit ac891062. Chromium 159.0.8154.112. Run 2027-01-01 18:20 +08.

| Group | Pass | Fail | Cannot run |
|---|---|---|---|
| controls | 7 | 4 | 0 |
| sound | 36 | 3 | 0 |
| awkward | 7 | 5 | 0 |

## controls

| Check | Result | Measured | Limit |
|---|---|---|---|
| a deck with nothing touched is flat | pass | 0, 0, 0, 0 dB | within 1 dB at 50, 300, 1000, 8000 Hz |
| bass control removes bass | pass | -35 dB | -20 dB or lower at 50 Hz |
| mid control cuts the middle | pass | -26 dB | -20 dB or lower at 1000 Hz |
| mid control cuts the lower middle | fail | -5 dB | -8 dB or lower at 300 Hz |
| high control cuts the top | pass | -22 dB | -15 dB or lower at 8000 Hz |
| echo is still heard on the 4th beat | pass | -3, -7, -11, -14, -18 dB | -20 dB or louder |
| reverb is still heard after 1.5 seconds | fail | -22, -33, -40, -60, -103 dB | -24 dB or louder (partly taste) |
| manual brake leaves the position right | fail | app believes 10.00 s, true 9.32 s | within 0.1 s |
| manual loop starts on a beat | fail | loop starts at 3.30 s (beats every 0.5 s) | within 0.02 s of a beat |
| two loud songs together do not distort | pass | 0.859 | peak below 1.0 |
| key lock keeps the note | pass | 441.0 Hz | 440 Hz within 3 Hz when played 6% faster |

## sound

| Check | Result | Measured | Limit |
|---|---|---|---|
| Cant Touch This and Mortal Kombat: matched loudness | pass | -0.1 dB between their loudest parts | within 3 dB |
| bass_swap, Cant Touch This to Mortal Kombat: no bulge | pass | loudest bar +0.9 dB | no bar 3 dB above the louder song |
| bass_swap, Cant Touch This to Mortal Kombat: no hole | pass | quietest bar +2.0 dB | no bar 6 dB below the quieter song |
| bass_swap, Cant Touch This to Mortal Kombat: peak | pass | 0.808 | below 0.97 |
| bass_swap, Cant Touch This to Mortal Kombat: no click | pass | largest step on a smooth note 0.075, 3.29 s into a 8.1 s mix | below 0.2 (a clean note is about 0.1) |
| filter_blend, Cant Touch This to Mortal Kombat: no bulge | pass | loudest bar +0.9 dB | no bar 3 dB above the louder song |
| filter_blend, Cant Touch This to Mortal Kombat: no hole | pass | quietest bar +2.0 dB | no bar 6 dB below the quieter song |
| filter_blend, Cant Touch This to Mortal Kombat: peak | pass | 0.808 | below 0.97 |
| filter_blend, Cant Touch This to Mortal Kombat: no click | pass | largest step on a smooth note 0.075, 3.29 s into a 8.1 s mix | below 0.2 (a clean note is about 0.1) |
| echo_out, Cant Touch This to Mortal Kombat: no bulge | pass | loudest bar -1.7 dB | no bar 3 dB above the louder song |
| echo_out, Cant Touch This to Mortal Kombat: no hole | pass | quietest bar +4.0 dB | no bar 6 dB below the quieter song |
| echo_out, Cant Touch This to Mortal Kombat: peak | pass | 0.792 | below 0.97 |
| echo_out, Cant Touch This to Mortal Kombat: no click | pass | largest step on a smooth note 0.126, 0.01 s into a 14.4 s mix | below 0.2 (a clean note is about 0.1) |
| Be My Lover and Scatman: matched loudness | pass | -0.3 dB between their loudest parts | within 3 dB |
| bass_swap, Be My Lover to Scatman: no bulge | pass | loudest bar +0.9 dB | no bar 3 dB above the louder song |
| bass_swap, Be My Lover to Scatman: no hole | pass | quietest bar +2.6 dB | no bar 6 dB below the quieter song |
| bass_swap, Be My Lover to Scatman: peak | pass | 0.813 | below 0.97 |
| bass_swap, Be My Lover to Scatman: no click | fail | largest step on a smooth note 0.254, 0.01 s into a 8.0 s mix | below 0.2 (a clean note is about 0.1) |
| filter_blend, Be My Lover to Scatman: no bulge | pass | loudest bar +0.9 dB | no bar 3 dB above the louder song |
| filter_blend, Be My Lover to Scatman: no hole | pass | quietest bar +2.6 dB | no bar 6 dB below the quieter song |
| filter_blend, Be My Lover to Scatman: peak | pass | 0.813 | below 0.97 |
| filter_blend, Be My Lover to Scatman: no click | fail | largest step on a smooth note 0.254, 0.01 s into a 8.0 s mix | below 0.2 (a clean note is about 0.1) |
| echo_out, Be My Lover to Scatman: no bulge | pass | loudest bar +0.6 dB | no bar 3 dB above the louder song |
| echo_out, Be My Lover to Scatman: no hole | pass | quietest bar +4.2 dB | no bar 6 dB below the quieter song |
| echo_out, Be My Lover to Scatman: peak | pass | 0.718 | below 0.97 |
| echo_out, Be My Lover to Scatman: no click | pass | largest step on a smooth note 0.168, 0.01 s into a 14.2 s mix | below 0.2 (a clean note is about 0.1) |
| Sweat and Show Me Love: matched loudness | pass | -0.1 dB between their loudest parts | within 3 dB |
| bass_swap, Sweat to Show Me Love: no bulge | pass | loudest bar +0.7 dB | no bar 3 dB above the louder song |
| bass_swap, Sweat to Show Me Love: no hole | pass | quietest bar +3.4 dB | no bar 6 dB below the quieter song |
| bass_swap, Sweat to Show Me Love: peak | pass | 0.782 | below 0.97 |
| bass_swap, Sweat to Show Me Love: no click | pass | largest step on a smooth note 0.192, 0.01 s into a 9.4 s mix | below 0.2 (a clean note is about 0.1) |
| filter_blend, Sweat to Show Me Love: no bulge | pass | loudest bar +0.7 dB | no bar 3 dB above the louder song |
| filter_blend, Sweat to Show Me Love: no hole | pass | quietest bar +3.4 dB | no bar 6 dB below the quieter song |
| filter_blend, Sweat to Show Me Love: peak | pass | 0.779 | below 0.97 |
| filter_blend, Sweat to Show Me Love: no click | pass | largest step on a smooth note 0.192, 0.01 s into a 9.4 s mix | below 0.2 (a clean note is about 0.1) |
| echo_out, Sweat to Show Me Love: no bulge | pass | loudest bar -1.6 dB | no bar 3 dB above the louder song |
| echo_out, Sweat to Show Me Love: no hole | pass | quietest bar +5.9 dB | no bar 6 dB below the quieter song |
| echo_out, Sweat to Show Me Love: peak | pass | 0.848 | below 0.97 |
| echo_out, Sweat to Show Me Love: no click | fail | largest step on a smooth note 0.269, 0.01 s into a 16.5 s mix | below 0.2 (a clean note is about 0.1) |

## awkward

| Check | Result | Measured | Limit |
|---|---|---|---|
| a mix runs and hands over | pass |  |  |
| pause during a mix, then play | pass |  |  |
| seek during a mix | pass |  |  |
| pause while the next song is loading | pass |  |  |
| "Mix now" while paused | fail | a later mix never starts |  |
| pause while the first song is loading | fail | the player stays on "loading" |  |
| "Mix now" pressed twice | pass |  |  |
| loop button during a mix | fail | the next song is left looping |  |
| phone call during a mix (audio stopped, app timers running) | pass |  |  |
| audio suspended by the phone while playing | pass |  |  |
| the next song file cannot be read | fail | keeps re-reading the bad file (42 times in 2.5 s) |  |
| an audio error while a mix is being set up | fail | the player is stuck "mixing" |  |
