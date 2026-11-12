const test = require('node:test'), assert = require('node:assert');
const S = require('../score');

// quarter note on dia (no accidental) as a raw event
const q = (dia, extra) => Object.assign({ base: 'q', dots: 0, ps: [{ m: S.diaToMidi(dia, 0), dia }] }, extra || {});
const sc = (bars, opts) => S.respell(Object.assign({ v: 1, tempo: 90, pickup: 0, bars }, opts || {}));
const secs = s => S.toMel(s).map(e => e[2]);

test('remove: a mid-bar event section moves to the next event in the bar', () => {
  const s = sc([{ ev: [q(28), q(30, { sec: 'B' }), q(32), q(34)], ts: [4, 4], key: 0, clef: 'treble' }]);
  const x = S.remove(s, { bar: 0, ev: 1 });
  assert.equal(x.score.bars[0].ev[1].sec, 'B');
  assert.deepEqual(secs(x.score), [null, 'B', null]);
});

test('remove: the last event section moves onto the next bar', () => {
  const s = sc([
    { ev: [q(28), q(30), q(32), q(34, { sec: 'B' })], ts: [4, 4], key: 0, clef: 'treble' },
    { ev: [q(35), q(35), q(35), q(35)] },
  ]);
  const x = S.remove(s, { bar: 0, ev: 3 });
  assert.equal(x.score.bars[1].sec, 'B');
  assert.deepEqual(secs(x.score), [null, null, null, 'B', null, null, null]);
  // end-of-bar remove (pop) does the same
  const y = S.remove(s, { bar: 0, ev: 4 });
  assert.equal(y.score.bars[1].sec, 'B');
});

test('remove: a later section already on the next event wins', () => {
  const s = sc([{ ev: [q(28), q(30, { sec: 'B' }), q(32, { sec: 'C' })], ts: [4, 4], key: 0, clef: 'treble' }]);
  const x = S.remove(s, { bar: 0, ev: 1 });
  assert.equal(x.score.bars[0].ev[1].sec, 'C');
});

test('remove: an empty bar folds its settings onto the following bar', () => {
  const s = sc([
    { ev: [q(28), q(28), q(28), q(28)], ts: [4, 4], key: 0, clef: 'treble' },
    { ev: [], key: -1, ts: [3, 4], sec: 'B', repStart: true, tempo: 120 },
    { ev: [q(34), q(34), q(34)] },
    { ev: [q(34), q(34), q(34)] },
  ]);
  const x = S.remove(s, { bar: 1, ev: 0 });
  assert.equal(x.score.bars.length, 3);
  const b = x.score.bars[1];
  assert.equal(b.key, -1); assert.deepEqual(b.ts, [3, 4]); assert.equal(b.sec, 'B');
  assert.equal(b.repStart, true); assert.equal(b.tempo, 120);
  assert.deepEqual(S.ctx(x.score, 2), { ts: [3, 4], key: -1, clef: 'treble', tempo: 120 });
  // B4 in bar 1 is Si flat via the key now: no accidental drawn
  assert.equal(b.ev[0].ps[0].shown, 0);
});

test('remove: the following bar keeps its own settings', () => {
  const s = sc([
    { ev: [q(28), q(28), q(28), q(28)], ts: [4, 4], key: 0, clef: 'treble' },
    { ev: [], key: -1, sec: 'B' },
    { ev: [q(34)], key: 2, sec: 'C' },
  ]);
  const x = S.remove(s, { bar: 1, ev: 0 });
  assert.equal(x.score.bars[1].key, 2);
  assert.equal(x.score.bars[1].sec, 'C');
});

test('remove: a folded setting equal to what is in effect is not stored', () => {
  const s = sc([
    { ev: [q(28), q(28), q(28), q(28)], ts: [4, 4], key: -1, clef: 'treble' },
    { ev: [], key: 0 },
    { ev: [q(34)], key: -1 },
  ]);
  const x = S.remove(s, { bar: 1, ev: 0 });
  assert.equal(x.score.bars[1].key, undefined);
  assert.equal(S.ctx(x.score, 1).key, -1);
});

test('setSection on a mid-bar event, on the first event, and clearing', () => {
  const s = sc([{ ev: [q(28), q(30), q(32)], ts: [4, 4], key: 0, clef: 'treble' }]);
  let x = S.setSection(s, { bar: 0, ev: 1 }, 'Köprü');
  assert.equal(x.score.bars[0].ev[1].sec, 'Köprü');
  assert.deepEqual(x.cur, { bar: 0, ev: 1 });
  assert.deepEqual(secs(x.score), [null, 'Köprü', null]);
  x = S.setSection(x.score, { bar: 0, ev: 1 }, null);
  assert.equal(x.score.bars[0].ev[1].sec, undefined);
  // end of bar -> last event
  x = S.setSection(s, { bar: 0, ev: 3 }, 'C');
  assert.equal(x.score.bars[0].ev[2].sec, 'C');
  // first event -> bar.sec, and any ev.sec there is cleared
  const t = sc([{ ev: [q(28, { sec: 'old' }), q(30)], ts: [4, 4], key: 0, clef: 'treble' }]);
  x = S.setSection(t, { bar: 0, ev: 0 }, 'A');
  assert.equal(x.score.bars[0].sec, 'A');
  assert.equal(x.score.bars[0].ev[0].sec, undefined);
  x = S.setSection(x.score, { bar: 0, ev: 0 }, '');
  assert.equal(x.score.bars[0].sec, undefined);
  // empty bar -> bar.sec
  const e = sc([{ ev: [q(28), q(28), q(28), q(28)], ts: [4, 4], key: 0, clef: 'treble' }, { ev: [] }]);
  x = S.setSection(e, { bar: 1, ev: 0 }, 'B');
  assert.equal(x.score.bars[1].sec, 'B');
  assert.equal(JSON.stringify(e).includes('"B"'), false); // input not mutated
});

test('toMel: a tie before a repeat jump does not merge into the jumped-to note', () => {
  // bar 0: E4 x3, E4 tied  | bar 1 (repEnd): E4 x4 -> loop back to bar 0
  const s = sc([
    { ev: [q(30), q(30), q(30), q(30)], ts: [4, 4], key: 0, clef: 'treble' },
    { ev: [q(30), q(30), q(30), q(30, { tie: true })], repEnd: true },
  ]);
  const mel = S.toMel(s);
  assert.equal(mel.length, 16);
  assert.ok(mel.every(e => e[1] === 1));
});

test('toMel: a tie into a skipped 1st ending does not merge into the 2nd ending', () => {
  const s = sc([
    { ev: [q(30), q(30), q(30), q(30, { tie: true })], ts: [4, 4], key: 0, clef: 'treble', repStart: true },
    { ev: [q(30), q(30), q(30), q(30)], ending: 1, repEnd: true },
    { ev: [q(30), q(30), q(30), q(30)], ending: 2 },
  ]);
  assert.deepEqual(S.playOrder(s), [0, 1, 0, 2]);
  const mel = S.toMel(s);
  // pass 1: bar 0's tie merges into bar 1 (consecutive): 3 + (1+1) + 3 = 7 events; pass 2: 0 -> 2 jump, no merge
  assert.deepEqual(mel.map(e => e[1]), [1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
});
