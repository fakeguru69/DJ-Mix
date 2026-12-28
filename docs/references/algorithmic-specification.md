# Algorithmic DJ Mixing Specification & Technical Manual

## 1. Track Analysis & Feature Extraction Pipeline
Before sequencing or mixing, every track $T$ in the library must be ingested and decomposed into a structured metadata object.

* **Tempo & Grid Detection:** Extract constant or dynamic Beats Per Minute ($BPM_T$) and build a timestamped **Beatgrid** $B = \{b_0, b_1, \dots, b_n\}$. Identify downbeats (Beat 1 of every 4-beat bar) using spectral onset emphasis.
* **Hierarchical Phrase Segmentation:** Segment tracks into 8-, 16-, and 32-bar structural blocks. Label each segment $S_i$ as: `INTRO`, `VERSE`, `BUILD`, `DROP/CHORUS`, `BREAKDOWN`, `BRIDGE`, or `OUTRO`.
  * *Rule:* Mark **Mix-In Points** ($C_{in}$) at the start of an `INTRO` or post-breakdown `DROP`. Mark **Mix-Out Points** ($C_{out}$) at the start of an `OUTRO` or the end of a `DROP`.
* **Harmonic Key (Camelot Wheel):** Map standard musical keys to the 24-node Camelot alphanumeric system: $K_T = (n, m)$ where $n \in \{1..12\}$ (pitch class) and $m \in \{A\text{ (minor)}, B\text{ (major)}\}$.
* **Energy & Vocal Density Vectors:** Calculate per-segment:
  * **Energy Score ($E \in [1, 10]$):** Derived from integrated RMS loudness, low-end transient density, and spectral centroid.
  * **Vocal Activity ($V \in [0, 1]$):** Binary or continuous confidence score from a vocal stem separator or mid-frequency formant detector indicating active lead vocals.
* **Dynamic Loudness (LUFS):** Compute Integrated LUFS ($L_T$) to establish per-track gain trim:
  $$\text{Gain Trim (dB)} = L_{\text{target}} - L_T$$
  *(Set $L_{\text{target}} = -9.0\text{ to }-11.0\text{ LUFS}$ to preserve headroom and avoid limiter pumping when summing two tracks).*

---

## 2. Playlist Sequencing & Compatibility Scoring
Given a current track $A$ and a pool of candidate next tracks $\{B_1, B_2, \dots, B_k\}$, rank candidates using a weighted transition cost/compatibility function:

$$\text{Score}(A, B) = w_h \cdot H(K_A, K_B) + w_t \cdot P(BPM_A, BPM_B) + w_e \cdot E_{\Delta}(E_A, E_B)$$

*Recommended default weights:* $w_h = 0.45$, $w_t = 0.35$, $w_e = 0.20$.

### A. Harmonic Compatibility Matrix $H(K_A, K_B)$
Let $\Delta n = \min(|n_A - n_B|, 12 - |n_A - n_B|)$:
* **Perfect Match ($H = 1.0$):** $n_A = n_B$ and $m_A = m_B$ (Same Key).
* **Smooth Progression ($H = 0.9$):** $\Delta n = 1, m_A = m_B$ ($\pm 1$ step, e.g., `8A → 9A`), OR $n_A = n_B, m_A \neq m_B$ (Relative Major/Minor, e.g., `8A → 8B`).
* **Energy Boost ($H = 0.75$):** $(n_B - n_A) \bmod 12 = 2$ (Whole step up, e.g., `8A → 10A`) or Diagonal Mix ($\Delta n = 1, m_A \neq m_B$).
* **Mood Shift / Tension ($H = 0.6$):** $\Delta n = 3$ (e.g., `8A → 11A`) or $\Delta n = 6$ (Tritone).
* **Clash ($H = 0.0$):** All other combinations. *(Trigger **Key Shift** on Track B by $\pm 1$ or $\pm 2$ semitones via pitch-preserving DSP if $|BPM_A - BPM_B|$ is small, OR forbid harmonic overlap by choosing a **Cut** / **Echo Out** transition).*

