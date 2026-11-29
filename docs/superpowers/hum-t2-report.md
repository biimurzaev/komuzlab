# Hum — Task 2 report (Hum window: tempo, metronome, count-in, live line)

## What
All in `komuzlab.html`.

**Entry points**
- Import: a "Hum a song" button in the screen head (`#humImport`). It opens with the time signature picker.
- Write: a "Hum here" button in the palette footer (`#wrHum`, next to Select). It opens with the time signature locked to `KScore.ctx(score, cursor bar).ts`, shown as "4/4 · from the sheet", and the tempo prefilled from that bar.

**Overlay `#humWin`**
- On a laptop it is a large dialog (max 920 px) over a scrim. At ≤ 768 px it is full screen with safe-area padding and a sticky Record button at the bottom.
- It is a `role=dialog` with `aria-modal`. While it is open, `main`, the nav and the skip link are inert and the page scroll is locked (`lockScroll` now knows about it).
- **Keys:** a window keydown listener in the capture phase handles them.
  - Esc closes the window, stops the mic tracks and the clicks, and marks the event handled, so the global Esc→Transport.stop does not also fire.
  - Tab wraps inside the window.
  - Space and Enter tap during Calibrate.
  - No other key reaches the screen underneath. `wrInView()` is now false while Hum is open, so Write shortcuts stay off, and the komuz keyboard is blocked by stopPropagation.
- Focus goes to Record on open and back to the opener on close. A hashchange (Back) also closes the window.

**Tempo**
- A number field (30–240, ♩ =), − and + buttons, and a Tap button.
- Tap uses `KHum.tapTempo`. The taps follow the clicks (the ts beat note), and the result is converted to quarter notes by `humTapBpm`.

**Metronome**
- Sound / Blink / Both segmented control, stored in `komuz-hum-metro`. Volume 0–100, stored in `komuz-hum-vol`. Volume 0 means Blink only.
- The click is 15 ms of decaying noise, band-passed at 3.4 kHz (accent) or 2.3 kHz (other beats).
- A lookahead scheduler (a 25 ms `Transport.timer` loop, 120 ms ahead) puts the clicks on the AudioContext clock. Every click is `Transport.track`ed under owner `'hum'`.
- The click falls on the time signature's beat note (eighths in 6/8). bpm stays in quarter notes, like the sheet.

**Blink and count-in**
- A 112 px disc (64 px on a phone). Its brightness is 1 on beat 1 and 0.55 on the other beats, fading out over 60 % of the beat.
- The disc follows the *heard* clock (`getOutputTimestamp`, falling back to currentTime − output latency).
- With reduced motion only the opacity changes; otherwise the disc also scales 0.86→1.
- Count-in: one bar of the ts. The numbers n…1 show in the disc and are announced through an assertive live region.

**Calibrate**
- Plays 8 clicks (or blinks) and you tap along with the button, Space or Enter. Pointer taps use `event.timeStamp`.
- Each tap is mapped to the heard clock. `humTapOffset` takes the median of tap − click over ≥ 5 matched clicks (within ⅓ beat, one tap per click) and stores it in ms in `komuz-hum-latency`.

