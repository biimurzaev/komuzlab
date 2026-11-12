# Melody Core, Octave Control and Chords — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Saved songs keep their original notes; the tab is regenerated from them, moving only the whole song by octaves, within positions 0.5–5, with optional chords played together. The combined "Dracula" song is the first song built this way.

**Architecture:** A new pure module, `core/melody.js`, holds the fitting logic: positions, the fingering DP with chords, whole-song octave choice, and chord-aware tab parsing and formatting. It has no DOM, so Node tests it directly, and it is embedded in `komuzlab.html` the same way `omr.js` is (`<script id="core-src">` evaluated before the main script, exposing `self.KCore`). The page replaces its own `fingerMelody`, `fitSong` fallbacks and `parseTab`/`tokText` with the module, and adds the song fields and controls.

**Tech Stack:** Vanilla JS, Node 24 `node:test`.

**Spec:** `docs/2026-11-12-melody-core-design.md`

## Global Constraints
- No single-note octave folding anywhere, at import or on re-tuning. Only the whole song shifts, and only by multiples of 12.
- Hand windows 1..9 only (position 5 = window 9). Position names: 1→'0.5', 2→'1', 3→'1.5', 4→'2', 5→'3', 7→'4', 9→'5'.
- The middle string is always the highest (`t[2] >= t[1] && t[2] >= t[3]`). String 3 costs `S3_COST = 1.2` per note.
- Chords: at most 3 notes, one per string; the melody note is the highest pitch of the event and always kept.
- Tab chord syntax: notes joined by `+`, then the duration suffix once: `1¹+0²,`.
- Song fields: `mel: [[pitches[], beats, sec|null, slide:boolean]]`, `oct: integer|null`, `chordMode: 'melody'|'together'`.

## Review Focus
1. Older saved songs (no `mel`) open without errors and keep sounding the same. Test in Task 3: `melFromTab` round-trips a single-note tab.
2. A tune that fits nowhere within 0.5–5: no tab, a message, no folding. Test in Task 2: `fitMelody` returns `{toks:null}` for a 2.5-octave melody.
3. The user's Octave set to a value that doesn't fit: the previous tab stays visible, with the message. Checked in the browser in Task 4.
4. Chords whose extra tones are out of the window: they're dropped and the melody note is still played. Test in Task 2.
5. A tab typed by hand with `+` chords: parses and plays. Test in Task 1.

---

### Task 1: Core module: positions, chord tab syntax
**Files:** Create `core/melody.js`, `core/test/tab.test.js`
**Interfaces — Produces:** `KCore.POSNAME`, `KCore.NAMEPOS`, `KCore.parseTab(txt) -> {toks, errs}`, `KCore.tokText(tok) -> string`. Note tokens are `{f,s,w,d,sl}` for a single note, or `{chord:[{f,s},...], w, d, sl}` for a chord. Other tokens: `{pos:w}` and `{sec:name}`.
- [ ] Tests: `parseTab('[2] 1¹+0², 3²')` gives one chord token (2 notes, d=0.5) and one note. `tokText` round-trips it to `1¹+0²,`. `parseTab('[4] 1¹')` gives w=7, and `[5]` gives w=9.
- [ ] Run, expect FAIL. Implement by moving the page's `parseTab`, `tokText`, `durSuf`, `sufDur` and the position tables into the module, and extending the regex with `+` groups. Run, expect PASS.

### Task 2: Core module: fingering with chords, whole-song fitting
**Files:** Modify `core/melody.js`; Create `core/test/fit.test.js`
**Interfaces — Produces:** `KCore.finger(events, t, {maxW=9, chords:boolean}) -> {cost, toks|null}`, where `events = [{ps:number[], d, sl}]`. Also `KCore.fitMelody(mel, t, {oct:null|int, chordMode}) -> {toks|null, oct, cost, reason?}`.
- [ ] Tests:
  - `fitMelody` on a melody only reachable an octave down returns `oct:-1` and the same intervals between notes.
  - With the user's `oct:0` that doesn't fit, it returns `toks:null, reason:'octave'`.
  - A 30-half-step melody returns `toks:null, reason:'range'` for every octave.
  - A melody that fits windows 1–4 never uses a window above 5.
  - With chordMode 'together', `[[62,66,69],1]` in D·A·D tuning ({1:50,2:57,3:50}) yields a chord token whose highest note is 69, with no string used twice.
  - An extra tone that would force a different window is dropped.
  - No string-3 note when strings 1 and 2 can play it.