### B. Tempo Compatibility $P(BPM_A, BPM_B)$
Calculate raw percentage pitch shift required:
$$\delta = \frac{|BPM_B - BPM_A|}{BPM_A}$$
* **Seamless Blend ($\delta \le 0.06$):** $P = 1.0 - (\delta / 0.06) \times 0.2$. Safe to time-stretch without audible artifacts.
* **Acceptable Stretch ($0.06 < \delta \le 0.10$):** $P = 0.5$. Requires high-quality elastique/master-tempo key-lock.
* **Half-Time / Double-Time Bridge:** Check if $\frac{|2 \cdot BPM_B - BPM_A|}{BPM_A} \le 0.06$ or $\frac{|BPM_B - 2 \cdot BPM_A|}{2 \cdot BPM_A} \le 0.06$. If true, treat as $P = 0.85$.
* **Incompatible Tempo ($\delta > 0.10$):** $P = 0.1$. Force a **Tempo-Independent Transition** (Echo Out, Spinback, Hard Cut on breakdown).

### C. Macro Energy Arc $E_{\Delta}(E_A, E_B)$
A great set is not flat. Enforce a wave function over playlist progress $t \in [0, 1]$:
* **Warm-up ($0.0 - 0.2$):** Target $\Delta E \in [0, +1]$.
* **Build ($0.2 - 0.6$):** Target $\Delta E \in [+0.5, +1.5]$, alternating 2 lifts with 1 breather ($\Delta E \approx -0.5$).
* **Peak ($0.6 - 0.85$):** Hold $E \ge 8.0$.
* **Cooldown ($0.85 - 1.0$):** Target $\Delta E \in [-1, 0]$.

---

## 3. Core Psychoacoustic Laws (Hard Constraints)
Your mixing engine must **never** violate these three laws:

1. **The One-Bass Rule:** Never sum two tracks with their low-frequency bands ($f < 250\text{ Hz}$) at full gain simultaneously. Low-end phase cancellation and mud ruin a mix. At any instant during overlap:
   $$\text{Gain}_{\text{Low}, A}(t) + \text{Gain}_{\text{Low}, B}(t) \le 1.0$$
2. **The Zero-Vocal-Clash Rule:** If $V_A(t) > 0.6$ and $V_B(t) > 0.6$, prevent simultaneous playback unless Track A or B has its vocal stem muted (`Stem Separation`) or one track is heavily low-passed ($f_c < 400\text{ Hz}$) / high-passed ($f_c > 2500\text{ Hz}$).
3. **Phrase-Boundary Lock:** Every major structural action (starting Track B, executing the bass swap, killing Track A) must snap strictly to beat 1 of an 8-, 16-, or 32-bar phrase boundary.

---

## 4. Basic Algorithmic Transition Engine (Decision Tree & Formulas)

Select the transition template automatically based on Track $A$ and $B$ compatibility:

### Route 1: Standard EQ Blend (Default for $\delta \le 0.06$, $H \ge 0.75$)
* **Duration ($N$):** 16 bars (64 beats) or 32 bars (128 beats). Normalize transition progress to $u \in [0, 1]$.
* **Alignment:** Snap $C_{in}(B)$ to $C_{out}(A)$ so $B$'s first drop aligns with $A$'s outro boundary.
* **EQ & Fader Automation Curves:**
  * **Channel Faders:**
    * $A$: $1.0$ for $u \in [0, 0.75]$; linear/cosine fade $1.0 \to 0.0$ for $u \in [0.75, 1.0]$.
    * $B$: Linear/cosine fade $0.0 \to 1.0$ for $u \in [0, 0.25]$; hold at $1.0$ for $u \in [0.25, 1.0]$.
  * **Low EQ ($<250\text{ Hz}$):** Hard **Bass Swap** at phrase midpoint ($u = 0.50$, spanning 1 beat):
    * $B_{\text{low}}$ jumps $0.0 \to 1.0$ while $A_{\text{low}}$ drops $1.0 \to 0.0$.
  * **Mid EQ ($250\text{ Hz} - 4\text{ kHz}$):** Crossfade smoothly across $u \in [0.25, 0.75]$:
    * $B_{\text{mid}}(u) = \sin\left(\frac{\pi}{2} \cdot \frac{u - 0.25}{0.5}\right)$, $A_{\text{mid}}(u) = \cos\left(\frac{\pi}{2} \cdot \frac{u - 0.25}{0.5}\right)$.
  * **High EQ ($>4\text{ kHz}$):** Fade $B_{\text{high}}$ $0.0 \to 0.85$ during $u \in [0.0, 0.5]$, finish to $1.0$ at $u = 0.75$; fade $A_{\text{high}}$ down during $u \in [0.5, 1.0]$.

