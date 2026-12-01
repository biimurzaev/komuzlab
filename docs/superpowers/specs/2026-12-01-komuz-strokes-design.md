# Strokes (шилтеп) and passage-aware fingering

**Why.** KomuzLab is for complete beginners and for komuz players building their own library. Plucking single notes is enough for easy tunes, but the native küüs in the songbook are played with strokes: the right hand strums down (∨, ↓) and up (∧, ↑), and the strokes carry the rhythm. Without them a learner can't play the harder küüs the way they sound.

**What we learned (from the theory chapter, pages 66–85, and the user's marks on Маш камбаркан bars 5–9).**
- A stroke hits **all three strings**, with more attack and volume than a pluck. The melody note is the fretted string; the other two ring open, or are damped (буул) when they would clash.
- **Direction follows the rhythm grid.** The hand keeps moving at the passage's smallest note value. A note on an even step of that grid is ↓ and one on an odd step is ↑. In 16ths: 1/8 + 1/16 + 1/16 = ↓↓↑ and two 8ths = ↓↓. In a passage with no 16ths the grid is 8ths, so 8th pairs are ↓↑ (Чоң кербез), and quarters and longer notes are ↓.
- **Slurred notes get no stroke** (the left hand sounds them).
- **Thumb strokes** ⊔ ⊓ exist in the book, but the app uses only ↓ and ↑ (user decision: they are enough and intuitive). Long-short-short is ↓↓↑.
- **Терип (pizzicato)** is a different way of playing: the index plucks single notes, mostly upwards. A терип passage gets one label, not arrows.
- **Players minimise hand movement**: they stay in one position (тоом) through a passage, change at rests, long notes or phrase ends, and avoid string 3.

**Goals**
1. Every note in a strummed passage can carry a stroke: ↓, ↑ or none.
2. Songs without marks get **guessed** strokes from the grid rule, labelled "guessed" like the songbook's "not checked by ear". A person can confirm or change any stroke.
3. A stroke sounds like a stroke: all three strings, swept in its direction, louder.
4. **Optional in-between strokes**: off by default. When on, the app adds the strokes a player keeps going between the written notes (for example open-string ↑ on the empty grid steps), drawn lighter and labelled "added". The written notes never change.
5. Fingering changes position at breaks rather than inside a quick passage, and in strummed passages prefers fingerings where the open strings that ring fit, else marks the string to damp.

**Non-goals.** Reading ∨ ∧ from scanned sheets (a later step: the songbook has none, and the marks are tiny). Vibrato, tremolo, harmonics and glissando marks (they need recordings of each). Bass komuz.

**Anti-goals.** No synthetic sound: strokes use only the recorded komuz samples. Never alter the written notes when guessing or filling. A guessed stroke must never look like a confirmed one.

**Approaches**
1. **A stroke layer on the song (picked).** Each note may carry a stroke; a song-level setting says the style per section and whether in-between strokes are on. Guesses and fill strokes are computed when shown or played. Clean to undo, guesses never mix with the tune; playback, the tab, Learn and the editor each learn the layer.
2. Write guessed strokes into the song as real notes. Simpler, but mixes guesses into the tune and is messy to turn off or edit around.
3. Read ∨ ∧ from scans first. Most faithful, but nothing ships until the scan reader handles tiny marks, and unmarked songs get nothing.

**Design**
- **Data (builder check: songs store `mel`, `score` and sometimes `tab`).** Confirmed strokes live in a song field `strokes: [{i, st}]` keyed by `mel` index, so `mel`, the sheet and old songs stay as they are. `st` is `'d' | 'u'`. Guesses are never stored: they're computed. In tab text a stroke is a mark after the duration and slide: `↓ ↑`, with `?` when guessed (`1²,↓?`). `parseTab` and `tokText` round-trip the marks and `damp`. A stroke on a chord token applies to the whole token, and the top note is the melody. *(My call.)*
- **Song settings.** `strokeStyle: { [sectionName]: 'shiltep' | 'terip' | 'pluck' }` plus `strokeFill: false`. Sections are the existing `sec` labels, and a section runs until the next one; `'*'` covers a song without sections. Existing songs default to `'pluck'` (today's behaviour). Songbook küüs and imports default to `'shiltep'`.
- **Guess rule** in `core/` (pure, tested): `guessStrokes(mel, beatsPerBar, style)`. Grid = the smallest note value in the section (16th or 8th, never finer than 16th). Steps are counted from cumulative beats from 0, with the bar length taken from the sheet. Even step ↓, odd ↑. Slurred notes and терип sections get none. `mel` has no rests: durations already advance the grid.
- **Sound.** Extend the existing `strum` (22 ms between strings, built on `pluck`) with a direction and a volume per string: ↓ plays string 3 to 1, ↑ plays 1 to 3. The melody string is louder and the open strings softer; damped strings are skipped. The whole stroke is louder than a pluck. `pluck` cuts the previous note on the same string, which is right for a stroke, since a real stroke re-strikes that string. Only recorded samples are used.
- **Tab and Learn.** Arrows sit above the notes. Guessed arrows are paler, added in-between strokes paler still. Терип sections show the word терип once. Learn gets short lessons on ↓↑, ↓↓↑ and ↓↑↓↑ before songs that use them, plus a toggle for in-between strokes.
- **Editor.** A note's hold menu gets ↓ ↑ / none, and confirming clears "guessed". A section can be set to шилтеп, терип or pluck.
- **Fingering.** In `finger` (used by `fitMelody`), and also in its twin `fingerCost` for the phrase-break part, a position change costs less after a rest, a note of a quarter or longer, or a section start, and more between notes shorter than a quarter. In шилтеп sections, an open string that rings against the melody note (a semitone or tritone clash) costs a little. If it still wins, the token gets `damp: [string]`, and the tab shows a small "damp" mark on that string. The clash cost goes in `finger` only, not in the tuning ranking. *(My call: it keeps tuning suggestions fast.)*

**Left to the builder.** Exact cost numbers (tuned on the songbook so existing fits don't get worse), the arrow drawing and colours within the current tab style, and the timing between strings in a stroke, which must be checked by ear with the user.

**Decided.** Strokes are built from the recorded single plucks (three strings, a few ms apart, louder); no separate stroke recording is needed. Only ↓ and ↑, no thumb marks.
