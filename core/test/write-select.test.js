/* Range selection helpers of the Write view (wr-pure block of komuzlab.html): cursor gaps, Shift+arrow ranges,
   the mouse band, membership and the plain-text clipboard. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* wr-pure:start'), b = html.indexOf('/* wr-pure:end */');
const W = new Function(html.slice(a, b) + '\nreturn {wrGapOf, wrGapPos, wrGapRange, wrBandRange, wrInRange, wrClipText, wrInStaffBand};')();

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

test('band: heads inside the rectangle x-span on every line it spans, first to last in reading order', () => {
  const lay = { lines: [
    { y0: 0, y1: 100, lineGap: 10, bars: [{ i: 0, evX: [10, 40, 70, 100] }] },
    { y0: 100, y1: 200, lineGap: 10, bars: [{ i: 1, evX: [10, 40] }, { i: 2, evX: [] }] },
  ] }; // head centre = evX + 6
  assert.deepEqual(W.wrBandRange(lay, { x: 30, y: 50 }, { x: 90, y: 60 }), { a: { bar: 0, ev: 1 }, b: { bar: 0, ev: 2 } });
  assert.deepEqual(W.wrBandRange(lay, { x: 90, y: 150 }, { x: 0, y: 50 }), { a: { bar: 0, ev: 0 }, b: { bar: 1, ev: 1 } });
  assert.deepEqual(W.wrBandRange(lay, { x: 60, y: 50 }, { x: 20, y: 150 }), { a: { bar: 0, ev: 1 }, b: { bar: 1, ev: 1 } });
  assert.deepEqual(W.wrBandRange(lay, { x: 35, y: -40 }, { x: 80, y: 250 }), { a: { bar: 0, ev: 1 }, b: { bar: 1, ev: 1 } }, 'from above the first line to below the last');
  assert.equal(W.wrBandRange(lay, { x: 20, y: 50 }, { x: 30, y: 50 }), null, 'no head inside');
});

test('plain-text clipboard: note names and lengths', () => {
  const clip = { events: [{ base: 'q', dots: 0, ps: [{ m: 74, dia: 36 }] }, { base: '8', dots: 1, rest: true, ps: [] },
    { base: 'h', dots: 0, ps: [{ m: 70, dia: 34 }, { m: 62, dia: 29 }] }], beats: 3.75 };
  assert.equal(W.wrClipText(clip), 'Re5 q · rest 8. · Si♭4+Re4 h');
});

test('staff band: inside a bar on the lines (or a few ledger lines off) enters notes; margins, far above/below do not', () => {
  const lay = { lines: [{ y0: 0, y1: 160, staveTopY: 60, lineGap: 10, bars: [{ i: 0, x0: 0, x1: 200, nx0: 50 }, { i: 1, x0: 200, x1: 300, nx0: 210 }] }] };
  assert.equal(W.wrInStaffBand(lay, 100, 80), true, 'on the staff');
  assert.equal(W.wrInStaffBand(lay, 100, 35), true, 'two ledger lines above');
  assert.equal(W.wrInStaffBand(lay, 100, 5), false, 'far above');
  assert.equal(W.wrInStaffBand(lay, 100, 150), false, 'far below');
  assert.equal(W.wrInStaffBand(lay, 30, 80), false, 'left margin (clef/key) of the bar');
  assert.equal(W.wrInStaffBand(lay, 205, 80), true, 'a later bar: its start is fine');
  assert.equal(W.wrInStaffBand(lay, 320, 80), true, 'right of the last bar: the empty bars after the end take notes');
  assert.equal(W.wrInStaffBand(lay, 320, 5), false, 'right of the last bar, far above');
  assert.equal(W.wrInStaffBand(lay, 100, 230, ), false, 'far below every line');
  assert.equal(W.wrInStaffBand(lay, 100, 200), false, 'below every line');
});
