# SDD ledger — plan: docs/superpowers/plans/2026-11-12-melody-core.md
Ruling: no git repo (scratch folder) — ledger only, no commits — cost: no diff history
Task 1: Ruling: chord token = melody note token {f,s,w,d,sl} + extra:[{f,s}] instead of {chord:[...]} — every existing isNote consumer keeps working — cost: none
Task 1: complete (tests: node --test core/test/*.test.js → 3/3)
Task 2: Ruling: test fixtures corrected (D5–D6 tune fits D·A·D only 2 octaves down; D4–D5 tune fits no E·A·E octave) — code behaviour matches spec — cost: none
Task 2: complete (tests: node --test core/test/*.test.js → 14/14)
Task 3: Ruling: mel stored in the account as objects {p,b,sec,sl} (melPack/melUnpack) — databases may reject nested arrays — cost: none
Task 3: Ruling: imports default chordMode melody; library/Dracula with chords default together — user chooses per song — cost: none
Task 3: Ruling: MIDI chords still reduced to top note — not in user sources — cost: MIDI chords lost
Task 4: Ruling: controls added with Task 3 (renderTabs needs them) — cost: none
Task 5: Ruling: combined Dracula saved in B2·A3·D3 (Si·La·Re) — one octave for the whole 20-half-step song exceeds D·A·D's 19 in positions 0.5–5; nearest middle-highest tuning — cost: user retunes string 3 for the combined song
Task 5: Ruling: Dracula section songs also re-saved in B2·A3·D3 — Verse/Intro (B3–D5/E5) fit no octave of D·A·D; the old app had transposed the Verse to another key — cost: string 3 tuned to B2
Task 5: Ruling: S3_COST raised 1.2→4 (open string 3 at 40%), chord notes on string 3 only open — user: avoid string 3 unless really needed — cost: more position changes in some songs
Task 5: Ruling: book tunings picked by fingering cost + 4×retuning distance (≤8) — the old nearest-first pick used string 3 heavily — cost: some unusual tunings (Ооган Re·Fa·Si♭, Токтогулдун Mi·Sol·Do)
Final: fixed page parseTab not switched to core (+ chords, 1/2 form) — core test 1/2 RED→GREEN, suite 18/18; page verified in browser
Final: fixed stale lastGood across tunings, oct saved for shown tab, old songs keep own fingering, octave reset on typing, failed openLib restores state — browser-verified
Final: minor (deferred): one misread far-off note can make a scan fit nowhere (no folding by design)
Final: minor (deferred): shelf cover/ruler for saved songs built from tab, ignoring chord tones
