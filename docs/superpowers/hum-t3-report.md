# Hum — Task 3 report (transcribe after Stop, preview, Keep/Redo/Cancel)

Branch `hum`. Picked up the previous agent's uncommitted work, reviewed it, kept it, and finished it with checks.

## What is in
- **core/hum.js** (re-embedded as `<script id="khum">`): `downsample(pcm, sr, 16000)` (windowed-sinc), `frameCount` / `framesRange` (analyse a take in slices, frame-identical to one pass), `grid(segs, opts)` (quantise cached segments; returns `{mel, startBeat}`) exported.
- **komuzlab.html**
  - After Stop: phase `work` → skeleton strip + "Finding the notes…"; pitch detection runs once in a Worker built from the embedded `khum` script (Blob URL); fallback to 12 ms slices on the main thread (`window.__humNoWorker` forces it). Latency used = `latencyMs + tapBiasMs`.
  - Preview (phase `done`): note strip (Do Re Mi + octave, length in beats, bar lines on the metronome grid), found notes drawn under the pitch line on the canvas; ▶/■ (komuz sample via `pluck`, take's bpm, Transport owner `hum`, current note highlighted); Octave −/+ (default `KHum.chooseOctave` for the current tuning, label "as sung / +1 octave"); Simpler rhythm and Snap to key chips re-quantise from cached segs via `KHum.grid`; Keep / Redo / Cancel. No notes → calm message, Redo only.
  - Keep from Import: `humSong` → `KScore.fromMel` with ts, `guessKey`, tempo, pickup (from `startBeat`), last bar padded with rests; `setView('write')`, `wrLoad(..., {title:'Hummed melody', dirty:true})`, key hint; asks first if the sheet has unsaved changes.
  - Keep from Write: `humClip` (spelt in the key at the cursor) → `KScore.pasteAt` at the cursor (or range start) → one `wrPush`; sheet tempo/ts untouched; inserted range selected; status line "Added N hummed notes at the cursor. Undo takes them out."
  - Redo → idle/ready, take dropped; Cancel/close/hashchange cancel the job and stop the Worker.
  - This session: on phone the Keep button takes its own full-width row (its label wrapped to 3 lines before).
- Pure helpers in the `hum-pure` block (`humPickup`, `humShift`, `humLen`, `humOns`, `humSong`, `humClip`) with node tests in `core/test/hum-ui.test.js`; core helper tests in `core/test/hum.test.js`.
- Take 3 dropped: fixtures deleted, README and tests use take1/take2 only.

## Checks
- `node --test core/test/*.test.js`: 213 / 213 pass. `node --check` on all 6 extracted inline scripts: OK. `node core/tools-embed.js komuzlab.html`: embedded copy in sync.
- Browser (localhost:5173, take2.pcm16 fed as the mic through getUserMedia override → AudioBufferSourceNode → MediaStreamDestination at 48 kHz, tempo 84):
  - Import → Record → Stop: `work` then `done`, **23 notes** (Worker path); take sr 48000 downsampled. Strip shows 23 notes with bar lines.
  - ▶ plays (Transport `hum`, a note highlighted), ■ stops; Octave + → +12 "+1 octave", − back; Simpler rhythm → 17 notes all on eighths; Snap to key changes a few pitches; toggles back.
  - Keep (Import) → `#/write`, unsaved-changes ask shown (existing dirty draft) → "Open it": title "Hummed melody", tempo 84, 4/4, pickup 2, key guessed (3♭, hint shown), 4 bars all `ok`, 23 notes, undo history empty, dirty.
  - Write, cursor bar 1 ev 1 → Hum here (ts locked 4/4, bpm 84) → Record/Stop → 23 notes → Keep: one undo step, tempo/ts unchanged, all bars ok, notes before the cursor unchanged, range {1:1}–{3:8} selected; Undo restores the exact previous score, Redo reapplies.
  - Sliced (no Worker) path: 22 notes from the 16 kHz fixture, main-thread frame gap ≤ 5 ms.
  - Silent take → "No notes found" panel, Keep hidden, Redo shown; Redo → idle with Record visible; Cancel closes.
  - 375 px: no horizontal scroll; Keep full width, Redo/Cancel below. No console errors.

## Concerns / notes
- Two runs of the same fixture through the fake mic gave slightly different notes (23 vs 23 with a few onsets/pitches differing) because the fake source's start relative to beat 1 differs per run; expected, not a bug.
- `.click()` on Cancel works while the preview is hidden (only reachable from script); harmless.
- Plan header still mentions `take{1,2,3}` fixtures; left as written (historical).
- Not checked: real microphone, iOS Safari Worker/Blob behaviour (the sliced fallback covers a Worker failure).
