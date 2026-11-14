# Hum — Task 1 report (core/hum.js analysis)

## What
- `core/hum.js` (`KHum`, UMD like the other cores, no DOM):
  - `tapTempo`: needs at least 4 taps. A gap over 2000 ms starts a new run. Uses the mean interval of the last ≤ 8 taps, clamped to 30–240 and rounded.
  - `pitchFrames`: YIN (CMND, threshold 0.15, parabolic interpolation). Defaults: hop 10 ms, window 40 ms, 70–1000 Hz. Each frame gives `t` (window centre), `f` (null when silent or when clarity ≥ 0.6), `clarity` (YIN aperiodicity, 0 = periodic) and `rms` over the central 20 ms.
  - `segment` turns frames into notes:
    - **Voicing:** a frame counts as voiced when clarity ≤ 0.2 and rms ≥ the gate. The default gate is 10 % of the 95th-percentile rms, with a floor of 0.002.
    - **Cleanup:** octave-error frames are folded back, then a 5-frame median smooths the pitch.
    - **Runs:** a run ends after ≥ `gap` of unvoiced frames.
    - **Splits:** a note splits on a jump > 0.6 semitone held ≥ 80 ms, measured against the median of the last 200 ms. It also splits on a deep level dip (< 35 % of the peaks on both sides within 150 ms), so a repeated note sung without a full gap still splits.
    - **Merges:** a gliding piece ≤ 160 ms (range > 0.5 st) joins the note it leads into (scoop) or out of (fall-off). Any other piece < 80 ms joins its nearer-pitched legato neighbour. Isolated pieces < 80 ms are dropped.
    - **Pitch:** the median of the note's own frames, so scoop frames are excluded.
  - `quantize`: produces the mel `[[midi], beats, null, false]`.
    - Beat 0 = `startT + latencyMs`. Onsets and ends are rounded to `unit` (0.25 or 0.5).
    - A note up to 0.5 beat early snaps to 0. Notes before beat −1 are dropped (count-in).
    - Rests fold into the previous note and leading rests are dropped.
    - If two notes land on one grid point, the longer one is kept.
  - `chooseOctave`: tries shifts of ±48 in 12s. It picks the shift with the fewest beat·semitones outside lowest-open … string2+12. Ties go to the mean pitch nearest a point 40 % up the range, then to the smallest shift.
  - `analyze`: returns `{mel, bpm, startBeat, octave, segs}`. `startBeat` is negative for a pickup. The octave shift is applied only when `opts.tuning` is given.
- `core/tools-embed.js`: now also embeds `core/hum.js` as `<script id="khum">` after `ktablayout`. Two runs give an identical file (md5 checked). `komuzlab.html` has the block embedded, and all 6 inline scripts pass `node --check`. Run in a `self` context, the block exposes `self.KHum`.
- `core/test/hum.test.js` (21 tests) and `core/test/fixtures/hum/README.md` (ground truth unknown, 84.5 bpm per the user).

## Tests
- **RED:** `node --test core/test/hum.test.js` failed with the module missing.
- **First GREEN run:** 3 failures came from my synthetic tests, not the code.
  - Two synthesized notes were 75–90 ms long, below the 80 ms minNote, so I fixed the test gaps and jitter.
  - One test had wrong arithmetic for an end time, so I fixed the end time.
  - The take1 pitch bound failed on real data (see Concerns).
- **GREEN:** 21/21 in hum.test.js; the full suite `node --test core/test/*.test.js` passes 191/191.
- **What the tests cover:**
  - tapTempo: 120, fewer than 4 taps, gap reset, last 8, clamp and rounding.
  - The YIN pitch is accurate within 10 cents.
  - An exact synthetic mel at 120 bpm on sixteenths, with legato steps and repeated notes.
  - Rest folding and leading-silence removal.
  - The early-snap rule and latency.
  - Vibrato ±40 c / 5 Hz plus scoops each give one note.
  - Click bursts on every beat add no notes, and clicks alone give an empty mel.
  - Low noise and loud breath noise become rests.
  - Sixteenths at 120 bpm stay sixteenths.
  - With Simpler rhythm on, sloppy eighths come out clean, and sixteenth runs keep their total length.
  - `quantize` called directly.
  - chooseOctave: 0, +12, +24, −24, −12, and a high tuning.
  - `analyze` applies the octave choice.
  - The real takes (below).

