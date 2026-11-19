# New Play mode: the komuz neck in perspective — design

Prototype: `spikes/neck-play.html` (throwaway; the look and the cameras were agreed on it).

## Intent

The tab says which finger and string; it does not show *where on the neck* the hand is. The user wants a komuz neck drawn as if seen in 3D, slightly leaning, like the guitar play-along videos they shared: the place to press glows, the finger number floats over it, an arc shows where the hand goes next, and the tab (or the sheet) scrolls along the bottom like a player. The komuz has no frets, so the position the hand is in matters more than on a guitar; the view shows it as a band across the neck.

This view **becomes Play mode** (`#/play-mode`), replacing the current touch-instrument Play mode, which the user finds raw. With no song open it is the instrument: press the neck to play. Open a song from the library inside Play mode and it loads straight away, ready to play along and learn.

## Goals

- **Play mode is this view.** Entering it with no song: the komuz to play by pressing (touch, mouse, keyboard). Entering with a song open elsewhere in the app: that song is loaded (my call).
- **Library inside Play mode.** A Songs button opens the library over the neck; tapping a song closes it and loads the song at once (first note lit, strip ready).
- **Play along.** Play/Pause with a tempo you can slow down or speed up while playing. Pause keeps the place.
- **Scrub like a player.** Drag the tab/sheet strip left or right to rewind or move ahead; the neck follows while dragging; playback continues from where you let go. A flick snaps to the start of the previous or next section (my call).
- **Neck drawing.** Most of the neck visible, zoom in and out; the camera follows the position in use. The press point glows on its string, the finger number floats above it, a dashed arc runs to the next note, the next two notes show as faint rings. The position in use is a soft band across the strings (frets w..w+3 of window w) with its name ("Position 1.5") above; the band glides when the position changes. Fret numbers 1–16 float along the far edge, brighter in the current position.
- **Bottom strip:** Tab or Sheet, scrolling past a fixed playhead in time with the music.
- **Two cameras**, a switch in the mode: **Across** (default: neck across the screen, nut top left) and **Up the neck** (body close in the bottom-right corner, neck rising to the top left). Switching glides.
- **Ambient camera:** while playing, the camera floats a little around its fixed angle and settles on pause. Not dizzy.

## Non-goals (now)

- **Wait for me** (the song waits until you play the right note). It will be a switch inside this Play mode, built next as its own step (scheduled; see `docs/future-features.md`). This build leaves room for the switch in the menu but does not show it.
- Hold mode and strumming on the body from the old Play mode (dropped by the user). Slides by dragging along a string are not in this build either (the user asked for pressing only).
- A true 3D model or a 3D library. Editing notes from this view.

## Anti-goals

- Laggy on a phone, or the drift making it hard to read.
- Blurry or tilted numbers: numbers and labels are always upright and sharp.
- A view that disagrees with the tab (another finger, string or position than the tab shows).

## Constraints

- Single file `komuzlab.html`, works offline, no new libraries. Core logic DOM-free in a new `core/neckview.js` (UMD, node:test), embedded with `core/tools-embed.js` like the other cores.
- Komuz facts the app already uses: strings 1–3 (1 farthest from the face, drawn at the far side), window w = semitone under the index finger, frets w..w+3, windows up to 11, reach 14 above the open string, position names from `KCore.POSNAME`, painted dots at `KCore.NECK_DOTS` (2, 4, 5, 7, 9, 13).
- A loaded song plays its existing tab exactly (finger, string, window, pitch, length, slide, chord tones) — never refits it.
- `prefers-reduced-motion`: no drift, no glides (jumps), no dash animation.
- Canvas drawn at device pixel ratio (max 2). Smooth on a mid-range phone.
- What the old Play mode does that stays: real samples (`loadSamples`), keeping the screen awake, full screen, note names on the neck, the route `#/play-mode` and its Exit.

## Approaches

1. **Flat neck tilted with CSS** — cheapest, but numbers tilt and blur and zoom stretches. Rejected (anti-goal).
2. **Neck drawn in perspective in code (picked)** — a small camera (look-at + perspective + roll) projects neck points to the screen; a 2D canvas draws the shapes; numbers are drawn upright at projected points; the same projection inverted turns a press on the screen into a string and a semitone. Sharp at any zoom, testable.
3. **Photo of a real neck with marks over it** — most realistic, but one fixed angle, blurry when zoomed, much bigger file. Rejected.

## What the user decided

- Approach 2. Drawn realistic neck, not a full 3D render.
- Look: the "studio" komuz the user sent — warm reddish-brown neck with grain and sheen, silver nut, wooden pegs on the head, small white dots, the neck flaring into dark wood with the ram's-horn (кочкор мүйүз) inlay over a light spruce top, pear-shaped body with bridge and tailpiece; charcoal studio backdrop.
- Dots are small white dots, between strings 2 and 3 — taken from the user's photo, to confirm on a real komuz.
- Two cameras, Across by default; zoom from most of the neck (with the top of the body) to about four positions; ambient float while playing.
- Strip: Tab or Sheet, scrollable like a player.
- This view replaces Play mode; library inside it; pressing only (touch, mouse, keyboard); Hold and strumming dropped.
- Wait for me: later, as a switch inside Play mode.