**Record**
- Record calls getUserMedia (on the click) with `{echoCancellation:true, noiseSuppression:false, autoGainControl:false, channelCount:1}`.
- Capture uses an AudioWorklet (Blob-URL module, 1024-sample chunks plus the block's `currentTime`), with a ScriptProcessor(2048) fallback. Both feed a zero-gain sink.
- Clicks start 0.3 s later. Capture already runs during the count-in, so a pickup is in the PCM.

**Live line**
- The input is averaged down to about 12 kHz, then `KHum.pitchFrames` runs on 40 ms windows every 10 ms.
- Voiced means clarity ≤ 0.2 and rms ≥ max(0.004, 10 % of the decaying peak).
- Each frame is mapped to quarter beats after beat 1 with the latency taken off (`humToBeat`).
- The canvas shows:
  - Do-Re-Mi lanes on the natural notes, with Do stronger and labelled with its octave. Labels are thinned so they don't overlap.
  - The beat grid, with bar lines, beat 1 in the accent colour, the shaded "count-in" bar and "bar N" labels.
  - The playhead, which scrolls at 65 %.
  - The pitch line in the accent colour, 3 px.
- The lanes follow the voice by octaves (`humRange`).

**Stop and the take**
Stop builds `__hum.state.take`:

`{pcm: Float32Array at context rate, sr, t0 (ctx time of pcm[0]), beat1 (ctx time), startT (= beat1 − t0, seconds into pcm), bpm, ts, latencyMs, from, capture:'worklet'|'script', dur}`

- `latencyMs` = output + base latency + track `settings.latency` + the calibrated offset. Task 3 passes `startT`/`latencyMs` straight to `KHum.analyze` after resampling to 16 kHz.
- The message reads "Recorded N s after the count-in. Turning it into notes comes next." This is a placeholder for Task 3.
- Takes stop on their own at 3 minutes. Stop during the count-in keeps no take.

**Mic errors**
- They show inline in a danger box, never with `alert`:
  - blocked: the plan's text;
  - no device;
  - in use;
  - insecure context;
  - unsupported.
- Each comes with "Upload a recording instead". It closes Hum, goes to Import → Recording and opens the file picker on `#audioFile`.

**Checks hook**
`window.__hum = {open(opts), close(), state, draw}`. `opts` = `{from:'import'|'write', ts, tsLocked, bpm, range}`.

## Tests
- New `core/test/hum-ui.test.js` with 9 tests. It runs the `hum-pure` block from the page: humBeatSec, humDue (k, times, accents, count numbers, resume, cap), humBlink, humCountAt, humTapOffset (median, negative, fewer than 5 → null, double taps and far taps), humTapBpm, humRange, humToBeat, humJoin.
- RED (block missing), then GREEN.
- Full suite `node --test core/test/*.test.js`: **204/204 pass**. All 6 inline scripts pass `node --check`.

## Browser checks (built-in pane, localhost:5173, fake mic)
The fake mic overrides getUserMedia with a triangle OscillatorNode stepping 220→247→262 Hz every 0.7 s, through `createMediaStreamDestination`. AudioBufferSourceNode.start was spied on.
- **Import → Hum a song → Record:**
  - The constraints are exactly as specified, and capture runs on the worklet.
  - The phase goes count → rec. Clicks are scheduled one per beat (6 clicks = 6 source starts in 4 s at 90 bpm).
  - The live frames round to midi 57/59/60 (A3/B3/C4), and the canvas shows the stepped line on La/Si/Do.
- **Count-in at 3/4:** the disc showed 3, 2, 1 and then blank. The blink opacity pulsed.
- **Stop:** take = 3.88 s at 48 kHz, startT 2.988 s (0.3 s lead + 4 × 0.667 s), bpm 90, ts 4/4, latency 60 ms. The fake track ended, the Transport owner is null and the button reads "Record again".
- **ScriptProcessor fallback** (`window.__humNoWorklet=true`): it records and the line is voiced.
- **Esc while recording:** the window closes, `main` is no longer inert, the track is stopped and the Transport is idle.
- **getUserMedia rejected with NotAllowedError:** the blocked message shows inline. "Upload a recording instead" goes to #/import, shows the Recording tab and calls `audioFile.click()`.
- **Write → Hum here:** the title reads "Hum here", the ts is locked ("4/4 · from the sheet"), the tempo comes from the sheet (150), and the key "4" did not change the Write tool. Esc closes the window.
- **Calibrate:** with taps timed 40 ms after each heard click, the result was "+50 ms", saved and shown. Taps out of phase gave "Not enough taps…".
- **Layout:**
  - At 360 × 740 there is no horizontal scroll (scrollWidth 360) and everything fits on one screen with Record at the bottom.
  - At 1280 it is a dialog.
  - The Write palette footer fits at 360.
  - Tab from the last control wraps to the first.

The pane was hidden during the checks, so rAF didn't run. For the count and blink checks I swapped rAF for a setTimeout shim. Because of that, the count-in → rec switch now also happens in the scheduler tick (`humPhase`), so a hidden tab still moves on.

## Concerns / notes
- **6/8:** the clicks fall on eighths (the ts beat note) and Tap expects eighth taps. That is musically debatable; dotted-quarter clicks would be a small change in `humBeatSec`.
- **Latency model:** take latency = output + base + input (track `settings.latency`, Chrome only) + the calibrated tap bias measured on the heard clock. This is untested on real hardware. Check it with a real take in Task 3 (the onset accuracy bar).
- **ScriptProcessor timing:** the block time is estimated as `currentTime − 2048/sr`, which is less exact than the worklet. Only the first block anchors t0, and the rest is sample-counted.
- **No preview metronome:** there is no "play the beat without recording" button. You hear the beat in Calibrate or the count-in.
- **The claude.ai artifact** should land in the "blocked" message plus the upload fallback. This is not verified there (Task 4).

## Fix round 1 (review)

**Important**
1. **Dropped clicks**
   - The lookahead is now 0.3 s (`HUM_AHEAD`). `humStartBeat` puts the whole count-in bar on the clock at once.
   - A click whose time has already passed is skipped and *not* added to `HUM.clicks`. `HUM.clicks` holds only clicks that were actually scheduled; Calibrate compares against those.
2. **Mic lost mid-take**
   - `track.onended` stops everything and shows a new inline `lost` error with the upload fallback.
   - The handler is cleared in `humDropMic`, so our own Stop does not trigger it.
3. **Flash safety**
   - `humBlinkEvery`/`humBlinkOn` (pure, tested) cap the blink at ≤ 3 flashes a second in every mode.
   - Beat 1 always blinks. Other beats blink only when at least `every` clicks lie between blinks, including the gap to the next beat 1. When a whole bar is too short, beat 1 blinks every few bars.
   - With reduced motion and Blink on, the disc stays between 0.6 and 1 opacity and does not scale.

**Minors**
- **Compound meter:** `humMeter`. 6/8, 9/8 and 12/8 click the dotted quarter, with an accent on beat 1 and lighter clicks on the other beats; the count-in is n/3 numbers (6/8 → 2·1). A "Click eighths" chip (compound time only) switches to eighth clicks. Tap tempo and the canvas grid follow the meter. The take records `eighths`.
- **Attempt token:** `HUM.attempt` is bumped by every `humHalt`/close. A getUserMedia prompt answered after Close or Stop has its stream stopped right away.
- **Volume 0:** with Sound at volume 0 the beat blinks automatically, and a hint appears: "The volume is off, so the beat blinks instead". The volume label reads "off · Blink only".
- **Count-in announcements:** the live region is now `polite`.
- **Last worklet chunk:** Stop asks the worklet to flush (a `'flush'` message, ≤ 150 ms wait) before the PCM is joined. The clicks are cut at once (`Transport.cut`), and the phase is `stopping` meanwhile.
- **Blob URL:** revoked after `addModule` settles.
- **Interrupted context:** `humWake` resumes a non-running context (Safari's `interrupted`) on Record, Practice and Calibrate, and on any pointerdown or keydown inside the window.
- **Take latency:** the take now separates hardware latency from calibration:
  - `take.latencyMs` = hardware (output + base + track input latency);
  - `take.tapBiasMs` = the Calibrate offset (0 if not calibrated).
  - **Task 3:** call `KHum.analyze(pcm16k, 16000, {bpm, ts, startT: take.startT, latencyMs: take.latencyMs + take.tapBiasMs, …})`. The live line already uses the sum.
- **Practice button:** plays the count-in (numbers shown) and then the beat, with no mic. It turns into "Stop practice". Record during practice stops the practice and starts the take.

**Tests:** hum-ui.test.js now has 11 tests, covering meter, flash cap over 9 time signatures × 5 tempos × clicks/eighths, capped blink, 6/8 count-in and tap tempo. Full suite **206/206**. All 6 inline scripts pass `node --check`.

**Browser (fake mic)**
- **6/8 Practice:** "Click eighths" shown, count-in 2·1, clicks 1.0 s apart at 90 bpm, 3 clicks scheduled at the start. Stop practice → idle, Transport free.
- **Record:** 5 clicks scheduled at the start (whole count-in bar). The take has `latencyMs` 60 and `tapBiasMs` 0, capture worklet, startT 2.977.
- **Track `ended` mid-take:** phase becomes error with the "stopped during the take" message, the mic is dropped and the Transport is idle.
- **Sound at volume 0:** the hint shows and the disc pulses.

Reduced motion was not emulated in the pane. It is covered by the code path only.
