/* parseRoute / routeToView / viewToRoute, the hash router's pure part, taken from komuzlab.html between the route-pure markers. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* route-pure:start'), b = html.indexOf('/* route-pure:end */');
const R = new Function(html.slice(a, b) + '\nreturn {parseRoute, routeToView, viewToRoute, shouldShowLaunch, openView};')();

test('every screen route parses to itself', () => {
  for (const r of ['songs', 'play', 'write', 'chords', 'tune', 'import']) {
    assert.deepStrictEqual(R.parseRoute('#/' + r), { screen: r });
    assert.deepStrictEqual(R.parseRoute('#/' + r + '/'), { screen: r });
  }
});
test('launch, play mode, legacy and unknown routes', () => {
  for (const h of ['', '#', '#/', undefined]) assert.deepStrictEqual(R.parseRoute(h), { screen: 'launch' });
  assert.deepStrictEqual(R.parseRoute('#/play-mode'), { screen: 'play', mode: true });
  assert.deepStrictEqual(R.parseRoute('#play'), { screen: 'play', mode: true, legacy: true });
  assert.deepStrictEqual(R.parseRoute('#/tuner'), { screen: 'tune' });
  for (const h of ['#/nope', '#lab', '#/Play', '#/songs/x', '#shelf', '#/tabs']) assert.strictEqual(R.parseRoute(h), null);
});
test('old view names map to routes and back', () => {
  const pairs = { songs: 'songs', tabs: 'play', write: 'write', chords: 'chords', tuner: 'tune', analyze: 'import' };
  for (const [v, r] of Object.entries(pairs)) {
    assert.strictEqual(R.viewToRoute(v), r);
    assert.strictEqual(R.routeToView(r), v);
  }
  assert.strictEqual(R.viewToRoute('bogus'), 'songs');
  assert.strictEqual(R.routeToView('bogus'), null);
});
test('launch shows on a cold open unless skipped, and always on a later visit to #/', () => {
  for (const h of ['', '#', '#/']) {
    assert.strictEqual(R.shouldShowLaunch(h, false, true), true);
    assert.strictEqual(R.shouldShowLaunch(h, true, true), false);
    assert.strictEqual(R.shouldShowLaunch(h, true, false), true);
    assert.strictEqual(R.shouldShowLaunch(h, false, false), true);
  }
  for (const h of ['#/songs', '#/play', '#/play-mode', '#play', '#/nope'])
    for (const skip of [false, true]) assert.strictEqual(R.shouldShowLaunch(h, skip, true), false);
});
test('one tap on a book picks one screen: Play for a library song or anything with a tab or melody, else Chords', () => {
  assert.strictEqual(R.openView('lib', { n: [] }), 'tabs');
  assert.strictEqual(R.openView('saved', { tab: '0 2 4', chords: '' }), 'tabs');
  assert.strictEqual(R.openView('saved', { tab: '0 2 4', chords: 'Am G' }), 'tabs');
  assert.strictEqual(R.openView('saved', { chords: 'Am G', mel: [[[1], 1]] }), 'tabs');
  assert.strictEqual(R.openView('saved', { chords: 'Am G', mel: [] }), 'chords');
  assert.strictEqual(R.openView('saved', { chords: 'Am G' }), 'chords');
  assert.strictEqual(R.openView('saved', {}), 'chords');
});
