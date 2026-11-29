/* Range ops for the Write editor: rangeList, copyRange, clearRange, pasteAt, transposeRange. */
const test = require('node:test'), assert = require('node:assert');
const S = require('../score');

const put = (r, o) => S.place(r.score, r.cur, o);
const STEPS = 'CDEFGAB';
const n = (name, base, dots) => { // 'Bb4' -> place options
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  return { base: base || 'q', dots: dots || 0, dia: +m[3] * 7 + STEPS.indexOf(m[1]), alter: m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0 };
};
const build = (opts, notes) => {
  let r = { score: S.newScore(opts), cur: { bar: 0, ev: 0 } };
  for (const o of notes) r = put(r, o);
  return r.score;
};
const shape = bar => bar.ev.map(e => [e.base, e.dots, e.rest ? 'r' : e.ps.map(p => p.m).join(','), !!e.tie]);
const allOk = s => s.bars.forEach((_, i) => assert.equal(S.barStatus(s, i).state, 'ok', 'bar ' + i));
const frozen = s => JSON.stringify(s);

// bar 0: C D E F quarters, bar 1: G A B C5 quarters, bar 2: four quarter rests... (3 bars, all full)
const three = () => build({}, ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'E4', 'E4', 'E4', 'E4'].map(x => n(x)));

test('rangeList: inclusive, either order, across bars', () => {
  const s = three();
  const want = [{ bar: 0, ev: 2 }, { bar: 0, ev: 3 }, { bar: 1, ev: 0 }, { bar: 1, ev: 1 }];
  assert.deepEqual(S.rangeList(s, { bar: 0, ev: 2 }, { bar: 1, ev: 1 }), want);
  assert.deepEqual(S.rangeList(s, { bar: 1, ev: 1 }, { bar: 0, ev: 2 }), want);
  assert.deepEqual(S.rangeList(s, { bar: 1, ev: 4 }, { bar: 1, ev: 4 }), [{ bar: 1, ev: 3 }], 'end of bar = last event');
});

test('copy + paste of a 4-note bar into the next bar gives identical pitches and lengths', () => {
  const s = three(), before = frozen(s);
  const clip = S.copyRange(s, { bar: 0, ev: 0 }, { bar: 0, ev: 3 });
  assert.equal(clip.beats, 4);
  assert.equal(clip.events.length, 4);
  const r = S.pasteAt(s, { bar: 1, ev: 0 }, clip);
  assert.deepEqual(shape(r.score.bars[1]), shape(s.bars[0]));
  assert.deepEqual(shape(r.score.bars[2]), shape(s.bars[2]), 'bar after untouched');
  assert.deepEqual(r.range, { a: { bar: 1, ev: 0 }, b: { bar: 1, ev: 3 } });
  assert.deepEqual(r.cur, { bar: 1, ev: 4 });
  allOk(r.score);
  assert.equal(frozen(s), before, 'input not mutated');
});

test('copy keeps ties inside, drops the tie off the last event', () => {
  // C4 half tied over the bar (beats 3-4 + 1-2 of bar 1)
  const s = build({}, [n('C4'), n('D4'), n('E4'), n('G4', 'h'), n('A4'), n('B4')]);
  assert.equal(s.bars[0].ev[3].tie, true);
  const c1 = S.copyRange(s, { bar: 0, ev: 3 }, { bar: 1, ev: 0 });
  assert.deepEqual(c1.events.map(e => !!e.tie), [true, false]);
  const c2 = S.copyRange(s, { bar: 0, ev: 2 }, { bar: 0, ev: 3 });
  assert.deepEqual(c2.events.map(e => !!e.tie), [false, false]);
  assert.equal(s.bars[0].ev[3].tie, true, 'source kept');
});

