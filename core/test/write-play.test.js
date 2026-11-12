/* wrSchedule, the Write view's playback scheduler, taken from komuzlab.html between the wr-pure markers. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const K = require('../score');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* wr-pure:start'), b = html.indexOf('/* wr-pure:end */');
const wrSchedule = new Function('KScore', html.slice(a, b) + '\nreturn wrSchedule;')(K);

const n = (m, base, o) => Object.assign({ base: base || 'q', ps: [{ m, dia: 0, alter: 0 }] }, o);
const rest = base => ({ base: base || 'q', rest: true });
const score = (bars, tempo) => ({ v: 1, tempo: tempo || 120, pickup: 0, bars: bars.map(ev => (Array.isArray(ev) ? { ev } : ev)) });
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, x + ' vs ' + y);

test('notes in time, rests skipped but counted', () => {
  const s = score([[n(60), rest(), n(62, 'h')]]);
  const r = wrSchedule(s, 0);
  assert.equal(r.length, 2);
  near(r[0].t, 0); near(r[0].dur, 0.5);
  near(r[1].t, 1); near(r[1].dur, 1);
  assert.deepEqual([r[1].bar, r[1].ev], [0, 2]);
});

test('chords sound together, high to low', () => {
  const s = score([[{ base: 'q', ps: [{ m: 60 }, { m: 67 }] }]]);
  assert.deepEqual(wrSchedule(s, 0)[0].ps, [67, 60]);
});

test('ties merge into one long note; different pitch does not', () => {
  const s = score([[n(60, 'q', { tie: true }), n(60, 'q', { tie: true })], [n(60), n(62, 'q', { tie: true }), n(64)]]);
  const r = wrSchedule(s, 0);
  assert.equal(r.length, 3); // three tied C's (across the barline) = one note
  near(r[0].dur, 1.5);
  near(r[1].t, 1.5); near(r[2].t, 2);
});

test('triplets', () => {
  const t = m => n(m, 'q', { tup: 3 });
  const r = wrSchedule(score([[t(60), t(62), t(64)]], 60), 0);
  near(r[1].t, 2 / 3); near(r[2].t, 4 / 3);
});

test('tempo changes per bar', () => {
  const s = score([[n(60), n(60)], { ev: [n(62), n(62)], tempo: 60 }], 120);
  const r = wrSchedule(s, 0);
  near(r[2].t, 1); near(r[2].dur, 1); near(r[3].t, 2);
});

test('start bar, and repeats played out', () => {
  const s = score([[n(60)], { ev: [n(62)], repStart: true }, { ev: [n(64)], repEnd: true }, [n(65)]], 60);
  assert.deepEqual(wrSchedule(s, 0).map(x => x.bar), [0, 1, 2, 1, 2, 3]);
  assert.deepEqual(wrSchedule(s, 2).map(x => x.bar), [2, 1, 2, 3]);
  const r = wrSchedule(s, 3);
  assert.deepEqual(r.map(x => x.bar), [3]); near(r[0].t, 0);
});

test('a tie does not cross a repeat jump', () => {
  const s = score([{ ev: [n(60, 'q', { tie: true })], repEnd: true }, [n(60)]], 60);
  const r = wrSchedule(s, 0);
  assert.deepEqual(r.map(x => x.bar), [0, 0]); // first pass does not tie into the jump
  near(r[0].dur, 1); near(r[1].t, 1); near(r[1].dur, 2); // second pass ties on into bar 1
});

const wrPlayStart = new Function('KScore', html.slice(a, b) + '\nreturn wrPlayStart;')(K);

test('▶ start bar: the cursor bar when it has notes; after a bar fills (empty last bar), the bar of the last note', () => {
  const s = score([[n(60, 'w')], [n(62, 'w')], []]);
  assert.equal(wrPlayStart(s, { bar: 0, ev: 0 }), 0);
  assert.equal(wrPlayStart(s, { bar: 1, ev: 0 }), 1);
  assert.equal(wrPlayStart(s, { bar: 2, ev: 0 }), 1, 'empty bar after the last note');
  assert.ok(wrSchedule(s, wrPlayStart(s, { bar: 2, ev: 0 })).length > 0, 'something plays');
  assert.equal(wrPlayStart(s, { bar: 9, ev: 0 }), 1, 'past the end');
  assert.equal(wrPlayStart(score([[], []]), { bar: 1, ev: 0 }), 0, 'nothing written: from the start');
  assert.equal(wrPlayStart(score([[n(60, 'w')], [], []]), { bar: 2, ev: 0 }), 0);
});
