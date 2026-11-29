const test = require('node:test'), assert = require('node:assert');
const S = require('../score');
const K = require('../melody');
const A = require('../songs/attack');
const D = require('../songs/dracula');
const { attackScore, spell, value, lastAt } = require('./attack-score');

// mel equal: pitches, sec and slide exactly, beats within 1e-9
function sameMel(got, want) {
  assert.equal(got.length, want.length, 'event count');
  got.forEach((e, i) => {
    assert.deepEqual(e[0], want[i][0], 'pitches at ' + i);
    assert.ok(Math.abs(e[1] - want[i][1]) < 1e-9, 'beats at ' + i + ': ' + e[1] + ' vs ' + want[i][1]);
    assert.equal(e[2], want[i][2], 'sec at ' + i);
    assert.equal(e[3], want[i][3], 'slide at ' + i);
  });
}
// hand-made events/bars (dia does not matter to toMel)
const n = (base, ms, x) => Object.assign({ base, dots: 0, ps: [].concat(ms).sort((a, b) => b - a).map(m => ({ m, dia: 0 })) }, x);
const rest = (base, x) => Object.assign({ base, dots: 0, rest: true, ps: [] }, x);
const score = bars => {
  bars[0] = Object.assign({ ts: [4, 4], key: 0, clef: 'treble' }, bars[0]);
  return { v: 1, tempo: 90, pickup: 0, bars };
};
const mid = name => { const p = spell(name); return S.diaToMidi(p.dia, p.alter); };

/* write bars of "pitch[+pitch...] beats[~][ferm]" events (r = rest) with KScore ops; a bar can be {ts, ev} */
function write(r, bars) {
  for (const bar of bars) {
    const line = typeof bar === 'string' ? bar : bar.ev;
    if (bar.ts) r = S.setBar(r.score, r.cur.bar, { ts: bar.ts }, r.cur);
    for (const s of line.split('|')) {
      const [p, b, flag] = s.trim().split(/\s+/);
      const v = value(parseFloat(b));
      if (p === 'r') { r = S.place(r.score, r.cur, Object.assign({ rest: true }, v)); continue; }
      const tones = p.split('+').sort((x, y) => mid(y) - mid(x));
      r = S.place(r.score, r.cur, Object.assign({}, v, spell(tones[0])));
      const at = lastAt(r);
      for (const t of tones.slice(1)) r = { score: S.addToChord(r.score, at, spell(t)).score, cur: r.cur };
      if (b.endsWith('~')) r = { score: S.toggleTie(r.score, at).score, cur: r.cur };
      if (flag === 'ferm') r = { score: S.setLook(r.score, at, { ferm: true }).score, cur: r.cur };
    }
  }
  const s = r.score;
  if (s.bars.length > 1 && !s.bars[s.bars.length - 1].ev.length) s.bars.pop();
  return s;
}

test('attack toMel matches the saved melody', () => {
  const saved = A.SECTIONS.Climb.slice();
  A.SECTIONS.Climb.pop();
  let want;
  try { want = A.build(['Theme', 'Climb', 'Second theme']).mel; } finally { A.SECTIONS.Climb = saved; }
  const sc = attackScore({ withRun: false });
  assert.equal(sc.bars.length, 18);
  assert.equal(S.ctx(sc, 9).key, -1);
  assert.equal(S.ctx(sc, 10).key, 0);
  const mel = S.toMel(sc);
  assert.equal(mel.length, 75);
  sameMel(mel, want);
  assert.deepEqual(mel.filter(e => e[2]).map(e => e[2]), ['Theme', 'Climb', 'Second theme']);
  // and the saved doc s1794560000000 (sheet pitch)
  const doc = require('./fixtures/songs/s1794560000000.json');
  sameMel(mel, doc.mel.map(e => [e.p, e.b, e.sec, e.sl]));
  assert.equal(S.melPrint(mel), S.melPrint(doc.mel));
});

test('attack with the run: 19 bars, key 0 from bar 12', () => {
  const sc = attackScore({ withRun: true });
  assert.equal(sc.bars.length, 19);
  assert.equal(S.ctx(sc, 10).key, -1);
  assert.equal(S.ctx(sc, 11).key, 0);
  sameMel(S.toMel(sc), A.build(['Theme', 'Climb', 'Second theme']).mel);
});

test('dracula intro toMel', () => {
  const I = D.SECTIONS.Intro;
  const bars = [I[0], I[1], I[2],
    'B4 .5|A4 .5|G4 .5|F#4 .5|D4 .5|E4 1.5~',      // fermata bar: 4 beats here ...
    { ts: [2, 4], ev: 'E4 2 ferm' },               // ... and 2 more in an inserted 2/4 bar
    { ts: [4, 4], ev: I[4] }, ...I.slice(5)];
  const r0 = { score: S.newScore({ ts: [4, 4], key: 1, tempo: 120 }), cur: { bar: 0, ev: 0 } };
  r0.score = S.setBar(r0.score, 0, { sec: 'Intro' }).score;
  const sc = write(r0, bars);
  assert.equal(sc.bars.length, 13);
  assert.deepEqual(sc.bars[4].ts, [2, 4]);
  assert.deepEqual(sc.bars[5].ts, [4, 4]);
  assert.equal(sc.bars[3].ev[5].tie, true);
  assert.equal(sc.bars[4].ev[0].look.ferm, true);
  for (let i = 0; i < sc.bars.length; i++) assert.equal(S.barStatus(sc, i).state, 'ok', 'bar ' + i);
  const want = D.build(['Intro']).mel;
  assert.equal(want[0][2], 'Intro');
  sameMel(S.toMel(sc), want);
});