test('paste across a bar line splits with ties', () => {
  const s = three();
  const clip = S.copyRange(s, { bar: 0, ev: 0 }, { bar: 0, ev: 1 }); // C4 D4 -> make D a half
  clip.events[1].base = 'h'; clip.beats = 3;
  const r = S.pasteAt(s, { bar: 1, ev: 2 }, clip); // beats 2..5 of bar 1 -> crosses into bar 2
  assert.deepEqual(shape(r.score.bars[1]), [['q', 0, '67', false], ['q', 0, '69', false], ['q', 0, '60', false], ['q', 0, '62', true]]);
  assert.deepEqual(shape(r.score.bars[2]), [['q', 0, '62', false], ['q', 0, '64', false], ['q', 0, '64', false], ['q', 0, '64', false]]);
  allOk(r.score);
  assert.deepEqual(r.range, { a: { bar: 1, ev: 2 }, b: { bar: 2, ev: 0 } });
});

test('paste over the start of a long note: the leftover becomes rests (no new attack)', () => {
  const s = build({}, [n('C4', 'w'), n('D4'), n('D4'), n('D4'), n('D4')]);
  const clip = { events: [{ base: 'q', dots: 0, ps: [{ m: 64, dia: 30 }] }], beats: 1 };
  const r = S.pasteAt(s, { bar: 0, ev: 0 }, clip);
  assert.deepEqual(shape(r.score.bars[0]), [['q', 0, '64', false], ['h', 1, 'r', false]]);
  // a cursor inside the bar after a split: the clip goes at that event's start
  const r2 = S.pasteAt(r.score, { bar: 0, ev: 1 }, { events: [clip.events[0], clip.events[0]], beats: 2 });
  assert.deepEqual(shape(r2.score.bars[0]), [['q', 0, '64', false], ['q', 0, '64', false], ['q', 0, '64', false], ['q', 0, 'r', false]]);
  allOk(r2.score);
});

test('paste past the end adds bars', () => {
  const s = three();
  const clip = S.copyRange(s, { bar: 0, ev: 0 }, { bar: 1, ev: 3 }); // 8 beats
  const r = S.pasteAt(s, { bar: 2, ev: 2 }, clip);
  assert.equal(r.score.bars.length, 5);
  const mel = S.toMel(r.score).map(e => e[0][0]);
  assert.deepEqual(mel, [60, 62, 64, 65, 67, 69, 71, 72, 64, 64, 60, 62, 64, 65, 67, 69, 71, 72]);
  allOk(r.score);
  assert.deepEqual(r.range.b, { bar: 4, ev: 1 });
});

test('paste into an empty last bar fills it', () => {
  const s = build({}, ['C4', 'D4', 'E4', 'F4'].map(x => n(x)));
  assert.equal(s.bars.length, 2);
  const clip = S.copyRange(s, { bar: 0, ev: 0 }, { bar: 0, ev: 3 });
  const r = S.pasteAt(s, { bar: 1, ev: 0 }, clip);
  assert.deepEqual(shape(r.score.bars[1]), shape(s.bars[0]));
  assert.equal(r.score.bars.length, 2);
});

test('toMel of a pasted repeat sounds as the phrase twice', () => {
  const s = build({}, [n('C4'), n('D4'), n('E4', 'h'), n('G4'), n('A4'), n('B4'), n('C5')]);
  const clip = S.copyRange(s, { bar: 0, ev: 0 }, { bar: 0, ev: 2 });
  const r = S.pasteAt(s, { bar: 1, ev: 0 }, clip);
  const mel = S.toMel(r.score).map(e => [e[0][0], e[1]]);
  assert.deepEqual(mel, [[60, 1], [62, 1], [64, 2], [60, 1], [62, 1], [64, 2]]);
});

test('paste into a different key respells (A# in F becomes Bb)', () => {
  let s = build({}, [n('A#4'), n('C4'), n('C4'), n('C4'), n('C4'), n('C4'), n('C4'), n('C4')]);
  s = S.setBar(s, 1, { key: -1 }).score;
  const clip = S.copyRange(s, { bar: 0, ev: 0 }, { bar: 0, ev: 0 });
  const r = S.pasteAt(s, { bar: 1, ev: 0 }, clip);
  const p = r.score.bars[1].ev[0].ps[0];
  assert.equal(p.m, 70);
  assert.equal(p.dia, 4 * 7 + 6, 'B');
  assert.equal(p.shown, undefined, 'Bb is in the key');
});