## Real takes (16 kHz; notes = `segment` output, times in s, midi median → rounded name)
**take1** (12.9 s): 15 notes, all ≥ 0.08 s.
1.34–1.73 Eb3 (51.24), 1.74–2.15 F3 (53.29), 2.16–2.87 G3 (55.01), 2.97–3.67 Bb3 (57.55), 3.68–4.12 Ab3 (56.13), 4.13–4.52 G3 (54.55), 4.53–5.21 F3 (52.62), 5.22–5.97 Eb3 (51.32), 6.07–7.89 F3 (53.03), 8.64–8.98 G3 (54.64), 8.99–9.32 F3 (52.70), 9.41–9.68 B2 (47.10), 9.69–10.11 C3 (47.90), 10.12–10.81 D3 (49.53), 10.82–12.88 C3 (47.75)

**take2** (10.0 s): 24 notes.
1.61–1.85 G3 (54.54), 2.10–2.24 A3 (57.44), 2.28–2.59 F#3 (54.50), 2.79–2.92 G3 (55.08), 3.13–3.43 A3 (57.12), 3.44–3.60 G3 (54.62), 3.85–3.98 Ab3 (55.63), 4.19–4.43 Bb3 (58.02), 4.44–4.72 G3 (55.08), 4.90–5.39 D3 (50.48), 5.40–5.60 D3 (49.90), 5.99–6.22 G3 (54.73), 6.36–6.63 Bb3 (57.73), 6.64–6.80 Ab3 (55.65), 6.81–6.98 F3 (53.41), 7.13–7.35 Ab3 (55.55), 7.48–7.77 Bb3 (57.73), 7.78–7.95 G3 (55.13), 8.19–8.36 Ab3 (55.68), 8.53–8.66 B3 (58.86), 8.73–8.83 A3 (57.05), 8.84–9.01 G3 (55.27), 9.26–9.54 Eb3 (51.11), 9.80–9.93 Eb3 (51.26)

**take3** (13.6 s): 26 notes. The first one is a single held G3 that rises slowly from 53.6 over about 0.5 s; I checked the frames and there is no re-articulation.
0.96–4.32 G3 (55.23), 4.33–4.68 Bb3 (58.25), 4.69–4.88 A3 (57.05), 4.89–5.17 G3 (54.97), 5.29–5.55 Ab3 (55.54), 5.72–5.88 B3 (59.12), 5.89–6.10 A3 (57.44), 6.11–6.35 G3 (55.33), 6.53–6.77 Ab3 (55.54), 6.95–7.23 Bb3 (58.45), 7.24–7.59 Ab3 (55.65), 7.84–8.19 Eb3 (50.56), 8.32–8.51 D3 (50.49), 9.40–9.68 Ab3 (55.89), 9.80–10.03 B3 (58.75), 10.04–10.31 G3 (55.19), 10.54–10.67 Ab3 (55.53), 10.88–11.07 B3 (59.11), 11.08–11.31 Bb3 (57.89), 11.32–11.49 G3 (55.17), 11.72–11.88 Ab3 (55.77), 12.10–12.28 B3 (59.35), 12.29–12.39 B3 (58.67), 12.40–12.68 A3 (57.11), 12.92–13.11 D3 (50.01), 13.12–13.59 Eb3 (50.96)

### Onsets against an 84.5 bpm grid
The beat-1 time is unknown, so for each take I used the grid phase that fits the onsets best. A random onset would have a median deviation of 44 ms on the sixteenth grid (period 177.5 ms) and 89 ms on the eighth grid (period 355 ms).

