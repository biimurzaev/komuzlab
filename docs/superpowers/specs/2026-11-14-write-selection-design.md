# Write editor — range selection, clipboard, transpose — design

Date: 2026-11-14. User waived confirmations; decisions not quoted are the designer's.

## User's words (condensed)
"When you edit songs or write on the laptop with the mouse, start from outside the bars and select a part, then copy and paste, so repeating sequences can be selected, copied and pasted. The same with the keyboard: the line you move with the arrows — choose with Shift, and copy, paste, Ctrl+Z, Ctrl+X, all that. And move the notes: zoom in, choose 4 notes and slide them a semitone or a tone down."

## Behaviour
**Selection = a contiguous range of events** in score order (from event A to event B, possibly across bars), shown highlighted (notes tinted accent, a soft band behind them). The existing single-note selection is the 1-event case.

Mouse (laptop):
- Press on empty staff space (between/outside notes, also left margin or above/below the staff) and drag: a selection band follows the pointer; on release, every event whose notehead x lies between start and end (across lines, in reading order) is selected. A press on a notehead keeps today's behaviour (select / drag to repitch, see below).
- Shift+click a note: extend the range from the anchor to that note.
- Click empty space without dragging: clears the range and places the cursor there (today's behaviour).

Keyboard:
- Shift+← / Shift+→ extend/shrink the range from the cursor (anchor = cursor). Ctrl+A selects all. Esc clears.
- Ctrl+C copy, Ctrl+X cut, Ctrl+V paste, Delete/Backspace on a range = clear it, Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo/redo (every action one undo step).
- ↑ / ↓ with a range: semitone up/down. Shift+↑/↓: a whole tone (2 semitones). Ctrl+↑/↓: octave. (Single-note behaviour changes the same way for consistency; the old "↑/↓ = octave" mapping becomes Ctrl.)

Mouse transpose: drag a selected note vertically; the whole range moves by the same number of staff steps live (bubble shows the semitone offset, e.g. "−2"), released = applied. Plus a selection toolbar (appears when a range exists): Copy · Cut · Paste · −1 tone · −½ · +½ · +1 tone · Clear.

## Edit semantics (fixed bars stay fixed)
- **Cut / Clear**: the selected events become rests of the same lengths (bars stay full and in place), ties into/out of the range are dropped at the edges.
- **Paste**: overwrites forward from the cursor (or from the range start if a range is selected): the pasted events replace whatever sounds in that span, splitting notes/rests at the span's ends; crosses bar lines with ties exactly like entering notes at the end of a bar; extends the score with new bars if it runs past the end. Bars before/after are untouched. Pasted pitches keep their pitch; accidentals respelled for the target bars' key.
- **Copy** keeps an internal clipboard (survives screen changes in the session) and also writes a plain-text form to the system clipboard when allowed (failure ignored).
- **Transpose** by semitones: pitches move, spelled in the bar's key (sharps/flats per key, existing respell), ties preserved; rests untouched.

## Out of scope
Touch range selection beyond a "Select" toggle on the palette (tap first, toggle, tap last) — included minimal for phones; multi-voice; clipboard across browser tabs.

## Constraints
Same as before: single file, KScore core DOM-free and tested (`node --test core/test/*.test.js`), embedded with `node core/tools-embed.js komuzlab.html`; fixed-bar rule; saved songs unaffected; branch `write-selection`.
