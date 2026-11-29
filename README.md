# KomuzLab

Learn and play the komuz: a song library, komuz tabs with finger colours, sheet music, a tuning finder, a sheet editor with hum and import, and a 3D play-along mode.

The app is one page, `komuzlab.html`, that runs in any browser. It is built from smaller files:

| Where | What |
|---|---|
| `src/komuzlab.html` | the page skeleton, with `<!--@include …-->` lines |
| `src/styles.css`, `src/body.html` | the look and the screens |
| `src/app/*.js` | the app, in order (setup, audio, tabs, Play mode, library, Write, router, Hum…) |
| `src/launch.js`, `src/pwa.js` | the welcome screen and offline support |
| `core/*.js` | the engine (fingering, score, Play mode camera, hum, library, cloud), also tested on its own |
| `omr/omr.js` | the sheet-music reader |

```
node tools/build.js          # writes komuzlab.html
node --test core/test/       # the tests (one checks that komuzlab.html is freshly built)
```

Edit the source files, then build. Never edit `komuzlab.html` by hand.
