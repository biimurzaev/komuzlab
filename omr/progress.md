# SDD ledger — plan: docs/superpowers/plans/2026-11-10-in-app-sheet-reader.md
Ruling: no git repo here (scratch folder) — no commits/worktree; ledger only — cost: no per-task diff history
Task 1: Ruling: fixtures = opening staves of 2-3 songs, not whole songs — songs span 2+ dense pages; hand transcription of full songs too costly — cost: accuracy measured on fewer bars
Task 3: Ruling: sp range in test 10-13 (measured ~11.5 after 2x), plan guessed 14-18 — cost: none
Task 2: Ruling: deskew range widened to ±5° (p60 is tilted ~1.25°+) and test now checks residual skew ≤0.25° instead of sign — cost: slower prep
Task 2: complete (tests: node --test test/pre.test.js → pass)
Task 3: complete (tests: node --test test/staff.test.js → pass)
Task 1: complete (fixtures mash.json p34 bars1-8, onkay.json p39 staves1-2; staves partial where unreadable)
Task 4: Ruling: no font templates; time-signature digits not recognised in v1 (digit() returns null) — merged/split digits at 85dpi unreliable, priority on notes — cost: no bar-length check against meter
Task 4: Ruling: hollow heads detected by grey centre (scan fills holes); stemless heads dropped (whole notes not read) — cost: whole notes missed (rare in this book)
Task 4: complete (tests: node --test test/symbols.test.js → 5/5 pass)
Task 5: complete (tests: node --test test/interp.test.js → 9/9)
Task 6: Ruling: sections returned as bar numbers (sectionBars) for the app autoSections instead of sec labels — reuses existing naming — cost: none
Task 6: complete (tests: node --test → 26/26; mash pitch 1.00 dur 0.98, onkay pitch 1.00 dur 1.00)
Task 7: Ruling: no #omr-debug overlay in the page — Node tools/debug.js covers tuning — cost: no in-app debug view
Task 7: Ruling: PDF read fully into memory (arrayBuffer) rather than range-loaded — simple; 70MB fine on desktop — cost: heavy on low-memory phones
Final: fixed busy row after Stop / stale runs overwriting (run token importRun) — verified in browser: new file during picker, Stop during opening
Final: fixed worker async failure now falls back to in-page reading
Final: fixed extra empty bar per staff — test trailing barline RED→GREEN, suite 27/27
Final: fixed null JPEG blobs and hidden result after a failed Claude read
Task 7: complete (browser: 603-page PDF opens in ~0.6s, page 35 and 40 read in ~1s, Stop works, MusicXML import still works)
Dracula: Ruling: phone screenshots/photos scaled to 710px wide; higher cutoff picked per page when it finds more staves; grand staff upper/lower via system line; bass clef; outlying notes folded to median±12 for scans — cost: octave folding changes accent notes
