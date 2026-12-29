# Write Editor — Draw Mode Design

Date: 2026-12-29
Project: KomuzLab (`C:\Users\biimu\Documents\KomuzLab`)
Approach selected: Option 1 — Built-in Smart Ink Engine inside Write

## Intent & Why
KomuzLab's score-making engines (OMR / HandSplit) get a song roughly 85% accurate. The existing Write editor works, but on mobile it feels clumsy to navigate and hard to hit precise tap/drag zones. **Draw mode** turns score editing into sketching on paper so the user can finish the last 15% with a finger: pinch-zoom with two fingers, draw notes, beam them, tie them, and circle-select phrases to copy, duplicate, move, or delete.

## Goals
1. **Two-finger pinch-zoom & pan** cleanly separated from one-finger drawing.
2. **Freehand ink recognition** (pure, DOM-free, 100% offline, zero external libraries) in `core/ink.js`:
   - **Vertical stick** → inserts a quarter note (filled) at the stroke's vertical center pitch.
   - **Small closed circle / oval** → inserts a whole note at that staff line/space.
   - **Horizontal line (beam)** across notes → steps each crossed note one beam level shorter (`w`/`h`/`q` → `8` → `16` → `32`). Drawing a second line across a subset (e.g. notes 3 & 4) turns just those into sixteenths.
   - **Curved arc ("smile" / "frown")** between two existing notes → toggles a tie on the earlier note.
   - **Large closed loop (lasso)** around existing notes → selects all enclosed notes and opens the floating action bar (**Copy · Duplicate · Cut · Paste · −1 tone · −½ · +½ · +1 tone · Delete**).
   - **Tap on an existing note** → opens the quick edit pill for that note without needing a long-press.
3. **Instant visual feedback**: smooth live ink stroke that gently fades after recognition, plus a brief status badge (*"Quarter note Sol4"*, *"4 → eighth notes"*, *"Tied"*, *"Selected 4 notes"*).
4. **Full Undo / Redo** integration — every drawn stroke is a single undo step through `wrPush`.

## Non-Goals
- Full OCR/ML handwriting recognition of clefs, key signatures, dynamics, or text.
- Separate batch "Convert" sketchpad mode (everything edits the live `KScore` immediately).
- Touching uncommitted HandSplit Studio changes in `engine/`, `src/app/07a-audio-keyboard.js`, etc.

## Anti-Goals
- Loading third-party recognition libraries from the network (breaks offline PWA / single-file rule).
- Breaking existing Write mode (Draw mode is a clean toggle inside Write).
- Letting a two-finger pinch accidentally leave a stray note or ink stroke.

## Approaches Considered
1. **Built-in Smart Ink Engine (`core/ink.js`) + Canvas Overlay inside Write (Chosen):** Fast, offline, single-file friendly, easy to unit-test with `node --test`, and naturally context-aware (knows staff lines, notehead positions, and beams).
2. **External Handwriting / AI Library:** Requires network or large bundle, and still needs custom staff-context logic for beams/ties/lassos.
3. **Separate Sketchpad + Convert Button:** Delays feedback and is awkward when fixing an existing 85%-accurate score.

## Architecture & Files
- **`core/ink.js`** (new, DOM-free): `inkStats`, `inkPointInPoly`, `inkClassify`, `inkBeamTarget`, `inkNextBeamLen`, `inkNoteHeads` helpers. Included via `<!--@include core/ink.js-->` in `src/komuzlab.html`.
- **`core/test/ink.test.js`** (new): unit tests covering vertical sticks, small circles, beams (1st & 2nd pass), smiles/frowns (ties), lasso point-in-polygon selection, taps, edge cases, and two-finger cancellation.
- **`src/app/11b-write-draw.js`** (new): Draw mode toggle state, `<canvas class="wr-ink">` sizing & smooth ink rendering, pointer handling (1-finger draw vs. 2-finger pinch-zoom/pan handoff), applying recognized actions via `KScore`, **Duplicate** helper, toast pill. Included in `src/komuzlab.html`.
- **`src/body.html` & `src/styles.css`**: add **Draw** toggle button in `.wr-tools`, subtle collapsible hint strip, **Duplicate** button in `#wrSelBar`, and `.wr-ink` / `.wr-draw-pill` / `.wr-drawing` styles.
- **`komuzlab.html`**: rebuilt with `node tools/build.js` (never hand-edited).

## Decisions & Calls Made by Builder
- **Duplicate** action copies the selected range and immediately pastes it right after the end of the selection (one undo step).
- **Vertical stick pitch**: uses the stick's vertical midpoint (`cy`), snapped to nearest staff line/space, so drawing four sticks between lines 2 and 3 places all four cleanly in that space.
- **Beam rule**: a horizontal line shortens crossed notes one step (`w`/`h`/`q` → `8` → `16` → `32`). Rests crossed by a beam are ignored.
- **Tie rule**: checks the curvature away from the straight line between start and end; works for both upward arcs (frowns) and downward arcs (smiles).
- **Tap vs. draw threshold**: path length `< 12 px` and bbox `< 10 px` counts as a tap.
