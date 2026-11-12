const test = require('node:test'), assert = require('node:assert');
const S = require('../score');

const Q = { base: 'q', dots: 0 };
const near = (a, b) => Math.abs(a - b) < 1e-9;
// place a note at the cursor and return the new {score, cur}
const put = (r, o) => S.place(r.score, r.cur, o);
const start = opts => ({ score: S.newScore(opts || {}), cur: { bar: 0, ev: 0 } });
const fill = (r, n, o) => { for (let i = 0; i < n; i++) r = put(r, o); return r; };

test('newScore has bar 0 with ts, key and clef', () => {
  const s = S.newScore({});
  assert.deepEqual(s, { v: 1, tempo: 90, pickup: 0, bars: [{ ev: [], ts: [4, 4], key: 0, clef: 'treble' }] });
  assert.deepEqual(S.ctx(s, 0), { ts: [4, 4], key: 0, clef: 'treble', tempo: 90 });
});

test('diaToMidi: C4 is 28, B4 is 34', () => {
  assert.equal(S.diaToMidi(28, 0), 60);
  assert.equal(S.diaToMidi(34, 0), 71);
  assert.equal(S.diaToMidi(34, -1), 70);
  assert.equal(S.diaToMidi(38, 1), 78); // F#5
  assert.equal(S.diaToMidi(21, 0), 48); // C3
});

test('bar fills and cursor moves on', () => {
  const r = fill(start(), 4, { ...Q, dia: 30 });
  assert.equal(S.barStatus(r.score, 0).state, 'ok');
  assert.deepEqual(S.barStatus(r.score, 0), { used: 4, cap: 4, state: 'ok' });
  assert.deepEqual(r.cur, { bar: 1, ev: 0 });
  assert.equal(r.score.bars.length, 2);
});

test('mid-bar insert overfills, never spills', () => {
  let r = fill(start(), 4, { ...Q, dia: 30 });
  r = fill(r, 2, { ...Q, dia: 32 });
  const bar1 = JSON.stringify(r.score.bars[1]);
  const r2 = S.place(r.score, { bar: 0, ev: 1 }, { ...Q, dia: 35 });
  assert.equal(S.barStatus(r2.score, 0).state, 'over');
  assert.equal(r2.score.bars[0].ev.length, 5);
  assert.equal(r2.score.bars[0].ev[1].ps[0].m, 72);
  assert.equal(JSON.stringify(r2.score.bars[1]), bar1);
  assert.deepEqual(r2.cur, { bar: 0, ev: 2 });
});

test('end-of-bar split ties into next bar', () => {
  let r = fill(start(), 3, { ...Q, dia: 30 });
  r = put(r, { base: 'h', dots: 0, dia: 32 });
  const b0 = r.score.bars[0].ev, b1 = r.score.bars[1].ev;
  assert.equal(b0.length, 4);
  const last = b0[3];
  assert.equal(last.base, 'q');
  assert.equal(last.tie, true);
  assert.equal(b1.length, 1);
  assert.equal(b1[0].base, 'q');
  assert.equal(b1[0].tie, undefined);
  assert.deepEqual(b1[0].ps.map(p => p.m), last.ps.map(p => p.m));
  assert.equal(S.barStatus(r.score, 0).state, 'ok');
  assert.deepEqual(r.cur, { bar: 1, ev: 1 });
});

test('split remainder uses dotted values and tie chains', () => {
  // 4/4, 1 beat used, whole note: 3 beats (dotted half, tied) + 1 beat (quarter)
  let r = put(start(), { ...Q, dia: 30 });
  r = put(r, { base: 'w', dots: 0, dia: 32 });
  assert.deepEqual(r.score.bars[0].ev.slice(1).map(e => [e.base, e.dots, e.tie]), [['h', 1, true]]);
  assert.deepEqual(r.score.bars[1].ev.map(e => [e.base, e.dots, e.tie]), [['q', 0, undefined]]);
  // 3/4, 0.5 used, dotted half (3 beats): 2.5 in bar -> h (tied) + 8 (tied); 0.5 next -> 8
  let t = put(start({ ts: [3, 4] }), { base: '8', dots: 0, dia: 30 });
  t = put(t, { base: 'h', dots: 1, dia: 32 });
  assert.deepEqual(t.score.bars[0].ev.slice(1).map(e => [e.base, e.dots, e.tie]), [['h', 0, true], ['8', 0, true]]);
  assert.deepEqual(t.score.bars[1].ev.map(e => [e.base, e.dots, e.tie]), [['8', 0, undefined]]);
});