| take | 16th: median / max | 8th: median / max | 8th-grid bpm that fits best (for comparison) |
|---|---|---|---|
| take1 | 35 / 81 ms | 57 / 152 ms | 79–79.5 (rms 0.144 of a grid step; 84.5: 0.235) |
| take2 | 34 / 76 ms | 62 / 152 ms | 83.5 (0.195; 84.5: 0.211) |
| take3 | 46 / 73 ms | 90 / 161 ms | 81 (0.218; 84.5: 0.271) |

- **take2** is consistent with about 84 bpm.
- **take1 and take3** line up only weakly with 84.5 bpm. take3's eighth-grid fit is no better than chance, and both takes fit about 79–81 bpm better.
- Tempo drift in a free hum (no metronome) would explain this. The real feature records against a metronome, so this matters less there.

At 84.5 bpm with the best eighth phase, the quantized mel is:
- **take1:** unit 0.25 gives Eb3:0.5 F3:0.5 G3:1.25 Bb3:1 Ab3:0.5 G3:0.75 F3:0.75 Eb3:1.25 F3:3.75 G3:0.5 F3:0.5 B2:0.5 C3:0.5 D3:1 C3:3. With unit 0.5 (Simpler rhythm) the lengths become cleaner: 0.5 1 1 1 0.5 0.5 1 1.5 3.5 …
- **take2:** mostly eighths at unit 0.5.
- **take3:** mostly eighths after the opening G3 (5 beats).

Speed: `pitchFrames` takes about 220–320 ms per take in node and segment/quantize take a few ms, so `analyze` runs in about 0.3 s for a 13 s take.

## Concerns
1. **Pitch bound changed.** The plan's take1 bound (Eb3…Bb3 ±2, i.e. 49–60) fails because take1 really goes down to B2/C3 (46.9–48.0) after 9.4 s, with clean frames (clarity ≈ 0.00). I widened the bound to Bb2–C4 (46–60) and documented it in the test.
2. **Intonation is ±0.5 st.** The sung pitch wanders, e.g. 54.55 and 52.62 in take1. Plain chromatic rounding therefore gives some arguable notes: F#3 vs G3 in take2, the 47.10 "B2" in take1 which is probably a scooped C3, and Ab/A/B flickers in takes 2–3. Snapping to KScore.guessKey's scale before rounding would likely help. That is not done; the spec lists it as optional.
3. **Default `gap` is 0.03 s, not the plan's 0.06 s.** The level gate measures rms over 20 ms, so a 50 ms silence between repeated notes shows up as only about 30–40 ms unvoiced. A level-dip split was added as well, so repeated notes sung without a full gap still split.
4. **Analysis speed.** `pitchFrames` is about 0.3 s per 13 s take in node. That is under 1 s but not by much on a slow phone. Task 2 only uses 40 ms windows live, so this matters only for the post-Stop analysis. Downsampling, or an FFT difference function, would cut it if needed.
5. **Tempo.** As the table shows, takes 1 and 3 fit 79–81 bpm better than 84.5. Exact-note tests are still waiting on ground truth (the tunes and the beat-1 time).

## Fix round 1 (review)
**RED first:** I added the new tests below. Five failed as expected: the louder clicks at 3×, the clarity glitch, the ±70 c vibrato, snapKey, and chooseOctave(up 12) → 0. The −0 test and the take2/take3 bound tests passed straight away.

**New tests:**
- Click bleed at 2× and 3× the old click level, on held notes `[60 2][64 4][62 1][60 1]` and on the old short melody. Clicks alone still give nothing.
- A 30 ms burst of hum-level noise inside a held note, at three positions, still gives one note.
- ±70 c vibrato at 5, 5.5 and 4.5 Hz gives one note.
- snapKey on a C-major line and an Eb-major line, including the page context.
- startBeat and lengths are never −0.
- take2/take3 bounds: 10–40 notes, Bb2..D4, none < 0.08 s, on the sixteenth grid.

