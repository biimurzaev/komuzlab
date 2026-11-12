# In-app Sheet Reader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Read melodies from the scanned komuz songbook PDF inside KomuzLab with plain image algorithms (no AI), good enough on 2–3 songs from that book.

**Architecture:** The reader is one plain-JS module, `omr/omr.js`, working on greyscale pixel arrays with no DOM, so Node can test it directly and the browser can run it in a Web Worker. It's developed and tested in Node against pages pulled from the book, then pasted into `komuzlab.html` inside a `<script id="omr-src" type="text/plain">` block, from which a Blob-URL worker is built. Glue code in the page handles pdf.js rendering, the page picker and the result UI.

**Tech Stack:** Vanilla JS (ES2020), Node 24 `node:test` for tests, `jpeg-js` (dev only, for decoding fixtures in Node), pdf.js 3.11.174 (already used by the page).

**Spec:** `docs/2026-11-10-in-app-sheet-reader-design.md`

## Global Constraints
- Everything ships inside `komuzlab.html`; no new runtime CDN scripts beyond pdf.js 3.11.174 already used.
- No network AI call on the default path. Claude is used only behind an explicit "Try with Claude instead" button, which appears only when `samp` is available.
- Reader output must be raw notes `{m: midi|null, b: beats (quarter=1), sec?: string, sl?: bool}` fed to the existing `finishNotes()` → `autoSections()`.
- Max 10 pages per read. The PDF opens lazily (`disableAutoFetch:true`, `disableStream:false`), and only chosen pages are rendered.
- Melody = stems-up voice. Ornaments are ignored and grace notes dropped. Repeats are not unfolded.
- Result copy: "Read from the scan in KomuzLab — check by ear." plus "N bars don't add up." when N>0.
- **Change from the spec:** templates are cut from the book's own pages and embedded as small bitmaps instead of being drawn from a Bravura font. Node has no canvas, and the book's engraving matches its own glyphs better.

## Review Focus
1. A page with no music (title page, ornament page): the result is "No music found on pages X–Y", not a crash or an empty tab. Test in Task 3.
2. A song starting mid-page or continuing onto the next page: notes from all chosen pages join in order, and the key signature carries across pages. Test in Task 6.
3. A 70 MB PDF on a phone: opening it shows the page count without decoding all pages. Checked by hand in Task 7.
4. A bar where only a stems-down note exists on a beat: the melody gets that note instead of a gap. Test in Task 5.
5. Stop pressed mid-read: the worker is terminated, the busy line clears and "Stopped." shows. Checked by hand in Task 7.

---

### Task 1: Dev harness and fixtures

**Files:**
- Create: `omr/package.json` (devDependency `jpeg-js@0.4.4`, script `"test": "node --test"`)
- Create: `omr/tools/extract.js`: `node tools/extract.js <pdf> <imageIndex...>` writes `fixtures/p<idx>.jpg` (DCTDecode stream extractor as used during design recon)
- Create: `omr/test/load.js`: `loadGray(path) -> {gray: Uint8Array, w, h}`
- Create: `omr/fixtures/<song>.json`: `{pages:[idx...], key: sharps, notes:[{p:"E5"|"rest", b:beats}]}` for 2–3 songs

- [ ] **Step 1:** `npm install` in `omr/`.
- [ ] **Step 2:** Pick 2–3 short songs that fit on 1–2 pages, with stems-up melody, a key signature and at least one time-signature change. Index ~200 (book page 172) is one candidate. Extract their pages and look at them.
- [ ] **Step 3:** Hand-transcribe the stems-up melody of each into `fixtures/<song>.json`. Get the user to sanity-check one song by ear later, in Task 7.
- [ ] **Step 4:** Check: `node -e "require('./test/load.js').loadGray('fixtures/p200.jpg')"` prints nothing and exits 0; each JSON parses.

### Task 2: Binarize, upscale, deskew

**Files:** Create `omr/omr.js` (UMD-style: `module.exports` in Node, `self.OMR` in worker); Test `omr/test/pre.test.js`

**Interfaces:** Produces `OMR.prep(gray, w, h) -> {bin: Uint8Array (1=ink), w, h, angle}`. The output is 2× upscaled (bilinear), Otsu-thresholded, and rotated by the best angle in −2°…+2° (0.25° steps), chosen by maximum sum of squared row-ink counts.