test('rests split without ties', () => {
  let r = fill(start(), 3, { ...Q, dia: 30 });
  r = put(r, { base: 'h', dots: 0, rest: true });
  const a = r.score.bars[0].ev[3], b = r.score.bars[1].ev[0];
  assert.equal(a.rest, true); assert.equal(b.rest, true);
  assert.equal(a.tie, undefined);
  assert.deepEqual(a.ps, []); assert.deepEqual(b.ps, []);
});

test('placing at the end of a full bar goes to the next bar', () => {
  let r = fill(start(), 4, { ...Q, dia: 30 });
  r = S.place(r.score, { bar: 0, ev: 4 }, { ...Q, dia: 32 });
  assert.equal(r.score.bars[0].ev.length, 4);
  assert.equal(r.score.bars[1].ev.length, 1);
  assert.deepEqual(r.cur, { bar: 1, ev: 1 });
});

test('triplets are never split', () => {
  let t = fill(start(), 3, { ...Q, dia: 30 });
  t = put(t, { base: 'h', dots: 0, tup: 3, dia: 30 }); // 4/3 > 1 left
  assert.equal(t.score.bars[0].ev.length, 4);
  assert.equal(S.barStatus(t.score, 0).state, 'over');
});

test('pickup and last bar may be short', () => {
  let r = put(start({ pickup: 1 }), { ...Q, dia: 30 });
  assert.deepEqual(S.barStatus(r.score, 0), { used: 1, cap: 1, state: 'ok' });
  assert.deepEqual(r.cur, { bar: 1, ev: 0 });
  const s = r.score;
  const q = () => ({ base: 'q', dots: 0, ps: [{ m: 60, dia: 28 }] });
  s.bars.push({ ev: [q()] }, { ev: [q(), q(), q(), q()] }, { ev: [q()] });
  // bar 1 was empty; now bars 1..4
  s.bars[1].ev = [q(), q()];
  assert.equal(S.barStatus(s, 1).state, 'short');
  assert.equal(S.barStatus(s, 2).state, 'short');
  assert.equal(S.barStatus(s, 3).state, 'ok');
  assert.equal(S.barStatus(s, 4).state, 'ok'); // last bar
  // bar 0 longer than the pickup is over
  s.bars[0].ev.push(q());
  assert.equal(S.barStatus(s, 0).state, 'over');
  // without a pickup, a short bar 0 is short
  const n = S.newScore({}); n.bars[0].ev.push(q()); n.bars.push({ ev: [] });
  assert.equal(S.barStatus(n, 0).state, 'short');
});

test('key signature applies', () => {
  const r = start({ key: -1 });
  assert.equal(S.alterAt(r.score, r.cur, 34), -1);
  assert.equal(S.alterAt(r.score, r.cur, 33), 0);
  const p = put(r, { ...Q, dia: 34 });
  assert.equal(p.score.bars[0].ev[0].ps[0].m, 70);
  assert.equal(p.score.bars[0].ev[0].ps[0].shown, undefined);
  const sharps = S.newScore({ key: 2 }); // F# C#
  assert.equal(S.alterAt(sharps, { bar: 0, ev: 0 }, 31), 1);
  assert.equal(S.alterAt(sharps, { bar: 0, ev: 0 }, 28), 1);
  assert.equal(S.alterAt(sharps, { bar: 0, ev: 0 }, 32), 0);
});

