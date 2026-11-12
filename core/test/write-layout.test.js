/* The Write view's DOM-free layout helpers, taken from komuzlab.html between the wr-pure markers. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const K = require('../score');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* wr-pure:start'), b = html.indexOf('/* wr-pure:end */');
assert.ok(a > 0 && b > a, 'wr-pure block found');
const W = new Function(html.slice(a, b) +
  '\nreturn {wrKeySpec, wrVfKey, WR_ACC, wrPackLines, wrStretch, wrTupGroups, wrFallbackX};')();

test('key specs and staff keys', () => {
  assert.equal(W.wrKeySpec(0), 'C');
  assert.equal(W.wrKeySpec(-1), 'F');
  assert.equal(W.wrKeySpec(2), 'D');
  assert.equal(W.wrKeySpec(-7), 'Cb');
  assert.equal(W.wrKeySpec(9), 'C#');
  assert.equal(W.wrVfKey(28), 'c/4');
  assert.equal(W.wrVfKey(38), 'f/5');
  assert.equal(W.wrVfKey(27), 'b/3');
  assert.equal(W.WR_ACC[-1], 'b');
  assert.equal(W.WR_ACC[0], 'n');
});

test('bars pack greedily into lines, a line start pays for clef and key', () => {
  const bars = [{ start: 150, mid: 100 }, { start: 150, mid: 100 }, { start: 150, mid: 100 }, { start: 150, mid: 100 }];
  assert.deepEqual(W.wrPackLines(bars, 300).map(l => [l.from, l.to]), [[0, 2], [2, 4]]);
  assert.deepEqual(W.wrPackLines(bars, 349).map(l => [l.from, l.to]), [[0, 2], [2, 4]]);
  assert.deepEqual(W.wrPackLines(bars, 350).map(l => [l.from, l.to]), [[0, 3], [3, 4]]);
  // a bar wider than the line still gets a line of its own
  assert.deepEqual(W.wrPackLines([{ start: 500, mid: 400 }, { start: 90, mid: 50 }], 300).map(l => [l.from, l.to]), [[0, 1], [1, 2]]);
  assert.deepEqual(W.wrPackLines([], 300), []);
});

test('lines stretch to the width through the notes part only', () => {
  const w = W.wrStretch([150, 100], [80, 30], 300, false);
  assert.ok(Math.abs(w[0] + w[1] - 300) < 1e-9);
  assert.ok(Math.abs((w[0] - 150) - (w[1] - 100)) < 1e-9); // both note parts are 70 wide, so equal shares
  assert.deepEqual(W.wrStretch([100], [40], 300, true), [100]); // short last line stays short
  assert.ok(Math.abs(W.wrStretch([250], [40], 300, true)[0] - 300) < 1e-9);
  assert.ok(Math.abs(W.wrStretch([330], [80], 300, false)[0] - 300) < 1e-9); // slightly too wide: squeezed
  assert.deepEqual(W.wrStretch([400], [80], 300, false), [400]); // far too wide: kept (scrolls in its box)
});

test('triplet groups', () => {
  const t = (base, o) => Object.assign({ base, dots: 0, tup: 3, ps: [] }, o);
  const p = base => ({ base, dots: 0, ps: [] });
  assert.deepEqual(W.wrTupGroups([t('8'), t('8'), t('8'), t('8'), t('8'), t('8')], K.evBeats), [[0, 1, 2], [3, 4, 5]]);
  assert.deepEqual(W.wrTupGroups([t('q'), t('8'), p('q'), t('q'), t('q'), t('q')], K.evBeats), [[0, 1], [3, 4, 5]]);
  assert.deepEqual(W.wrTupGroups([t('16'), t('16'), t('16'), p('8')], K.evBeats), [[0, 1, 2]]);
  assert.deepEqual(W.wrTupGroups([t('8'), p('8')], K.evBeats), [[0]]); // an unfinished run is still bracketed
  assert.deepEqual(W.wrTupGroups([p('q')], K.evBeats), []);
});

test('a bar that cannot be drawn still gets one x per event, spread over its note area', () => {
  assert.deepEqual(W.wrFallbackX(4, 100, 180), [110, 130, 150, 170]);
  assert.deepEqual(W.wrFallbackX(1, 0, 50), [25]);
  assert.deepEqual(W.wrFallbackX(0, 0, 50), []);
});