**Fixes in `core/hum.js`:**
1. **Glitch re-join.** Before short notes are dropped, neighbouring notes are joined when all of these hold: within ±0.5 st, less than `join` = 0.08 s apart, and no level dip between them (lowest rms in the gap ≥ 35 % of the nearby peaks on both sides).
   - A re-sung repeated note always dips (a silence or a re-attack), so it stays split. The main melody test still has 64-64 and 67-67 with 35 ms gaps.
   - Short fragments left between glitches are joined too, because the join runs before short notes are dropped.
2. **`jump` default is now 0.75 st**, and the running pitch reference is 0.3 s instead of 0.2 s.
   - That alone did not fix ±70 c at 4.5 Hz: after any split the reference restarts on a half-cycle and the note cascades into half-cycle pieces.
   - So a **vibrato merge** was added: a piece ≤ 0.16 s between two pieces of the same pitch (< 0.5 st apart), within 1.6 st of them, joins with both. An end piece ≤ 0.25 s next to such a note joins it too. Every frame counts toward the pitch.
   - A sweep over 3.5–7 Hz at ±40 and ±70 c always gives one note at 63.9–64.1.
   - Scoop merge is unchanged.
3. **`chooseOctave` returns 0 when the take already fits** the tuning's range. The test is updated: up(12) → 0.
4. **Onsets are `+ 0`**, so they are never −0.
5. **`snapKey` (default off)** is an option of `quantize` and `analyze`.
   - The key is KScore.guessKey on the rounded pitches. KScore comes from `self.KScore` in the page and `require('./score')` in node.
   - Interpretation (please confirm): a note whose rounded pitch is outside the key's scale is snapped only when it was sung ≥ 0.3 st away from that chromatic pitch, i.e. between two semitones. It goes to the nearest scale note by its float pitch. An out-of-key note sung cleanly (< 0.3 st off) is kept as a deliberate accidental.
   - Read literally, "≥ 0.3 st off a scale note" would snap every out-of-key note, since anything < 0.3 st from a scale note already rounds to it.

**GREEN:** hum.test.js passes 25/25 and the full suite passes 195/195.
- Re-embedded: identical md5 on a second run, a single khum block, all 6 inline scripts pass `node --check`.
- In the page context, snapKey works with `self.KScore`.

**Real takes after the fix (segments):**
- **take1:** still 15 notes, essentially the same.
- **take2:** 22 notes (was 24).
  - D3 50.48 + D3 49.90 is now one D3. They were split by pitch at 0.6 and are not at 0.75.
  - A3 8.73–8.83 now joins G3 as a scoop.
- **take3:** 27 notes (was 26).
  - 10.04–10.31 is now Ab3 (56.26) + G3.
  - A short D3 appears at 13.49–13.59.
  - 6.95–7.31 now reads B3 (59.23) where it was Bb3.

**snapKey on the takes** (key = 3 flats, Eb major / C minor):
- take1: no change.
- take2: A3 (57.44) → Bb3 and F#3 (54.48) → G3.
- take3: A3 (57.43) → Bb3 twice.

These look like the intended notes, but there's no ground truth yet.

**Onsets against 84.5 bpm after the fix** (median / max from the nearest grid line):

| take | 16th | 8th |
|---|---|---|
| take1 | 42 / 76 ms | 65 / 150 ms |
| take2 | 45 / 78 ms | 68 / 146 ms |
| take3 | 39 / 82 ms | 78 / 163 ms |

Takes 1 and 3 still fit 75–81 bpm better.

**analyze speed:** 220–330 ms per take in node.

**New concern:**
- A semitone neighbour turn of sixteenths (e.g. 64-65-64 at 125 ms each) would now be read as vibrato and merged. Whole-tone turns and eighth-length turns survive; the fast test has 65-67-65.
