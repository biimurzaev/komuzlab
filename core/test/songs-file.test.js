/* KLib.importFile: a KomuzLab songs file (.json) into the songs and shelves kept in this browser. */
const test = require('node:test');
const assert = require('node:assert');
const L = require('../library');

const T = { 1: 50, 2: 57, 3: 50 };
const song = (title, p, extra) => ({ title, tuning: { ...T }, tabTuning: { ...T }, tab: '[1] 1¹', chords: '', mel: [{ p: [p], b: 1, sec: null, sl: false }], updated: 10, ...extra });
const doc = (id, data) => ({ id, data });
const shelf = (id, name, songIds, order = 0) => ({ id, name, order, songIds });
const file = (...docs) => JSON.stringify({ source: 'x', docs });
const none = { songs: [], shelves: [] };

test('songs and their shelf come in, with every saved field', () => {
  const full = song('One', 50, { tempo: 90, by: 'Me', desc: 'd', oct: 1, chordMode: 'together', chordPins: { a: 1 }, score: { bars: [{}] }, scorePrint: 'p', swing: 0.5, pickup: 1, ts: [3, 4], ease: { score: 1, version: 1 } });
  const r = L.importFile(file(doc('s1', full), doc('s2', song('Two', 52)), doc('s3', song('Three', 53)), doc('shelves', { list: [shelf('f', 'Favorites', ['s1', 's2'])] })),
    { songs: [], shelves: [shelf('m', 'My songs', [])] });
  assert.deepStrictEqual(r.songs[0], { ...full, id: 's1' });
  assert.deepStrictEqual(r.shelves.map(s => [s.name, s.songIds]), [['My songs', []], ['Favorites', ['s1', 's2']]]);
  assert.strictEqual(r.text, 'Added 3 songs. Favorites shelf: 2 songs.');
});
test('the same file twice makes no copies', () => {
  const f = file(doc('s1', song('One', 50)), doc('shelves', { list: [shelf('f', 'Favorites', ['s1'])] }));
  const a = L.importFile(f, none), b = L.importFile(f, a);
  assert.deepStrictEqual(b.songs, a.songs);
  assert.deepStrictEqual(b.shelves, a.shelves);
  assert.match(b.text, /^Nothing new: 1 song was already here\./);
});
test('the newer version of a song is kept, whichever side it is on', () => {
  const cur = { songs: [{ ...song('One', 50), id: 's1', updated: 20 }], shelves: [] };
  assert.strictEqual(L.importFile(file(doc('s1', song('One', 51))), cur).songs[0].mel[0].p[0], 50);
  const r = L.importFile(file(doc('s1', song('One', 51, { updated: 30 }))), cur);
  assert.strictEqual(r.songs[0].mel[0].p[0], 51);
  assert.match(r.text, /^Updated 1 song\./);
});
test('a different song with a taken title gets (2), and stays that way on a second import', () => {
  const cur = { songs: [{ ...song('One', 50), id: 'a' }], shelves: [] }, f = file(doc('s1', song('one', 60)));
  const r = L.importFile(f, cur);
  assert.deepStrictEqual(r.songs.map(s => s.title), ['One', 'one (2)']);
  assert.deepStrictEqual(L.importFile(f, r).songs.map(s => s.title), ['One', 'one (2)']);
});
test('with three shelves already, the songs go onto the first', () => {
  const cur = { songs: [], shelves: [shelf('a', 'A', [], 0), shelf('b', 'B', [], 1), shelf('c', 'C', [], 2)] };
  const r = L.importFile(file(doc('s1', song('One', 50)), doc('shelves', { list: [shelf('f', 'Favorites', ['s1'])] })), cur);
  assert.deepStrictEqual(r.shelves.map(s => s.songIds), [['s1'], [], []]);
  assert.match(r.text, /Only 3 shelves fit/);
});
test('a wrong or damaged file is refused, and the library passed in is untouched', () => {
  const cur = { songs: [{ ...song('One', 50), id: 'a' }], shelves: [shelf('m', 'My songs', ['a'])] }, before = JSON.stringify(cur);
  for (const bad of ['', '{oops', '[]', '{}', 'null', '{"docs":{}}', file(), file(doc('s1', { title: 'No notes' })), file(doc('shelves', { list: [] }))])
    assert.throws(() => L.importFile(bad, cur), /songs file/, bad);
  L.importFile(file(doc('s1', song('Two', 52)), doc('shelves', { list: [shelf('m2', 'My songs', ['s1'])] })), cur);
  assert.strictEqual(JSON.stringify(cur), before);
});
test('broken entries, unknown fields and shelf ids of missing songs are dropped', () => {
  const r = L.importFile(file(null, doc('s1', song('Good', 50, { visibility: 'shared', evil: 1 })), doc('"><b>', song('Bad id', 51)), doc('s3', song('Bad tuning', 52, { tuning: 'x' })),
    doc('s4', song(7, 53)), doc('s5', song('Bad mel', 54, { mel: [null] })), doc('shelves', { list: [null, shelf('f', 'Favorites', ['s1', 'gone', 5])] })), none);
  assert.deepStrictEqual(r.songs.map(s => s.title), ['Good']);
  assert.ok(!('visibility' in r.songs[0]) && !('evil' in r.songs[0]));
  assert.deepStrictEqual(r.shelves.find(s => s.name === 'Favorites').songIds, ['s1']);
  assert.match(r.text, /5 entries could not be read/);
});
