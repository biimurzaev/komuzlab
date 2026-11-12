/* Write open/save decisions (wr-pure block of komuzlab.html) against the real score and fingering cores. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const S = require('../score');
const K = require('../melody');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* wr-pure:start'), b = html.indexOf('/* wr-pure:end */');
assert.ok(a > 0 && b > a, 'wr-pure block found');
const W = new Function(html.slice(a, b) +
  '\nreturn {wrSecTarget, wrOpenChoice, wrHandMade, wrCarryLook, wrSongDoc};')();

// the page's helpers, as komuzlab.html defines them
const melPack = m => m.map(x => ({ p: x[0], b: x[1], sec: x[2] || null, sl: !!x[3] }));
const melUnpack = m => m.map(x => Array.isArray(x) ? x : [x.p, x.b, x.sec || null, !!x.sl]);
const numT = t => { const o = {}; for (const k in t) o[+k] = +t[k]; return o; };
const engineTab = (mel, t, o) => { const r = K.fitMelody(mel, numT(t), { oct: o.oct, chordMode: o.chordMode }); return r && r.toks ? r.toks.map(K.tokText).join(' ') : ''; };
const attack = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'songs', 's1794560000000.json'), 'utf8'));
const save = (ex, score, oldMel) => W.wrSongDoc(ex, score, S.toMel(score), {
  title: ex ? ex.title : 'New', tuning: { 1: 52, 2: 45, 3: 50 }, oldMel, now: 123, melPrint: S.melPrint, melPack, fitTab: engineTab });
// is a Write save of `mel` over doc going to warn about hand fingering? (saveWrite's rule)
const warns = (doc, mel) => {
  const old = melUnpack(doc.mel);
  return S.melPrint(mel) !== S.melPrint(old) && W.wrHandMade(doc.tab, engineTab(old, doc.tabTuning || doc.tuning, doc));
};

test('Attack: open (rebuild) + save unchanged keeps notes, tab and every other field; no warning', () => {
  const doc = { ...attack(), id: 's1794560000000' }, old = melUnpack(doc.mel);
  assert.equal(W.wrOpenChoice(doc, S.melPrint(old)), 'rebuild');
  const sc = S.fromMel(old, { ts: [4, 4], tempo: doc.tempo });
  assert.equal(warns(doc, S.toMel(sc)), false);
  const d = save(doc, sc, old);
  assert.equal(S.melPrint(d.mel), S.melPrint(doc.mel));
  assert.equal(d.tab, doc.tab);
  assert.deepEqual(d.tabTuning, doc.tabTuning);
  assert.equal(d.scorePrint, S.melPrint(old));
  assert.equal(d.id, undefined, 'id is not written into the doc');
  for (const k of ['title', 'by', 'desc', 'chords', 'chordMode', 'oct', 'tuning']) assert.deepEqual(d[k], doc[k], k);
  assert.equal(d.tempo, 150);
  assert.equal(d.updated, 123);
  // reopened: the sheet as saved
  assert.equal(W.wrOpenChoice(d, S.melPrint(d.mel)), 'score');
});

test('Attack: one changed note saves without a warning and re-fits the tab', () => {
  const doc = attack(), old = melUnpack(doc.mel);
  const sc = S.fromMel(old, { ts: [4, 4], tempo: doc.tempo });
  const ev = sc.bars[1].ev[0];
  ev.ps = [{ m: ev.ps[0].m + 2, dia: ev.ps[0].dia + 1 }];
  const mel = S.toMel(sc);
  assert.notEqual(S.melPrint(mel), S.melPrint(old));
  assert.equal(warns(doc, mel), false, "Attack's tab is the engine's own");
  const d = save(doc, sc, old);
  assert.notEqual(d.tab, doc.tab);
  assert.equal(d.tab, engineTab(mel, doc.tuning, doc));
  assert.equal(S.melPrint(d.mel), S.melPrint(mel));
});

