# Sheet Editor ("Write" view) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Write view to KomuzLab where the user taps/clicks notes onto a staff (or uses Do-Re-Mi buttons / keyboard) to copy a sheet or fix an existing song, and saving produces a normal KomuzLab song whose tab is made by the existing engine.

**Architecture:** A new pure, DOM-free module `core/score.js` (`KScore`) holds the score model, editing operations, bar checking, `score → mel` and `mel → score`; it is tested with `node --test` and embedded into the page like `core/melody.js`. The page gets a Write panel that lazy-loads VexFlow to draw the score, and an input layer (hit-testing, zoom, bubble, palette, keys) that calls `KScore` operations. Saving writes a new `score` field and regenerates `mel`; everything else in the app is untouched apart from one core extension (triplet durations in tab text).

**Tech Stack:** Plain JS in a single HTML artifact; Node 18+ `node:test` for core tests; VexFlow 4.2.5 from cdn.jsdelivr.net (lazy); local preview `.claude/launch.json` "komuzlab" (port 5173, `omr/tools/serve.js`).

**Spec:** `docs/superpowers/specs/2026-11-13-sheet-editor-design.md`

## Global Constraints

- Single file `komuzlab.html`, published to https://claude.ai/artifact/Rw1pq8vgdBChBXt6peUKfg with the same capabilities (omit `capabilities` on publish → carried forward: sample, db, downloads, user).
- External scripts only from cdnjs.cloudflare.com, cdn.jsdelivr.net/npm, unpkg.com, exact version ≥ two weeks old. VexFlow loads **only when Write is first opened**.
- Saved songs: collection `data/users/me`, doc ids start with `s`. Existing fields stay as they are; add `score` and `scorePrint`. `mel` (`[{p:[pitches high→low], b, sec, sl}]`) is always regenerated from `score` on save.
- The fingering core (`finger`, `fitMelody`, `chordExtras`) is not changed. The only core change is triplet tab durations (Task 1).
- `core/melody.js` and `core/score.js` stay DOM-free and are embedded with `node core/tools-embed.js komuzlab.html` (extended in Task 5).
- Beats are quarter notes in every time signature; tempo is quarter = N.
- Phone width ≥ 360 px without horizontal page scroll; light and dark themes.
- Open + save of an existing song without edits must give the same pitches, lengths, slides, section markers and chord tones.
- Note names shown to the user: Do Re Mi Fa Sol La Si, flats as Si♭ / Sol♭.
- No git in this folder: before each task copy `komuzlab.html` (and touched core files) to `<scratchpad>/checkpoints/<task>/`; "commit" steps below mean that copy plus a line in `core/progress.md`.

## Review Focus

1. Old song whose total beats don't divide into whole bars (e.g. 37.5 beats in 4/4) — rebuild must give a short last bar, not change lengths; covered in Task 4 (`fromMel keeps a short final bar`).
2. A note crossing several bar lines (a 6-beat note in 4/4 starting on beat 3) — rebuild draws it as a 3-piece tie chain and `toMel` merges it back to one 6-beat note; Task 4 (`long note ties across two bar lines`).
3. Repeat with 1st/2nd endings and a section name inside the repeat — section marker must appear only once in `mel`, at the first pass; Task 3 (`section inside repeat appears once`).
4. Chord where one tone is tied and another isn't — tie merges only when the whole chord's pitches match the next event's; otherwise kept as separate events; Task 3 (`partial chord tie does not merge`).
5. Key change mid-song plus an accidental carried in the bar — B in 1♭ bar is B♭, after a ♮ in that bar it stays B♮ to bar end, next bar back to B♭; Task 2 (`accidental carries to bar end only`).

---

### Task 1: Triplet durations in tab text

**Files:**
- Modify: `core/melody.js` (`durSuf`, `sufDur`, `parseTab` regex duration groups)
- Modify: `komuzlab.html` page-level `durSuf` (≈ line 1315, used for tab display) to call `KCore.durSuf`
- Test: `core/test/tab.test.js`

