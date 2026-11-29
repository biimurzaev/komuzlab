# KomuzLab: melody as the core, octave control, chords — design

## Why
Changing the tuning (e.g. Re·La·Re → Mi·La·Mi) makes single notes jump an octave. The cause: songs store only a tab, and when a tune doesn't fit, individual notes are folded by octaves, at import and again on re-tuning. The user wants the melody to stay intact: the whole tune may move, but notes never move one by one. Above position 5 the komuz "sounds like a bird chirp, not music", so the tune must stay in positions 0.5–5. The user also wants the 2–3 simultaneous notes in sheets kept, with a choice to simplify them or play them together, and a combined "Dracula" song (new intro + verse + refrain + chorus) to try it on.

## Decided with the user
- The melody (original pitches) is the fixed core. Only the **whole song** moves, and only by **octaves**. No single-note folding, anywhere.
- An **Octave −/+** control lets the user lower or raise the whole song.
- Range: positions **0.5 to 5**, never higher. Existing names 0.5, 1, 1.5, 2, 3 = 1, 2, 3, 4, 5 half-steps; new **4 = 7**, **5 = 9** half-steps.
- If the tune can't fit within 0.5–5 at any octave: say so plainly and suggest tunings where it fits.
- Kept from before: the middle string is always the highest; string 3 is used only when it can't be avoided.
- Chords: per song, **Melody only** (top note) or **Play together** (several notes at once on the komuz).
- New saved song **"Dracula"**: Intro (the 12-bar sheet) + Verse + Refrain + Chorus, sections named. The three section songs stay.

## Design
### Song model
A saved song gains `mel`: the original notes as events `[pitches[], beats, section?, slide?]`. `pitches` holds one note, or the chord tones (top note first is not assumed; the melody note is the highest). Plus `oct` (whole-song octave shift chosen by the user, or `null` = automatic) and `chordMode` ('melody' | 'together'). The tab is **always regenerated** from `mel` + `oct` + tuning + chordMode, on opening the song, changing tuning, octave or chord mode. Songs without `mel` (older ones, or hand-written tabs) derive `mel` from their tab's pitches the first time, then follow the same rules.

### Fitting (replaces fold logic in `fitSong` and the fallbacks in `renderTabs`)
- Candidate shifts: octave k ∈ {−3..+3} (or only the user's `oct` if set).
- Fingering: the existing DP (`fingerMelody`), windows 1..9 (position 5 max). Costs rise above position 3 (window > 5) so low positions win when possible. String-3 cost stays.
- Automatic octave = the cheapest k that fits. If none fits: no tab, a clear message, and tuning suggestions (searching only middle-highest tunings, same fitting rules).
- Octave −/+ outside the fitting range shows "doesn't fit at this octave" and keeps the previous tab visible.

### Chords
- **Melody only:** each event plays its highest pitch.
- **Play together:** each event plays its highest pitch plus as many other chord tones as fit **at the same time**: one note per string, fretted notes inside the current hand window with different fingers, open strings allowed, at most 3. Lower chord tones are added only if they don't force a position change; string 3 follows the usual avoidance. The fingering DP treats an event as one step whose placement is the melody note; extra tones are chosen per step from what the chosen window allows.
- Tab notation: notes of one event joined with `+`, duration suffix after the group: `1¹+0²,`. Parser, text/HTML output, staff (stacked dots on each string at one x), neck display and player (all notes plucked at once) support it.

### Import
- The "Fold into range" import option is removed; imports keep every note as written.
- MusicXML: keep chord tones in `mel` (today only the top note is kept).
- Scan reader: keep the chord heads that share the melody's stem as chord tones.

### Content
- "Dracula" built from hand transcriptions (with chord tones) of the intro, verse, refrain and chorus sheets. Tempo 120. Bar 4 fermata ("very long pause"): the E4 is held 2 extra beats.
- The 3 Dracula section songs are rebuilt the same way (with chord tones).
- The 4 book songs are re-read from the book pages so they get their unfolded notes.

## Non-goals
- Independent rhythms between voices (a held bass under a moving melody): a chord shares one length; a held lower note sounds with its first event only.
- Positions above 5.

## Left to the builder
Cost weights, how the octave/chord controls look (they sit with the Tabs view controls), migration details for older songs.