test('a hand-edited tab warns only when the notes change', () => {
  const doc = attack(), old = melUnpack(doc.mel);
  doc.tab = doc.tab.replace('[1] 1², 1²', '[1] 1², 1³'); // the user's own fingering
  assert.ok(W.wrHandMade(doc.tab, engineTab(old, doc.tabTuning, doc)));
  const sc = S.fromMel(old, { ts: [4, 4] });
  assert.equal(warns(doc, S.toMel(sc)), false, 'no note changed: nothing replaced');
  assert.equal(save(doc, sc, old).tab, doc.tab, 'unchanged notes keep the hand-made tab');
  sc.bars[0].ev[0].ps = [{ m: sc.bars[0].ev[0].ps[0].m + 1, dia: sc.bars[0].ev[0].ps[0].dia }];
  assert.equal(warns(doc, S.toMel(sc)), true);
});

test('hand-made: spacing does not count, an empty saved tab has nothing to lose', () => {
  assert.equal(W.wrHandMade(' 1²  0² ', '1² 0²'), false);
  assert.equal(W.wrHandMade('1² 0³', '1² 0²'), true);
  assert.equal(W.wrHandMade('', '1² 0²'), false);
  assert.equal(W.wrHandMade('1² 0²', ''), true);
});

test('which version opens', () => {
  const sc = S.fromMel([[[60], 1, null, false]]), p = S.melPrint(S.toMel(sc));
  assert.equal(W.wrOpenChoice({ score: sc, scorePrint: p }, p), 'score');
  assert.equal(W.wrOpenChoice({ score: sc, scorePrint: p }, p.replace('60', '62')), 'changed');
  assert.equal(W.wrOpenChoice({ mel: [] }, p), 'rebuild');
  assert.equal(W.wrOpenChoice({ score: sc }, p), 'rebuild', 'no fingerprint');
  assert.equal(W.wrOpenChoice(null, p), 'rebuild');
});

test('new songs: app tuning, chord mode from the notes, credited to KomuzLab', () => {
  const mel = [[[60], 1, null, false], [[64, 60], 1, null, false]];
  const sc = S.fromMel(mel, { tempo: 100 }), d = save(null, sc, null);
  assert.equal(d.chordMode, 'together');
  assert.equal(d.by, 'Written in KomuzLab');
  assert.deepEqual(d.tuning, { 1: 52, 2: 45, 3: 50 });
  assert.deepEqual(d.tabTuning, d.tuning);
  assert.equal(d.tempo, 100);
  assert.equal(d.title, 'New');
  assert.ok(typeof d.tab === 'string');
  assert.equal(save(null, S.fromMel([[[60], 1, null, false]]), null).chordMode, 'melody');
});

test('section target: a bar start without a selection is the cursor bar, else the edit target', () => {
  const bars = [{ ev: [{}, {}] }, { ev: [{}, {}] }, { ev: [] }];
  assert.deepEqual(W.wrSecTarget(bars, { bar: 1, ev: 0 }, null), { bar: 1, ev: 0 });
  assert.deepEqual(W.wrSecTarget(bars, { bar: 2, ev: 0 }, null), { bar: 2, ev: 0 }, 'empty last bar');
  assert.deepEqual(W.wrSecTarget(bars, { bar: 1, ev: 1 }, null), { bar: 1, ev: 0 }, 'mid-bar: the note before');
  assert.deepEqual(W.wrSecTarget(bars, { bar: 1, ev: 0 }, { bar: 0, ev: 1 }), { bar: 0, ev: 1 }, 'selection wins');
  assert.deepEqual(W.wrSecTarget(bars, { bar: 0, ev: 0 }, { bar: 9, ev: 0 }), { bar: 0, ev: 0 }, 'stale selection ignored');
  // applied with KScore.setSection, the name lands on bar 1 (not on bar 0's last note)
  const sc = S.fromMel([[[60], 4, null, false], [[62], 4, null, false]]);
  const r = S.setSection(sc, W.wrSecTarget(sc.bars, { bar: 1, ev: 0 }, null), 'B');
  assert.equal(r.score.bars[1].sec, 'B');
  assert.equal(S.toMel(r.score)[1][2], 'B');
  assert.equal(S.toMel(r.score)[0][2], null);
});

