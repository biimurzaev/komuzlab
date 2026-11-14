/* Range selection helpers of the Write view (wr-pure block of komuzlab.html): cursor gaps, Shift+arrow ranges,
   the mouse band, membership and the plain-text clipboard. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* wr-pure:start'), b = html.indexOf('/* wr-pure:end */');
const W = new Function(html.slice(a, b) + '\nreturn {wrGapOf, wrGapPos, wrGapRange, wrBandRange, wrInRange, wrClipText};')();

const q = m => ({ base: 'q', dots: 0, ps: [{ m, dia: 28 }] });
// bar 0: 4 events, bar 1: 2 events, bar 2: empty
const bars = [{ ev: [q(60), q(62), q(64), q(65)] }, { ev: [q(67), q(69)] }, { ev: [] }];

test('cursor positions <-> gap indices', () => {
  assert.equal(W.wrGapOf(bars, { bar: 0, ev: 0 }), 0);
  assert.equal(W.wrGapOf(bars, { bar: 0, ev: 4 }), 4);
  assert.equal(W.wrGapOf(bars, { bar: 1, ev: 0 }), 4);
  assert.equal(W.wrGapOf(bars, { bar: 2, ev: 0 }), 6);
  assert.deepEqual(W.wrGapPos(bars, 0), { bar: 0, ev: 0 });
  assert.deepEqual(W.wrGapPos(bars, 4), { bar: 0, ev: 4 });
  assert.deepEqual(W.wrGapPos(bars, 5), { bar: 1, ev: 1 });
  assert.deepEqual(W.wrGapPos(bars, 99), { bar: 1, ev: 2 });
});

test('Shift+arrow ranges: anchor gap to focus gap, anchor event first', () => {
  assert.equal(W.wrGapRange(bars, 2, 2), null);
  assert.deepEqual(W.wrGapRange(bars, 2, 5), { a: { bar: 0, ev: 2 }, b: { bar: 1, ev: 0 } });
  assert.deepEqual(W.wrGapRange(bars, 5, 2), { a: { bar: 1, ev: 0 }, b: { bar: 0, ev: 2 } });
});

test('in-range test is order-free', () => {
  const r = { a: { bar: 1, ev: 0 }, b: { bar: 0, ev: 2 } };
  assert.equal(W.wrInRange(r, 0, 2), true);
  assert.equal(W.wrInRange(r, 0, 3), true);
  assert.equal(W.wrInRange(r, 1, 0), true);
  assert.equal(W.wrInRange(r, 1, 1), false);
  assert.equal(W.wrInRange(null, 0, 0), false);
});

test('band: heads between start and end x, across lines in reading order', () => {
  const lay = { lines: [
    { y0: 0, y1: 100, lineGap: 10, bars: [{ i: 0, evX: [10, 40, 70, 100] }] },
    { y0: 100, y1: 200, lineGap: 10, bars: [{ i: 1, evX: [10, 40] }, { i: 2, evX: [] }] },
  ] }; // head centre = evX + 6
  assert.deepEqual(W.wrBandRange(lay, { x: 30, y: 50 }, { x: 90, y: 60 }), { a: { bar: 0, ev: 1 }, b: { bar: 0, ev: 2 } });
  assert.deepEqual(W.wrBandRange(lay, { x: 90, y: 150 }, { x: 0, y: 50 }), { a: { bar: 0, ev: 0 }, b: { bar: 1, ev: 1 } });
  assert.deepEqual(W.wrBandRange(lay, { x: 60, y: 50 }, { x: 20, y: 150 }), { a: { bar: 0, ev: 2 }, b: { bar: 1, ev: 0 } });
  assert.equal(W.wrBandRange(lay, { x: 20, y: 50 }, { x: 30, y: 50 }), null, 'no head inside');
});

test('plain-text clipboard: note names and lengths', () => {
  const clip = { events: [{ base: 'q', dots: 0, ps: [{ m: 74, dia: 36 }] }, { base: '8', dots: 1, rest: true, ps: [] },
    { base: 'h', dots: 0, ps: [{ m: 70, dia: 34 }, { m: 62, dia: 29 }] }], beats: 3.75 };
  assert.equal(W.wrClipText(clip), 'Re5 q · rest 8. · Si♭4+Re4 h');
});