test('clearRange: rests of the same lengths, bars stay ok, ties into the range dropped', () => {
  const s = build({}, [n('C4'), n('D4'), n('E4'), n('G4', 'h'), n('A4'), n('B4')]), before = frozen(s);
  const r = S.clearRange(s, { bar: 1, ev: 0 }, { bar: 1, ev: 1 });
  assert.equal(r.score.bars[0].ev[3].tie, undefined, 'tie into the range dropped');
  assert.deepEqual(shape(r.score.bars[1]), [['q', 0, 'r', false], ['q', 0, 'r', false], ['q', 0, '71', false]]);
  allOk(r.score);
  assert.equal(frozen(s), before);
  const r2 = S.clearRange(three(), { bar: 0, ev: 1 }, { bar: 2, ev: 2 });
  allOk(r2.score);
  assert.equal(S.toMel(r2.score).length, 2);
});

test('transpose ±1/±2/±12, rests untouched, input not mutated', () => {
  const s = build({}, [n('C4'), n('E4'), n('G4'), n('C5')]), before = frozen(s);
  const ms = (sc) => sc.bars[0].ev.map(e => e.ps.map(p => p.m)[0]);
  assert.deepEqual(ms(S.transposeRange(s, { bar: 0, ev: 0 }, { bar: 0, ev: 3 }, 1).score), [61, 65, 68, 73]);
  assert.deepEqual(ms(S.transposeRange(s, { bar: 0, ev: 3 }, { bar: 0, ev: 0 }, -2).score), [58, 62, 65, 70]);
  assert.deepEqual(ms(S.transposeRange(s, { bar: 0, ev: 1 }, { bar: 0, ev: 2 }, 12).score), [60, 76, 79, 72]);
  const d = S.transposeRange(s, { bar: 0, ev: 0 }, { bar: 0, ev: 0 }, -12).score.bars[0].ev[0].ps[0];
  assert.deepEqual([d.m, d.dia], [48, 21]);
  assert.equal(frozen(s), before);
  const withRest = build({}, [n('C4'), { base: 'q', dots: 0, rest: true }]);
  const t = S.transposeRange(withRest, { bar: 0, ev: 0 }, { bar: 0, ev: 1 }, 2).score;
  assert.equal(t.bars[0].ev[1].rest, true);
  assert.deepEqual(t.bars[0].ev[1].ps, []);
});

test('transpose keeps a tie across a bar and spells flats in key -1', () => {
  const s = build({ key: -1 }, [n('C5'), n('C5'), n('C5'), n('C5', 'h'), n('A4'), n('A4')]);
  assert.equal(s.bars[0].ev[3].tie, true);
  const r = S.transposeRange(s, { bar: 0, ev: 3 }, { bar: 1, ev: 0 }, -2);
  const a = r.score.bars[0].ev[3], b = r.score.bars[1].ev[0];
  assert.equal(a.tie, true);
  assert.deepEqual([a.ps[0].m, b.ps[0].m], [70, 70]);
  assert.equal(a.ps[0].dia, 4 * 7 + 6, 'Bb (B step), not A#');
  assert.equal(a.ps[0].shown, undefined, 'in the key');
  const up = S.transposeRange(s, { bar: 1, ev: 1 }, { bar: 1, ev: 1 }, 1).score.bars[1].ev[1].ps[0];
  assert.deepEqual([up.m, up.dia], [70, 34], 'A + 1 in F = Bb');
  // whole tone down of each of four notes
  const four = S.transposeRange(s, { bar: 0, ev: 0 }, { bar: 0, ev: 3 }, -2).score;
  assert.deepEqual(four.bars[0].ev.map(e => e.ps[0].m), [70, 70, 70, 70]);
  assert.equal(S.toMel(four)[0][0][0], 70);
});

