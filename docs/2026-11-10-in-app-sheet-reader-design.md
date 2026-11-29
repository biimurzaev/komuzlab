# In-app sheet music reader for KomuzLab — design (v2)

## Intent
KomuzLab (`komuzlab.html`, a single-file published artifact) turns sheet music into komuz tabs. MusicXML and MIDI are already parsed in the page. Photos and PDFs are currently sent to Claude (`readSheetImages`, `OMR_PROMPT`), which fails wherever Claude isn't reachable. The user wants sheet music read **inside the app with plain algorithms, no AI**.

## The real input (checked 2026-11-10)
The user's source is a **scanned komuz songbook PDF** (`-_compress.pdf`, 70 MB, ~600 pages). The user says clean digital PDFs of this repertoire don't exist online, so this kind of file is what matters.
- Every page is one JPEG, **710 × 1070 px** (~85 dpi). No fonts, no vector music → there are no symbols to extract; everything must be read from pixels.
- Staff spacing is only **~7–8 px** (staff ≈ 30 px tall); noteheads ≈ 8 px. Low but readable after 2× upscaling.
- A thick **ornamental border** frames every page, plus a page number and occasional ornament drawings.
- Music: treble clef, key signatures (1–3 sharps seen), **frequent time-signature changes** (2/4, 3/4, 4/4, 5/8, 9/8…), repeat signs, bar numbers at line starts, **two voices on one staff** (komuz double-stops: upper voice stems up, lower/drone voice stems down), dotted rhythms, beamed eighths/sixteenths, slurs, ties, trills/mordents (~~), grace notes, section labels in Kyrgyz (e.g. "Орточо").

## Goals
- Read a chosen page range of a scanned book like this into the app's note format, offline, no AI.
- Melody = the upper voice (stems up / top note).
- Tell the user honestly how much to trust each result.

## Non-goals
- Handwritten music; skewed or curved phone photos (images still accepted, best effort).
- Keeping the lower/drone voice, lyrics, chord symbols, ornaments (trills/mordents ignored, grace notes dropped).
- Unfolding repeats (printed order, as today).
- Extracting symbols from vector PDFs (dropped from v1 — see Approaches).

## Anti-goals
- A confident-looking wrong melody: every result shows "read from a scan — check by ear" and how many bars don't add up.
- Breaking the existing MusicXML/MIDI/Claude flows or the shelf/tabs UI.
- Loading a 70 MB, 600-page PDF in a way that freezes or crashes a phone.

## Approaches
- A. Read from page images — **the whole job now.**
- B. Read music-font symbols from the PDF — **dropped for v1**: the user's real PDFs have none. Can be added later if digital PDFs turn up.
- C (user's original pick) = B then A. With B empty for this material, C reduces to A. Claude stays as an optional extra button where available.

## Design

### Picking pages
A 600-page book needs a page picker. After choosing a PDF: show the page count and a "Pages __ to __" input (max 10 pages per read) with a small preview of the first chosen page so the user can confirm it's the right song. pdf.js opens the file lazily (`disableAutoFetch`, `rangeChunkSize`) and renders only the chosen pages. Photos skip this step.

### Pipeline per page (runs in a Web Worker built from a Blob URL; progress "Reading page 3 of 5…"; Stop cancels)
1. Render the page at its native image size, upscale 2× (bilinear), greyscale, Otsu threshold.
2. Deskew (±2°) by maximising row-projection sharpness.
3. **Find staves**: horizontal run-length stats give line thickness and spacing `sp`; take 5-line groups with even spacing whose lines span a large part of the width. This naturally rejects the ornamental border and decorations. Melody staff = each staff (this book has one staff per system).
4. **Mask out** everything outside the staff band ±4 sp (border, page number, lyrics) except text just above the staff (section labels, handled by a simple Cyrillic-word blob → left as "Part A/B…" since we don't do OCR; see below).
5. Remove staff lines (keep pixels where the vertical run exceeds line thickness).
6. Connected components; classify relative to `sp`:
   - barlines (thin verticals spanning the staff; double/repeat variants with dots),
   - noteheads: filled vs hollow via fill ratio; attached stems (≥2.5 sp verticals) give **stem direction → voice** (up = melody, down = drone);
   - beams (thick slanted bars linking stem ends; count stacked beams at each stem), flags, augmentation dots, ties (thin curves joining same-pitch heads);
   - clef, key-signature sharps/flats, accidentals, rests, time-signature digits: template matching (normalised cross-correlation) against small templates drawn at runtime from a bundled OFL music font (Bravura subset), scaled to `sp`;
   - ignored: slurs, trill/mordent marks, bar numbers (small digits left of the first barline above the staff), grace notes (heads < 0.7 of normal size).
7. Build events left to right; **interpreter** (shared with nothing else, lives with the reader):
   - pitch from staff step + clef + key signature + accidentals until barline; ties merge;
   - duration from head type + beams/flags + dots (triplets: a "3" above a beamed group);
   - two voices: keep stems-up heads; where a beat only has a stems-down note (rare), keep it so the melody has no hole; double-stop on one stem → top note;
   - **bar check per time signature** (follows every change; first bar may be a pickup). Light auto-fix: if changing one note's length by ×2 or ÷2 makes the bar fit, do it. Count bars still off.
8. Output raw notes → existing `finishNotes()` / `autoSections()`. Sections: double bars and repeat signs start new parts (existing behaviour); Kyrgyz labels are not read in v1.

### Integration
- `readSheetFiles()` sends PDFs/images to the new reader; result `readBy:'scan'`, plus `badBars`, `pages`.
- Messages: drop "read by Claude"; say "Read from the scan in KomuzLab — check by ear. N bars don't add up."
- If Claude is available in this view, a secondary "Try with Claude instead" button on the result; never automatic.
- Shelf "Add a song": since every scan read is uncertain, it opens the Import tab's result screen with the song filled in instead of saving directly.
- `#omr-debug` in the URL draws detected staves, heads (coloured by voice), beams and read notes over the page.

### Done means
User's bar (2026-11-10): the reader is aimed at **this book**; it's done when **2–3 melodies from it** read well. Fixture set: 2–3 songs from the book, hand-transcribed from the page images. Target on those: ≥90% of melody pitches and ≥80% of durations right, bad bars flagged. Then stop.

## Left to the builder
Thresholds, template sizes, worker messaging, code layout inside the file, the font subset (OFL) and its size.
