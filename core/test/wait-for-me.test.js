/* Wait for me: when does the note heard count as the note asked for? */
const test = require('node:test');
const assert = require('node:assert');
const K = require('../neckview.js');

const hz = m => 440 * Math.pow(2, (m - 69) / 12);
// feeds frames every 40 ms: [midi or null, rms]
function hear(s, frames, t = 0) {
  for (const [m, rms] of frames) { s = K.waitHear(s, m == null ? null : hz(m), rms, t); t += 40; if (s.done) break; }
  return s;
}
const hold = (m, n, rms = 0.1) => Array.from({ length: n }, () => [m, rms]);

test('the right note held 120 ms counts, a shorter one does not', () => {
  assert.equal(hear(K.waitStart([57]), hold(57, 3)).done, false);
  assert.equal(hear(K.waitStart([57]), hold(57, 4)).done, true);
});
test('within 40 cents counts, past it does not', () => {
  assert.equal(hear(K.waitStart([57]), hold(57.39, 4)).done, true);
  assert.equal(hear(K.waitStart([57]), hold(57.41, 8)).done, false);
});
test('the right note in the wrong octave does not count, and is reported', () => {
  const s = hear(K.waitStart([57]), hold(69, 5));
  assert.equal(s.done, false);
  assert.equal(s.heard, 69);
});
test('any note of a chord counts', () => {
  assert.equal(hear(K.waitStart([57, 64]), hold(64, 4)).done, true);
});
test('a short dropout keeps the note, a long one starts over', () => {
  assert.equal(hear(K.waitStart([57]), [[57, .1], [57, .1], [null, .1], [57, .1]]).done, true);
  assert.equal(hear(K.waitStart([57]), [[57, .1], [null, .1], [null, .1], [null, .1], [57, .1], [57, .1]]).done, false);
});
test('a repeated note must be plucked again: the old one ringing on does not count', () => {
  const ringing = [.1, .09, .08, .07, .06, .05].map(r => [57, r]);
  const s = hear(K.waitStart([57], [57]), ringing);
  assert.equal(s.done, false);
  assert.equal(hear(s, hold(57, 4, .12), 400).done, true);
});
