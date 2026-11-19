# Neck play-along — design

Prototype: `spikes/neck-play.html` (throwaway; the look and the cameras were agreed on it).

## Intent

The tab says which finger and string; it does not show *where on the neck* the hand is. The user wants to watch a song played on a komuz neck drawn as if seen in 3D, slightly leaning, like the guitar play-along videos they shared: the place to press glows, the finger number floats over it, an arc shows where the hand goes next, and the tab (or the sheet) scrolls along the bottom. It is a play-along: the song plays at a tempo you can slow down so you can see how the fingers move. The komuz has no frets, so the position the hand is in matters more than on a guitar; the view shows it as a band across the neck.

## Goals

- A play-along view in Play mode for the song that is open, drawn on a realistic komuz neck in perspective.
- Show most of the neck, with zoom in and out; the camera follows the position in use.
- Each note: the press point glows on its string, the finger number floats above it, a dashed arc runs to the next note, the next two notes show as faint rings.
- The position in use is a soft band across the strings (frets w..w+3 of window w), with its name ("Position 1.5") floating above; the band glides when the position changes.
- Fret numbers 1–16 float along the far edge; the ones in the current position are brighter.
- Bottom strip: Tab or Sheet, scrolling past a fixed playhead in time with the music.
- Tempo control (slower and faster) for watching the fingers.
- Two cameras: **Across** (default: neck across the screen, nut top left) and **Up the neck** (body close in the bottom-right corner, neck rising to the top left). Switching glides.
- Ambient camera: while playing, the camera floats a little around its fixed angle and settles on pause. Not dizzy.

## Non-goals (now)

- Waiting for the player to play the right note before moving on (saved in `docs/future-features.md`).
- A true 3D model or a 3D library.
- Editing notes from this view.
- Chord tones on the neck beyond the melody note (the melody note is what moves the hand; see "left to the builder").

## Anti-goals

- Laggy on a phone, or the drift making it hard to read.
- Blurry or tilted numbers: numbers and labels are always upright and sharp.
- A view that disagrees with the tab (another finger, string or position than the tab shows).

## Constraints

- Single file `komuzlab.html`, works offline, no new libraries. Core logic stays DOM-free in a new `core/neckview.js` (UMD, node:test), embedded with `core/tools-embed.js` like the other cores.
- Komuz facts the app already uses: strings 1–3 (1 farthest from the face, drawn at the top/far side), window w = semitone under the index finger, frets w..w+3, windows up to 11, reach 14 above the open string, position names from `KCore.POSNAME`, painted dots at `KCore.NECK_DOTS` (2, 4, 5, 7, 9, 13).
- The view follows the existing tab exactly: it reads the same notes Play mode plays (`staffNotes`: finger, string, window, pitch, length, slide) — never refits the song.
- `prefers-reduced-motion`: no drift, no glides (jumps), no dash animation.
- Canvas drawn at device pixel ratio (max 2). Smooth on a mid-range phone.

## Approaches

1. **Flat neck tilted with CSS** — reuse today's flat neck SVG and tilt it. Cheapest, but numbers tilt and blur and zoom stretches. Rejected (anti-goal: blurry numbers).
2. **Neck drawn in perspective in code (picked)** — a small camera (look-at + perspective + roll) projects neck points to the screen and a 2D canvas draws the shapes; numbers are drawn upright at projected points. Sharp at any zoom, zoom = camera distance, projection is testable.
3. **Photo of a real neck with marks over it** — most realistic, but one fixed angle, blurry when zoomed, makes the file much bigger. Rejected.

## What the user decided

- Approach 2. Drawn realistic neck, not a full 3D render.
- Look: the "studio" komuz the user sent — warm reddish-brown neck with grain and sheen, silver nut, wooden pegs on the head, small white dots, the neck flaring into dark wood with the ram's-horn (кочкор мүйүз) inlay over a light spruce top, pear-shaped body with bridge and tailpiece; charcoal studio backdrop.
- Dots are small white dots (not the light columns of the flat neck), between strings 2 and 3 — taken from the user's photo, to confirm on a real komuz.
- Two cameras, Across by default. Zoom from most of the neck (with the top of the body) to about four positions.
- Ambient float while playing.
- Strip: Tab or Sheet.
- Tempo control.

