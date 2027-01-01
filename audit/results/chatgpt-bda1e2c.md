# Shared engine tests: chatgpt-bda1e2c

Commit bda1e2c. Test kit ac891062. Chromium 159.0.8154.112. Run 2027-01-01 17:55 +08.

| Group | Pass | Fail | Cannot run |
|---|---|---|---|
| controls | 8 | 3 | 0 |
| sound | 37 | 2 | 0 |
| awkward | 9 | 3 | 0 |

## controls

| Check | Result | Measured | Limit |
|---|---|---|---|
| a deck with nothing touched is flat | pass | 0, 0, 0, 0 dB | within 1 dB at 50, 300, 1000, 8000 Hz |
| bass control removes bass | pass | -35 dB | -20 dB or lower at 50 Hz |
| mid control cuts the middle | pass | -26 dB | -20 dB or lower at 1000 Hz |
| mid control cuts the lower middle | fail | -5 dB | -8 dB or lower at 300 Hz |
| high control cuts the top | pass | -22 dB | -15 dB or lower at 8000 Hz |
| echo is still heard on the 4th beat | pass | -3, -7, -11, -14, -18 dB | -20 dB or louder |
| reverb is still heard after 1.5 seconds | fail | -23, -29, -38, -55, -104 dB | -24 dB or louder (partly taste) |
| manual brake leaves the position right | pass | app believes 9.30 s, true 9.31 s | within 0.1 s |
| manual loop starts on a beat | fail | loop starts at 3.30 s (beats every 0.5 s) | within 0.02 s of a beat |
| two loud songs together do not distort | pass | 0.982 | peak below 1.0 |
| key lock keeps the note | pass | 441.0 Hz | 440 Hz within 3 Hz when played 6% faster |

## sound

