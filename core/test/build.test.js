/* komuzlab.html is built from src/, core/ and omr/ (node tools/build.js): the committed page must be what the build makes */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { build } = require('../../tools/build.js');

test('komuzlab.html is up to date with its sources (run node tools/build.js)', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
  assert.ok(build() === page, 'komuzlab.html differs from a fresh build');
});
