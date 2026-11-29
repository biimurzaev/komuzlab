# KomuzLab — Hum a melody — design

Date: 2026-11-14. Status: for the user's approval.

## Intent
The user wants to get a tune into KomuzLab by humming it: set a tempo (tap it or type it), hum along with a metronome they can hear or see, and get the melody as notes in the sheet editor (Write) to fix and save. It must also work in the middle of writing: hum a phrase straight into the sheet at the cursor. KomuzLab launches as its own website within about a week, where the microphone works; the claude.ai artifact copy cannot use the microphone.

## Goals
- A **Hum** window, opened from Import ("Hum a song" → new song) and from Write ("Hum here" → inserted at the cursor).
- Tempo: tap tempo (≥ 4 taps, average of the last 4–8, reset after 2 s idle) or typed BPM (30–240). From Write, the sheet's tempo and time signature at the cursor are used by default (still changeable).
- Metronome with a mode switch: **Sound / Blink / Both**, chosen at any time, remembered. Sound plays through whatever output is active (headphones, phone or laptop speakers). Blink is a large, calm visual pulse (beat 1 accented) that can be followed from the corner of the eye. Volume control; mute = Blink only.
- Count-in: one bar at the current time signature (4 beats in 4/4), counted visibly (4 · 3 · 2 · 1) and audibly if Sound is on.
- Record: live pitch line drawn over a beat grid while humming (feedback on pitch and timing), Stop ends it.
- After Stop: final notes computed from the whole take, snapped to the beat grid, shown as a short sheet preview with playback (komuz sample) — **Keep**, **Redo**, or **Cancel**.
- Keep → Import route: opens Write with a new song (title "Hummed melody", user's tuning); Write route: the notes go in at the cursor with paste semantics (overwrite forward, fixed bars untouched before/after, one undo step).
- Works on phone and laptop.

## Non-goals
- Lyrics/words, multiple voices, chords from humming.
- Live notes committed while humming (the live view is a pitch line, not notes) — chosen approach C.
- Microphone on the claude.ai artifact (impossible there); it shows "Open KomuzLab on its own site to use the microphone" with the existing "record with your phone and upload" path as the fallback.

## Anti-goals
- Metronome clicks turning into notes.
- Silence/breath noise turning into notes.
- A result that needs more fixing than typing it would have.

## Approaches (user picked C)
- A. Record, then transcribe the whole take: most accurate, no feedback while humming.
- B. Live notes while humming: feels instant but flickers/splits notes, needs cleanup anyway.
- **C. Live pitch line + transcription after Stop** (chosen by the user: "both"): A's accuracy with live feedback; reuses the tuner's YIN pitch detection for the line and the Import recording analysis for the final notes.

## How (designer's calls, user may override)
- Audio input: getUserMedia with echoCancellation ON (reduces the metronome bleeding from speakers into the mic), noiseSuppression OFF, autoGainControl OFF; mono.
- Metronome click: a short unpitched noise burst (band-limited, ~15 ms) so the pitch tracker ignores it; scheduled on the AudioContext clock (lookahead scheduler) so it stays steady.
- Clock alignment: record start time and every beat time on the same AudioContext clock; compensate input latency (`AudioContext.baseLatency/outputLatency` + a measured offset; a small "Calibrate" option: tap along to 8 clicks to learn the offset, stored per device).
- Pitch → notes: YIN frames (~10 ms hop) → voiced/unvoiced by clarity threshold + RMS gate → median smoothing → segment into notes on pitch jumps > 0.6 semitone held ≥ 80 ms or on silence → note pitch = median of the segment rounded to the nearest semitone (optionally to the song's key) → onsets/durations quantised to the grid (default sixteenth; "Simpler rhythm" toggle snaps to eighths) → rests from silences → `KScore.fromMel`-compatible mel → KScore events.
- Octave: humming register varies; offer "Octave ▲ ▼" on the preview (whole take), default chooses the octave that fits the komuz range of the current tuning.
- The live view: canvas with the beat grid (bars/beats from tempo + ts), a moving playhead, the pitch line (semitone lanes labelled Do Re Mi), the count-in, and the blink.
- Hum is its own overlay window (full screen on phone, a large dialog on laptop), reachable from Import and Write; leaving stops the mic and audio (Transport).

## Constraints
- Single-file app `komuzlab.html` (and its standalone hosting soon); DOM-free logic in `core/` with node tests (`node --test core/test/*.test.js`), e.g. `core/hum.js`: tap-tempo averaging, segmentation, quantisation, to-mel conversion — tested with synthetic pitch tracks (and a recorded WAV fixture if available).
- Mic only after a user gesture; clear permission/blocked messages per the skill's state rules; on claude.ai show the fallback.
- Visual system per the landing-page-design skill (Geist, scale, spacing, states, motion, reduced motion: Blink becomes a gentle opacity change).

## Decisions from the builder check (designer's calls)
- **Tempo from Write:** notes are quantised in beats, so the sheet keeps its tempo; the Hum tempo only sets how fast you hum. The time signature is locked to the sheet's when opened from Write (changeable from Import).
- **Where the take starts:** beat 1 after the count-in is the grid's zero. A note starting up to half a beat early snaps onto beat 1; from Import, a phrase clearly sung during the last count-in beat becomes a pickup (score.pickup). Leading/trailing silence is trimmed; a new song's last bar is padded with rests; in Write the pasted span ends where the last note ends.
- **Accuracy bar for "done":** on test takes (synthetic pitch tracks with vibrato, scoops, breaths and click bleed, plus any real recordings), ≥ 90 % of notes get the right pitch and an onset within a sixteenth; otherwise keep tuning thresholds.
- **Latency calibration:** in v1 as an optional "Calibrate" (tap along to 8 clicks), stored per device; default uses baseLatency + outputLatency.
- **Tuning and key for a new song:** the app's current tuning; pitches snap to the nearest semitone (chromatic); the key is guessed afterwards with KScore.guessKey for spelling only.
- **Microphone availability:** decided by trying getUserMedia when Record is pressed; on failure (blocked, no device, claude.ai) show the inline message with the reason and the upload fallback. States follow the landing-page-design skill B9 (loading, error inline, no alert).
- **Pitch detector:** Hum gets its own voice-tuned detector in `core/hum.js` (YIN, 70–1000 Hz, ~10 ms hop), sharing nothing risky with the tuner.

## Left to the builder
Exact thresholds (tuned with tests), canvas drawing details, how the preview reuses the Write renderer.