test('accidental carries to bar end only', () => {
  let r = start({ key: -1 });
  r = put(r, { ...Q, dia: 34, alter: 0 });
  r = put(r, { ...Q, dia: 34 });
  r = fill(r, 2, { ...Q, dia: 30 });
  const b0 = r.score.bars[0].ev;
  assert.equal(b0[0].ps[0].m, 71);
  assert.equal(b0[0].ps[0].shown, 0);
  assert.equal(b0[1].ps[0].m, 71);
  assert.equal(b0[1].ps[0].shown, undefined);
  assert.deepEqual(r.cur, { bar: 1, ev: 0 });
  r = put(r, { ...Q, dia: 34 });
  assert.equal(r.score.bars[1].ev[0].ps[0].m, 70);
  assert.equal(r.score.bars[1].ev[0].ps[0].shown, undefined);
});

test('inserting an accidental before a note re-spells the later one', () => {
  let r = start({ key: -1 });
  r = put(r, { ...Q, dia: 34 }); // Bb
  r = S.place(r.score, { bar: 0, ev: 0 }, { ...Q, dia: 34, alter: 0 }); // B natural before it
  const b = r.score.bars[0].ev;
  assert.equal(b[0].ps[0].m, 71); assert.equal(b[0].ps[0].shown, 0);
  assert.equal(b[1].ps[0].m, 70); assert.equal(b[1].ps[0].shown, -1);
});

test('triplet beats', () => {
  assert.ok(near(S.evBeats({ base: '8', dots: 0, tup: 3 }), 1 / 3));
  assert.equal(S.evBeats({ base: 'q', dots: 1 }), 1.5);
  assert.equal(S.evBeats({ base: '16', dots: 0 }), 0.25);
  let r = start({ ts: [1, 4] });
  r = fill(r, 3, { base: '8', dots: 0, tup: 3, dia: 30 });
  assert.equal(S.barStatus(r.score, 0).state, 'ok');
  assert.ok(near(S.barStatus(r.score, 0).used, 1));
  assert.deepEqual(r.cur, { bar: 1, ev: 0 });
});

test('remove', () => {
  let r = fill(start(), 4, { ...Q, dia: 30 });
  r = put(r, { ...Q, dia: 32 });
  // mid-bar remove
  let x = S.remove(r.score, { bar: 0, ev: 1 });
  assert.equal(x.score.bars[0].ev.length, 3);
  assert.deepEqual(x.cur, { bar: 0, ev: 1 });
  // end-of-bar removes the last event
  x = S.remove(r.score, { bar: 1, ev: 1 });
  assert.equal(x.score.bars[1].ev.length, 0);
  assert.deepEqual(x.cur, { bar: 1, ev: 0 });
  // empty bar (not bar 0) is removed, cursor to the end of the previous bar
  x = S.remove(x.score, x.cur);
  assert.equal(x.score.bars.length, 1);
  assert.deepEqual(x.cur, { bar: 0, ev: 4 });
  // empty bar 0 stays
  const e = S.remove(S.newScore({}), { bar: 0, ev: 0 });
  assert.equal(e.score.bars.length, 1);
  assert.deepEqual(e.cur, { bar: 0, ev: 0 });
});

