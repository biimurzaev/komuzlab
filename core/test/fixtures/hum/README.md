# Hum fixtures

Real humming takes by the user, used by `core/test/hum.test.js`.

| file | length | notes |
|---|---|---|
| take1 | 12.9 s | slower; Eb3–Bb3 at first, down to B2/C3 after ~9.4 s |
| take2 | 10.0 s | faster, scoops |
| take3 | 13.6 s | faster, scoops; opens with a long held G3 |

- `*.m4a`: the original recordings.
- `*.pcm16`: the same audio as 16 kHz mono signed 16-bit little-endian PCM (no header).

**Ground truth is unknown for now.** The tune names are not known. The user says the tempo is 84–85 bpm (the tests use 84.5).
The count-in or beat-1 time is not known either, so the tests check sanity bounds only: note count, pitch range, minimum
note length, and lengths on the sixteenth grid. They do not check exact notes. When the real tunes are known, replace the bounds with the
expected mel.