- [ ] **Step 1: Tests** `prep doubles size`: p200 → `w===1420`; `ink ratio sane`: ink fraction between 0.03 and 0.30; `deskew finds rotation`: p200 rotated by 1.5° synthetically → `|angle+1.5|<=0.25`.
- [ ] **Step 2:** Run `npm test`, expect FAIL (prep undefined).
- [ ] **Step 3:** Implement `prep`.
- [ ] **Step 4:** Run `npm test`, expect PASS.

### Task 3: Staff detection

**Files:** Modify `omr/omr.js`; Test `omr/test/staff.test.js`

**Interfaces:** Produces `OMR.findStaves({bin,w,h}) -> [{y:[5 numbers], sp, thick, x0, x1}]`, top to bottom.

Algorithm: per row, take the longest horizontal ink run. Rows whose run is ≥ 40% of the width are line candidates. Merge adjacent rows into lines (centre and thickness). Group lines into fives with spacing within ±20% of the median gap. The x0/x1 extent comes from columns where ≥ 4 of the 5 lines have ink. The border is rejected because its rows don't form 5 evenly spaced long lines; verify on fixtures.

- [ ] **Step 1: Tests** p200 → 10 staves, every `sp` within 14–18 (after 2×). p60 → 3 staves. A blank-ish page (an ornament-only page from the book, add it as a fixture) → `[]`.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement. **Step 4:** Run, expect PASS.

### Task 4: Symbol detection per staff

**Files:** Modify `omr/omr.js`; Create `omr/tools/cut-template.js` (crop a box from a fixture into `templates.json` as `{name, w, h, bits(base64)}`); Create `omr/templates.json`; Test `omr/test/symbols.test.js`

**Interfaces:** Produces `OMR.readStaff(page, staff, templates) -> Event[]`, left to right, where `Event` is one of:
- `{t:'clef', kind:'treble'}`
- `{t:'key', sharps:n}` (negative = flats)
- `{t:'time', num, den}`
- `{t:'bar', kind:'single'|'double'|'repeatStart'|'repeatEnd'|'final'}`
- `{t:'note', x, step, head:'black'|'half'|'whole', stem:'up'|'down'|null, beams:n, dots:n, acc:-1|0|1|null, tie:bool, grace:bool}`. `step` counts half-spaces from the bottom line (0 = bottom line, 8 = top line; negative or >8 = ledger).
- `{t:'rest', x, beats, dots}`
- `{t:'tuplet', n:3, from:x, to:x}`

Approach: remove staff lines (keep column pixels whose vertical run > `thick`+1). Label connected components inside a band of staff ± 4 sp. Find heads by sliding an ellipse mask (1.2 sp × 0.9 sp), with fill ≥ 0.7 for black; for hollow, ring fill ≥ 0.5 and centre ≤ 0.35. A stem is a vertical run ≥ 2.5 sp touching a head's side, and its direction is up if it rises from the head. Count beams along the stem end as thick runs (≥ 0.35 sp), and flags the same way. A dot is a blob of 0.3–0.5 sp right of the head, within 1.5 sp. Template-match (NCC ≥ 0.6) for clef, sharp, flat, natural, rests (quarter, eighth, sixteenth, half/whole by position), and time digits 2–9. Barlines are verticals spanning exactly the staff with no head attached. Grace notes are heads < 0.75 of normal size. Ignore ornaments and bar numbers by size and position (above the top line, before the clef).

- [ ] **Step 1:** Cut templates from fixtures (clef, ♯, ♭, ♮, rests, digits 2–9) with `cut-template.js`.
- [ ] **Step 2: Tests** For each fixture staff, compare with the hand transcription: stems-up note-head count within ±1 per staff, barline count exact, key sharps exact, and time signatures found at the right bars.
- [ ] **Step 3:** Run, expect FAIL. **Step 4:** Implement. **Step 5:** Run, expect PASS. Tune thresholds using `#omr-debug`-style PNG dumps written by `tools/debug.js <fixture>` (draw boxes into a copy of the image with jpeg-js `encode`).

### Task 5: Interpreter

**Files:** Modify `omr/omr.js`; Test `omr/test/interp.test.js` (synthetic events only)

**Interfaces:** Produces `OMR.interpret(events: Event[], carry?: {sharps, num, den}) -> {notes: Raw[], badBars: number, carry}`, where `Raw = {m, b, sec?}`.

