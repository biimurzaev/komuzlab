// "Blue Bird" (piano sheet), right hand. Key A major (3 sharps: F#, C#, G#), 4/4, quarter = 120.
// Each event: "pitch[+pitch] beats"; "r" is a rest (folded into the note before it, KomuzLab mel convention).
const BARS = [
  'r 2|r .5|C#4 .5|F#4 .5|G#4 .5',
  'A4 2|G#4 2',
  'F#4 2|r .5|C#4 .5|F#4 .5|G#4 .5',
  'A4 2|B4 1|A4 1',
  'B4 1|C#5 1|r .5|C#4 .5|F#4 .5|G#4 .5',
  'A4 2|G#4 2',
  'F#4 2|r .5|F#4 .5|C#5 .5|B4 .5',
  'r .5|F#4 .5|C#5 .5|B4 .5|r .5|E4 .5|E4 1',
  'F#4 .5|F#4 2|r .5|r 1',
  'r 2|r .5|C#4 .5|F#4 .5|G#4 .5',
  'A4 .5|C#4 .5|A4 .5|G#4 1|F#4 .5|E4 .5|E4 .5',
  'F#4 .5|F#4 2|C#4 .5|C#4 .5|C#4 .5',
  'D4 .5|E4 .5|F#4 .5|E4 1|E4 .5|E4 .5|E4 .5',
  'F#4 .5|G#4 .5|A4 .5|G#4 1|C#4 .5|F#4 .5|G#4 .5',
  'A4 .5|C#4 .5|A4 .5|G#4 1|F#4 .5|E4 1',
  'E4 1|F#4 .5|F#4 .5|r .5|C#4 .5|C#4 .5|C#4 .5',
  'D4 1|A4 1|G#4 1|F#4 1',
  'F#4 2|r 2',
  'A4 2|G#4 2',
  'F#4 2|r .5|C#4 .5|F#4 .5|G#4 .5',
  'A4 2|B4 1|A4 .5|B4 .5',
  'C#5 2|r .5|C#4 .5|F#4 .5|G#4 .5',
  'A4 2|G#4 2',
  'F#4 2|r .5|F#4 .5|C#5 .5|B4 .5',
  'r .5|F#4 .5|C#5 .5|B4 .5|r .5|E4 .5|E4 1',
  'F#4 .5|F#4 1|r 1|F#4 .5|C#5 .5|B4 .5',
  'r .5|F#4 .5|C#5 .5|B4 .5|r .5|E4 .5|E4 1',
  'r .5|F#4 .5|F#4 2|r 1',
];
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = p => { const m = /^([A-G])(#|b)?(\d)$/.exec(p); if (!m) throw new Error('bad pitch ' + p); return 12 * (+m[3] + 1) + STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
function build() {
  const mel = [];
  for (const bar of BARS) for (const s of bar.split('|')) {
    const [p, b] = s.trim().split(/\s+/), beats = parseFloat(b);
    if (p === 'r') { if (mel.length) mel[mel.length - 1][1] += beats; continue; }
    mel.push([p.split('+').map(midi).sort((x, y) => y - x), beats, null, false]);
  }
  return { mel };
}
module.exports = { BARS, build };
