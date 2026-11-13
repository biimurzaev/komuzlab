# Screens, fixes, style and launch — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox syntax.

**Goal:** Split KomuzLab into routed screens with a floating nav, make all playback stoppable, open songs in one tap, lay tabs out by whole bars with view options, restyle to the landing-page-design skill's visual system, and integrate the Fable launch screen.

**Architecture:** Same single file `komuzlab.html`. A small hash router shows one `<section data-screen>` at a time; existing view markup is moved into screens, not rewritten. A shared `Transport` owns every scheduled sound. Tab layout gets a pure `barsForSong(song) → bars[]` + `wrapBars(bars, perLine)` (DOM-free, node-tested) feeding a grid renderer. Visual system = CSS tokens + named text-style classes. Launch = `launch/launch.html` inlined (its `.kl-launch` style, root, module script; `window.KLLaunch`).

**Spec:** `docs/superpowers/specs/2026-11-14-screens-and-style-design.md`

## Global Constraints
- Single file `komuzlab.html`; publish to https://claude.ai/artifact/Rw1pq8vgdBChBXt6peUKfg without a `capabilities` field.
- External scripts only cdn.jsdelivr.net/npm, cdnjs, unpkg at exact versions; three@0.160.0 only when the launch screen mounts; VexFlow only when Write/sheet view needs it; Geist via Google Fonts.
- Saved song docs and `core/melody.js` fingering untouched; `node --test core/test/*.test.js` stays green; cores embedded with `node core/tools-embed.js komuzlab.html`.
- Every existing feature remains reachable (chords, tabs, sheet music view, write, import sheet/audio/MusicXML/MIDI, tuner, tuning picker, neck, play mode, songs shelf, add song, save/delete songs, export).
- 360–390 px phone: no horizontal scroll; desktop works.
- Git branch: `screens-style` from current `sheet-editor` HEAD; commit per task.

## Review Focus
1. Deep link / reload on any route restores the right screen and the current song.
2. Starting playback on one screen, switching screens → silence.
3. Songs with pickup bars or non-4/4 time lay out in whole bars without drifting.
4. A saved song from the db opens in Play with one tap, keeps tuning/tab.
5. Launch screen never blocks: route given → no launch; WebGL missing → painted fallback; "Skip intro" respected.

---

### Task 1: One transport for all sound + one-tap open
Files: komuzlab.html (audio section near `pluck`, shelf `hearItem`, Tabs play, chords play, Write play `wrPlay`, Play mode).
- `Transport` with `start(owner, scheduleFn)`, `stop()`, `onStop(cb)`, `owner`; tracks every AudioNode/timer it schedules and cancels them on stop (stop sources at `ac.currentTime`, clear timeouts, clear highlights).
- Every play button shows ▶/■ for its own owner; starting another owner stops the current one; Esc stops.
- Shelf: ▶ ring toggles hear/stop; clicking the centred book opens the song (saved → `openSaved`, lib → `openLib`) and shows the tab view; an ⓘ button opens the existing detail sheet.
- Node test for any pure helper; browser checks by controller: shelf hear then ■ → silence within 100 ms; start Tabs play then shelf hear → Tabs stops.

### Task 2: Screens + router + floating nav
Files: komuzlab.html.
- Routes and screen contents exactly as the spec's table. Hash router (`#/songs` etc.), back/forward, current item `aria-current="page"`. Unknown route → `#/songs`. Transport stops on route change.
- Floating compact nav (skill B7): centred, translucent surface + backdrop blur, offset from the top edge; phone: menu toggle → full-height panel with staggered link entrance (60 ms steps, 24 px rise, base curve).
- The old `.tabs` strip and the long single-page flow removed; the lab head copy removed or moved into screen titles.
- Song context bar on Play/Write/Chords: song title + tuning name + "Change" (→ Tune).
- Launch route `#/` reserved: until Task 5, it redirects to `#/songs`.

### Task 3: Tab layout by bars + View options
Files: core/tablayout.js (new, DOM-free, embedded like score.js), core/test/tablayout.test.js, komuzlab.html (tab renderer, staff renderer, View popover).
- `barsForSong({score, mel, ts, pickup}) → [{i, beats, events:[{tokIndex, start, dur}]}]` using `score` bars when present else `KScore.fromMel`; maps fitted tab tokens to bars by cumulative beats (ties across bars keep the token in its starting bar with a tie mark into the next).
- `perLineFor(widthPx, setting) → 1|2|4` (Auto: <520 → 1, <900 → 2, else 4).
- Renderer: lines of equal bar cells; tokens placed by start beat; bar lines; bar numbers; position markers at bar starts.
- View popover (saved in localStorage `komuz-view`): bars per line Auto/1/2/4, text size S/M/L, note names under tab, show sheet above tab.
- Tests: Attack → 18 bars, every bar 4 beats; Dracula Intro with its 2/4 fermata bar; a pickup song; perLineFor thresholds.

### Task 4: Visual system per the skill
Files: komuzlab.html CSS (+ minimal markup for icons/states).
- Tokens per spec palette; Geist; text-style classes `heading-1…caption-5` from the skill table, all existing text mapped to one; spacing/radius scales; remove gradients from backgrounds (the shelf floor etc.) and one-sided card borders; full state set on buttons/inputs; Phosphor inline SVG icons for nav/play/stop/info/settings; motion curve + reduced motion; sentence case, no hyphens in UI copy (Kyrgyz/Russian labels kept).
- Controller checks: no `Inter`, `Arial`, `Helvetica` left in CSS; no `linear-gradient` on backgrounds; 390 px check per screen.

### Task 5: Launch screen integration
Files: komuzlab.html; source launch/launch.html (Fable).
- Inline the launch style/root/module; route `#/` mounts `KLLaunch` into the launch screen, unmounts on leaving (dispose renderer, audio); "Open the lab" → `#/songs`; "Skip intro" toggle (localStorage) and a "Show intro" link in nav menu; cold open with no hash → launch unless skipped.
- three.js loaded only when launch mounts.

### Task 6: Final review, check and publish
- `node --test core/test/*.test.js`; full browser pass at 375 and 1280 on every route; publish; report.