## Design

### Where it lives (my call)
"Play mode" in this doc means the **Play screen** (`#/play`, the tab player with Whole / Section / Loop / Line by line), not the touch-instrument overlay at `#/play-mode`.

A **Play along** button on the Play screen opens the view full-screen over it, with its own single-segment route `#/play-along` (the router only takes single segments), so Back closes it. Opening it stops any tab playback on the Play screen; closing it stops the view's playback. Controls in one bar: Play/Pause, Tempo (starts from the Play screen's tempo; changing it here changes it there too), Zoom, Camera (Across / Up the neck), Show (Tab / Sheet), Section (Whole song or one section) and Loop. Camera, zoom and strip choice are remembered on the device.

### Playback (my call)
The view has **its own small scheduler** instead of reusing `playRange`, because `playRange` schedules a whole range up front at one tempo and can only stop. The view's scheduler:
- runs as its own Transport owner (`along`), so starting it stops anything else and Stop silences it;
- keeps a clock in beats, schedules only a short time ahead (about 0.2 s), and reads the tempo every step, so **tempo changes take effect while playing**;
- **Pause keeps the place** and Play resumes from it; Stop/Restart goes back to the start of the song or section;
- plays every note with the same sound functions the Play screen uses (`pluck`, `glide` for slides on the same string, chord tones `ex`, swing timing), so a song sounds the same as on the Play screen.

The Play screen's own playback is not changed. Line-by-line repeats are not offered in the view.

When stopped, the view shows the first note of the song or section with its band. No seeking by dragging the strip (later, maybe).

### `core/neckview.js` (DOM-free)
- Geometry: press point of semitone o = `L·(1−2^(−o/12))` (L = 100), a finger sits just behind it; open strings glow at the nut. Fingerboard half-width and string spacing widen slightly toward the body; the neck joins the body at about semitone 13.
- Camera: `{target, distance, yaw, pitch, roll, lens, centre}` → `project(x,y,z)` returning screen x, y and scale; points behind the camera clamp instead of flipping.
- Views: presets for Across and Up the neck (values from the prototype), blend between two presets by t, zoom → distance and target (whole neck ↔ the window in use), ambient offsets as a function of time (small sums of slow sines, amplitude 0 when paused).
- Timeline: from the played notes, at time t → current note, next notes, current window, band edges (eased), and for the strip each note's x from its beat.
- Sheet strip layout (my call: **the same notation as the Play screen's sheet**, so the two never disagree): treble clef with the "8", written an octave above the sounding pitch, spelled the way the Play screen spells (`writtenDia`), ledger lines, stem direction, notehead by length, bar lines from the song's time signature (`songTs`, 4/4 when none). The spelling helper moves into the core (or the strip calls the page's one) rather than being written twice.

### The page
- One `<canvas>` for the neck, one for the strip, redrawn each animation frame only while the view is open and visible.
- The note in hand and the strip position come from the view's own beat clock (above), read against the audio clock, so the picture and the sound stay together.

### Tests
- Projection: a point on the camera's axis lands on the screen centre; nearer points are larger; roll rotates around the centre; behind-camera points do not flip.
- Geometry: press points grow toward the body and match the octave at 12; dots at NECK_DOTS.
- Timeline: at a beat inside note i, current = i and next = i+1..i+2; window and band follow the note's window; open strings map to the nut.
- Strip: x of a note = playhead + (beat − now)·px; sheet steps and accidentals equal the Play screen's sheet for the same notes.
- Scheduler: pause at beat b then resume plays the next note at b, not from the start; halving the tempo mid-song doubles the gap to the next unscheduled note; nothing is scheduled more than the lookahead ahead.
- The view's finger, string and window equal the tab tokens for Attack and Für Elise (anti-goal: never disagree with the tab).
- Reduced motion: ambient offsets are 0.

## Left to the builder

- Exact colours, grain, the ram's-horn shape (the prototype's curls are rough; make them read as the inlay in the studio photo), sizes and easing.
- Whether chord tones (`ex`) get a small secondary glow.
- How the sheet strip draws rhythm beyond noteheads and stems (beams, flags, ties) — at least bar lines.
- Phone layout details of the control bar.