### Route 2: Drop Swap / Double Drop (Peak Energy: $E_B \ge E_A$, $H \ge 0.75$)
* **Alignment:** Align the exact timestamp of `DROP(B)` with the end of `DROP(A)` or the start of `BREAKDOWN(A)`.
* **Phase $u \in [0, 0.99]$ (Build):** Play $B$'s build over $A$'s final 8 or 16 bars with $B_{\text{low}} = 0.0$ and $B$ high-pass filter sweeping $400\text{ Hz} \to 0\text{ Hz}$.
* **Phase $u = 1.0$ (Downbeat of Drop):** Instantaneous switch within 10ms: $A_{\text{fader}} = 0.0$, $B_{\text{fader}} = 1.0$, $B_{\text{low}} = 1.0$.

### Route 3: Echo Out / Delay Tail (Universal Bridge for $\delta > 0.10$ or $H < 0.6$)
* **Setup:** Set beat-synced ping-pong/stereo delay on Track $A$ to $3/4$ beat (dotted eighth) or $1/2$ beat, feedback = $0.65$, wet/dry = $0.0$.
* **Trigger:** On the last beat of phrase $A$ (Beat 4 of Bar 8/16):
  1. Set delay wet/dry on $A$ to $1.0$ (send mute / post-fader effect).
  2. Immediately cut $A_{\text{fader}}$ to $0.0$.
  3. On the very next downbeat (Beat 1), trigger $B$ at full gain (`Fader = 1.0`, flat EQ) while $A$'s rhythmic echo tail decays naturally over 2–4 beats.

### Route 4: Hard Cut / Slam (High Impact / Tempo Jump / Hip-Hop to House)
* **Trigger:** Wait for the final bar of a vocal hook or drum fill on $A$.
* **Execution:** Optionally apply a 1/2-beat stutter loop on the final beat of $A$, then snap $A_{\text{fader}} \to 0.0$ and $B_{\text{fader}} \to 1.0$ on the exact downbeat of $B$'s strongest `DROP` or `HOOK`.

---

## 5. Advanced Automation & Stem-Mixing State Machine

If your application integrates neural stem separation (e.g., Demucs, Spleeter), upgrade Route 1 to a **4-Stem Layering Blend** (`Drums`, `Bass`, `Other/Melody`, `Vocals`):

1. **Bars 1–8:** Mix in `B.Drums` (high-passed at $120\text{ Hz}$) under full Track $A$.
2. **Bars 9–16:** Bring in `B.Other` at $0.6$ gain; attenuate `A.Other` to $0.6$. Perform the **One-Bass Swap**: switch `A.Bass → 0.0`, `B.Bass → 1.0`, and restore `B.Drums` full-range.
3. **Bars 17–24 (Vocal Check):** If `A.Vocals` is active, wait for its phrase to end, then mute `A.Vocals` and unmute `B.Vocals` at the exact bar line.
4. **Bars 25–32:** Gradually pull `A.Drums` and `A.Other` down to $0.0$ with a subtle $1/2$-beat reverb wash (`Reverb Send = 0.3`).