test('edit ops act on the event at the cursor or the last one', () => {
  let r = fill(start(), 2, { ...Q, dia: 30 }); // E4 E4
  let x = S.octave(r.score, { bar: 0, ev: 0 }, 1);
  assert.deepEqual(x.score.bars[0].ev[0].ps, [{ m: 76, dia: 37 }]);
  x = S.octave(r.score, r.cur, -1); // end of bar -> last event
  assert.deepEqual(x.score.bars[0].ev[1].ps, [{ m: 52, dia: 23 }]);
  x = S.setAlter(r.score, { bar: 0, ev: 0 }, -1);
  assert.deepEqual(x.score.bars[0].ev[0].ps, [{ m: 63, dia: 30, shown: -1 }]);
  assert.deepEqual(x.score.bars[0].ev[1].ps, [{ m: 64, dia: 30, shown: 0 }]);
  x = S.setLength(r.score, { bar: 0, ev: 0 }, { base: 'w', dots: 0 });
  assert.deepEqual([x.score.bars[0].ev[0].base, x.score.bars[0].ev[0].dots], ['w', 0]);
  assert.equal(x.score.bars[0].ev.length, 2);
  assert.equal(S.barStatus(x.score, 0).state, 'over');
  x = S.toggleTie(r.score, { bar: 0, ev: 0 });
  assert.equal(x.score.bars[0].ev[0].tie, true);
  x = S.toggleTie(x.score, { bar: 0, ev: 0 });
  assert.equal(x.score.bars[0].ev[0].tie, undefined);
  x = S.toggleSlide(r.score, { bar: 0, ev: 0 });
  assert.equal(x.score.bars[0].ev[0].sl, true);
  x = S.setLook(r.score, { bar: 0, ev: 0 }, { dyn: 'p', ferm: true });
  assert.deepEqual(x.score.bars[0].ev[0].look, { dyn: 'p', ferm: true });
  x = S.setLook(x.score, { bar: 0, ev: 0 }, { dyn: null, ferm: false });
  assert.equal(x.score.bars[0].ev[0].look, undefined);
  x = S.addToChord(r.score, { bar: 0, ev: 0 }, { dia: 32 }); // add G4 above E4
  assert.deepEqual(x.score.bars[0].ev[0].ps.map(p => p.m), [67, 64]);
  x = S.addToChord(x.score, { bar: 0, ev: 0 }, { dia: 28, alter: 1 }); // C#4 below
  assert.deepEqual(x.score.bars[0].ev[0].ps.map(p => p.m), [67, 64, 61]);
  assert.equal(x.score.bars[0].ev[0].ps[2].shown, 1);
});

test('setBar patches and keeps changes only', () => {
  const r = fill(start(), 4, { ...Q, dia: 34 }); // B4 x4, then empty bar 1
  let s = S.setBar(r.score, 1, { ts: [3, 4], key: -1, sec: 'A', repStart: true, tempo: 120 }).score;
  assert.deepEqual(S.ctx(s, 1), { ts: [3, 4], key: -1, clef: 'treble', tempo: 120 });
  assert.equal(S.barCap(s, 1), 3);
  assert.equal(s.bars[1].sec, 'A'); assert.equal(s.bars[1].repStart, true);
  s = S.setBar(s, 1, { ts: [4, 4], sec: null, repStart: false }).score; // same as bar 0: not stored
  assert.equal(s.bars[1].ts, undefined); assert.equal(s.bars[1].sec, undefined); assert.equal(s.bars[1].repStart, undefined);
  assert.equal(S.barCap(s, 1), 4);
  assert.equal(S.barCap(S.setBar(s, 0, { ts: [6, 8] }).score, 0), 3);
  // key change keeps pitches, re-spells: B natural in F major now shows a natural
  s = S.setBar(r.score, 0, { key: -1 }).score;
  assert.deepEqual(s.bars[0].ev[0].ps, [{ m: 71, dia: 34, shown: 0 }]);
  assert.equal(s.bars[0].ev[1].ps[0].shown, undefined);
  // bar 0 keeps ts/key/clef
  s = S.setBar(r.score, 0, { key: null, clef: 'bass' }).score;
  assert.equal(s.bars[0].key, 0); assert.equal(s.bars[0].clef, 'bass');
});

test('ops do not mutate', () => {
  let r = fill(start({ key: -1 }), 3, { ...Q, dia: 30 });
  const s = r.score, snap = JSON.stringify(s), c = { bar: 0, ev: 1 }, cs = JSON.stringify(c);
  const ops = [
    () => S.place(s, c, { ...Q, dia: 32 }),
    () => S.place(s, { bar: 0, ev: 3 }, { base: 'h', dots: 0, dia: 32 }),
    () => S.addToChord(s, c, { dia: 34 }),
    () => S.remove(s, c),
    () => S.setLength(s, c, { base: '8', dots: 0 }),
    () => S.setAlter(s, c, 1),
    () => S.octave(s, c, 1),
    () => S.toggleTie(s, c),
    () => S.toggleSlide(s, c),
    () => S.setBar(s, 0, { key: 2, sec: 'B' }),
    () => S.setLook(s, c, { stacc: true }),
  ];
  for (const op of ops) {
    const out = op();
    assert.ok(out.score !== s);
    assert.equal(JSON.stringify(s), snap);
    assert.equal(JSON.stringify(c), cs);
  }
});