| Check | Result | Measured | Limit |
|---|---|---|---|
| Cant Touch This and Mortal Kombat: matched loudness | pass | -0.1 dB between their loudest parts | within 3 dB |
| bass_swap, Cant Touch This to Mortal Kombat: no bulge | pass | loudest bar +0.8 dB | no bar 3 dB above the louder song |
| bass_swap, Cant Touch This to Mortal Kombat: no hole | pass | quietest bar +2.1 dB | no bar 6 dB below the quieter song |
| bass_swap, Cant Touch This to Mortal Kombat: peak | pass | 0.839 | below 0.97 |
| bass_swap, Cant Touch This to Mortal Kombat: no click | pass | largest step on a smooth note 0.074, 3.28 s into a 8.1 s mix | below 0.2 (a clean note is about 0.1) |
| filter_blend, Cant Touch This to Mortal Kombat: no bulge | pass | loudest bar -0.2 dB | no bar 3 dB above the louder song |
| filter_blend, Cant Touch This to Mortal Kombat: no hole | pass | quietest bar +4.1 dB | no bar 6 dB below the quieter song |
| filter_blend, Cant Touch This to Mortal Kombat: peak | pass | 0.846 | below 0.97 |
| filter_blend, Cant Touch This to Mortal Kombat: no click | pass | largest step on a smooth note 0.103, 0.01 s into a 8.1 s mix | below 0.2 (a clean note is about 0.1) |
| echo_out, Cant Touch This to Mortal Kombat: no bulge | pass | loudest bar -1.4 dB | no bar 3 dB above the louder song |
| echo_out, Cant Touch This to Mortal Kombat: no hole | pass | quietest bar +4.2 dB | no bar 6 dB below the quieter song |
| echo_out, Cant Touch This to Mortal Kombat: peak | pass | 0.833 | below 0.97 |
| echo_out, Cant Touch This to Mortal Kombat: no click | pass | largest step on a smooth note 0.125, 0.01 s into a 3.6 s mix | below 0.2 (a clean note is about 0.1) |
| Be My Lover and Scatman: matched loudness | pass | -0.3 dB between their loudest parts | within 3 dB |
| bass_swap, Be My Lover to Scatman: no bulge | pass | loudest bar +1.0 dB | no bar 3 dB above the louder song |
| bass_swap, Be My Lover to Scatman: no hole | pass | quietest bar +2.6 dB | no bar 6 dB below the quieter song |
| bass_swap, Be My Lover to Scatman: peak | pass | 0.859 | below 0.97 |
| bass_swap, Be My Lover to Scatman: no click | fail | largest step on a smooth note 0.257, 0.01 s into a 8.0 s mix | below 0.2 (a clean note is about 0.1) |
| filter_blend, Be My Lover to Scatman: no bulge | pass | loudest bar -1.3 dB | no bar 3 dB above the louder song |
| filter_blend, Be My Lover to Scatman: no hole | pass | quietest bar +5.2 dB | no bar 6 dB below the quieter song |
| filter_blend, Be My Lover to Scatman: peak | pass | 0.847 | below 0.97 |
| filter_blend, Be My Lover to Scatman: no click | pass | largest step on a smooth note 0.114, 0.01 s into a 8.0 s mix | below 0.2 (a clean note is about 0.1) |
| echo_out, Be My Lover to Scatman: no bulge | pass | loudest bar -1.4 dB | no bar 3 dB above the louder song |
| echo_out, Be My Lover to Scatman: no hole | pass | quietest bar +4.3 dB | no bar 6 dB below the quieter song |
| echo_out, Be My Lover to Scatman: peak | pass | 0.716 | below 0.97 |
| echo_out, Be My Lover to Scatman: no click | pass | largest step on a smooth note 0.170, 0.01 s into a 3.5 s mix | below 0.2 (a clean note is about 0.1) |
| Sweat and Show Me Love: matched loudness | pass | -0.1 dB between their loudest parts | within 3 dB |
| bass_swap, Sweat to Show Me Love: no bulge | pass | loudest bar +0.5 dB | no bar 3 dB above the louder song |
| bass_swap, Sweat to Show Me Love: no hole | pass | quietest bar +3.5 dB | no bar 6 dB below the quieter song |
| bass_swap, Sweat to Show Me Love: peak | pass | 0.794 | below 0.97 |
| bass_swap, Sweat to Show Me Love: no click | pass | largest step on a smooth note 0.194, 0.01 s into a 9.4 s mix | below 0.2 (a clean note is about 0.1) |
| filter_blend, Sweat to Show Me Love: no bulge | pass | loudest bar -1.9 dB | no bar 3 dB above the louder song |
| filter_blend, Sweat to Show Me Love: no hole | pass | quietest bar +5.2 dB | no bar 6 dB below the quieter song |
| filter_blend, Sweat to Show Me Love: peak | pass | 0.769 | below 0.97 |
| filter_blend, Sweat to Show Me Love: no click | pass | largest step on a smooth note 0.074, 8.35 s into a 9.4 s mix | below 0.2 (a clean note is about 0.1) |
| echo_out, Sweat to Show Me Love: no bulge | pass | loudest bar -0.6 dB | no bar 3 dB above the louder song |
| echo_out, Sweat to Show Me Love: no hole | pass | quietest bar +5.9 dB | no bar 6 dB below the quieter song |
| echo_out, Sweat to Show Me Love: peak | pass | 0.932 | below 0.97 |
| echo_out, Sweat to Show Me Love: no click | fail | largest step on a smooth note 0.270, 0.01 s into a 4.0 s mix | below 0.2 (a clean note is about 0.1) |

## awkward

| Check | Result | Measured | Limit |
|---|---|---|---|
| a mix runs and hands over | pass |  |  |
| pause during a mix, then play | pass |  |  |
| seek during a mix | pass |  |  |
| pause while the next song is loading | pass |  |  |
| "Mix now" while paused | pass |  |  |
| pause while the first song is loading | fail | the player stays on "loading" |  |
| "Mix now" pressed twice | pass |  |  |
| loop button during a mix | pass |  |  |
| phone call during a mix (audio stopped, app timers running) | pass |  |  |
| audio suspended by the phone while playing | pass |  |  |
| the next song file cannot be read | fail | keeps re-reading the bad file (42 times in 2.5 s) |  |
| an audio error while a mix is being set up | fail | the player is stuck "mixing" |  |
