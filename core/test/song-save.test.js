/* Saving songs (song-pure block of komuzlab.html): every save keeps the fields it does not set, on the account
   database (whose set() replaces the whole doc) and in this browser's list. A Tabs save after a Write save keeps the
   sheet, and Write then offers "changed in Tabs". */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const S = require('../score');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const block = (name) => {
  const a = html.indexOf('/* ' + name + ':start'), b = html.indexOf('/* ' + name + ':end */');
  assert.ok(a > 0 && b > a, name + ' block found');
  return html.slice(a, b);
};
const P = new Function(block('song-pure') + '\nreturn {songDocMerge, songPut};')();
const W = new Function(block('wr-pure') + '\nreturn {wrOpenChoice, wrSongDoc};')();

const melPack = m => m.map(x => ({ p: x[0], b: x[1], sec: x[2] || null, sl: !!x[3] }));
// a stand-in for the artifact database collection: set() replaces the whole document, like the real one
const fakeDb = () => {
  const docs = {};
  return { docs, doc: id => ({ set: async d => { docs[id] = JSON.parse(JSON.stringify(d)); } }) };
};
const sheet = () => {
  let r = { score: S.newScore({ tempo: 100 }), cur: { bar: 0, ev: 0 } };
  for (const dia of [28, 29, 30, 31]) r = S.place(r.score, r.cur, { base: 'q', dots: 0, dia });
  return r.score;
};
const writeDoc = (ex, score) => W.wrSongDoc(ex, score, S.toMel(score), {
  title: 'Tune', tuning: { 1: 52, 2: 45, 3: 50 }, oldMel: null, now: 1, melPrint: S.melPrint, melPack, fitTab: () => '0 2 4 5' });
// what the Tabs Save writes (currentSong): no score, scorePrint, tempo, by, desc
const tabsData = (mel) => ({ swing: 0, title: 'Tune', tuning: { 1: 52, 2: 45, 3: 50 }, chords: '', chordPins: {}, tab: '0 2 4 7',
  tabTuning: { 1: 52, 2: 45, 3: 50 }, mel: melPack(mel), oct: null, chordMode: 'melody', updated: 2 });

test('songDocMerge keeps the fields the save does not set, never writes the id', () => {
  const ex = { id: 's1', title: 'A', score: { v: 1 }, scorePrint: 'x', tempo: 120, by: 'me', desc: 'd', tab: 'old' };
  const d = P.songDocMerge(ex, { title: 'A', tab: 'new' });
  assert.deepEqual(d, { title: 'A', score: { v: 1 }, scorePrint: 'x', tempo: 120, by: 'me', desc: 'd', tab: 'new' });
  assert.deepEqual(P.songDocMerge(null, { title: 'B' }), { title: 'B' });
});

test('account db: Write save, then Tabs save, keeps score/scorePrint; reopening in Write asks "changed in Tabs"', async () => {
  const db = fakeDb(), songs = [];
  const score = sheet();
  const w = await P.songPut(db, songs, null, writeDoc(null, score));
  assert.ok(w.id.startsWith('s'));
  songs.push({ ...db.docs[w.id], id: w.id }); // the snapshot
  const ex = songs[0];
  const newMel = [[[60], 1], [[62], 1], [[64], 1], [[67], 1]];
  await P.songPut(db, songs, ex, tabsData(newMel));
  const doc = db.docs[w.id];
  assert.ok(doc.score && doc.score.bars.length, 'score kept');
  assert.equal(doc.scorePrint, S.melPrint(S.toMel(score)), 'scorePrint kept');
  assert.equal(doc.tempo, 100, 'tempo kept');
  assert.equal(doc.by, 'Written in KomuzLab', 'by kept');
  assert.equal(doc.tab, '0 2 4 7', 'the Tabs edit is saved');
  assert.equal(doc.id, undefined);
  assert.equal(W.wrOpenChoice(doc, S.melPrint(newMel)), 'changed');
});

test('this browser: a Tabs save merges into the list entry; a new song is added', async () => {
  const songs = [{ id: 's9', title: 'Tune', score: { bars: [{ ev: [] }] }, scorePrint: 'p', tab: 'a' }];
  const r = await P.songPut(null, songs, songs[0], { title: 'Tune', tab: 'b' });
  assert.equal(songs.length, 1);
  assert.deepEqual(songs[0], { id: 's9', title: 'Tune', score: { bars: [{ ev: [] }] }, scorePrint: 'p', tab: 'b' });
  assert.equal(r.id, 's9');
  await P.songPut(null, songs, null, { title: 'New', tab: 'c' });
  assert.equal(songs.length, 2);
  assert.equal(songs[1].title, 'New');
});