## Design

### Play mode (replaces the old overlay)
The `#/play` + `#/play-mode` split stays: the Play screen (`#/play`, the tab player with Whole / Section / Loop / Line by line) is unchanged; `#/play-mode` opens the new view full-screen. The old Play mode's canvas, Tap/Hold switch, strum zone and its settings that no longer apply (Hold, strings flip if it no longer makes sense) are removed.

One control bar: Songs (library), Play/Pause, Tempo, Zoom, Camera (Across / Up the neck), Show (Tab / Sheet), Section (Whole song or one section) and Loop, plus Full screen and Exit. With no song loaded, the play controls and the strip hide. Camera, zoom and strip choice are remembered on the device. A small menu holds the rest (note names, real samples) and later the Wait for me switch.

### Playing the komuz by pressing
- Touch or mouse: a press on the neck is turned into string + semitone by inverting the projection onto the fingerboard plane; the nearest string within a tolerance wins; the semitone is the nearest press point (open string near the nut). It sounds with the existing `pluck` and lights that spot (glow + note name) for a moment. Several fingers can press at once.
- Keyboard: the existing computer-keyboard mapping (the keycaps the flat neck shows) plays the same notes and lights the same spots.
- Pressing works with or without a song loaded, and while a song is paused.

### Library inside Play mode (my call)
The Songs button opens the existing library list (search, shelves) as a sheet over the neck. Picking a song loads its tab in its saved tuning (the same as opening it on the Play screen) and closes the sheet. Built-in melodies too.

### Playback (my call)
The view has **its own small scheduler** instead of reusing the Play screen's `playRange` (which schedules a whole range up front at one tempo and can only stop):
- its own Transport owner (`along`), so starting it stops anything else and Stop silences it;
- a clock in beats; schedules only a short time ahead (about 0.2 s) and reads the tempo every step, so **tempo changes take effect while playing**;
- **Pause keeps the place**; Play resumes from it; Restart goes to the start of the song or section;
- **seek**: dragging the strip moves the clock (no sound while dragging); letting go resumes if it was playing;
- plays every note with the same sound functions the Play screen uses (`pluck`, `glide` for slides on the same string, chord tones `ex`, swing timing), so a song sounds the same.

### `core/neckview.js` (DOM-free)
- Geometry: press point of semitone o = `L·(1−2^(−o/12))` (L = 100), a finger sits just behind it; open strings glow at the nut. Fingerboard half-width and string spacing widen slightly toward the body; the neck joins the body at about semitone 13.
- Camera: `{target, distance, yaw, pitch, roll, lens, centre}` → `project(x,y,z)` returning screen x, y and scale; points behind the camera clamp instead of flipping. `unproject(sx,sy)` → point on the fingerboard plane → `{s, off}` or null.
- Views: presets for Across and Up the neck (values from the prototype), blend between presets by t, zoom → distance and target (whole neck ↔ the window in use), ambient offsets as a function of time (small sums of slow sines, 0 when paused or reduced motion).
- Timeline: from the song's notes, at beat b → current note, next notes, current window, band edges (eased); strip x of each note; beat from a strip drag (inverse); section starts for the flick snap.
- Scheduler logic (pure): given the clock state and tempo, which notes to schedule now and when.
- Sheet strip layout: **the same notation as the Play screen's sheet** (treble clef with the "8", written an octave above the sounding pitch, spelled as `writtenDia` spells), ledger lines, stems, notehead by length, bar lines from the song's time signature (`songTs`, 4/4 when none). The spelling helper moves into the core rather than being written twice.

### The page
- One `<canvas>` for the neck, one for the strip, redrawn each animation frame only while Play mode is open and visible (and only when something moves when idle).
- The note in hand and the strip position come from the view's beat clock, read against the audio clock, so the picture and the sound stay together.

### Tests
- Projection: a point on the camera axis lands on the screen centre; nearer points are larger; roll rotates around the centre; behind-camera points do not flip; `unproject(project(p))` returns p on the fingerboard, and a press maps to the right string and semitone in both cameras.
- Geometry: press points grow toward the body and match the octave at 12; dots at NECK_DOTS.
- Timeline: at a beat inside note i, current = i and next = i+1..i+2; window and band follow the note's window; open strings map to the nut; strip drag of d px moves the clock by d/px beats; a flick lands on a section start.
- Scheduler: pause at beat b then resume plays the next note at b; halving the tempo mid-song doubles the gap to the next unscheduled note; nothing is scheduled beyond the lookahead; a seek drops what was scheduled after the old place.
- Strip: sheet steps and accidentals equal the Play screen's sheet for the same notes.
- The view's finger, string and window equal the tab tokens for Attack and Für Elise.
- Reduced motion: ambient offsets are 0.

## Left to the builder

- Exact colours, grain, the ram's-horn shape (the prototype's curls are rough; make them read as the inlay in the studio photo), sizes and easing.
- Whether chord tones (`ex`) get a small secondary glow.
- How much rhythm the sheet strip draws beyond noteheads, stems and bar lines (beams, flags, ties).
- Phone layout of the control bar and the library sheet.