**Interfaces:**
- Produces: tab duration suffix `t` = "×2/3". `durSuf(1/3)` → `',t'`, `durSuf(2/3)` → `'t'`, `durSuf(1/6)` → `',,t'`. `sufDur(',t')` → 1/3. Non-triplet output unchanged.

- [ ] **Step 1: Write failing tests** in `core/test/tab.test.js`:

```js
test('triplet eighths round-trip',()=>{const s='[1] 1¹,t 2¹,t 3¹,t';const {toks,errs}=K.parseTab(s);assert.deepEqual(errs,[]);
  const n=toks.filter(K.isNote);assert.ok(Math.abs(n[0].d-1/3)<1e-9);assert.equal(toks.map(K.tokText).join(' '),s)});
test('triplet quarter and sixteenth',()=>{assert.equal(K.durSuf(2/3),'t');assert.equal(K.durSuf(1/6),',,t');assert.ok(Math.abs(K.sufDur('t')-2/3)<1e-9)});
test('plain durations unchanged',()=>{for(const d of [0.25,0.375,0.5,0.75,1,1.5,2,3,4])assert.equal(K.sufDur(K.durSuf(d)),d)});
```

- [ ] **Step 2: Run** `node --test core/test` — Expected: the two triplet tests FAIL, the rest PASS.
- [ ] **Step 3: Implement.** In `durSuf`: if `d*4` is not within 1e-6 of an integer but `d*6` is, return `durSuf(d*1.5)+'t'`. In `sufDur`: strip a trailing `t`, multiply by 2/3. Add `t` to both duration character classes in the `parseTab` regex (`[,.'\\-]*` → `[,.'\\-t]*`) — `t` must come last in the suffix.
- [ ] **Step 4: Run** `node --test core/test` — Expected: all PASS (including existing fit/dracula tests).
- [ ] **Step 5:** Re-embed (`node core/tools-embed.js komuzlab.html`), point the page `durSuf` at `KCore.durSuf`, open Tabs in the preview with a triplet tab typed in; Expected: tokens show `,t` and no parse error. Checkpoint.

### Task 2: Score model, bar checking and editing operations

**Files:**
- Create: `core/score.js` (UMD like `melody.js`: `module.exports` / `self.KScore`)
- Test: `core/test/score.test.js`

**Interfaces (Produces — every later task uses these exact names):**

```
Score  = {v:1, tempo:number, pickup:number /*beats, 0 = none*/, bars:Bar[]}
Bar    = {ev:Ev[], ts?:[n,d], key?:int /*fifths −7..7*/, clef?:'treble'|'bass', sec?:string,
          repStart?:true, repEnd?:true, ending?:1|2, tempo?:number}
          // ts/key/clef/tempo present only where they change; bar 0 always has ts,key,clef
Ev     = {base:'w'|'h'|'q'|'8'|'16', dots:0|1, tup?:3, rest?:true,
          ps:{m:int /*MIDI*/, shown?:-1|0|1 /*accidental drawn*/}[]  /*high→low, [] for rests*/,
          tie?:true /*tied to next event*/, sl?:true /*slide to next*/,
          look?:{slur?:'start'|'end', dyn?:string, ferm?:true, stacc?:true, acc?:true}}
Cursor = {bar:int, ev:int}   // ev === bars[bar].ev.length means "end of bar"
```