test('rebuilt sheets keep look-only symbols on bars whose notes still match, through repeats and a shift', () => {
  const mel = [1, 2, 3, 4].map(k => [[60 + k], 4, null, false]);
  const old = S.fromMel(mel);
  old.bars[0].ev[0].look = { ferm: true };
  old.bars[2].ev[0].look = { dyn: 'p' };
  old.bars[3].ev[0].look = { acc: true };
  // Tabs inserted a note before bar 3: bars 1-2 match by place, bar 4 one later
  const changed = mel.slice(0, 2).concat([[[70], 4, null, false]], mel.slice(2));
  const out = W.wrCarryLook(old, S.playOrder(old), S.fromMel(changed));
  assert.deepEqual(out.bars[0].ev[0].look, { ferm: true });
  assert.equal(out.bars[2].ev[0].look, undefined, 'the new bar');
  assert.deepEqual(out.bars[3].ev[0].look, { dyn: 'p' });
  assert.deepEqual(out.bars[4].ev[0].look, { acc: true });
  assert.equal(old.bars[0].ev[0].look.ferm, true, 'old score untouched');
  // repeats: the old sheet's bars in playing order line up with the written-out rebuild
  const rep = S.fromMel(mel.slice(0, 2));
  rep.bars[0].repStart = true; rep.bars[1].repEnd = true; rep.bars[1].ev[0].look = { stacc: true };
  const full = W.wrCarryLook(rep, S.playOrder(rep), S.fromMel(S.toMel(rep)));
  assert.equal(full.bars.length, 4);
  assert.deepEqual([1, 3].map(i => full.bars[i].ev[0].look), [{ stacc: true }, { stacc: true }]);
});

test('changed notes re-fit the tab in the song\'s tab tuning (from "Find easier tunings") and keep it', () => {
  const ex = { id: 's5', title: 'T', tuning: { 1: 52, 2: 45, 3: 50 }, tabTuning: { 1: 50, 2: 45, 3: 50 }, tab: '0 0', mel: melPack([[[60], 1]]) };
  const score = S.fromMel([[[60], 1], [[62], 1], [[64], 2]], { ts: [4, 4] });
  const seen = [];
  const d = W.wrSongDoc(ex, score, S.toMel(score), { title: 'T', tuning: ex.tuning, oldMel: [[[60], 1]], now: 1,
    melPrint: S.melPrint, melPack, fitTab: (m, t) => { seen.push(t); return 'tab'; } });
  assert.deepEqual(seen, [{ 1: 50, 2: 45, 3: 50 }]);
  assert.deepEqual(d.tabTuning, { 1: 50, 2: 45, 3: 50 });
  assert.deepEqual(d.tuning, { 1: 52, 2: 45, 3: 50 });
  assert.equal(d.tab, 'tab');
});

const T = new Function(html.slice(a, b) + '\nreturn {wrSaveTarget, wrFreeTitle};')();

test('save target: the sheet\'s own song is updated; a song found only by title is asked about first', () => {
  const mine = { id: 's1', title: 'X' }, other = { id: 's2', title: 'X' };
  assert.deepEqual(T.wrSaveTarget(mine, other), { ex: mine, ask: false });
  assert.deepEqual(T.wrSaveTarget(null, other), { ex: other, ask: true });
  assert.deepEqual(T.wrSaveTarget(null, null), { ex: null, ask: false });
});

test('"Save as new" title: X (2), or the next free number', () => {
  assert.equal(T.wrFreeTitle('X', ['X']), 'X (2)');
  assert.equal(T.wrFreeTitle('X', ['x', 'X (2)', 'Y']), 'X (3)');
  assert.equal(T.wrFreeTitle('X (2)', ['X', 'X (2)']), 'X (3)');
  assert.equal(T.wrFreeTitle('Z', ['X']), 'Z');
});