test('repeat with endings plays out', () => {
  const sc = score([
    { ev: [n('w', 60)] },
    { repStart: true, ev: [n('w', 62)] },
    { ending: 1, repEnd: true, ev: [n('w', 64)] },
    { ending: 2, ev: [n('w', 65)] },
    { ev: [n('w', 67)] }]);
  assert.deepEqual(S.playOrder(sc), [0, 1, 2, 1, 3, 4]);
  assert.deepEqual(S.toMel(sc).map(e => e[0][0]), [60, 62, 64, 62, 65, 67]);
});

test('repeat without a start repeats from bar 0; plain score plays straight', () => {
  const sc = score([{ ev: [n('w', 60)] }, { repEnd: true, ev: [n('w', 62)] }, { ev: [n('w', 64)] }]);
  assert.deepEqual(S.playOrder(sc), [0, 1, 0, 1, 2]);
  assert.deepEqual(S.playOrder(score([{ ev: [] }, { ev: [] }])), [0, 1]);
});

test('two repeats in a row each play twice', () => {
  const sc = score([
    { repStart: true, ev: [n('w', 60)] }, { repEnd: true, ev: [n('w', 62)] },
    { repStart: true, ev: [n('w', 64)] }, { ending: 1, repEnd: true, ev: [n('w', 65)] }, { ending: 2, ev: [n('w', 67)] }]);
  assert.deepEqual(S.playOrder(sc), [0, 1, 0, 1, 2, 3, 2, 4]);
});

test('section inside repeat appears once', () => {
  const sc = score([
    { sec: 'A', ev: [n('w', 60)] },
    { repStart: true, sec: 'B', ev: [n('h', 62), n('h', 64)] },
    { ending: 1, repEnd: true, ev: [n('w', 65)] },
    { ending: 2, ev: [n('w', 67)] },
    { sec: 'C', ev: [rest('h'), n('h', 69)] }]);           // bar starting with a rest: marker on the next note
  const mel = S.toMel(sc);
  assert.deepEqual(mel.map(e => [e[0][0], e[2]]), [[60, 'A'], [62, 'B'], [64, null], [65, null], [62, null], [64, null], [67, null], [69, 'C']]);
  assert.equal(mel[6][1], 6); // the rest lengthens the 2nd-ending note
  assert.equal(mel.filter(e => e[2] === 'B').length, 1);
});

test('partial chord tie does not merge', () => {
  const sc = score([{ ev: [n('h', [67, 64], { tie: true }), n('h', [67, 62])] },
    { ev: [n('h', [67, 64], { tie: true }), n('h', [67, 64])] }]);
  const mel = S.toMel(sc);
  assert.deepEqual(mel.map(e => [e[0], e[1]]), [[[67, 64], 2], [[67, 62], 2], [[67, 64], 4]]);
});

test('tie chain across bars merges; slide comes from the last piece', () => {
  const sc = score([{ ev: [n('h', 60), n('h', 62, { tie: true })] },
    { ev: [n('w', 62, { tie: true })] }, { ev: [n('q', 62, { sl: true }), n('h', 64, { dots: 1, look: { stacc: true } })] }]);
  assert.deepEqual(S.toMel(sc), [[[60], 2, null, false], [[62], 7, null, true], [[64], 3, null, false]]);
});

test('leading rest dropped, inner rest folded', () => {
  const sc = score([{ sec: 'Go', ev: [rest('q'), n('q', 60), rest('q'), n('q', 62)] }, { ev: [rest('w')] }]);
  assert.deepEqual(S.toMel(sc), [[[60], 2, 'Go', false], [[62], 5, null, false]]);
});

test('triplets in mel', () => {
  const t3 = m => n('8', m, { tup: 3 });
  const sc = score([{ ev: [t3(62), t3(64), t3(66), n('h', 67, { dots: 1 })] }]);
  const mel = S.toMel(sc);
  assert.equal(mel.length, 4);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(mel[i][1] - 1 / 3) < 1e-9);
  const r = K.fitMelody(mel, { 1: 50, 2: 57, 3: 47 }, {});
  assert.ok(r.toks, 'fits');
  const text = r.toks.map(K.tokText).join(' ');
  assert.ok(text.includes(',t'), text);
});

test('melPrint is stable: beats rounded, both mel forms, sec and slide count', () => {
  const a = [[[64, 60], 1 / 3, 'X', false], [[62], 1, null, true]];
  const b = [[[64, 60], 0.3333333334, 'X', false], [[62], 1, null, true]];
  assert.equal(S.melPrint(a), S.melPrint(b));
  assert.equal(S.melPrint(a), S.melPrint([{ p: [64, 60], b: 1 / 3, sec: 'X', sl: false }, { p: [62], b: 1, sec: null, sl: true }]));
  assert.notEqual(S.melPrint(a), S.melPrint([[[64, 60], 1 / 3, null, false], [[62], 1, null, true]]));
  assert.notEqual(S.melPrint(a), S.melPrint([[[64, 60], 1 / 3, 'X', false], [[62], 1, null, false]]));
  assert.notEqual(S.melPrint(a), S.melPrint([[[64], 1 / 3, 'X', false], [[62], 1, null, true]]));
  assert.equal(typeof S.melPrint(a), 'string');
});
