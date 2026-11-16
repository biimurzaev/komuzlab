// "Will I See You Again" (Thee Sacred Souls, piano sheet), right hand with chords. C major / A minor, 4/4, quarter = 85.
// Bars 1-4 (intro) are the user's own; this holds sheet bars 5-74.
// Each event: "pitch[+pitch] beats"; "r" is a rest (folded into the note before it, KomuzLab mel convention);
// "~pitches beats" continues a tied note from the event before it (same pitches); beats may be a fraction like 2/3.
const FIRST = 5;
const BARS = [
  // 5-8 intro
  'D5+A4+F4 .25|E5 .25|D5 .25|C5 .25|A4 .5|E5+A4+F4 2.5',
  'D5+A4+F4 .25|E5 .25|D5 .25|C5 .25|A4 .5|E5+A4+F4 2.5',
  'E4 .25|G4 .25|B4 .25|E5 .25|B4 .5|E5+G4+E4 2.5',
  'E4 .25|G4 .25|B4 .25|E5+G4+E4 1.25|B4+G4 .5|G4 .5|G4+E4 .5|E4 .5',
  // 9-16 verse 1
  'A4+F4+C4 1|C4+A3 .75|A4 .25|E5 .25|F5 .25|E5 .25|D5 .25|D5+A4+F4 .5|C5 .25|C5 .25',
  'D5 .75|C5 .25|D5+A4+F4 .25|E5 .25|A4 1.5|r .25|E5 .75',
  'G4+D4 .5|A4 .5|G4+D4+B3 .5|A4 .25|G4 1.25|E4+D4+B3 .75|G4 .25',
  'G4+D4+B3 .5|A4 .5|G4+D4+B3 .5|A4 .25|G4 2.25',
  'A4+F4+C4 1|F4+C4+A3 1|E5 .25|F5 .25|E5 .25|D5 .25|D5+A4+F4 .25|D5 .25|C5 .5',
  'D5+A4 .75|C5 .25|D5+A4+F4 .25|E5 .25|A4 1.5|D5+A4+F4 .25|E5 .75',
  'G4 .5|A4 .5|G4+D4+B3 .5|A4 .25|G4 1.75|r .25|G4 .25',
  'G4 .5|A4 .5|G4+D4+B3 .5|A4 .25|G4 1.25|D5+B4 .5|C6+A5+F5 .5',
  // 17-20 pre-chorus
  '~C6+A5+F5 .5|A5+F5+D5 1|C6+A5+F5 1|G5 .5|G5+D5+A4 .5|A5 .5',
  'C6+A5+F5 .5|D6 .25|C6+A5+F5 1.25|r .5|B5+G5 .5|B5+G5+D5 .5|B5+G5 .5',
  'B5+G5+D5 .5|G5 .5|G5+D5+B4 .25|A5 .5|B5 1.25|G5+D5+B4 .5|B5 .5',
  'B5 .5|G5 .5|G5+D5+B4 .25|A5 .5|B5 .5|G5 .5|E5 .25|G5+D5+B4 .25|E5 .5|A5+F5+D5 .25',
  // 21-28 chorus (segno at 21, To Coda after 28)
  '~A5+F5+D5 1|C6+F5+D5 .5|C6+F5+D5 .5|C6+F5+D5 .5|C6+F5+D5 .5|C6+F5+D5 .5|B5+F5+D5 .5',
  '~B5+F5+D5 1.5|E5+A4 1.5|C6+F5+D5 .5|C6+F5+D5 .5',
  'B5+G5+E5 .5|A5+F5+D5 .5|E5+B4 .5|B5+G5+E5 .25|A5+F5+D5 .25|B5+G5+E5 2',
  'G4 .25|B4 .25|D5 .25|E5 .25|G4 .5|E5+B4+G4 2.5',
  'C5+A4+F4 1|C6+E5 .5|C6+E5 .5|C6+E5 .5|C6+F5 .5|C6+G5 .5|B5+G5 .5',
  '~B5+G5 .5|C6+A5 1.5|r 1|C6+F5+D5 .5|C6+F5+D5 .5',
  'B5+G5+E5 .5|A5+F5+D5 .5|E5+B4 .5|B5+G5+E5 .25|A5+F5+D5 .25|B5+G5+E5 2',
  'G4 .25|B4 .25|D5 .25|E5 .25|G4 .5|E5+B4+G4 2.5',
  // 29-36 verse 2
  'A4+F4+C4 1|C4+A3 .75|D5 .25|F5 .5|E5 .5|D5+A4+F4 .25|D5 .25|C5 .5',
  'D5 .5|D5 .5|D5+A4+F4 .25|C5 .25|D5 .25|C5 .25|D5 .5|D5 .5|D5+A4+F4 .25|E5 .75',
  'B4+G4+E4 1|D5+B4+G4 1|F5 .5|E5 .5|D5+B4+G4 .25|D5 .25|D5 .25|C5 .25',
  'D5 .5|D5 .5|D5+B4+G4 .25|C5 .25|D5 .25|C5 .25|D5 .5|D5 .5|D5+B4+G4 .25|E5 .25|D5 .25|C5+A4+F4 .25',
  '~C5+A4+F4 1|C5+A4+F4 .5|D5 1.5|C5+F4 .5|D5 .5',
  'D5 .5|D5 .5|D5+A4+F4 .5|D5 2|E5 .5',
  '~E5 1|D5+B4+G4 .5|E5 .5|D5 .5|E5 .5|B4+G4 .5|E5+B4 .5',
  'E5+B4 .5|E5+B4 .5|E5+B4 .5|E5+B4+G4 2|C6+A5+F5 .5',
  // 37-40 pre-chorus 2 (D.S. al Coda after 40)
  '~C6+A5+F5 .5|A5+F5+D5 1|C6 1|G5 .5|G5+C5+A4 .5|A5 .5',
  'C6 .5|D6 .25|C6+A5+F5 1.25|r .5|G5 .5|G5+D5+A4 .5|G5 .5',
  'G5+E5 .5|G5 .5|G5+D5+B4 .25|G5 .5|G5 .5|F5 .25|E5 .5|D5+B4+G4 .5|G5 .5',
  'G5+E5 .5|G5 .5|G5+D5+B4 .25|A5 .5|A5 .5|G5 .5|E5 .25|G5+D5+B4 .25|A5 .5|A5+F5+D5 .25',
  // 41-50 coda: bridge
  'B4+G4+E4 .75|C5 .25|E5 .25|D5 .25|E5 .5|E5 .5|E5 .5|E5 .25|D5 .75',
  'C5+A4 .75|C5 .25|D5 .25|C5 .25|D5 .5|D5 .5|D5 .5|D5 1',
  'B4+G4+E4 .75|E5 .25|G5 .25|E5 .25|G5 .5|G5 .5|A5 .5|G5 .25|E5 .75',
  'C5+A4 .75|C5 .25|D5 .25|C5 .25|D5 .5|D5 .5|D5 .5|D5 .5|E5 .5',
  'E5+B4+G4 .5|C5 .25|C5 .25|E5 .25|D5 .25|E5 .5|E5 .5|E5 .5|E5 .25|D5 .75',
  'C5+A4 .75|C5 .25|D5 .25|C5 .25|D5 .5|D5 .5|D5 .5|D5 1',
  'B4+G4+E4 .75|E5 .25|G5 .25|E5 .25|G5 .5|G5 .5|A5 .5|G5 .25|E5 .75',
  'C5+A4 .75|E5 .25|G5 .25|F5 .25|E5 .5|G5 .5|G5 .5|G5 .5|C6+G5+E5 .5',
  '~C6+G5+E5 .5|G5+E5 .5|G5+E5 .5|G5+E5 .5|G5+E5 .5|G5+E5 .5|A5+F5 .5|C6+A5+F5 .5',
  'D6 .25|C6 .75|C6 1.25|G5 .25|F5 .25|E5 .25|D5 .25|C5 .25|E5 .5',
  // 51-66 chorus
  'E5+C5+A4 .5|C5 .5|C6+F5+D5 .5|C6+F5+D5 .5|C6+F5+D5 .5|C6+F5+D5 .5|C6+F5+D5 .5|B5+F5+D5 .5',
  '~B5+F5+D5 1.5|A5 .5|r .25|E5 .75|C6+F5+D5 .5|C6+F5+D5 .5',
  'B5+G5+E5 .5|A5+F5+D5 .5|E5+B4 .5|B5+G5+E5 .25|A5+F5+D5 .25|B5+G5+E5 2',
  'G4 .25|B4 .25|D5 .25|E5 .25|G4 .5|G5 .75|F5 .75|E5 .75|D5 .25',
  '~D5 .5|C5 .5|C6+F5+D5 .5|C6+F5+D5 .5|C6+F5+D5 .5|C6+F5+D5 .5|C6+F5+D5 .5|B5+F5+D5 .5',
  '~B5+F5+D5 2|r 1|C6+F5+D5 .5|C6+F5+D5 .5',
  'B5+G5+E5 .5|A5+F5+D5 .5|E5+B4 .5|B5+G5+E5 .25|A5+F5+D5 .25|B5+G5+E5 2',
  'G4 .25|B4 .25|D5 .25|E5 .25|r .25|G5 .5|G5 .25|G5 .5|F5 .25|E5 .25|F5 .5|G5 .5',
  'G5+E5+C5 .5|F5 .5|C6+F5+D5 .5|C6+F5+D5 .5|C6+F5+D5 .5|C6+F5+D5 .5|C6+F5+D5 .5|B5+F5+D5 .5',
  '~B5+F5+D5 1.5|A5 .5|r .25|E5 .75|C6+F5+D5 .5|C6+F5+D5 .5',
  'B5+G5+E5 .5|A5+F5+D5 .5|E5+B4 .5|B5+G5+E5 .25|A5+F5+D5 .25|B5+G5+E5 2',
  'G4 .25|B4 .25|D5 .25|E5 .25|G4 .5|A5 .75|E5 .75|D5 .5|C5 .5',
  'C5+A4+F4 1|C6+E5 .5|C6+E5 .5|C6+E5 .5|C6+F5 .5|C6+G5 .5|B5+G5 .5',
  '~B5+G5 .5|C6+A5 1.5|r 1|C6+F5+D5 .5|C6+F5+D5 .5',
  'B5+G5+E5 .5|A5+F5+D5 .5|E5+B4 .5|B5+G5+E5 .25|A5+F5+D5 .25|B5+G5+E5 2',
  'G4 .25|B4 .25|D5 .25|E5 .25|G4 .5|E5+B4+G4 2.5',
  // 67-74 outro
  'A4+F4 2|r .5|E5+C5+A4 .5|D5 .5|C5+A4 .5',
  'B4+F4+D4 1.5|C5+A4 .5|D5+A4 .75|C5+A4 .75|D5+A4 .5',
  'B4+G4+E4 4',
  'D5+B4+G4 1.5|C5 .25|D5 .25|B4+G4+D4 .75|C5 .125|D5 .125|B4 .5|G4 .5',
  'A4+F4 3|A4+F4 .5|A4+F4 .5',
  'A4+F4 1|r 1|C5 2/3|B4 2/3|A4 2/3',
  'B4+G4+E4 1.5|D5+B4+G4 .5|B4+G4+E4 2',
  '~B4+G4+E4 4',
];
// play order (D.S. al Coda unrolled) and the section that starts at each played bar; "21b" = bar 21 on its second pass
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const ORDER = [...range(5, 40), ...range(21, 28), ...range(41, 74)];
const SEC = { 9: 'Verse 1', 17: 'Pre-chorus', 21: 'Chorus', 29: 'Verse 2', 37: 'Pre-chorus 2', '21b': 'Chorus 2', 41: 'Bridge', 51: 'Chorus 3', 67: 'Outro' };
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = p => { const m = /^([A-G])(#|b)?(\d)$/.exec(p); if (!m) throw new Error('bad pitch ' + p); return 12 * (+m[3] + 1) + STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
const num = s => s.includes('/') ? s.split('/').reduce((a, b) => a / b) : parseFloat(s);
const parse = bar => bar.split('|').map(s => { const [p, b] = s.trim().split(/\s+/); return { p, beats: num(b) }; });
// mel: [[pitches high->low], beats, sec|null, slide][]; a section goes on the first note that starts in its bar
function build() {
  const mel = [], seen = new Set();
  for (const n of ORDER) {
    const key = seen.has(n) ? n + 'b' : n; seen.add(n);
    let sec = SEC[key] || null;
    for (const { p, beats } of parse(BARS[n - FIRST])) {
      const last = mel[mel.length - 1];
      if (p === 'r') { if (last) last[1] += beats; continue; }
      if (p[0] === '~') {
        const ps = p.slice(1).split('+').map(midi).sort((x, y) => y - x);
        if (!last || last[0].join() !== ps.join()) throw new Error('tie to different notes in bar ' + n);
        last[1] += beats; continue;
      }
      mel.push([p.split('+').map(midi).sort((x, y) => y - x), beats, sec, false]); sec = null;
    }
  }
  return { mel };
}
module.exports = { FIRST, BARS, ORDER, SEC, build };