Functions: `newScore({ts=[4,4], key=0, tempo=90}) → Score`, `evBeats(ev) → number`, `ctx(score, barIdx) → {ts,key,clef,tempo}` (effective), `barCap(score,i) → beats`, `barStatus(score,i) → {used,cap,state:'ok'|'short'|'over'}` (bar 0 with `pickup>0` and the last bar may be short and still `'ok'`), `diaToMidi(dia, alter)` with `dia = octave*7 + step` (C4 → 28), `alterAt(score, cur, dia) → -1|0|1` (key signature, then accidentals earlier in the same bar on the same `dia`), and pure ops returning `{score, cur}`:
`place(score,cur,{base,dots,tup,rest,dia,alter?})`, `addToChord(score,cur,{dia,alter?})`, `remove(score,cur)`, `setLength(score,cur,{base,dots,tup})`, `setAlter(score,cur,alter)`, `octave(score,cur,±1)`, `toggleTie(score,cur)`, `toggleSlide(score,cur)`, `setBar(score,barIdx,patch)` (ts/key/clef/sec/repeat/ending/tempo), `setLook(score,cur,patch)`. Ops never mutate their input.

Fixed-bar rule (spec): `place` at a mid-bar cursor inserts before `ev` and never moves events to other bars (bar may become `'over'`). `place` at end-of-bar: if the note fits, append; if it is longer than what is left, split into the remainder (tied) + rest into the next bar (creating it if needed), choosing note values from w/h/q/8/16 with dots; cursor moves past the placed note, and to `{bar+1, ev:0}` when the bar becomes full.

- [ ] **Step 1: Write failing tests** `core/test/score.test.js`, including:
  - `bar fills and cursor moves on`: 4 quarter `place`s at end-of-bar in 4/4 → bar 0 `'ok'`, cursor `{bar:1,ev:0}`.
  - `mid-bar insert overfills, never spills`: insert a quarter at `{bar:0,ev:1}` of a full bar → bar 0 `'over'`, bar 1 unchanged.
  - `end-of-bar split ties into next bar`: 3 quarters then a half → bar 0 ends with tied quarter, bar 1 starts with a quarter; assert the bar-0 event has `tie===true` and both pieces have the same pitches.
  - `pickup and last bar may be short`: `pickup:1`, bar 0 one quarter → `'ok'`; a middle short bar → `'short'`.
  - `key signature applies`: key −1, dia of B4 (34) → `alterAt` −1, `place` gives m 70.
  - `accidental carries to bar end only` (Review Focus 5): key −1; bar 0: `place` B with alter 0 (♮), then B again (no alter) → both m 71; bar 1 first B → m 70.
  - `ops do not mutate`: deep-equal the input before/after each op.
  - `triplet beats`: `evBeats({base:'8',dots:0,tup:3})` ≈ 1/3; three of them fill one beat.
- [ ] **Step 2: Run** `node --test core/test/score.test.js` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `core/score.js` with the interfaces above.
- [ ] **Step 4: Run** `node --test core/test` — Expected: all PASS.
- [ ] **Step 5:** Checkpoint.

### Task 3: score → mel (what the tab is made from)

**Files:** Modify `core/score.js`; Test `core/test/score-mel.test.js`; fixture helper `core/test/attack-score.js` (builds Attack as a Score with `KScore` ops, 19 bars, key −1 then 0 at bar 12, from `core/songs/attack.js` SECTIONS including bar 11).

