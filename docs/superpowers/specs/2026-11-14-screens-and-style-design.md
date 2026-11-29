# KomuzLab — screens, fixes, visual style, launch — design

Date: 2026-11-14. The user waived further confirmations ("don't ask for confirmations any more, start at your discretion"); every decision below not quoted from the user is the designer's call.

## Intent (user's words, condensed)
"Now everything is on one page and in your face. Improve the readability and logic of the tabs/windows, and generally improve the instrument." Specific complaints:
1. A melody started from the shelf keeps playing and there is no way to stop it.
2. Opening a song from the shelf takes several steps (open the book, then press Open again).
3. Tab lines break randomly; one line should hold 1, 2 or 4 whole bars depending on the screen.
4. A few customisation options.
5. A launch screen: the most aesthetic presentation of the app, lying in a yurt looking up at the tunduk, a 3D komuz in the air you can interact with, painterly style (references in chat), three real komuz models, muted red wood tones on tunduk/uuk.
6. Follow the landing-page-design skill (~/.agents/skills/landing-page-design/SKILL.md); its instructions take priority (over the app's current look).

## Goals
- Separate screens instead of one long page, with clear navigation and an obvious way back.
- Every sound can be stopped; nothing keeps playing when you leave a screen.
- One tap on a book opens the song.
- Tab view laid out by whole bars: 1, 2 or 4 per line (auto by width, overridable).
- View options on the song screen.
- App restyled to the skill's Part B visual system.
- Launch screen (built separately by Fable as `launch/launch.html`, `window.KLLaunch`) integrated as the first screen.

## Non-goals
- No new music features (re-pitch mode etc. come later).
- No change to fingering logic, saved song format (other than reading it), Write editor behaviour.
- Launch screen is not a marketing page (no FAQ/testimonials); the skill's Part A conversion sections don't apply — it's for the user. B11 tagline reveal: not applicable (no scrolling landing page).

## Anti-goals
- Losing any existing feature or saved data in the move to screens.
- A launch screen that slows down getting to work (must be skippable instantly and never block deep links).
- Restyle that makes the tab/notes harder to read.

## Screens (designer's call)
Hash routes, one HTML file:
| Route | Screen | Contents (existing pieces moved, not rewritten) |
|---|---|---|
| `#/` | Launch | KLLaunch scene; "Open the lab" → `#/songs`. Shown on cold open only when no route is given; a "Skip intro next time" preference. |
| `#/songs` | Songs | The shelf (book arc, ruler, add-a-song). Tap a book = open it in Play. A small ⓘ opens the existing detail sheet. ▶ on the shelf = hear/stop toggle. |
| `#/play` | Play (song) | Song title + tuning bar (compact), the tab view (Komuz tab / Sheet music toggle), transport (▶/■, tempo, loop/practice), View options, "Edit in Write", "Edit the tab" (collapsed). The existing "Play mode" stays reachable from here. |
| `#/write` | Write | The Write view as is. |
| `#/chords` | Chords | Chords view. |
| `#/tune` | Tune | Tuning picker + neck + Tuner (listen/reference tones). |
| `#/import` | Import | Import view (sheet/photo/recording). |
Navigation: a compact floating bar at the top (skill B7): wordmark → `#/songs`, items Songs · Play · Write · Chords · Tune · Import; current screen indicated; on phones it becomes a menu toggle opening a full-height panel (B7 mobile menu). Browser back/forward work. The old in-page tab strip goes away. Song-level state (current song, tuning) is shared across screens exactly as today.

## Playback fix (designer's call)
One transport for all sound sources (shelf hear, Tabs play, chords play, Write play, Play mode): starting any stops the others; every source has a visible stop; leaving a screen stops it; Esc stops. Scheduled notes are cancelled (stop the audio nodes, clear timers), not just the highlight.

## Tab layout by bars (designer's call)
- Bars come from the song's sheet (`score`) when it has one; otherwise from `KScore.fromMel(mel, {ts, pickup})` with the song's time signature (default 4/4).
- Bars per line: Auto = 1 below 520 px content width, 2 below 900 px, 4 above; user can force 1 / 2 / 4. Each line is a grid of equal bar cells; tokens inside a bar spaced by duration; bar lines drawn; bar numbers at line starts; position markers `[1]` shown at the start of the bar where they change.
- Same grid used by the "Sheet music" toggle (staff) so tab and sheet line up bar for bar.

## View options (designer's call) — a "View" popover on the Play screen, saved per device
Bars per line (Auto/1/2/4) · Text size (S/M/L) · Note names under the tab (Do Re Mi) on/off · Show sheet music above the tab on/off.

## Visual system (skill Part B, priority over current look)
- Font Geist (400/500/600) everywhere; Geist Mono only for numeric tab glyphs if needed. Inter Tight removed. No italics, no 800/900 weights.
- Named text styles (heading-1… caption-5) as classes; all sizes on the Tailwind scale; spacing only the skill's tokens; radius Tailwind values with the nested formula; no one-sided borders on cards; flat backgrounds (no gradients); states (hover/active/focus/loading skeletons/empty/error inline); icons Phosphor (inline SVG, MIT); motion cubic-bezier(0.22,1,0.36,1), 500ms layout / 300ms colour, transform+opacity only, reduced motion respected; copy: sentence case, no hyphens in UI text, no exclamation marks.
- Palette (designer's call, to sit with the launch screen's red-painted wood): paper `#F4EDE3`, surface `#FBF7F1`, ink `#2A211C`, muted `#7A6A5F`, line `#E3D8CB`, accent madder `#8A3B2E` (hover `#6E2F27`), accent soft `#F1DED8`, success/info stay. Light theme only (as today), readable under dark emulation.
- Ship basics from B10 that fit an app: title/meta/favicon, skip link, semantic landmarks, alt text, 390 px check.

## Constraints
Same as the sheet editor spec: single file artifact `komuzlab.html` (published to https://claude.ai/artifact/Rw1pq8vgdBChBXt6peUKfg, capabilities carried forward); scripts only from approved CDNs at exact versions; three.js@0.160.0 and VexFlow load lazily (launch / Write only); cores embedded via `node core/tools-embed.js`; tests `node --test core/test/*.test.js` stay green; saved songs untouched.

## Left to the builder
Exact markup moves, CSS token naming, how the hash router mounts/unmounts screens, which Phosphor icons.
