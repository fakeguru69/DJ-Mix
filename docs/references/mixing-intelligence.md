DJ Mixing Intelligence Manual
Technical specification for an AI system that turns arbitrary playlists into coherent DJ sets
Version: 1.0
Purpose: Train and guide an application that analyses a music library, sequences tracks, selects transition points, and renders or directs technically and musically convincing DJ mixes.
1. The objective: optimise the whole listening experience
A DJ set is not merely a sequence of tracks with crossfades. It is a continuous musical composition made from existing recordings. A successful system must optimise at three levels:
Track level: Is each track suitable for the intended moment?
Transition level: Do the two tracks coexist well, and does the handover sound intentional?
Set level: Does the complete sequence create a satisfying journey with appropriate energy, contrast, surprise and resolution?
Do not equate seamlessness with quality. A technically perfect beatmatch can still be musically wrong. Conversely, an abrupt cut can be excellent when it creates a deliberate contrast.
The system should support two operating modes:
Continuous mix: Primarily beat-synchronised, overlapping transitions; typical of house, techno, trance and compatible dance music.
Open-format / eclectic mix: Uses beatmatching when suitable, but also cuts, short blends, breakdown handovers, vocal transitions, tempo changes and deliberate silence or contrast where musically justified.
The application must infer the appropriate mode from the playlist and user intent, not impose club-music conventions on every genre.
2. Analyse every track before mixing
Create a persistent feature record for every audio file. Preserve both the machine estimate and its confidence. Never treat uncertain analysis as ground truth.
2.1 Required track metadata
Feature                             Required representation
Duration                            Seconds
Tempo                               BPM estimate plus alternative half/double-time hypotheses
Beat grid                           Timestamp of each beat
Downbeats                           Timestamp and confidence for bar beginnings
Meter                               Estimated beats per bar; allow non-4/4 and uncertainty
Phrase structure                    Section boundaries and phrase lengths
Musical key                         Key, major/minor, confidence; optionally local key changes
Harmonic content                    Chroma / pitch-class profile over time
Loudness                            Integrated LUFS, short-term LUFS, loudness range, true peak
Dynamics                            RMS / envelope and transient density over time
Spectral profile                    Low, mid and high frequency energy
Rhythm                              Onset strength, kick/snare/hi-hat patterns, rhythmic density
Vocals                              Vocal activity, speech/singing, lyric and phrase boundaries
Stems                               Estimated vocals, drums, bass and instrumental components
Musical style                       Multi-label genre/subgenre and confidence
Mood                                Valence, tension, brightness, darkness, warmth, aggression, euphoria
Energy                              Time-varying perceived energy, not merely loudness
Arrangement                         Intro, verse, chorus, buildup, drop, breakdown, outro, fills
Mix suitability                     Candidate intro/outro regions, clean loops and transition windows
Analyse the complete track, not only a short preview. Musical key, energy, vocals and arrangement can change substantially within one recording.
2.2 Tempo and beat tracking
Estimate tempo candidates rather than returning a single unquestioned BPM.
For a detected beat interval (T_b):
[ BPM = \frac{60}{T_b}{=tex} ]
Test plausible metrical alternatives:
[ BPM_{candidates} = {BPM/2, BPM, 2BPM} ]
Use rhythmic pattern, kick placement, phrase structure and genre priors to select the most plausible interpretation.
For a track at 70 BPM, for example, 140 BPM may be the musically useful dance-grid interpretation. Do not automatically assume the highest or lowest candidate is correct.
Represent beat positions as:
[ b_i = t_0 + i\frac{60}{BPM}{=tex} ]
where (t_0) is the estimated beat-grid origin. A real track may drift or contain tempo changes, so use a local beat map rather than assuming a perfectly constant interval.
Critical rule: Verify beat grids. A wrong downbeat or a one-beat offset can make automatic sync sound disastrous even if the BPM estimate is correct.
2.3 Bars and phrases
For conventional 4/4 music:
[ T_{bar}=4\frac{60}{BPM}{=tex} ]
An eight-bar phrase lasts:
[ T_{8bar}=32\frac{60}{BPM}{=tex} ]
At 120 BPM, one beat is 0.5 seconds, one bar is 2 seconds and 32 bars are 64 seconds.
Many electronic tracks use 8-, 16- or 32-bar sections. Popular songs, live recordings, older music and irregular arrangements may not. Detect actual structural boundaries; do not blindly impose 32-bar phrasing.
Represent the structure as timestamped segments with labels and confidence. Also detect phrase beginnings, endings, fills, drops, breakdowns and changes in vocal activity.
2.4 Key and harmonic analysis
Estimate global key and local key over time. A track can modulate, use modal harmony, contain ambiguous tonal material, or have a percussion-only section where key is meaningless.
Use key compatibility as a preference, not a hard rule.
A practical initial compatibility hierarchy:
Same key.
Relative major/minor.
Adjacent positions on the Camelot wheel.
Other musically related keys.
Unrelated keys, if the overlap is short, percussion-led or otherwise avoids harmonic conflict.
Camelot notation uses 1--12 with A for minor and B for major. For example, 8A can commonly transition to 7A, 8A, 9A or 8B.
Do not infer that every adjacent Camelot key will sound good. The actual notes, chords, basslines, tuning, arrangement and overlap duration matter.
For advanced analysis, calculate spectral consonance during the proposed overlap. A simplified objective is:
[ H = -R + \lambda {=tex}P ]
where:
(R) is estimated sensory roughness between simultaneous spectral partials;
(P) is pitch or harmonic commonality;
(\lambda{=tex}) controls the balance.
Prefer lower roughness and higher harmonic commonality. Compare the actual overlap windows, not just global key labels. Avoid pitch shifting merely to satisfy a key label; excessive time-stretching or pitch-shifting can damage sound quality.
2.5 Energy and mood
Energy is multidimensional. Estimate a time-varying vector, for example:
[ E(t) = [L(t), D(t), R(t), S(t), V(t), T(t)] ]
where:
(L): perceived loudness;
(D): dynamic intensity / transient strength;
(R): rhythmic density;
(S): spectral brightness;
(V): vocal or melodic activity;
(T): tension / perceived intensity.
Combine these with a learned perceptual model to estimate an energy score from 0 to 100. Do not use LUFS alone: a quiet, dense, distorted track can feel more intense than a loud, sparse one.
Track energy must be mapped over time. The first 30 seconds, breakdown, chorus and outro can have very different energy values.
3. Build a transition compatibility model
For every plausible ordered pair (A \rightarrow {=tex}B), calculate a transition score. The score must depend on the actual proposed outgoing and incoming sections.
A useful initial model is:
[ C(A,B)= w_pP+w_bB+w_hH+w_vV+w_tT+w_eE+w_rR+w_sS ]
All component scores should be normalised to 0--1, with weights calibrated on listening tests.
(P): phrase and structural alignment.
(B): beat and tempo compatibility.
(H): harmonic compatibility.
(V): vocal compatibility.
(T): timbral / spectral compatibility.
(E): energy progression suitability.
(R): rhythmic similarity or complementary groove.
(S): style and contextual suitability.
The weights must be context-dependent. In a long house blend, beat, phrase and harmonic compatibility matter greatly. In an open-format cut, phrase, energy, style and vocal narrative may dominate.
3.1 Tempo compatibility
For tempo (b_A) and (b_B), calculate the required playback ratio:
[ r = \frac{b_A}{b_B}{=tex} ]
The percentage tempo adjustment is:
[ \Delta {=tex}BPM% = 100(r-1) ]
Use the ratio after considering half/double-time interpretations.
A simple penalty is:
[ P_{tempo}=\exp{=tex}\left{=tex}(-\frac{|\ln r|}{\sigma_t}{=tex}\right{=tex}) ]
where (\sigma{=tex}_t) is adjusted for genre and acceptable time-stretching.
Do not impose one universal BPM difference threshold. A 5 BPM difference is minor at 125 BPM but substantial at 70 BPM. Also distinguish pitch-locked time-stretching from vinyl-style speed changes, which alter pitch.
3.2 Phrase compatibility
A transition should usually begin at a musically meaningful boundary in both tracks.
Let (t_A) and (t_B) be the selected cue positions. Prefer:
Downbeat aligned to downbeat.
Phrase beginning aligned to phrase beginning.
Compatible section roles, such as an outgoing outro and incoming intro.
A handover that completes at a meaningful structural boundary.
Define beat phase error:
[ \epsilon{=tex}b = \min{=tex}{k \in {=tex}\mathbb{Z}{=tex}} |(t_B-t_A)-kT_b| ]
Use the local beat grids and downbeats to evaluate alignment. Phrase compatibility should be evaluated separately from beat alignment: two tracks can be beatmatched but structurally misaligned.
3.3 Vocal compatibility
Detect vocal activity and classify it by role:
Lead vocal / lyrics.
Backing vocal.
Spoken word.
Chops or sampled vocal.
Wordless vocal texture.
Avoid overlapping two prominent lead vocal passages unless the combination is intentionally a mashup or call-and-response.
A useful vocal collision penalty is:
[ V_{collision} = \frac{\text{overlap duration with competing lead vocals}}{=tex} {\text{total transition duration}{=tex}} ]
Weight the penalty by vocal prominence and lyrical density. Instrumental sections are generally safer overlap regions.
Do not simply mute all vocals. Vocals are often the most recognisable and emotionally important element of a song.
3.4 Timbral and rhythmic compatibility
Compare the outgoing and incoming frequency profiles and rhythmic features.
Penalise excessive simultaneous kick drums, basslines, snare patterns or dense midrange content. Prefer complementary arrangements: for example, an incoming hi-hat pattern can enter while the outgoing bassline remains, followed by a controlled bass handover.
A similarity model should not always maximise similarity. A transition can benefit from contrast, provided the rhythmic and structural handover remains coherent.
4. Select the transition type
Choose the transition method based on the music, not on a fixed preference for long crossfades.
Transition              Best use                Main risk
Long beatmatched blend  House, techno,          Clashing bass, keys or progressive, trance     vocals
Short beatmatched blend Pop, dance, compatible  Abrupt structural rhythmic tracks         mismatch
Bass swap               Dance tracks with       Low-frequency overlap independent kick/bass
EQ blend                Tracks with             Hollow or muddy sound complementary frequency content
Breakdown-to-drop       Dramatic energy         Losing momentum or handover                mistiming drop
Drop-to-drop            High-energy electronic  Excessive intensity or music                   conflicting hooks
Vocal handover          Pop, R&B, hip-hop,      Competing lyrics vocal dance
Cut / hard transition   Open-format, hip-hop,   Unmotivated contrasting sections    discontinuity
Echo / reverb out       Ending a phrase or      Excessive effect tail removing a vocal
Filter transition       Gradual tonal handover  Overuse and loss of clarity
Loop-based transition   Tracks with clean       Repetitive or unnatural rhythmic loops          loop
Stem-based transition   Advanced mashups and    Separation artifacts selective handovers     and phase issues
4.1 Long blend procedure
Identify a clean outgoing region and incoming intro.
Confirm tempo, beat grid and downbeat alignment.
Start the incoming track on a compatible phrase boundary.
Keep its low frequencies controlled initially.
Introduce percussion and high-frequency elements gradually.
Exchange bass ownership at a deliberate phrase boundary.
Bring the incoming track to full presence.
Remove the outgoing track before its next incompatible vocal, drop or structural event.
A transition is not required to last 32 bars. Select duration based on the arrangement and the time needed to transfer musical roles.
4.2 Bass swap and EQ
A basic three-band EQ divides the signal into low, mid and high frequencies. Actual crossover frequencies and slopes depend on the mixer.
General rule: avoid two full-strength kick/bass sections playing together unless the combination has been evaluated and is intentional.
Typical bass-swap logic:
Incoming track: low EQ reduced while its percussion and suitable mids/highs enter.
At a phrase boundary: reduce outgoing low end and restore incoming low end.
Complete the handover without an audible hole or sudden level jump.
Remove the outgoing track.
Do not blindly use a bass swap on every pair. Some tracks have a sustained sub-bass, others have no kick in their intro, and some arrangements deliberately support layered low end.
4.3 Stem-aware mixing
Where reliable source separation is available, identify and manipulate:
Vocals.
Drums.
Bass.
Other instruments.
Use stems to prevent vocal clashes, preserve an outgoing vocal while replacing drums, introduce a new bassline, or create deliberate mashups.
Evaluate separation quality before using a stem. Artifacts, leakage and phase changes can make a supposedly clever transition sound worse than an ordinary mix.
5. Gain staging and audio quality
Technical quality is mandatory.
5.1 Loudness matching
Measure each track's loudness and true peak. Normalise perceived loudness conservatively before transition optimisation.
For an input signal:
[ G = L_{target}-L_{measured} ]
where (G) is the gain adjustment in dB.
Do not rely only on integrated LUFS. Compare short-term loudness in the actual transition windows and consider crest factor and spectral density.
5.2 Headroom
Maintain headroom throughout the signal chain. Avoid clipping at the channel, master, effects, stem or rendered-output stage.
If two tracks are mixed at full gain, their combined level can rise significantly. Use gain compensation and appropriate fader curves. Do not solve every overlap problem by turning down the final master after clipping has already occurred upstream.
5.3 Output quality
Use high-quality source files.
Avoid unnecessary repeated encoding.
Use high-quality time-stretching.
Preserve stereo compatibility and check mono summation.
Avoid abrupt changes in loudness.
Inspect true peak and final rendered audio.
Apply limiting only when necessary, not as a substitute for good gain staging.
The mix should sound consistent in loudness without crushing all dynamic contrast.
6. Construct the set: sequencing is as important as mixing
A good set has a beginning, development, peaks, variation and resolution. Do not simply sort by BPM or Camelot key.
6.1 Set-level energy curve
For a set of (N) tracks, assign each track a desired position-dependent energy target:
[ E_{target}(i)=f(i,N,\text{set objective}{=tex}) ]
Possible set shapes:
Warm-up: gradual increase, restrained opening.
Peak-time: build to one or more sustained peaks.
Progressive journey: gradual evolution with multiple waves.
Festival / high-impact: fast establishment of identity, strong peaks and dramatic contrasts.
Chill / lounge: lower intensity with variation in mood, texture and warmth.
Eclectic party: frequent changes in style and energy, held together by recognisable hooks, rhythm or emotional logic.
Avoid a monotonically increasing energy curve. Contrast, recovery and anticipation are essential.
6.2 Sequencing objective
Optimise the whole path, not just the next track:
[ J = \sum{=tex}_{i=1}^{N-1} C(i,i+1) +\alpha {=tex}D +\beta {=tex}A -\gamma {=tex}Q -\delta {=tex}R_p ]
where:
(C): transition quality.
(D): useful musical diversity.
(A): adherence to the intended energy arc.
(Q): repetition / redundancy penalty.
(R_p): risk from poor analysis or difficult transitions.
(\alpha{=tex},\beta{=tex},\gamma{=tex},\delta{=tex}): configurable weights.
Add constraints for duration, explicit track inclusion/exclusion, clean/explicit versions, genre preferences, and any required opening or closing track.
Do not maximise pairwise compatibility alone. That can produce a monotonous set of nearly identical songs. Use look-ahead optimisation, beam search or another sequence optimiser to consider several future tracks.
6.3 Diversity and repetition
Track diversity across:
Genre and subgenre.
Artist.
Vocal/instrumental balance.
Rhythm and groove.
Instrumentation.
Mood and harmonic colour.
Familiarity and novelty.
Avoid adjacent tracks by the same artist unless intentional. Penalise repeated hooks, samples or near-identical arrangements. Do not penalise stylistic consistency so heavily that the set loses its identity.
6.4 Opening, middle and ending
Opening: Establish the sound and mood. Do not necessarily start with the highest-energy track.
Development: Introduce variation, gradually establish rhythmic and stylistic identity, and create anticipation.
Peak: Deliver the strongest emotional or rhythmic moments. Space peaks so that each retains impact.
Recovery: Use lower-density, melodic, atmospheric or groove-led passages to create contrast.
Ending: Resolve the musical journey. A strong closing track may be emotionally satisfying rather than the loudest track.
7. Advanced intelligence: transitions as musical events
The application should reason about why a transition works, not merely whether its numerical features match.
Examples:
A vocal ends just as the next track's instrumental hook begins.
A breakdown in one track gives space for a new melody to enter.
A kick pattern is replaced at the exact start of a new phrase.
A familiar chorus is followed by a contrasting instrumental section.
A tempo change is hidden by a percussion break or a short cut.
A sudden genre change is justified by a shared vocal, sample, rhythm or emotional theme.
7.1 Transition-window search
For each candidate pair, search across multiple possible outgoing and incoming windows.
For each candidate window:
Check beat and downbeat confidence.
Check phrase alignment.
Check vocal collision.
Compare harmonic consonance.
Compare low-frequency and spectral overlap.
Estimate loudness and energy continuity.
Simulate alternative crossfade and EQ curves.
Score the resulting audio and retain the best candidates.
The best transition points may be far from the start or end of a track. Do not assume every song should be played from beginning to end.
7.2 Effects policy
Effects should solve a musical problem or create a deliberate expressive event.
Use: - Echo to extend or remove a final vocal or rhythmic element. - Reverb to create space and a controlled tail. - Filters to progressively remove or introduce frequency ranges. - Loops to extend a suitable phrase. - Roll or stutter effects for deliberate rhythmic emphasis.
Avoid constant effects, excessive echo feedback, sudden filter sweeps and effects that obscure the next musical event.
Effects are optional. A clean transition is better than an elaborate but distracting one.
8. Genre-aware rules
The application must first classify the musical context and then adapt its transition policy.
Genre / context                     Typical approach
House / techno                      Beat- and phrase-aligned long blends, controlled bass swaps
Progressive / melodic house         Long transitions, harmonic and melodic compatibility, gradual energy development
Trance                              Phrase accuracy, breakdown and buildup timing, compatible melodic handovers
Drum and Bass                       Fast rhythmic matching, phrase alignment, careful bass and vocal management
Hip-hop                             Shorter blends, cuts, scratch/echo options, vocal and bar alignment
Pop / chart music                   Chorus/verse awareness, vocal handovers, short blends or cuts
Disco / funk                        Groove continuity, bass and percussion management, live-instrument awareness
Afrobeats / amapiano                Groove and percussion compatibility, vocal space, genre-specific rhythmic interpretation
Ambient / downtempo                 Texture, mood, harmonic colour and long atmospheric fades
Classical / cinematic               Movement and emotional continuity; often use edits or crossfades rather than conventional beatmatching
Rock / live recordings              Natural tempo drift, song endings, fills, cymbal tails and phrase-aware cuts
These are starting policies, not rigid laws. Track-level analysis overrides genre stereotypes.
9. Automatic mixing algorithm
A practical architecture should use a staged pipeline.
Stage A --- Library analysis
For every track:
Decode and inspect the complete audio.
Estimate tempo hypotheses, beat grid and downbeats.
Detect structural segments and phrase boundaries.
Estimate key and time-varying harmonic content.
Measure loudness, dynamics and spectral profile.
Detect vocals and instrumental regions.
Estimate genre, mood and time-varying energy.
Store confidence and analysis provenance.
Stage B --- Candidate generation
For the current track, identify a manageable set of possible successors. Filter using hard constraints first:
User's track inclusion/exclusion rules.
Explicit playlist constraints.
Feasible tempo/time-stretch range.
Minimum audio-analysis confidence.
Duration and set requirements.
Then rank by style, groove, energy, harmonic compatibility and likely transition quality.
Stage C --- Transition planning
For each candidate successor:
Generate multiple cue-point pairs.
Generate multiple transition types.
Evaluate overlap duration.
Calculate phrase, beat, vocal, harmonic, timbral and loudness penalties.
Simulate the top alternatives.
Select the highest-quality transition, not simply the highest track-pair score.
Stage D --- Set optimisation
Optimise the sequence with look-ahead. Include diversity, energy arc, artist repetition, mood progression and total duration. Retain multiple strong alternatives rather than committing greedily to the locally best next track.
Stage E --- Rendering and quality assurance
Render the complete set and inspect:
Beat and phrase alignment.
Audible vocal collisions.
Bass clashes and masking.
Loudness jumps.
Clipping and true peaks.
Clicks, gaps and unnatural tails.
Time-stretch artifacts.
Abrupt or unintentional changes in energy.
If a transition fails, re-plan it with a different cue point or transition type.
10. Recommended scoring model
A useful initial transition score is:
[ S_{transition} = 0.20P + 0.15B + 0.15V + 0.12H + 0.10T + 0.10E + 0.08R + 0.10L ]
where:
(P): phrase compatibility.
(B): beat/tempo compatibility.
(V): vocal compatibility.
(H): harmonic compatibility.
(T): timbral compatibility.
(E): energy progression.
(R): rhythmic compatibility.
(L): loudness continuity.
These are initial engineering weights, not scientifically established universal constants. Calibrate them against human ratings and listening tests. The weights should vary with transition type and genre.
Apply severe penalties for: - Incorrect beat-grid alignment. - Competing prominent lead vocals. - Clipping. - Uncontrolled low-frequency buildup. - Audible gaps or clicks. - Severe time-stretch artifacts.
Allow a deliberate creative exception only when the system can identify a plausible musical reason, such as an intentional cut or mashup.
11. Evaluation: how to teach the application what "great" means
Do not evaluate the system only by BPM accuracy, key accuracy or the absence of silence.
Create a test library spanning genres, eras, tempos, recording quality, live recordings, irregular structures and vocal/instrumental material.
For each transition, ask trained and ordinary listeners to rate:
Technical cleanliness.
Phrase and rhythmic coherence.
Harmonic pleasantness.
Vocal clarity.
Loudness consistency.
Musical naturalness.
Surprise / creativity.
Whether they would prefer the transition to a simple back-to-back play.
For each complete set, rate:
Overall enjoyment.
Energy progression.
Variety without incoherence.
Emotional journey.
Repetition.
Memorability.
Whether the ending feels satisfying.
Use blind A/B tests against: - Original playlist played sequentially. - Randomly selected transitions. - Simple BPM-sorted mixes. - Simple Camelot-sorted mixes. - Human DJ reference mixes.
Keep a transition-level dataset containing the audio pair, cue points, transition type, parameter settings, model scores and listener ratings. Use it to calibrate weights and train ranking models.
A particularly valuable technique is preference learning: ask listeners which of two alternative transitions they prefer, then train a model to predict that preference. This is often more reliable than asking people to assign abstract numerical scores.
12. Core operating rules
The application should follow these principles in order:
Musical correctness before mathematical convenience.
Phrase alignment before merely matching BPM.
Avoid competing lead vocals unless deliberately creating a mashup.
Avoid uncontrolled simultaneous bass and kick energy.
Treat key detection as uncertain and harmonic compatibility as contextual.
Use the actual transition windows to assess compatibility.
Match perceived loudness, not just peak levels.
Use the right transition type for the music.
Optimise the entire set, not only adjacent tracks.
Build contrast and emotional progression into the set.
Do not force long blends where cuts or short transitions sound better.
Use effects and stems only when they improve the musical result.
Preserve dynamics and avoid clipping.
Verify every automatic analysis result that has low confidence.
Listen to and evaluate the rendered result; numerical scores are not a substitute for listening.
13. Recommended implementation priorities
Build the system in this order:
Priority                Capability              Why
P0                      Reliable BPM, beats,    Foundation for downbeats and phrase    synchronised mixing detection
P0                      Structural segmentation Prevents bad cue points and vocal detection     and vocal collisions
P0                      Gain matching and       Basic audio quality clipping prevention
P1                      Cue-point and           Turns analysis into transition-type         actual DJ technique selection
P1                      Time-varying energy and Enables meaningful set mood                    progression
P1                      Harmonic and timbral    Improves simultaneous compatibility           musical content
P1                      Whole-set sequencing    Prevents locally good with look-ahead         but globally poor choices
P2                      Stem-aware transitions  Enables advanced and mashups             creative mixing
P2                      Preference learning     Personalises and from listener feedback  improves musical judgement
P2                      Genre-specific models   Extends reliability and policies            beyond electronic dance music
Do not begin by building a sophisticated playlist sorter. First build reliable track analysis and a transition engine. A clever sequence is worthless if the actual handovers sound bad.
14. Research and further reading
The following sources provide a useful foundation for implementation and human-DJ principles.
Books and practical DJ references
Frank Broughton, How to DJ Right: The Art and Science of Playing Records --- practical DJ craft, mixing, performance and professional practice.
John Steventon, DJing For Dummies --- fundamentals, equipment, beatmatching and set construction.
DJ Skills: The Essential Guide to Mixing and Scratching --- mixer technique, EQ and practical skills.
Mixed In Key, Beyond Beatmatching --- harmonic mixing, energy, mashups and advanced set design.
Research papers
Len Vande Veire and Tijl De Bie (2018), "From raw audio to a seamless mix: creating an automated DJ system for Drum and Bass." This is a particularly relevant implementation reference for automated track selection, cue-point selection, structural analysis and crossfade planning.
https://link.springer.com/article/10.1186/s13636-018-0134-8
Roman B. Gebhardt, Matthew E. P. Davies and Bernhard U. Seeber (2016), "Psychoacoustic Approaches for Harmonic Music Mixing." Important for moving beyond simple key labels towards spectral consonance and perceived pleasantness.
https://www.mdpi.com/2076-3417/6/5/123
Practical technical guides
Native Instruments, DJ Transitions --- beatmatching, phrasing and transition types.
https://www.native-instruments.com/blogs/blog/dj-transitions
Mixxx, DJing Manual --- gain staging and mixing workflow.
https://manual.mixxx.org/
Mixed In Key, Harmonic Mixing 101 --- Camelot-based key compatibility.
https://mixedinkey.com/integration/harmonic-mixing-101/
Roland, Crafting a Great DJ Set --- energy progression and balancing preparation with spontaneity.
https://articles.roland.com/crafting-a-great-dj-set/
Rekordbox, STEMS documentation --- vocal, drum, bass and instrumental separation and control.
https://rekordbox.com/en/support/faq/stems-7/
Final design principle
The best automatic DJ should not ask only:
"Which song is compatible with this song?"
It should ask:
"What should the listener experience next, which musical material should enter or leave, at what exact moment, and by what technique will that transition create the strongest result?"
That is the difference between an automated crossfade player and an intelligent DJ.