**Interfaces:**
- Consumes: Task 2 model.
- Produces: `playOrder(score) → int[]` (bar indices with repeats and 1st/2nd endings played out; a `repEnd` without `repStart` repeats from bar 0), `toMel(score) → [[ps], beats, sec|null, slide][]` (the page's unpacked `mel` form), `melPrint(mel) → string` (stable fingerprint: pitches, beats rounded to 1e-6, sec, sl).

Rules: tie merges into one event only when the next event has exactly the same pitch set; rests lengthen the previous event (a rest before the first note is dropped); `sec` goes on the first sounding event of the bar that has it, only on its first pass; chords keep all pitches high→low; `sl` comes from the event; look-only fields ignored.

- [ ] **Step 1: Failing tests:**
  - `attack toMel matches the saved melody`: Attack score without bar 11 → `toMel` equals `A.build(['Theme','Climb','Second theme']).mel` from `core/songs/attack.js` after `A.SECTIONS.Climb.pop()` (sheet pitch, same as the saved doc `s1794560000000`) — deep-equal pitches; beats within 1e-9; 75 events; sections `Theme/Climb/Second theme`.
  - `dracula intro toMel`: build the Dracula Intro score (rests, chords, ties as written in `core/songs/dracula.js`) → equals `D.build(['Intro']).mel`.
  - `repeat with endings plays out`: bars A |: B C(1st) :| D(2nd) E → order `[0,1,2,1,3,4]`.
  - `section inside repeat appears once` (Review Focus 3).
  - `partial chord tie does not merge` (Review Focus 4).
  - `leading rest dropped, inner rest folded`.
  - `triplets in mel`: three triplet eighths → beats 1/3 each, and `KCore.fitMelody` of the result → tab text containing `,t`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `playOrder`, `toMel`, `melPrint`.
- [ ] **Step 4: Run** `node --test core/test` — Expected: all PASS.
- [ ] **Step 5:** Checkpoint.

### Task 4: mel → score (opening existing songs) and the round trip

**Files:** Modify `core/score.js`; Test `core/test/score-rebuild.test.js`; Fixtures: `core/test/fixtures/songs/*.json` — export every saved song with `ArtifactData` `list` on `data/users/me` (`out_dir` = `core/test/fixtures`), plus all built-in `LIB` melodies (extract from `komuzlab.html` with a small script into `core/test/fixtures/lib.json`).

**Interfaces:**
- Consumes: Task 2 ops, Task 3 `toMel`/`melPrint`.
- Produces: `guessKey(pitches:int[]) → fifths` (best match of pitch-class histogram to major/minor key signatures −7..7; ties → fewer accidentals), `fromMel(mel, {ts=[4,4], key=guessKey(...), tempo=90, pickup=0}) → Score` — lays events into bars, splitting notes across bar lines into tie chains of standard values (w/h/q/8/16, dotted), spelling pitches by the key (sharps in sharp keys, flats in flat keys), keeping `sec` and `sl`, chords as chords; durations that aren't sums of standard values (e.g. 1/3 runs) become triplets where they group to whole beats, else nearest exact sum of 16ths with ties (beats must never change).

- [ ] **Step 1: Failing tests:**
  - `round trip keeps every saved song`: for each fixture song (and each LIB melody), `melPrint(toMel(fromMel(mel))) === melPrint(mel)` where `mel` is `melUnpack(doc.mel)` or, for tab-only docs, `KCore.melFromTab(doc.tab, doc.tabTuning||doc.tuning)`.
  - `fromMel keeps a short final bar` (Review Focus 1): 37.5 beats in 4/4 → 10 bars; `barStatus` of the last bar is `'ok'` (last-bar exemption) with `used` 1.5.
  - `long note ties across two bar lines` (Review Focus 2).
  - `guessKey`: Attack bars 1–10 pitches → −1; Dracula Intro → 1 (one sharp); C-major scale → 0.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `guessKey`, `fromMel`.
- [ ] **Step 4: Run** `node --test core/test` — Expected: all PASS; print the count of fixture songs checked (Expected: every saved song + every LIB melody, 0 skipped).
- [ ] **Step 5:** Checkpoint.

### Task 5: Embed the score core into the page

**Files:** Modify `core/tools-embed.js` (embed both `melody.js` as `<script id="kcore">` and `score.js` as `<script id="kscore">`, `kscore` right after `kcore`); `komuzlab.html`.

- [ ] **Step 1:** Extend the tool; run `node core/tools-embed.js komuzlab.html`. Expected output names both cores.
- [ ] **Step 2:** Preview (`preview_start {name:"komuzlab"}`), `javascript_tool`: `typeof KScore.toMel` → `"function"`; no console errors; Tabs, Songs shelf and Tuner still work (open Attack via Songs → Open in Tabs shows its tab).
- [ ] **Step 3:** Checkpoint.

### Task 6: Write panel, lazy VexFlow, drawing the score

**Files:** Modify `komuzlab.html` — new `<section class="panel" id="v-write" hidden>` beside `v-tabs` (≈ line 377), its button in the Lab view switcher, `setView` (≈ line 2890) handles `'write'`; new CSS block `.wr-*`; new JS block "Write view".

**Interfaces:**
- Consumes: `KScore` (Tasks 2–4).
- Produces (page globals inside the main IIFE): `let wr={score,cur,sel,zoom:1,undo:[],redo:[],songId:null,dirty:false}`, `loadVexFlow() → Promise` (inserts `<script src="https://cdn.jsdelivr.net/npm/vexflow@4.2.5/build/cjs/vexflow.js">` once; verify the exact URL resolves before using it — if not, use the cdnjs 4.2.x URL), `renderWrite()` (draws all bars with VexFlow into `#wrStaff`, wrapping lines to the panel width ÷ zoom; returns and stores a layout map `wr.lay = {lines:[{y0, staveTopY, lineGap, bars:[{i,x0,x1,evX:[...]}]}]}` for hit-testing), `wrPush(newState)` (undo stack + re-render + draft).

Drawing requirements: clef/key/time on line starts and where they change; beams by beat; ties (also across line breaks); dots; triplet brackets; chords; accidentals per `shown`; rests; repeats and 1st/2nd ending brackets; section names above bars; slides as a straight line; look-only symbols (slur, dynamics, fermata, staccato, accent); bars with `barStatus` `'over'`/`'short'` (non-exempt) tinted red; cursor as a blue vertical line; selected note blue; dark theme colours from the page's tokens.

- [ ] **Step 1:** Add the panel, switcher button and `setView('write')`; opening Write the first time shows "Loading the sheet…" until VexFlow resolves. Preview check: VexFlow request appears in `read_network_requests` only after opening Write, not on page load.
- [ ] **Step 2:** `renderWrite` for the Attack score (load via `KScore.fromMel` of the saved Attack doc in localStorage, as done before for testing). Expected (screenshot): 3 lines per phone-width screen at zoom 1, key change at bar 12, ties at bars 1–2, 3–4 etc., no overlapping glyphs.
- [ ] **Step 3:** Red bar check: delete one note from bar 3 via `javascript_tool` (`wrPush(KScore.remove(...))`) → bar 3 tinted red.
- [ ] **Step 4:** Resize to `mobile` and `desktop`, both colour schemes; Expected: no horizontal scroll (`document.documentElement.scrollWidth <= innerWidth`), readable in dark.
- [ ] **Step 5:** Checkpoint.

### Task 7: Entering and editing notes (tap/click, bubble, zoom, palette, Do-Re-Mi, keys, undo)

**Files:** Modify `komuzlab.html` (Write panel HTML palette rows, `.wr-*` CSS, Write JS).

**Interfaces:**
- Consumes: `wr`, `wr.lay`, `renderWrite`, `wrPush`, `KScore` ops.
- Produces: `hitTest(clientX,clientY) → {bar, ev /*insert index*/, dia, onEv?:int}`; tool state `wr.tool={base:'q',dots:0,tup:0,rest:false,alter:null}`.

Behaviour (spec "Entering a note"):
- Palette row 1: 𝅝 𝅗𝅥 ♩ ♪ 𝅘𝅥𝅯 · • · 3 (triplet) · 𝄽 · ♯ ♭ ♮ · tie · +chord · ⌫; row 2: Do Re Mi Fa Sol La Si · ▲ ▼; "More symbols ▾" opens Task 8's sheet. Buttons ≥ 40 px tall on touch.
- Touch on the staff: pointerdown shows a bubble above the finger with the note name (Do-Re-Mi + octave, e.g. "Mi5", accidental applied from `alterAt`) and a ghost head; pointermove re-computes `dia` (one line/space per step) without moving the cursor's bar; pointerup places with `KScore.place` (or `addToChord` when +chord is on). A tap on an existing note head (`onEv`) selects it instead.
- Mouse: ghost head follows the pointer snapped to line/space; click places; click on a head selects.
- Selected note: palette length/accidental/tie/slide/⌫/▲▼ act on it.
- Do-Re-Mi button: places that step in the octave nearest the previous note (`dia` closest to previous event's top pitch), ▲▼ move the last placed/selected note an octave.
- Keys (laptop): `1` whole, `2` half, `4` quarter, `8` eighth, `6` sixteenth, `.` dot, `t` triplet, `r` rest, `c d e f g a b` place by name, `↑/↓` octave of selection, `shift+↑/↓` semitone, `+` chord mode, `-` tie, `/` slide, `←/→` cursor, `Backspace` delete, `ctrl+z` / `ctrl+shift+z` undo/redo. Keys are ignored while focus is in a text input.
- Zoom: −/+ buttons (0.75–3×) and two-finger pinch on the staff; zoom re-renders bigger, page scrolls vertically.

- [ ] **Step 1:** Implement `hitTest` from `wr.lay` and check in the preview via `javascript_tool`: for Attack bar 1 the top-line y returns `dia` 38 (F5), the bottom line 30 (E4), the space below the bottom line 29 (D4).
- [ ] **Step 2:** Palette + tap/click + bubble + ghost; copy Attack bars 1–2 by clicks with `computer` on the desktop preview; Expected: `KScore.toMel(wr.score)` for those 2 bars equals the first 9 Attack events (with the tie merged).
- [ ] **Step 3:** Mobile preset: drag a note from bottom line upward 3 steps → bubble text changes Mi4 → Fa4 → Sol4 → La4; lift places La4.
- [ ] **Step 4:** Do-Re-Mi buttons and keyboard: re-enter Attack bars 1–2 with keys only (`8 d d f`, `4 e`, `8 c c d`, `-` tie, …); Expected: same `toMel` as Step 2; `ctrl+z` removes the last note, `ctrl+shift+z` restores it.
- [ ] **Step 5:** Zoom 2× on mobile: no horizontal page scroll; hit-testing still exact (repeat Step 1 check at 2×).
- [ ] **Step 6:** Checkpoint.

### Task 8: More symbols, bar settings and sections

**Files:** Modify `komuzlab.html` (Write panel: header controls for time/key/tempo of the bar at the cursor; "More symbols" sheet).

- Header: tapping "4/4 · 1♭" opens a small picker (time: 2/4 3/4 4/4 6/8 2/2 + custom n/d; key: 7♭…0…7♯ shown as Do-Re-Mi major / minor names; clef: treble/bass) → `KScore.setBar` on the cursor's bar (applies from there on). New-song start uses the same picker plus "pickup bar" beats.
- More symbols sheet: repeat start/end, 1st/2nd ending, section name (text), tempo change, slide, slur start/end, dynamics (pp p mp mf f ff, cresc., dim.), fermata, staccato, accent.

- [ ] **Step 1:** Implement header picker; Expected (preview): set key 0 at bar 12 of Attack → staff shows the natural-sign key change at bar 12, and notes placed in bar 12 on the B line give Si (71) not Si♭.
- [ ] **Step 2:** Implement More symbols; add repeat over bars 3–4 with endings; Expected: drawn correctly and `KScore.playOrder` shows the repeat.
- [ ] **Step 3:** Look-only symbols drawn and saved, `toMel` unchanged (compare `melPrint` before/after adding a fermata and a dynamic).
- [ ] **Step 4:** Checkpoint.

### Task 9: Open, save, drafts and the two warnings

**Files:** Modify `komuzlab.html`: Write panel title field + Save button; `openSaved`/song detail (`dtOpen` ≈ line 2886) gets a second button "Fix in Write"; Tabs view gets "Open in Write"; `saveDraft` / draft load (≈ line 2889) store `wr` score; `currentSong`/`saveSongData` (≈ 1929/1952) used for saving.

**Interfaces:**
- Consumes: `KScore.fromMel`, `toMel`, `melPrint`, `guessKey`; existing `saveSongData`, `currentSong`, `openSaved`, `openLib`, `KCore.fitMelody`, `melPack`.
- Produces: `openInWrite(songOrLib)`, `saveWrite()`.

Behaviour:
- `openInWrite`: if the doc has `score` and `melPrint(melUnpack(doc.mel)) === doc.scorePrint` → open `score`. If it has `score` but the print differs → dialog "This song was changed in Tabs since you last saved the sheet": [Open the Tabs version] (rebuild with `fromMel`, carry look-only symbols onto bars whose notes still match) / [Open the sheet as last saved]. If no `score` → ask time signature once (default 4/4, pickup beats 0), `fromMel` with `guessKey`; show "Key guessed: 1♭ — tap to change".
- `saveWrite`: `mel = toMel(score)`; if the doc exists and its saved `tab` differs from the engine's own tab for its old `mel` (`KCore.fitMelody(oldMel, tabTuning, {oct, chordMode}).toks.map(tokText).join(' ')`), and `melPrint(mel) !== melPrint(oldMel)` → confirm "Your own fingering in Tabs will be replaced." Then write the doc with `score`, `scorePrint: melPrint(mel)`, `mel: melPack(mel)`, `tab` re-fitted for the doc's `tuning` (empty string if it doesn't fit — Tabs shows its usual message), `tempo` from score, other fields kept; new songs get `chordMode:'together'` if any chord else `'melody'`.
- Unsaved changes survive leaving Write and reloading (draft key `komuz-write-draft`).
- Built-in melodies and photo-read songs open in Write; saving creates a new saved song.

- [ ] **Step 1:** Implement; preview test with Attack in localStorage: Fix in Write → Save without edits → Expected: saved `melPrint` identical, `tab` identical, no warning.
- [ ] **Step 2:** Change one note → Save → Expected: no fingering warning (Attack's tab is the engine's own); Tabs shows the changed note.
- [ ] **Step 3:** Hand-edit Attack's tab in Tabs, save; then change a note in Write and save → Expected: the fingering warning; Cancel leaves the doc untouched.
- [ ] **Step 4:** Edit in Tabs after a Write save → reopen in Write → Expected: the "changed in Tabs" dialog with both choices working.
- [ ] **Step 5:** Reload mid-edit → Expected: draft restored.
- [ ] **Step 6:** Checkpoint.

### Task 10: Playback in Write

**Files:** Modify `komuzlab.html` (Write ▶ button).

- Plays `playOrder` bars from the cursor's bar (or from the start), each event via the existing `pluck(m, when)` at the score tempo (quarter = N, per-bar `tempo` changes), rests silent, ties held, triplets timed; the sounding event is highlighted and the view scrolls with it; ▶ becomes ■ to stop; leaving Write stops it.

- [ ] **Step 1:** Implement; preview: play Attack bars 1–2 at 150 → Expected: highlight timing matches beats (check `performance.now()` deltas logged per event within ±30 ms of `60/150*beats`).
- [ ] **Step 2:** Checkpoint.

### Task 11: Publish and final check

- [ ] **Step 1:** `node --test core/test` — Expected: all PASS.
- [ ] **Step 2:** Full preview pass at mobile and desktop, light and dark: new song from scratch (4 bars with a chord, a triplet, a tie, a rest, a repeat), save, open in Tabs (tab appears, triplet `,t`), reopen in Write unchanged.
- [ ] **Step 3:** Publish `komuzlab.html` to the artifact URL (no `capabilities` field); label "Write: sheet editor".
- [ ] **Step 4:** Report to the user what to try first (open Attack → Fix in Write), and what wasn't verified in their claude.ai view.