test('paste cutting a tied note: its leftover and the tied continuation become rests', () => {
  const s = build({}, [n('C4'), n('D4'), n('E4'), n('G4', 'w'), n('A4')]);
  assert.deepEqual(shape(s.bars[1]).map(x => x[2]), ['67', '69']);
  const clip = { events: [{ base: 'q', dots: 0, ps: [{ m: 72, dia: 35 }] }, { base: '8', dots: 0, ps: [{ m: 74, dia: 36 }] }], beats: 1.5 };
  const r = S.pasteAt(s, { bar: 0, ev: 2 }, clip);
  assert.deepEqual(shape(r.score.bars[0]), [['q', 0, '60', false], ['q', 0, '62', false], ['q', 0, '72', false], ['8', 0, '74', false], ['8', 0, 'r', false]]);
  assert.deepEqual(shape(r.score.bars[1]), [['h', 1, 'r', false], ['q', 0, '69', false]]);
  allOk(r.score);
  assert.deepEqual(S.toMel(r.score).map(e => e[0][0]), [60, 62, 72, 74, 69]);
});

test('a triplet crossing the bar line on paste is split into tied values; no bar overfills', () => {
  const s = three();
  const t = m => ({ base: 'q', dots: 0, tup: 3, ps: [{ m, dia: 28 }] });
  const clip = { events: [t(60), t(60), t(60)], beats: 2 };
  const r = S.pasteAt(s, { bar: 0, ev: 3 }, clip); // beats 3..5: the 2nd triplet crosses
  allOk(r.score);
  r.score.bars.forEach((_, i) => assert.ok(S.barStatus(r.score, i).used <= S.barCap(r.score, i) + 1e-9, 'bar ' + i));
  const last0 = r.score.bars[0].ev[r.score.bars[0].ev.length - 1];
  assert.equal(last0.tie, true, 'tied over the bar line');
  const beats = S.toMel(r.score).map(e => +e[1].toFixed(6));
  assert.deepEqual(beats.slice(0, 6), [1, 1, 1, 0.666667, 0.666667, 0.666667]);
});

test('transpose drops a tie at the range edge when the pitches no longer match', () => {
  const s = build({}, [n('C5'), n('C5'), n('C5'), n('C5', 'h'), n('A4'), n('A4')]);
  const a = S.transposeRange(s, { bar: 0, ev: 3 }, { bar: 0, ev: 3 }, 1).score;
  assert.equal(a.bars[0].ev[3].tie, undefined, 'tie out of the range');
  const b = S.transposeRange(s, { bar: 1, ev: 0 }, { bar: 1, ev: 0 }, 1).score;
  assert.equal(b.bars[0].ev[3].tie, undefined, 'tie into the range');
  const c = S.transposeRange(s, { bar: 0, ev: 3 }, { bar: 1, ev: 0 }, 1).score;
  assert.equal(c.bars[0].ev[3].tie, true, 'whole chain moved: kept');
});

test('key 0: a black key is a sharp going up, a flat going down', () => {
  const s = build({}, [n('E4'), n('F4'), n('C4')]);
  const dn = S.transposeRange(s, { bar: 0, ev: 0 }, { bar: 0, ev: 0 }, -1).score.bars[0].ev[0].ps[0];
  assert.deepEqual([dn.m, dn.dia, dn.shown], [63, 30, -1], 'Eb');
  const up = S.transposeRange(s, { bar: 0, ev: 1 }, { bar: 0, ev: 1 }, 1).score.bars[0].ev[1].ps[0];
  assert.deepEqual([up.m, up.dia, up.shown], [66, 31, 1], 'F#');
  const b = S.transposeRange(s, { bar: 0, ev: 2 }, { bar: 0, ev: 2 }, -1).score.bars[0].ev[2].ps[0];
  assert.deepEqual([b.m, b.dia], [59, 27], 'C - 1 = B natural');
});
