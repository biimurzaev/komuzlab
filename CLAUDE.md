# KomuzLab: quick start

Read this first; don't re-read the whole codebase. Learn and play the **komuz** (3-string Kyrgyz lute): song library, komuz tabs with finger colours, sheet music, tuning finder, a sheet editor (Write) with hum-to-notes, and a 3D play-along. One self-contained page (`komuzlab.html`, ~1.1 MB) that works offline (PWA) and as a claude.ai artifact. Owner: GitHub `biimurzaev/komuzlab` (public).

## Build and test
- **Never edit `komuzlab.html` by hand.** Edit `src/`, `core/` or `omr/`, then `node tools/build.js` (inlines `<!--@include ...-->` from `src/komuzlab.html`).
- Tests: `node --test core/test/*.test.js` (~357, ~5 s). One test fails if the page isn't rebuilt. The hum "fast" test can fail when the CPU is busy; rerun.
- Preview: `.claude/launch.json` server `komuzlab`, port 5173, open `komuzlab.html?v=N#/songs`. Check phones at 375x812.
- Site for GitHub Pages: `node tools/build-site.js` -> `site/`.

## Layout
- `src/app/NN-*.js`: page code, concatenated in order. 01 setup (state, `tuning={1,2,3}` MIDI), 02 audio (recorded samples `KSAMP`, `pluck`, `glide`, `strum`, **Sound modes** Pluck/All strings/Strings 1+2 + `stroke()`), 03 neck & chords, 04 Tab view (staff/tab bars, "Where your fingers go" heatmap, `playRange`), 05 melodies & tuner, 06 songs & account, 07 analyzer & sheet import (OMR), 08 3D Play mode (`nvSound`), 09 library/Books (shelves, songbook row, sharing, reports, plays), 10-12 Write (sheet editor), 12b phones ≤767 px (Books page `bk*`, Learn's play bar and big play view `lp*`), 13 router (`#/songs`, `#/play`, `#/chords`...), 14 hum.
- `src/body.html`, `src/styles.css`, `src/pwa.js`, `src/launch.js` (Home/intro).
- `core/` (DOM-free, Node + page): `melody.js` (tab parse/print, **Toom** fingering, `fitMelody`, `recommendTunings`), `score.js` (sheet model), `tablayout.js`, `library.js` (ease, search), `neckview.js` (3D geometry), `hum.js`, `cloud.js` (Supabase + offline outbox + fake backend for tests).
- `omr/omr.js`: sheet reader for scanned staffs. `core/build-songbook.js` builds `songbook.json` from the PDF page images (`komuz-book-contents.md` = table of contents).
- `songbook.json`: 239 traditional küüs, marked "not checked by ear"; loaded when Books opens.
- `supabase/schema.sql` (+ `SETUP.md`): tables, RLS, `plays` + admin view `song_plays`.
- Design notes: `docs/superpowers/specs/*.md` (latest: `2026-12-01-komuz-strokes-design.md`, `2026-12-01-song-library-design.md`).

## Komuz model
- Strings 1..3, MIDI per string; string 1 farthest from the face. Tuning label `tuningName` reads string 3 · 2 · 1 (e.g. Mi · Si · Sol = {1:55,2:59,3:52}).
- Tab token `finger^string` (e.g. `3²`), `[pos]` sets the window; window w = semitone under finger 1, fingers cover w..w+3. Names: w1 "0.5", w2 "1", w3 "1.5", w4 "2", w5 "3", w7 "4", w9 "5", else "+w". Sounding offset = w+f-1 (f=0 open).
- Safe max string pitch Si (B3, 59); a Do snapped a string. Reach up to window +11.

## Toom (fingering planner, `core/melody.js`)
DP over windows in `finger()` and its cost-only twin `fingerCost()` (tests assert they match; change both). Rules, by weight:
- **Fewest positions per song**: `fewPositions` retries inside every set of up to 4 windows, `POS_PEN=8` per position used.
- Jumps: `JUMP=10 + 0.1/step`; ×1.5 inside runs of 16ths (`brk`).
- High windows: `HIGHW` on arrival, ×`STAY=0.5` while staying. **Position 1 is home**: `HOME=0.1` per step away, per fretted note.
- String 3: fretted `S3_COST=2`; thumb (first two frets of the window) `S3_THUMB=0.5` only on notes ≥ a quarter.
- Reference test: Attack on Titan (`core/test/fixtures/songs/s1794560000000.json`) in Mi·Si·Sol -> Theme [4], Climb [+10], Second theme [1]. Measure changes across `songbook.json` (position changes, short visits) before/after any tweak, and re-finger the songbook tabs + that fixture's tab after changing costs.

## The user's rules (follow them)
- Only the **recorded komuz samples**, never synthetic/guitar-like sound; wait for samples, no fallback.
- Fingering: fewest positions and jumps, but ergonomics win (position 1 is easiest); one big jump > several small; a string-3 note (thumb on long notes) > moving. They rejected: a string-3 "drone" tuning pick, a same-finger string-hop penalty.
- Strokes (шилтеп): ↓ on even steps of the passage's finest grid, ↑ on odd (↓↓↑ = 1/8+1/16+1/16); a stroke hits all 3 strings, louder. Only ↓/↑, no thumb marks. Arrows on the tab, terip labels, stroke lessons: **wait for a komuz-teacher test**.
- Push to GitHub **only when asked**. Public copies must exclude recordings/inputs: `core/test/fixtures/hum`, `omr/fixtures/mash.json`, `omr/fixtures/onkay.json` (publish via a snapshot commit with those removed from the index).
- Don't download or run third-party code; give install commands instead. No confirmations for routine steps; be brief (tokens are limited). Commits end with a `Co-Authored-By:` line.

## Open items
- Let users change a phrase's position by hand in the tab (tap `[pos]`, re-finger that phrase, remember per song): designed in conversation, not built.
- Thumb mark (Б) and damp marks on the tab; arrows ↓↑ on the tab (teacher test first).
- Run the `plays` part of `supabase/schema.sql` in Supabase to turn on play counts.
- Rights to the songbook edition (transcriptions) are unknown; check before promoting it.