Rules: treble clef (step 0 = E4). Key signature sharps follow the order F C G D A E B, and flats the order B E A D G C F. Accidentals last to the next barline. Ties merge durations. Beam/flag n gives 1/2ⁿ (black head), half = 2 and whole = 4. Each dot adds half of the remaining value. Tuplets scale by 2/3. Grace notes are dropped. Voice: at the same x (±0.6 sp), keep the highest stems-up head. A stems-down head is used only if no stems-up head or rest overlaps its time span. Bars: sum vs `num*4/den` (the first bar may be short). If one note ×2 or ÷2 fixes the bar, apply it. Otherwise `badBars++`. A double bar or repeat gives `sec: 'Part X'` on the next note (the existing `autoSections` does the naming).

- [ ] **Step 1: Tests**
  - `key 2 sharps → F#`: events key 2, note step 1 (first space, F4) → m=66 (F#4); step 8 (top line, F5) → m=78.
  - `accidental lasts to barline`: ♮ then same step after barline → back to F#.
  - `tie merges`: two tied quarters → one note b=2.
  - `dotted eighth + sixteenth` → b=0.75, 0.25.
  - `stems-down fills hole`: up-quarter at beat 1, only down-quarter at beat 2 → 2 notes.
  - `bar check fixes one wrong length`: 2/4 bar with quarter+half read → half becomes quarter, badBars 0.
  - `carry across pages`: interpret page 2 with carry `{sharps:2,num:2,den:4}` and no key event → F#.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement. **Step 4:** Run, expect PASS.

### Task 6: End-to-end accuracy on the book

**Files:** Modify `omr/omr.js`; Test `omr/test/e2e.test.js`

**Interfaces:** Produces `OMR.readPages(pages: {gray,w,h}[], templates, onProgress?(i,n)) -> {notes: Raw[], badBars, pagesWithMusic}`, which chains `prep → findStaves → readStaff → interpret` with carry.

- [ ] **Step 1: Tests** For each fixture song, align the output with the expected notes (Levenshtein on pitch). Assert pitch accuracy ≥ 0.90 and duration accuracy ≥ 0.80 among aligned pairs. A song spanning 2 pages keeps its key. The ornament page gives `pagesWithMusic===0`.
- [ ] **Step 2:** Run, expect FAIL or below threshold. **Step 3:** Tune Tasks 4–5 until it passes, keeping their tests green. **Step 4:** `npm test`, all PASS. Stop tuning here (spec: done when 2–3 melodies read well).

### Task 7: Wire into KomuzLab

**Files:** Modify `komuzlab.html`, around `readSheetImages` / `readSheetFiles` / `sheetErr` (lines ~1671–1760), the shelf add handler (~1785–1795), and the markup of `#imSheet` and `#shAddMsg`.

**Interfaces:** Consumes `OMR.readPages`. Produces `readSheetScan(files, ui, range) -> {title, tempo:null, notes, chords:0, measures:null, readBy:'scan', pages, badBars}`.

- [ ] **Step 1:** Embed `omr.js` and `templates.json` into `<script type="text/plain" id="omr-src">`. Add `omrWorker()`, which builds a Blob worker. The main thread renders each chosen page with pdf.js to a canvas at scale 1 (native ~710 px) and posts `{gray,w,h}` as transferables. Show progress as "Reading page i of n…". Stop calls `worker.terminate()`.
- [ ] **Step 2:** Page picker: after a PDF is chosen, show "This PDF has N pages. Read pages [a] to [b]" (max 10) with a thumbnail of page a, a "Read these pages" button, and the existing Stop button. Images skip the picker.
- [ ] **Step 3:** Route PDFs and images in `readSheetFiles` to `readSheetScan`. Update copy in `#shMsg`, `#shAddMsg` and the result line (Global Constraints). Keep `readSheetImages` (Claude) only behind a "Try with Claude instead" button on the result, shown when `samp` exists.
- [ ] **Step 4:** Shelf "Add a song" with a PDF or image switches to the Import tab and shows the picker, then the result, instead of saving directly.
- [ ] **Step 5:** `#omr-debug` in the URL draws the staves and heads (blue up, red down) over the page thumbnail.
- [ ] **Step 6: Verify in the browser pane:** open the page locally and pick `-_compress.pdf`. Check that the page count shows quickly. Read each fixture song's pages and check that the note count roughly matches the fixture and that ▶ plays it. Press Stop mid-read and check for "Stopped.". Check that a MusicXML import still works.
- [ ] **Step 7:** Publish to the existing artifact URL `https://claude.ai/artifact/Rw1pq8vgdBChBXt6peUKfg` (same capabilities). Ask the user to listen to one song.
