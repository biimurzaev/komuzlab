# New Play mode (komuz neck in perspective) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the touch-instrument Play mode (`#/play-mode`) with the komuz neck drawn in perspective: press to play, open a song from the library inside it, play along with a live tempo, scrub a Tab/Sheet strip like a player.

**Architecture:** All math in a new DOM-free core `core/neckview.js` (KNeck: geometry, camera project/unproject, views, timeline, beat-clock scheduler, strip layout), embedded as `<script id="kneck">`. The page keeps one Play-mode overlay (`#play`) rebuilt around two canvases (neck, strip); drawing is ported from `spikes/neck-play.html`. Sound uses the page's existing `pluck`/`glide`; playback runs as Transport owner `along`.

**Tech Stack:** vanilla JS single file, Canvas 2D, Web Audio, node:test.

**Spec:** `docs/superpowers/specs/2026-11-19-neck-playalong-design.md`

## Global Constraints

- Single file `komuzlab.html`, offline, no new libraries. Cores embedded with `node core/tools-embed.js komuzlab.html`.
- Komuz facts: strings 1–3 (1 drawn at the far side), window w = frets w..w+3, windows ≤ 11, reach 14, `KCore.POSNAME`, dots at `KCore.NECK_DOTS` (2,4,5,7,9,13), drawn as small white dots between strings 2 and 3.
- A loaded song plays its existing tab exactly (finger, string, window, pitch, length, slide, chord tones); never refit.
- `prefers-reduced-motion`: ambient offsets 0, no glides, no dash animation.
- Canvas at device pixel ratio, max 2. Numbers always upright.
- Cameras: Across (`side`, default) and Up the neck (`rise`), preset values from the prototype (below).
- Pressing only: touch, mouse, keyboard. No Hold mode, no strum zone, no drag-slides.
- Wait for me is NOT built; leave one hidden menu row `#nmWait` for it.
- Tests: `node --test core/test/*.test.js` green. Commits end with a blank line + `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Branch `library`.

## Review Focus

1. A song with out-of-reach notes (`miss` entries in `staffNotes`) → the view advances time over them, plays and lights nothing for them, never throws (Task 2 test `timeline: miss notes keep their time, no event`).
2. Scrubbing past either end → clock clamps to 0 … song length; a seek while playing drops already-scheduled notes after the old place (Task 2 tests `seek clamps` and `seek drops queued`; page uses `Transport.cut()` in Task 4).
3. Entering Play mode while the Play screen is playing → that playback stops, nothing double-plays (Task 4 browser check, step 6).
4. A song with no playable notes (chords only, empty) → Play mode opens as the instrument, play controls hidden, no error (Task 4 test `timeline of [] is empty` + browser check).
5. Phone rotate / window resize mid-song → canvases resize, the song keeps its place (Task 3 browser check).

---

### Task 1: core/neckview.js — geometry, camera, views

**Files:**
- Create: `core/neckview.js`, `core/test/neckview.test.js`
- Modify: `core/tools-embed.js` (add `['kneck','neckview.js']` after `kcloud`, and the matching optional group in the replace regex)

**Interfaces:**
- Produces (KNeck, UMD `module.exports` / `self.KNeck`):
  - `L=100`, `JOINT` (≈ `pressX(13)+1.5`), `MAXO=16`
  - `pressX(o) → number` = `L*(1-2**(-o/12))`; `noteX(o) → number` = `o===0 ? -1.6 : pressX(o)-0.9`
  - `halfW(x) → number` = `3+0.012*x`; `stringZ(s,x) → number` = `(s-2)*(1.9+0.009*x)`; `dotZ(x)` = midpoint of strings 2 and 3
  - `VIEWS = {side:{yaw:.78,pitch:.95,roll:-.14,cx:.5,cy:.44,far:104,near:36,whole:34,lens:1.05}, rise:{yaw:1.0,pitch:.8,roll:-.05,cx:.46,cy:.48,far:100,near:40,whole:40,lens:1.1}}`
  - `blendView(a,b,t) → view` (each numeric field linear)
  - `ambient(t,amp) → {yaw,pitch,roll,dist}` offsets: yaw `amp*(.05*sin(.21t)+.025*sin(.53t))`, pitch `amp*.035*sin(.17t+1)`, roll `amp*.018*sin(.13t+2)`, dist factor `amp*.025*sin(.11t)`; all 0 when amp=0
  - `camFor({view,zoom,focusX,W,H,t,amp}) → cam` where `cam={tx,dist,yaw,pitch,roll,f,cx,cy,W,H}`; `tx = (1-zoom)*view.whole + zoom*focusX`; `dist=(view.far - zoom*(view.far-view.near))*(1+amb.dist)`; `f = max(min(W,1.6H), .95H)*view.lens`
  - `project(cam,x,y,z) → {x,y,k,zc}` (look-at from spherical yaw/pitch around `(tx,0,0)`, right = forward × up, perspective `k=f/max(zc,.5)`, roll about `(cx*W, cy*H)`)
  - `unproject(cam,sx,sy,y0=0.35) → {x,z}|null` (ray from camera through the screen point, hit the plane y=y0; null if parallel or behind)
  - `hitNote(cam,sx,sy) → {s,off}|null`: nearest string by |z−stringZ| within `0.6*(string gap)`; `off` = nearest of `noteX(0..MAXO)` to x; null when x < −4 or x > `noteX(MAXO)+2` or z outside the board

- [ ] **Step 1: Write the failing tests** in `core/test/neckview.test.js`:
  - `project: the target point lands on the centre` — `camFor({view:VIEWS.side,zoom:0,focusX:0,W:800,H:600,t:0,amp:0})`, `project(cam,cam.tx,0,0)` ≈ `(400,264)` (cx·W, cy·H) within 0.5 px.
  - `project: nearer is larger` — `k` at the point nearer the camera > `k` at the farther one.
  - `project: behind the camera does not flip` — a point 10 units behind gives finite x,y and `k ≤ f/0.5`.
  - `unproject inverts project on the string plane` — for both views and zoom 0 and 1, for x in {0,20,40}, z in {−2,0,2}: `unproject(cam, project(cam,x,.35,z))` ≈ `{x,z}` within 0.01.
  - `hitNote maps a press to string and semitone` — for s 1..3, o in {0,3,7,12}: `hitNote(cam, project(cam,noteX(o),.35,stringZ(s,noteX(o))))` deep-equals `{s,off:o}` in both views; a press far off the neck → null.
  - `geometry: octave at 12, grows toward the body` — `pressX(12)===50`; `pressX(o+1)-pressX(o)` decreases.
  - `ambient is zero at amp 0 (reduced motion)`.
  - `blendView at 0 and 1 returns the ends`.
- [ ] **Step 2: Run** `node --test core/test/neckview.test.js` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the Produces list in `core/neckview.js` (UMD like `core/melody.js`).
- [ ] **Step 4: Run** `node --test core/test/neckview.test.js` — Expected: PASS. Then `node core/tools-embed.js komuzlab.html` — Expected: `cores embedded: … kneck …`; `node --test core/test/*.test.js` — Expected: all pass.
- [ ] **Step 5: Commit** `core/neckview.js core/test/neckview.test.js core/tools-embed.js komuzlab.html` — "KNeck: komuz neck geometry, camera, views".

### Task 2: core/neckview.js — timeline, clock, strip

**Files:** Modify `core/neckview.js`, `core/test/neckview.test.js`.

**Interfaces:**
- Consumes: page `staffNotes` shape `{s,f,w,d,off,m,sl,sec,ex:[{s,f,off,m}],miss?}`; the page's `swT(b)` (swing map, passed in).
- Produces:
  - `timeline(notes,{swing:fn|null}) → {ev:[{i,b,d,s,f,w,off,m,sl,ex,sec}], len, secs:[{name,b}]}`: `b` = start in played beats (`swing?swing(raw):raw`), `miss` notes produce no `ev` but advance time; `secs` from `sec` labels.
  - `at(tl,beat) → {i,cur,next:[ev,ev],win}` — `cur` = last ev with `b ≤ beat` (or `ev[0]` before the start), `next` = following two, `win` = `max(cur.w,1)` (open strings keep the previous window).
  - `band(win) → {a,b}` = `{a:noteX(win)-1.1, b:noteX(win+3)+1.1}`
  - Clock (pure, immutable): `clock(bpm) → {playing:false,beat:0,t0:0,bpm,next:0}`; `beatAt(c,now)`; `play(c,now)`; `pause(c,now)`; `setTempo(c,now,bpm)` (rebase so the beat is continuous); `seek(c,tl,beat,now)` → clamps `0..tl.len`, sets `next` = first ev index with `b ≥ beat`; `due(c,tl,now,ahead=0.2) → {c, notes:[{i,when}]}` — every ev from `next` with `b < beatAt(c,now+ahead)`, `when = now + (b-beatAt(c,now))*60/bpm`, advancing `next`.
  - Strip: `stripX(b,beat,{ph,px}) = ph+(b-beat)*px`; `beatFromDrag(beat,dx,px) = beat - dx/px`; `snapSec(tl,beat,dir) → beat` (start of the previous section when dir<0 — the current one's start if more than 1 beat into it — or the next when dir>0; 0 / len at the ends).
  - Sheet: `writtenDia(m) → {dia,flat}` moved verbatim from `komuzlab.html:5652` (with its `LETTERS`, `FL`, `FA` tables); `staffStep(m,ref)` = `writtenDia(m).dia - ref`.
- [ ] **Step 1: Write the failing tests:**
  - `timeline: beats, sections, swing` — notes `[{d:1,…},{d:.5,…},{d:.5,…,sec:'B'}]` → `b` = 0,1,1.5; with `swing:swT` (copy `swT` from `komuzlab.html:5738` into the test) the third `b` = `swT(1.5)`; `secs` = `[{name:'B',b:…}]`.
  - `timeline: miss notes keep their time, no event` (Review Focus 1).
  - `timeline of [] is empty` — `{ev:[],len:0,secs:[]}`, and `at(tl,0).cur === null` (Review Focus 4).
  - `at: current, next two, window; open string keeps the window`.
  - `clock: pause at b then play resumes at b` — play at t=0, pause at t=2 (bpm 60 → beat 2), play at t=10: `beatAt` at t=10 is 2.
  - `clock: halving the tempo doubles the gap` — `setTempo` at t=1 from 120 to 60; next ev at beat 4 is due at `when` = 1 + (4−2)·1.
  - `clock: nothing beyond the lookahead` — `due` with ahead 0.2 returns only evs with `b < beatAt(now+0.2)`.
  - `seek clamps` — seek(−5) → 0, seek(len+9) → len (Review Focus 2).
  - `seek drops queued` — after `due` advanced `next` past index 3, `seek` to beat 0 resets `next` to 0 (Review Focus 2).
  - `strip: drag and snap` — `beatFromDrag(8,-60,30) === 10`; `snapSec` back from 1.5 beats into section B lands on B's start, from 0.5 beats in lands on the section before.
  - `writtenDia matches the page` — extract the page's `writtenDia` (with `LETTERS`, `FL`, `FA`) via `new Function` like `transport.test.js` does, compare for m = 40..80.
  - `the view agrees with the tab` — for the Attack fixture (`core/test/fixtures/songs`, the song titled "Attack") and Für Elise (`fixtures/lib.json`): fit with `KCore.fitMelody` in the fixture's tuning, build `staffNotes`-shaped notes from the toks (off = f===0?0:w+f−1), then every `timeline().ev` has the same `s,f,w,off` as its tok.
- [ ] **Step 2: Run** `node --test core/test/neckview.test.js` — Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the Produces list. Then in `komuzlab.html` replace the page's own `writtenDia` body with `const writtenDia=KNeck.writtenDia;` (keep `LETTERS` if other page code uses it).
- [ ] **Step 4: Run** `node core/tools-embed.js komuzlab.html && node --test core/test/*.test.js` — Expected: all pass.
- [ ] **Step 5: Commit** — "KNeck: timeline, beat clock, strip and sheet steps".

### Task 3: Play mode becomes the neck (instrument, cameras, pressing)

**Files:** Modify `komuzlab.html` (markup at `#play` ~line 1235, its CSS, the old Play-mode script `pLayout`/`pDraw`/pointer handlers/`pSetMode`/`openPlayMode`/`closePlayMode` ~lines 6683–6850).

**Interfaces:**
- Consumes: Task 1 (`KNeck.camFor`, `project`, `hitNote`, `VIEWS`, `blendView`, `ambient`, geometry); page `pluck(m,when,str)`, `tuning`, `KMAP`/`kbSeen` keyboard path (line 6300), `loadSamples`, wake lock, full screen, `leavePlayMode`.
- Produces: `NV` state `{view:'side'|'rise', zoom:0..1, show:'tab'|'sheet', names:bool}` saved in `lsGet/lsSet('komuz-nv')`; `nvFlash(s,off)` (lights a pressed spot ~0.6 s, shows its note name); `nvKick()` (request a frame); `nvDraw(tm)`; `#nvNeck` and `#nvStrip` canvases; `openPlayMode()` / `closePlayMode()` keep their names (the router calls them).

- [ ] **Step 1: Replace the `#play` markup**: stage with `<canvas id="nvNeck">`, a bottom `<div id="nvStripWrap"><canvas id="nvStrip"></canvas></div>` (hidden with no song), and one bar: Exit (`#pExit`, kept), Songs `#nvSongs`, Play/Pause `#nvPlay`, Tempo `#nvTempo` (40–160 step 5), Zoom `#nvZoom`, Camera segmented `[data-nvview=side|rise]` ("Across" / "Up the neck"), Show segmented `[data-nvshow=tab|sheet]`, Section `<select id="nvSec">`, Loop toggle `#nvLoop`, Full screen `#pFull` (kept), menu `#nvMenu` with "Note names" and "Real samples" checkboxes and the hidden row `#nmWait`. Use the app's existing icon sprite and button classes; dark studio stage colours as in the spike.
- [ ] **Step 2: Delete** the old Play-mode code and CSS that only served Tap/Hold/strum/settings sliders (`P.mode`, `pHolds`, `pStrike`, `pChordText`, `#pSet` and its handlers, `.pseg`, `#pTune`, `#pPos`). Keep `P.real` (samples) under the new menu.
- [ ] **Step 3: Port the drawing** from `spikes/neck-play.html` `draw()` into `nvDraw(tm)` using KNeck instead of the spike's local functions: backdrop, body with ram's-horn inlay (refine the curls to read like the studio photo), head and pegs, neck, white dots, nut, joint strip, bridge, tailpiece, strings, fret numbers 1–16 on the far edge, position band + label, glow, finger badge (clamped ≥ 18 px from the top), arc, next rings, pressed-spot flashes (with note name when `NV.names`). Camera eases between `VIEWS` on switch (`blendView`), `amp` eases 0↔1 with playing; `amp=0` and no dash animation under reduced motion. Animation frames run only while Play mode is open and something moves.
- [ ] **Step 4: Pressing.** Pointer down on `#nvNeck` → `KNeck.hitNote` → `pluck(tuning[s]+off,0,s)` + `nvFlash(s,off)`; several pointers at once. Keyboard: while Play mode is open, the existing keydown path plucks; add one call to `nvFlash(k.s,k.o)` there.
- [ ] **Step 5: Resize** — a `ResizeObserver` on the stage resizes both canvases at DPR ≤ 2 and redraws (Review Focus 5).
- [ ] **Step 6: Browser check** (preview `komuzlab`, `#/play-mode`, 375×812 and 1280×800): both cameras, zoom ends, a press on each string at 0/3/7/12 sounds the right note (read `tuning` + hit in console) and lights it, keyboard keys light spots, rotate/resize keeps the picture, no console errors. Screenshot both cameras.
- [ ] **Step 7: Run** `node --test core/test/*.test.js` (route and pwa tests still pass) and **commit** — "Play mode is the komuz neck in perspective: press to play, two cameras".

### Task 4: Play along in Play mode (song, clock, strip, scrub)

**Files:** Modify `komuzlab.html`.

**Interfaces:**
- Consumes: Task 2 (`timeline`, `at`, `band`, clock functions, `stripX`, `beatFromDrag`, `snapSec`, `staffStep`); page `staffNotes`, `player.swing`, `swT`, `pluck`, `glide`, `songTs`, `sections`, `Transport` (`start/stop/cut/is/timer`), `$('tempo')`.
- Produces: `nvSong` `{title, tl, tuning}` or null; `nvLoad()` (build from the current `staffNotes`); `nvStop()`.

- [ ] **Step 1: Load the current song on entry.** `openPlayMode()` calls `nvLoad()`: `nvSong = staffNotes.some(n=>!n.miss) ? {tl:KNeck.timeline(staffNotes,{swing:player.swing?swT:null}), …} : null`. With no song: hide `#nvStripWrap` and the play controls (Review Focus 4). Opening Play mode already calls `Transport.stop()` (keep it) so Play-screen playback stops (Review Focus 3).
- [ ] **Step 2: Playback** as Transport owner `along`: Play → `Transport.start('along', T=>T.onStop(nvStopped))`, then a 25 ms `T.timer` loop calling `KNeck.due(clock,tl,ac().currentTime)`; each due note: `glide` if the previous note on the same string had `sl`, else `pluck(m,when,s)`, plus `ex` chord tones with `pluck`. Pause → `clock=pause(…)` and `Transport.cut()`. Tempo input → `setTempo` live and mirror into `$('tempo')` / `#tempoVal`. Section select limits the range (seek to its start, stop or loop at its end); Loop wraps to the range start. At the song end without Loop: pause at the end.
- [ ] **Step 3: Neck follows the clock**: each frame `at(tl, beatAt(clock, ac().currentTime))` drives glow, badge, arc, rings, band (`band(win)` eased), and the camera `focusX` = centre of the band.
- [ ] **Step 4: Strip.** Tab: three string lanes, finger numbers at `stripX`, `[pos]` labels where the window changes, section names, playhead at `min(0.3W,160)`. Sheet: five lines, treble clef with "8", noteheads at `staffStep`, flats from `writtenDia`, ledger lines, stems, hollow heads for ≥ 2 beats, bar lines every bar of `songTs` (4 beats when none), the played note's finger+string under it. Same px per beat for both.
- [ ] **Step 5: Scrub.** Pointer drag on `#nvStrip`: on down remember `playing`, pause without sound; on move `seek(clock,tl,beatFromDrag(…))` (neck follows); on up: a flick (> 0.8 px/ms) → `seek` to `snapSec(tl,beat,−sign(v))`; then `Transport.cut()` and resume if it was playing (Review Focus 2).
- [ ] **Step 6: Browser check** at 375 and 1280: open Attack on the Play screen, start its playback, then enter Play mode → Play-screen playback stopped, Attack loaded (Review Focus 3); Play, change tempo mid-song (gaps change at once), Pause/Play resumes in place, drag the strip back and forth (neck follows, resumes), flick to the next section, Section + Loop, Tab/Sheet switch; open a chords-only song or a new empty song → instrument only, no errors (Review Focus 4). Compare the strip's finger/string with the Play screen tab for the first two lines.
- [ ] **Step 7: Run** the suite and **commit** — "Play mode: play along with live tempo, Tab/Sheet strip you can scrub".

### Task 5: Library inside Play mode

**Files:** Modify `komuzlab.html`.

**Interfaces:**
- Consumes: Task 4 `nvLoad()`; page `myAll()`, `LIB`, `KLib.searchLocal`, `openLib(sg)` / `openSaved(sg,{stay:true})` (they set `staffNotes` for the Play screen), `coverArt`/row helpers if reused.
- Produces: `#nvLib` sheet, `nvPick(it)`.

- [ ] **Step 1:** `#nvSongs` opens `#nvLib`, a sheet over the stage: a search box and one list — My songs (`myAll()`, newest first) then Built-in (`LIB`) — each row title + tuning name; filtered with `KLib.searchLocal` on `q`. Esc or a tap outside closes it.
- [ ] **Step 2:** `nvPick(it)`: stop `along`; `it.kind==='lib' ? openLib(it.src) : openSaved(it.src,{stay:true})` **without** leaving `#/play-mode` (pass whatever option keeps the route, or restore it after; check `openSaved` for `setView` calls); then `nvLoad()`, close the sheet, show the first note lit. If `openLib` returns `false`, keep the sheet open.
- [ ] **Step 3: Browser check** (375 and 1280): open Play mode with no song, pick Für Elise from Built-in → loads at once, plays; pick a saved song → loads in its tuning; Back/Exit still leaves Play mode to the Play screen with that song open; search narrows the list.
- [ ] **Step 4:** Run the suite and **commit** — "Play mode: open songs from the library without leaving it".

### Task 6: Final review and publish

- [ ] Full suite green; whole-branch review against the spec and Review Focus; browser pass at 375×812 and 1280×800 in light and dark app themes (the stage stays dark).
- [ ] Remove nothing from `spikes/` (the spec points to it); update `docs/future-features.md` "Play-along that waits for you" to say it lives as the hidden `#nmWait` switch in Play mode.
- [ ] Publish the artifact (same file path as earlier publishes of `komuzlab.html`, which redeploys the same URL) and commit.