- [ ] Run, expect FAIL. Implement: a DP over windows 1..9, extending the page's `fingerMelody` costs (window>5 +0.8 per note, window>7 +1.5). Each event's placement is its melody note. In 'together' mode, after the path is chosen, add chord tones greedily (highest first) that fit the chosen window on unused strings with unused fingers, or as open strings. String 3 only if no string-1/2 option remains, and at most 3 notes. `fitMelody` tries `oct` ∈ [−3..3] (or only the given one), picks the lowest cost, and never folds. Run, expect PASS.

### Task 3: Page uses the core; songs keep `mel`
**Files:** Modify `komuzlab.html`: embed `core/melody.js` via a `tools/embed-core.js` step (like `omr/tools/embed.js`); replace `fingerMelody`, `parseTab`, `tokText`, `tokHTML`, `tabPitches`, `buildStaffNotes`, the player and `showOnNeck` for chord tokens; `currentSong`, `openSaved`, `songTextFor`, `addSheetAsSong`, `renderTabs`.
**Interfaces — Consumes:** Tasks 1–2. **Produces:** `melFromTab(tab, tabTuning) -> mel`, and the song fields `mel`, `oct`, `chordMode` saved by `currentSong`.
- [ ] Test (Node, in `core/test/fit.test.js`): `KCore.melFromTab('[0.5] 1¹ 0²', {1:50,2:57,3:50})` gives `[[[51],1,null,false],[[57],1,null,false]]`.
- [ ] Implement: `renderTabs` builds the tab from `mel` through `KCore.fitMelody` (with the current tuning, `oct`, `chordMode`), removing the `adj` fold path. Messages: "Doesn't fit in positions 0.5–5 at any octave. Try one of these tunings:" (then the suggestions), and "Doesn't fit at this octave."
- [ ] The staff draws chord tokens as stacked dots, one per string, at one x. The player plucks all notes of a chord together. The neck shows all of them.
- [ ] Import: remove the "Fold into range" radio and the scan fold. `parseMusicXML` keeps chord tones (`isChord` notes go into the previous event's pitches). The scan reader's `interpret` gains `ps` (all heads on the melody stem) next to `m`. `finishNotes` passes them on as the row's chord tones.

### Task 4: Controls
**Files:** Modify `komuzlab.html` (Tabs view, next to the Practice row)
- [ ] Add a row "Octave [−] 0 [+] · Auto" and, only when the song has chords, "Chords [Melody only] [Play together]". Changes re-render and are saved with the song.
- [ ] Browser check: open a 19-half-step song; switch Re·La·Re → Mi·La·Mi; check every note keeps its pitch or the whole tune moves by one octave (compare pitch lists in the console). Octave − on a tune that then can't fit shows "Doesn't fit at this octave." while the previous tab stays. Chord mode toggles in the Dracula intro bars.

### Task 5: Content
**Files:** Create `core/songs/dracula.js` (hand transcription events with chord tones: intro 12 bars, verse 8, refrain 8, chorus 9; tempo 120; bar 4 E4 held +2 beats); Modify the account data (ArtifactData).
- [ ] Test: every bar of each section sums to 4 beats, except bar 4 (6 beats, the fermata).
- [ ] Save "Dracula" (sections Intro, Verse, Refrain, Chorus; chordMode 'together'), and rebuild "Dracula Verse", "Dracula Refrain" and "Dracula Chorus" with `mel` (replacing their docs).
- [ ] Re-read the 4 book songs from their pages (pages 35–37, 40, 54–56, 74–76) with the new import, which doesn't fold. Replace their docs, keeping their ids.
- [ ] Publish the page; run all Node tests (`node --test core omr`), expect PASS.
