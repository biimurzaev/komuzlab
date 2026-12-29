'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const KInk = require('../ink.js');

function linePts(x0, y0, x1, y1, n = 12) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t });
  }
  return pts;
}

function ovalPts(cx, cy, rx, ry, n = 24) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

function arcPts(x0, y0, x1, y1, bend, n = 18) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * bend;
    pts.push({ x, y });
  }
  return pts;
}

function makeCtx(lineGap = 10) {
  return {
    lineGap,
    lines: [{ y0: 10, y1: 140, staveTopY: 40, lineGap }],
    noteHeads: [
      { bar: 0, ev: 0, x: 100, y: 65, line: 0, isRest: false },
      { bar: 0, ev: 1, x: 140, y: 65, line: 0, isRest: false },
      { bar: 0, ev: 2, x: 180, y: 65, line: 0, isRest: false },
      { bar: 0, ev: 3, x: 220, y: 65, line: 0, isRest: false },
    ],
  };
}

test('inkStats computes bounding box, length, closure, and center', () => {
  const s = KInk.inkStats(linePts(10, 20, 10, 60, 4));
  assert.equal(s.x0, 10);
  assert.equal(s.x1, 10);
  assert.equal(s.y0, 20);
  assert.equal(s.y1, 60);
  assert.equal(s.w, 0);
  assert.equal(s.h, 40);
  assert.equal(s.cx, 10);
  assert.equal(s.cy, 40);
  assert.equal(Math.round(s.len), 40);
  assert.equal(Math.round(s.closure), 40);
});

test('inkPointInPoly checks inside and outside points', () => {
  const poly = [
    { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 },
  ];
  assert.equal(KInk.inkPointInPoly(50, 25, poly), true);
  assert.equal(KInk.inkPointInPoly(120, 25, poly), false);
  assert.equal(KInk.inkPointInPoly(50, -5, poly), false);
});

test('inkNextBeamLen steps lengths one beam shorter', () => {
  assert.equal(KInk.inkNextBeamLen('w'), '8');
  assert.equal(KInk.inkNextBeamLen('h'), '8');
  assert.equal(KInk.inkNextBeamLen('q'), '8');
  assert.equal(KInk.inkNextBeamLen('8'), '16');
  assert.equal(KInk.inkNextBeamLen('16'), '32');
  assert.equal(KInk.inkNextBeamLen('32'), '32');
});

test('short stroke classifies as tap and detects nearest note hit', () => {
  const ctx = makeCtx();
  const miss = KInk.inkClassify([{ x: 300, y: 65 }, { x: 302, y: 66 }], ctx);
  assert.equal(miss.kind, 'tap');
  assert.equal(miss.hit, null);

  const hit = KInk.inkClassify([{ x: 141, y: 64 }, { x: 142, y: 66 }], ctx);
  assert.equal(hit.kind, 'tap');
  assert.deepEqual({ bar: hit.hit.bar, ev: hit.hit.ev }, { bar: 0, ev: 1 });
});

test('vertical stick classifies as quarter note at its vertical center', () => {
  const ctx = makeCtx();
  const r = KInk.inkClassify(linePts(260, 40, 261, 80), ctx);
  assert.equal(r.kind, 'quarter');
  assert.ok(Math.abs(r.x - 260.5) < 2);
  assert.ok(Math.abs(r.y - 60) < 2);
});

test('small closed circle on empty space classifies as whole note', () => {
  const ctx = makeCtx();
  const r = KInk.inkClassify(ovalPts(300, 65, 8, 6), ctx);
  assert.equal(r.kind, 'whole');
  assert.ok(Math.abs(r.x - 300) < 2);
  assert.ok(Math.abs(r.y - 65) < 2);
});

test('horizontal line across 4 notes classifies as beam over all 4', () => {
  const ctx = makeCtx();
  const r = KInk.inkClassify(linePts(95, 32, 225, 33), ctx);
  assert.equal(r.kind, 'beam');
  assert.deepEqual(r.notes.map(n => n.ev), [0, 1, 2, 3]);
  assert.equal(r.line, 0);
});

test('second horizontal line across notes 3 and 4 beams only those two', () => {
  const ctx = makeCtx();
  const r = KInk.inkClassify(linePts(175, 38, 225, 38), ctx);
  assert.equal(r.kind, 'beam');
  assert.deepEqual(r.notes.map(n => n.ev), [2, 3]);
});

test('beam ignores rest events', () => {
  const ctx = makeCtx();
  ctx.noteHeads[1].isRest = true;
  const r = KInk.inkClassify(linePts(95, 32, 225, 32), ctx);
  assert.equal(r.kind, 'beam');
  assert.deepEqual(r.notes.map(n => n.ev), [0, 2, 3]);
});

test('smile arc (downward bend) between two notes classifies as tie', () => {
  const ctx = makeCtx();
  const r = KInk.inkClassify(arcPts(100, 74, 140, 74, 16), ctx);
  assert.equal(r.kind, 'tie');
  assert.deepEqual({ bar: r.from.bar, ev: r.from.ev }, { bar: 0, ev: 0 });
  assert.deepEqual({ bar: r.to.bar, ev: r.to.ev }, { bar: 0, ev: 1 });
});

test('frown arc (upward bend) between two notes classifies as tie', () => {
  const ctx = makeCtx();
  const r = KInk.inkClassify(arcPts(180, 56, 220, 56, -16), ctx);
  assert.equal(r.kind, 'tie');
  assert.deepEqual({ bar: r.from.bar, ev: r.from.ev }, { bar: 0, ev: 2 });
  assert.deepEqual({ bar: r.to.bar, ev: r.to.ev }, { bar: 0, ev: 3 });
});

test('large closed loop around notes classifies as lasso in score order', () => {
  const ctx = makeCtx();
  const r = KInk.inkClassify(ovalPts(160, 65, 78, 32), ctx);
  assert.equal(r.kind, 'lasso');
  assert.deepEqual(r.notes.map(n => n.ev), [0, 1, 2, 3]);
});

test('closed loop around one note (larger than head) classifies as lasso', () => {
  const ctx = makeCtx();
  const r = KInk.inkClassify(ovalPts(140, 65, 22, 22), ctx);
  assert.equal(r.kind, 'lasso');
  assert.deepEqual(r.notes.map(n => n.ev), [1]);
});

test('diagonal stroke classifies as none', () => {
  const ctx = makeCtx();
  const r = KInk.inkClassify(linePts(260, 20, 320, 80), ctx);
  assert.equal(r.kind, 'none');
});

test('empty or single point returns none/tap safely', () => {
  const ctx = makeCtx();
  assert.equal(KInk.inkClassify([], ctx).kind, 'none');
  assert.equal(KInk.inkClassify([{ x: 10, y: 10 }], ctx).kind, 'tap');
});
