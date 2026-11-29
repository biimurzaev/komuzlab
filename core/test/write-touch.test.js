/* Touch rules of the Write staff (wr-pure block of komuzlab.html): a fast one-finger flick scrolls the page instead of
   placing a note; pointers whose up/cancel never arrived are dropped when a new primary touch starts. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* wr-pure:start'), b = html.indexOf('/* wr-pure:end */');
const W = new Function(html.slice(a, b) + '\nreturn {wrIsFlick, wrStalePtrs};')();

test('more than 3 staff steps within 150 ms is a scroll flick; a slower or shorter drag picks the pitch', () => {
  const step = 8;
  assert.equal(W.wrIsFlick(0, -30, 90, step), true, '30 px up in 90 ms');
  assert.equal(W.wrIsFlick(0, 40, 150, step), true, 'down counts too');
  assert.equal(W.wrIsFlick(28, 0, 100, step), true, 'a sideways flick is never a pitch drag');
  assert.equal(W.wrIsFlick(0, -20, 90, step), false, 'under 3 steps: a pitch drag');
  assert.equal(W.wrIsFlick(0, -60, 220, step), false, 'after 150 ms: a pitch drag');
  assert.equal(W.wrIsFlick(0, -30, 90, 12), false, 'zoomed in: steps are bigger');
});

test('a new primary touch drops tracked pointers not heard from for over 1 s', () => {
  const ptrs = new Map([[1, { x: 0, y: 0, t: 0 }], [2, { x: 0, y: 0, t: 1500 }]]);
  assert.deepEqual(W.wrStalePtrs(ptrs, 2000), [1]);
  assert.deepEqual(W.wrStalePtrs(ptrs, 900), []);
  assert.deepEqual(W.wrStalePtrs(new Map(), 5000), []);
});
