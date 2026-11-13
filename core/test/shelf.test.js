/* shelfIdx, which item a shelf position shows, taken from komuzlab.html between the shelf-pure markers. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* shelf-pure:start'), b = html.indexOf('/* shelf-pure:end */');
const shelfIdx = new Function(html.slice(a, b) + '\nreturn shelfIdx;')();

test('positions over the three copies map back to one item', () => {
  assert.strictEqual(shelfIdx(15 + 2, 15), 2); // where shelfBuild starts: n + start
  assert.strictEqual(shelfIdx(0, 15), 0);
  assert.strictEqual(shelfIdx(44, 15), 14);
  assert.strictEqual(shelfIdx(-1, 15), 14);
  assert.strictEqual(shelfIdx(-31, 15), 14);
});
test('rounds to the nearest book', () => {
  assert.strictEqual(shelfIdx(16.49, 15), 1);
  assert.strictEqual(shelfIdx(16.5, 15), 2);
});
test('an empty shelf has no centred item', () => {
  assert.strictEqual(shelfIdx(3, 0), -1);
});