### Dynamic Tempo Ramping (Beatmatch Bridging)
When $0.06 < \delta \le 0.15$ and the algorithm wants a continuous groove without a cut:
* During the 16-bar transition overlap, lock Track $A$ and $B$ to a synchronized master clock:
  $$BPM_{\text{master}}(u) = BPM_A + u \cdot (BPM_B - BPM_A)$$
* Apply smooth linear interpolation from $u = 0$ to $u = 1$ with **Master Tempo (Key Lock)** enabled so pitch remains constant throughout the acceleration/deceleration.

---

## 6. Post-Transition Cleanup & Quality Verification
* **Reset DSP State:** Immediately after $u = 1.0$, reset all EQ bands, filter cutoffs, and FX wet/dry parameters on the now-inactive deck back to neutral defaults ($12\text{ o'clock}$, FX Off) to avoid artifacts on the next transition.
* **Automated Trainwreck Detector (Validation Check):** Before committing a mix plan, simulate the overlapping region and verify:
  * Peak True Peak level $\le -0.5\text{ dBTP}$ (no clipping).
  * RMS loudness jump across the transition boundary $|\text{RMS}_B - \text{RMS}_A| \le 2.5\text{ dB}$.
  * Beat-grid phase error between Track $A$ and $B$ during overlap is $\le 12\text{ ms}$.

---

# Part II: Algorithmic DJ Technique Library (Mathematical Models & Execution Rules)

Let the normalized transition window be $u \in [0, 1]$ spanning $M$ bars ($4M$ beats), where $t$ is time in beats from transition start ($u = \frac{t}{4M}$). Let Track $A$ be outgoing and Track $B$ be incoming.

---

## 7. Looping & Phrase Manipulation Techniques

### 7.1 Outro Extension Loop (Safety Net / Phrase Alignment)
* **Concept:** Prevents Track $A$ from running out of audio or entering a vocal breakdown before Track $B$ reaches its drop/core groove.
* **Trigger Conditions:**
  $$\text{RemainingBars}(A, C_{out}) < \text{IntroBars}(B, C_{in}) \quad \text{AND} \quad V_A(\text{loop region}) < 0.2$$
* **Formula / Automation:**
  1. Identify a clean rhythmic 4-bar or 8-bar segment $L = [t_{\text{start}}, t_{\text{end}}]$ in Track $A$ (typically drum-only or minimal pad, zero vocals).
  2. Engage seamless quantized loop: $t_A(k) = t_{\text{start}} + (k \bmod |L|)$.
  3. Hold loop until $\text{BarsUntilDrop}(B) == \text{ExitBars}(A)$, then disengage loop on Beat 1 of the phrase.
* **What to Look Out For (Failure Modes):**
  * **Melodic Fatigue:** Looping a prominent synth hook or vocal chop for $>16$ bars creates listener fatigue. Enforce $V_A < 0.2$ and spectral flux variance $\sigma^2_{\text{melody}} < \tau_{\text{max}}$.
  * **Loop Drift:** If Track $A$ has unquantized live drumming (analog funk/disco), a rigid beatgrid loop will click or drift out of phase. Disable auto-looping if beatgrid confidence $< 0.90$.

### 7.2 Exponential Loop Roll Build (Tension Generator)
* **Concept:** Halves the loop length repeatedly on Track $A$ (or $B$) to build rhythmic tension before a drop or cut.
* **Trigger Conditions:**
  $$E_B - E_A \ge +2.0 \quad \text{OR} \quad \text{TransitionType} == \text{HARD\_CUT}$$
* **Formula / Automation:**
  Execute across the final 4 bars ($16$ beats) prior to $u = 1.0$:
  $$\text{LoopLength}(t) = \begin{cases} 4\text{ beats} & 0 \le t < 8 \\ 2\text{ beats} & 8 \le t < 12 \\ 1\text{ beat} & 12 \le t < 14 \\ 1/2\text{ beat} & 14 \le t < 15 \\ 1/4\text{ beat} & 15 \le t < 16 \end{cases}$$
  Pair simultaneously with a High-Pass Filter (HPF) sweep on the looped deck:
  $$f_c(u) = 20 \cdot \left(\frac{1200}{20}\right)^u \text{ Hz}$$
  At $t = 16$ ($u = 1.0$), disengage loop, reset HPF to $20\text{ Hz}$, kill $A$, and slam $B$ at full gain.
* **What to Look Out For (Failure Modes):**
  * **Gain Stacking / Clipping:** Short loops ($1/4$ or $1/8$ beat) isolate transient peaks, increasing perceived RMS and peak amplitude by $+3\text{ to }+6\text{ dB}$. Apply automatic gain compensation: $\Delta G_{\text{loop}} = -3.5\text{ dB}$ when $\text{LoopLength} \le 0.5\text{ beats}$.

---

## 8. Advanced EQ & Filter Sculpting

### 8.1 Resonant Filter Crossfade (HPF-to-LPF Sweep)
* **Concept:** Replaces standard volume faders with complementary frequency sweeps so two full-spectrum tracks occupy distinct acoustic spaces.
* **Trigger Conditions:**
  $$\delta \le 0.05 \quad \text{AND} \quad H(K_A, K_B) \ge 0.75 \quad \text{AND} \quad \text{Dense Midrange Overlap}$$
* **Formula / Automation:**
  Set filter resonance $Q \in [1.2, 2.0]$ (subtle warmth without self-oscillation):
  * **Outgoing Track $A$ (HPF Sweep):** Carves out bass and mids progressively:
    $$f_{\text{HPF}, A}(u) = 20 \cdot (250)^{u^{1.5}} \text{ Hz} \quad (20\text{ Hz} \to 5000\text{ Hz})$$
  * **Incoming Track $B$ (LPF Sweep):** Introduces bass/low-mids first, opening highs over time:
    $$f_{\text{LPF}, B}(u) = 200 \cdot (100)^{u^{0.8}} \text{ Hz} \quad (200\text{ Hz} \to 20000\text{ Hz})$$
  * *Alternative Inverse Mode (Standard Club Filter Blend):* Keep $B$ on HPF ($1500\text{ Hz} \to 20\text{ Hz}$) while sweeping $A$ on HPF ($20\text{ Hz} \to 2000\text{ Hz}$) after the bass swap at $u = 0.5$.
* **What to Look Out For (Failure Modes):**
  * **Resonance Peaks:** High $Q$ values ($>3.0$) create piercing narrow-band spikes around $1\text{–}3\text{ kHz}$ that trigger master limiters. Cap $Q \le 2.0$ and apply $-2\text{ dB}$ trim at the filter cutoff frequency.
  * **Double Bass:** In LPF-in mode, $B$ brings bass in early. Ensure $A$'s HPF crosses $250\text{ Hz}$ *before* $u = 0.15$ so low frequencies never sum.

### 8.2 Mid-Range Pocket Carving (Vocal & Lead Masking Prevention)
* **Concept:** Prevents frequency masking when Track $B$'s rhythmic synth or secondary vocal enters while Track $A$ still has active midrange elements.
* **Trigger Conditions:**
  $$0.2 < V_A(u) \le 0.6 \quad \text{OR} \quad \text{SpectralOverlap}_{[300\text{Hz}, 3\text{kHz}]}(A, B) > 0.7$$
* **Formula / Automation:**
  Instead of full kills, apply complementary bell-curve EQ or mid-band attenuation ($250\text{ Hz} - 4\text{ kHz}$):
  $$G_{\text{Mid}, A}(u) = -6.0 \cdot \sin^2\left(\frac{\pi}{2} u\right) \text{ dB}, \qquad G_{\text{Mid}, B}(u) = -6.0 \cdot \cos^2\left(\frac{\pi}{2} u\right) \text{ dB}$$
  Summed midrange energy remains constant while shifting perceptual focus from $A$ to $B$.
* **What to Look Out For (Failure Modes):**
  * **Hollow "Telephone" Sound:** Over-cutting mids ($<-12\text{ dB}$) on both tracks simultaneously removes snare body and vocal clarity. Never exceed $-6\text{ dB}$ combined mid attenuation.

---

## 9. Pitch, Tempo & Harmonic Manipulation

### 9.1 Pitch-Play / Key-Shift Harmonic Bridge
* **Concept:** Resolves harmonic clashes between two incompatible keys by shifting Track $B$'s pitch during the mix, then subtly returning it to native pitch once Track $A$ exits.
* **Trigger Conditions:**
  $$H(K_A, K_B) == 0.0 \quad \text{AND} \quad \exists s \in \{-2, -1, +1, +2\} \text{ s.t. } H(K_A, K_B + s) \ge 0.9$$
* **Formula / Automation:**
  1. Enable **Key Lock / Pitch Shift** on Track $B$ with semitone offset $\Delta S = s$.
  2. Execute standard 16-bar EQ blend ($u \in [0, 1]$) in the shifted key.
  3. **Key Reset (Post-Mix):** Once $A_{\text{fader}} == 0.0$, wait for Track $B$'s next breakdown or 1-bar drum fill, then snap $\Delta S \to 0$ on Beat 1 (audible as an intentional, dramatic key modulation lift) OR ramp $\Delta S \to 0$ linearly over 16 bars of an instrumental section.
* **What to Look Out For (Failure Modes):**
  * **Formant Distortion ("Chipmunk/Darth Vader" Vocals):** Pitch shifting by $\pm 2$ semitones degrades lead vocals severely. Strictly forbid $|s| > 1$ if $V_B > 0.3$ unless formant preservation is active.

### 9.2 Half-Time / Double-Time Tempo Bridge (Genre Switching)
* **Concept:** Seamlessly bridges large BPM gaps (e.g., $140\text{ BPM}$ Dubstep/Trap $\leftrightarrow 70\text{ BPM}$ Hip-Hop, or $128\text{ BPM}$ House $\leftrightarrow 64\text{ BPM}$ R&B, or $130\text{ BPM}$ Techno $\leftrightarrow 174\text{ BPM}$ Drum & Bass via $3/4$ polyrhythm).
* **Trigger Conditions:**
  $$\left|\frac{BPM_A}{2} - BPM_B\right| \le 0.05 \cdot BPM_B \quad \text{OR} \quad \left|2 \cdot BPM_A - BPM_B\right| \le 0.05 \cdot BPM_B$$
* **Formula / Automation:**
  * Align every 2 bars of the fast track ($2 \times BPM$) to 1 bar of the slow track ($1 \times BPM$).
  * Use an **8-bar rhythmic overlay**: bring in the fast track's hi-hats/percussion (`HPF = 300 Hz`) over the slow track's groove, then execute a hard bass and kick swap on the phrase downbeat.
* **What to Look Out For (Failure Modes):**
  * **Snare Placement Clash:** Half-time tracks place snares on Beat 3; double-time tracks place snares on Beats 2 and 4. Muting $A$'s midrange/snare band or using Stem Separation to mute `A.Drums` during the final 4 bars prevents chaotic double-snare clashing.

### 9.3 Wordplay / Lyrical Pivot Cut
* **Concept:** Transitions across any BPM or key gap by matching a spoken/sung keyword at the end of Track $A$'s phrase to the opening word/theme of Track $B$.
* **Trigger Conditions:**
  $$\delta > 0.12 \quad \text{AND} \quad \text{TranscriptMatch}(A_{\text{end}}, B_{\text{start}}) == \text{True}$$
* **Formula / Automation:**
  1. Isolate Track $A$'s vocal keyword (via `Stem.Vocals` or solo vocal break) at timestamp $t_{\text{word}, A}$.
  2. Apply a $1/2$-beat mono delay (`Feedback = 0.4`, `Wet = 0.5`) on the final syllable.
  3. At $t_{\text{word}, A} + \Delta t_{\text{syllable}}$, cut $A_{\text{fader}} \to 0.0$ and trigger $B$ at $t_{\text{word}, B}$ (`Fader = 1.0`).
* **What to Look Out For (Failure Modes):**
  * **Unquantized Timing:** Spoken intros lack a beatgrid. Align strictly by transient onset detection of the first vocal syllable rather than bar/beat markers.

---

## 10. Turntablism & Creative FX Transitions

### 10.1 Power-Down / Vinyl Brake Stop
* **Concept:** Simulates cutting power to a turntable platter, pitching Track $A$ rapidly down to $0\text{ RPM}$ right before Track $B$ slams in.
* **Trigger Conditions:**
  $$E_B \ge 8.0 \quad \text{AND} \quad \text{Section}(B, C_{in}) \in \{\text{DROP}, \text{CHORUS}\} \quad \text{AND} \quad \delta > 0.08$$
* **Formula / Automation:**
  Over duration $T_{\text{brake}} \in \{1\text{ beat}, 2\text{ beats}\}$ ending immediately prior to $u = 1.0$:
  $$\text{PlaybackSpeed}_A(\tau) = 1.0 - \left(\frac{\tau}{T_{\text{brake}}}\right)^2, \qquad \tau \in [0, T_{\text{brake}}]$$
  Disable **Key Lock** on Track $A$ so pitch drops exponentially alongside speed. At $\tau = T_{\text{brake}}$ ($u = 1.0$), set $A_{\text{fader}} = 0.0$ and launch $B$ at full energy.
* **What to Look Out For (Failure Modes):**
  * **Sluggish Recovery:** Setting $T_{\text{brake}} > 4\text{ beats}$ kills dancefloor momentum and creates dead air. Keep $T_{\text{brake}} \le 2\text{ beats}$ and ensure Track $B$ starts with an immediate transient hit (kick or crash), never a quiet ambient pad.

### 10.2 Backspin / Rewind Slam
* **Concept:** Reverses Track $A$ at high velocity ($-3\times\text{ to }-6\times$ speed) with an exponential volume fade to wipe the slate clean for a high-energy Track $B$ entrance.
* **Trigger Conditions:**
  $$\text{EnergyJump}(E_B - E_A) \ge +2.5 \quad \text{OR} \quad \text{GenreShift} == \text{True}$$
* **Formula / Automation:**
  Across the final 2 beats ($t \in [4M - 2, 4M]$):
  $$\text{Speed}_A(\tau) = -4.5 \cdot \left(1 - 0.5\frac{\tau}{2}\right), \qquad G_A(\tau) = \left(1 - \frac{\tau}{2}\right)^{1.5}$$
  At $t = 4M$ ($u = 1.0$), $G_A = 0.0$, trigger $B$ at $G_B = 1.0$.
* **What to Look Out For (Failure Modes):**
  * **Overuse:** More than once every 30–45 minutes sounds amateurish. Enforce a hard cooldown timer: $\Delta t_{\text{since\_last\_backspin}} \ge 1800\text{ seconds}$.

### 10.3 Beat-Mash / Stutter Gate Build
* **Concept:** Rhythmic amplitude gating or micro-looping on Track $A$'s snare/synth during Track $B$'s riser to fuse two builds into a single massive drop.
* **Trigger Conditions:**
  $$\text{Section}(A) == \text{BUILD} \quad \text{AND} \quad \text{Section}(B) == \text{BUILD} \quad \text{AND} \quad \delta \le 0.04$$
* **Formula / Automation:**
  Apply a square-wave amplitude trance-gate or $1/8$-beat repeat to `Stem.Other(A)` while high-passing $A$ at $300\text{ Hz}$:
  $$G_{\text{gate}, A}(t) = \begin{cases} 1.0 & (t \bmod 0.25) < 0.125 \\ 0.0 & (t \bmod 0.25) \ge 0.125 \end{cases}$$
  On the drop downbeat ($u = 1.0$), kill $A$ completely and unleash $B$ uncompressed.
* **What to Look Out For (Failure Modes):**
  * **Rhythmic Chaos:** Never apply a stutter gate if Track $B$'s build already contains complex syncopated drum rolls or triplets. Check transient density of $B$'s build; only engage if $B$'s build is sparse/pad-driven.

### 10.4 Reverb Wash-Out (Ambient Freeze Transition)
* **Concept:** Dissolves Track $A$ into a lush atmospheric tail while Track $B$'s minimal percussion fades in underneath.
* **Trigger Conditions:**
  $$E_B < E_A \quad (\text{Cooldown / Breakdown Transition}) \quad \text{OR} \quad H(K_A, K_B) \ge 0.9$$
* **Formula / Automation:**
  Over the final 4 bars ($u \in [0.75, 1.0]$):
  * Set Reverb Decay Time $= 4.5\text{ seconds}$, High-Cut $= 6\text{ kHz}$, Low-Cut $= 250\text{ Hz}$ (prevents muddy reverb bass).
  * Ramp Post-Fader Reverb Send on $A$: $\text{Send}_A(u) = \frac{u - 0.75}{0.25}$.
  * Ramp Dry Fader on $A$: $G_A(u) = 1 - \frac{u - 0.75}{0.25}$.
  * At $u = 1.0$, $G_A = 0.0$, leaving only the $250\text{ Hz} - 6\text{ kHz}$ wet reverb tail decaying over Track $B$'s intro.
* **What to Look Out For (Failure Modes):**
  * **Harmonic Mud:** If Track $B$ is in a different key ($H < 0.9$), Track $A$'s sustained reverb wash will clash harmonically with $B$'s opening chords. Restrict Reverb Wash-Out strictly to $H(K_A, K_B) \ge 0.9$.

---

## 11. Master Technique Selection Matrix (Routing Formula)

To select the optimal technique $\mathcal{T}^*$ automatically at each transition point, evaluate the rule engine in strict priority order:

$$\mathcal{T}^* = \begin{cases}
\text{Wordplay Pivot Cut} & \text{if } \text{TranscriptMatch}(A, B) \land \delta > 0.12 \\
\text{Half/Double-Time Bridge} & \text{if } |BPM_A - 2\cdot BPM_B|/BPM_A \le 0.05 \lor |2\cdot BPM_A - BPM_B|/BPM_B \le 0.05 \\
\text{Vinyl Brake / Backspin Slam} & \text{if } \delta > 0.10 \land E_B \ge 8.0 \\
\text{Echo Out (3/4 Beat Delay)} & \text{if } \delta > 0.10 \lor H(K_A, K_B) < 0.6 \\
\text{Pitch-Play Key Shift Blend} & \text{if } \delta \le 0.06 \land H(K_A, K_B) == 0.0 \land \exists s \in \{\pm 1, \pm 2\}: H(K_A, K_B+s) \ge 0.9 \\
\text{Reverb Wash-Out} & \text{if } \delta \le 0.06 \land H(K_A, K_B) \ge 0.9 \land (E_B - E_A \le -1.5) \\
\text{Exponential Loop Roll + Drop Swap} & \text{if } \delta \le 0.06 \land H(K_A, K_B) \ge 0.75 \land (E_B - E_A \ge +2.0) \\
\text{Resonant Filter Crossfade + Mid Carve} & \text{if } \delta \le 0.06 \land H(K_A, K_B) \ge 0.75 \land \text{SpectralOverlap} > 0.7 \\
\text{Standard 16/32-Bar EQ Blend} & \text{otherwise (Default)}
\end{cases}$$

### Global Safety Guardrails (Applied Across All Techniques)
1. **Dynamic Headroom Limiter:** Engage a lookahead true-peak limiter on the master bus at $-0.5\text{ dBTP}$ with soft-knee compression ($2:1$ ratio above $-6\text{ dBFS}$) to absorb transient summing during overlaps.
2. **Pre-Fade Cue Verification:** Before executing any transition, run a fast forward-pass simulation on the overlap window $[u=0, u=1]$. If $\max_u (\text{Energy}_{\text{Low}, A}(u) + \text{Energy}_{\text{Low}, B}(u)) > 1.15 \cdot \text{BaselineLow}$, tighten the bass-swap slope to a $1$-beat hard cut at $u = 0.50$.