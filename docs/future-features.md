# Future features

Ideas we want later, not now. Each one says what it is and why.

## Play-along that waits for you

In the neck play-along view, a mode where the animation stops on each note and waits until you play it right, using the microphone (the pitch detection from Hum). Then it moves on to the next note and shows where the hand goes. This lets a learner go at their own speed instead of chasing the tempo.

- Builds on Play mode, which now exists: the komuz neck in perspective at `#/play-mode` (core `core/neckview.js`, the `#play` overlay in `komuzlab.html`). The song's clock is KNeck's beat clock, so waiting means holding that clock on the current note.
- Where it lives: the "Wait for me" switch in Play mode's options menu. The row is already there, hidden (`#nmWait` with the checkbox `#nvWait`); show it when the mode is built.
- Needs: pitch detection from the mic in real time, a match rule (right pitch within a tolerance, held for a short time), and what happens on a wrong note (stay on it, maybe show the note played).
