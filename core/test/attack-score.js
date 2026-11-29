/* Test fixture: "Attack" (core/songs/attack.js SECTIONS) written as a Score with KScore ops.
   4/4, quarter = 150, key -1 (F) until the Second theme, then key 0 (C).
   {withRun:true}  -> 19 bars, bar 11 (index 10) is the climbing run, key 0 from index 11.
   {withRun:false} -> 18 bars, the run left out, key 0 from index 10 (the bar after bar 10). */
const S = require('../score');
const A = require('../songs/attack');

const STEPS = 'CDEFGAB';
// 'Ab5' -> {dia, alter}; dia = octave*7 + step (C4 = 28)
function spell(name) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  return { dia: +m[3] * 7 + STEPS.indexOf(m[1]), alter: m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0 };
}
// one note value for these beats (the fixture never needs a split)
function value(beats) {
  const v = S.splitBeats(beats);
  if (!v || v.length !== 1) throw new Error('not a single note value: ' + beats);
  return v[0];
}
// where the event just placed sits, given the cursor place() returned
function lastAt(r) {
  if (r.cur.ev > 0) return { bar: r.cur.bar, ev: r.cur.ev - 1 };
  return { bar: r.cur.bar - 1, ev: r.score.bars[r.cur.bar - 1].ev.length - 1 };
}

function attackScore(opts) {
  const withRun = !!(opts && opts.withRun);
  let r = { score: S.newScore({ ts: [4, 4], key: -1, tempo: 150 }), cur: { bar: 0, ev: 0 } };
  for (const name of ['Theme', 'Climb', 'Second theme']) {
    let bars = A.SECTIONS[name];
    if (name === 'Climb' && !withRun) bars = bars.slice(0, 4);
    bars.forEach((bar, k) => {
      const bi = r.cur.bar;
      if (k === 0) r = S.setBar(r.score, bi, { sec: name }, r.cur);
      if (k === 0 && name === 'Second theme') r = S.setBar(r.score, bi, { key: 0 }, r.cur);
      for (const s of bar.split('|')) {
        const [p, b] = s.trim().split(/\s+/);
        r = S.place(r.score, r.cur, Object.assign(value(parseFloat(b)), spell(p)));
        if (b.endsWith('~')) r = { score: S.toggleTie(r.score, lastAt(r)).score, cur: r.cur };
      }
    });
  }
  const s = r.score;
  if (s.bars.length > 1 && !s.bars[s.bars.length - 1].ev.length) s.bars.pop(); // place() opened an empty bar
  return s;
}

module.exports = { attackScore, spell, value, lastAt };
