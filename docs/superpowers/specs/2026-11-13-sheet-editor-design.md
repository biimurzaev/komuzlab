# KomuzLab sheet editor — design

Date: 2026-11-13. Status: draft for the user's approval.

## Intent

The user has piano/lead sheets — on paper or on their phone screen — and wants them as komuz tabs. The photo reader ("Add a song from sheet music") gets them partly wrong, and so far the fix has been someone hand-transcribing the notes. The editor lets the user copy a sheet themselves by tapping/clicking notes onto a staff, and fix songs that already exist. KomuzLab's existing engine then turns the notes into tabs, exactly as it does today.

Success: the user can copy a one-page melody like "Attack" (19 bars, a key change, ties, eighth-note syncopation) in a few minutes on a phone or laptop, open it in Tabs, and it is right. They can open a book song the photo reader misread, fix the wrong notes, and save.

## Goals

- A new **Write** view in KomuzLab (`komuzlab.html`, the claude.ai artifact https://claude.ai/artifact/Rw1pq8vgdBChBXt6peUKfg), next to Chords / Tabs / Analyze / Tuner / Songs.
- Write a new song from scratch; open any saved song or built-in melody and edit it.
- Works on a phone (touch) and a laptop (mouse + keyboard), equally well.
- Every symbol below is enterable, shown properly on the staff, and either feeds the tab or is kept for the look.
- Saving produces a normal KomuzLab song, so Tabs, Songs shelf, playback, octave and tuning tools keep working with no changes.

## Non-goals

- No bass staff / grand staff editing. One melody staff only (chords allowed on it). The user said the bass part is not important.
- No freehand drawing / handwriting recognition.
- No printing / PDF / MusicXML export. (ABC paste-import is a possible later addition, not in this build.)
- No lyrics.
- The photo reader is not changed; it just gains "fix it in Write" as a way to correct its output.

## Anti-goals (would make it a failure even if it works)

- Placing a note on a phone needing several tries because the thumb hides the lines.
- Opening an existing song in Write and saving it silently changing the melody (pitches or lengths) the user didn't touch.
- Silently throwing away a tab the user hand-fingered.
- The rest of the app getting slower to open because of the editor.

## How it works for the user

### Screen

```
 4/4 · 1♭            bar 3              [−] zoom [+]   [▶ play]
 ┌───────────────────────────────────────────────────────┐
 │ 𝄞  ♩  ♪ ♪ │ ♩   ┊ ← cursor                              │
 └───────────────────────────────────────────────────────┘
 [𝅝][𝅗𝅥][♩][♪][𝅘𝅥𝅯][•][3][𝄽]   [♯][♭][♮]   [tie][+chord]   [⌫]
 [Do][Re][Mi][Fa][Sol][La][Si]   [▲][▼]          [more symbols ▾]
```

- Top: time signature and key signature of the bar under the cursor (tap to change, applies from that bar on), bar number, zoom, play.
- Staff: wraps into lines like a printed sheet; scrolls vertically.
- Palette: note lengths (whole, half, quarter, eighth, 16th), dot, triplet, rest; accidentals; tie; add-to-chord; delete. A second row has Do-Re-Mi buttons with octave ▲▼. "More symbols" opens the rest (repeats, endings, sections, tempo, clef, slurs, dynamics, fermata, staccato, accent).

### Entering a note (decided)

- **Primary: tap/click on the staff (option A).** Pick a length, tap where the note head sits. Zoom (+/−, and pinch on touch) makes the staff large enough for a thumb.
  - Touch: while the finger is down, a bubble above the finger shows the note name (e.g. "E5"); sliding up/down changes it line by line; lifting places it.
  - Mouse: a ghost note follows the pointer and snaps to lines/spaces; click places it.
- **Secondary, always visible: Do Re Mi buttons (option C).** Tapping a name places that note at the cursor, in the octave nearest the previous note; ▲▼ move it an octave.
- **Laptop, combined with the mouse (decided: "mouse also, but combined"):** keys and mouse work together, not as modes. E.g. hold/press a length key then click on the staff; or click to put the cursor, then type note letters. Proposed keys (builder may adjust): 1–6 lengths (whole…16th, 6 = 32nd not needed → use for triplet), `.` dot, `r` rest, `c d e f g a b` note names, `↑ ↓` octave of the selected note / `shift+↑↓` semitone, `+` add to chord, `t` tie, `← →` move cursor, `Backspace` delete, `ctrl+z` / `ctrl+shift+z` undo/redo.
- Key signature is applied automatically (in 1♭, tapping the B line gives B♭). Accidental buttons override for that note; the override lasts to the end of the bar, as in printed music.
- Selecting an existing note (tap it) lets you change its length, accidental, octave, or delete it.
- Undo/redo for everything.

### Bars

- The user sets time signature and key at the start (defaults 4/4, no sharps/flats) and can change either at any bar.
- Bars fill automatically; when a bar is full the cursor moves to the next.
- A bar whose notes don't add up to its time signature is marked red — copying mistakes show immediately. (Final bar and an optional pickup bar at the start may be short without being red.)
- **Fixed bars (decided by the user).** Each bar owns its notes. Inserting or lengthening a note in a full bar makes that bar overfull (red); nothing moves into later bars. Bar N in the editor stays bar N of the paper.
- When *entering* at the end of a bar (cursor at the bar's end, not inserting in the middle), a note longer than what's left is split and tied into the next bar, and the cursor moves on. Mid-bar edits never split.

### Symbols (agreed)

Change the tab (they feed the note list):
- Notes whole → 16th, dotted; rests; triplets.
- ♯ ♭ ♮; key signatures; time signatures; treble and bass clef.
- Ties (tied notes become one longer note).
- Chords (stacked notes at one time) — become chord notes, as in the Dracula songs.
- Repeats and 1st/2nd endings — the tab is **played out in full** (repeated bars are written out).
- Section names — become the tab's `{Intro}`-style markers.
- Tempo.

Look only (saved and drawn, ignored by the tab):
- Slurs, dynamics (p, f, crescendo/diminuendo), fermata, staccato, accent.

### Saving and opening

- Save as a song in the user's saved songs (same list, same Songs shelf), with title.
- Opening a saved song in Write:
  - If it was made in Write, it opens exactly as saved.
  - If it's an older song (note list only, or tab only), the editor rebuilds a sheet: user's time signature (asked once, default 4/4), key guessed from the notes (user can correct), notes laid into bars; notes crossing bar lines drawn as ties. Rests that were folded into the previous note in old songs can't be recovered — they show as longer notes, which the user can fix.
- **Rebuilding must not change the melody**: open + save without edits gives the same pitches and lengths.
- Built-in melodies and photo-read songs can be opened in Write too; saving creates/updates a saved song.
- Leaving Write with unsaved changes keeps a draft (like the existing tab draft).

### Hand-fingered tabs (agreed)

If a song's saved tab is different from what the engine would produce from its notes (i.e. the user fingered it by hand), changing notes in Write and saving warns: "Your own fingering in Tabs will be replaced." The user can cancel.

### Playback

▶ plays from the cursor (or the whole sheet) with the existing komuz pluck sound, the note being played highlighted.

## Approaches considered

1. **Own score model + VexFlow for drawing (chosen).** The editor keeps its own data model and does all input (taps, zoom, keyboard); VexFlow (open-source notation renderer, loaded from cdnjs/jsdelivr at an exact version) draws the staff, beams, ties, accidentals, chords, repeats. Cost: a ~1 MB script, and the tap layer must map screen positions to VexFlow's staff lines. Chosen because it gives a properly engraved sheet quickly while input and data stay fully ours.
2. Hand-drawn SVG, extending the Tabs view's simple staff. No dependency, but beams/chords/accidentals/endings are a lot of work and would look homemade for a long time.
3. ABC text format + abcjs. Gets typing/pasting of whole lines and ABC import, but touch editing of one note means editing text positions; awkward. Its ABC import may be added later on top of 1.

The user picked 1.

## Constraints

- KomuzLab is a single HTML file published as a claude.ai artifact. External scripts only from cdnjs.cloudflare.com, cdn.jsdelivr.net/npm, unpkg.com, at an exact version at least two weeks old. Everything else inline.
- **VexFlow must load only when the Write view is first opened** (lazy), so the rest of the app opens as fast as today.
- Saved songs live in the artifact database, collection `data/users/me`, one document per song (`id` starting with `s`), fields today: `title, tuning, tabTuning, tab, chords, chordPins, mel, oct, chordMode, tempo, by, desc, updated` (plus `swing`). `mel` is `[{p:[pitches high→low], b:beats, sec:section|null, sl:slide}]`. The editor adds a new field (e.g. `score`) holding the full sheet; **`mel` is always regenerated from `score` on save** so every other part of the app is untouched. Keep a document comfortably small (a 19-bar song's `mel` is ~8 KB; `score` should be in that range, not 10×).
- Tabs are made by the existing core (`KCore.fitMelody` in the embedded `<script id="kcore">`, mirrored in `core/melody.js`): whole-song octave moves only, no folding single notes, positions up to 5, string 3 avoided. The editor does not change the core.
- Pitch as MIDI numbers; the app's note names are Do Re Mi (Sol♭ style flats).
- Must work at phone width (≥ 360 px) without horizontal page scrolling — the staff wraps instead.
- Light and dark themes, like the rest of the app.

## Decisions from the builder check (designer's calls, user may override)

- **Triplets reach the tab via a small core extension.** Tab text today only stores quarter-beat steps (`durSuf`/`sufDur`), so a triplet eighth (1/3 beat) can't survive a tab round trip. The core gets a triplet duration suffix in the tab notation (parse + write + tests for Tabs, playback and export). This is the one allowed core change; fingering logic stays untouched.
- **Slides are kept and editable.** Old songs carry slide flags (`sl`) in `mel` and the tab. Write shows a slide as a short line between the two notes and has a "slide" button in More symbols. "Must not change the melody" covers pitches, lengths, slides, section markers and chord tones.
- **Beats are always quarter notes.** `mel.b` and tempo stay in quarter notes in every time signature (6/8 bar = 3 quarter beats). The tempo box shows quarter = N. Old songs rebuilt in Write default to 4/4 unless the user picks another.
- **Rests in `mel`:** as today, a rest lengthens the note before it; a rest before the first note is dropped from `mel` (kept in `score`). Playback of a Write song plays rests as silence (from `score`); Tabs playback is unchanged.
- **If the song was changed in Tabs after it was saved from Write:** Write stores a fingerprint of the `mel` it produced. On open, if the current `mel` differs, Write says "This song was changed in Tabs since you last saved the sheet" and offers: open the Tabs version (rebuilt sheet; repeats come out written in full, look-only symbols kept where the notes still match) or open the sheet as last saved (Tabs changes discarded on save, after the hand-fingering warning).

## Left to the builder

- Exact shape of the `score` data model and the `score → mel` conversion (must handle ties, rests, triplets, repeats/endings expansion, chords, sections, key/time changes, clefs).
- How to map taps to staff positions with VexFlow (hit-testing), zoom implementation, line wrapping, bubble placement.
- Key guessing for old songs.
- Final keyboard shortcut set (the list above is a proposal).
- Tests: at minimum, `score → mel` against Attack (Si·Do·Mi doc `s1794560000000`) and the Dracula sections, and the "open old song + save unchanged = same melody" round trip for every saved song.
