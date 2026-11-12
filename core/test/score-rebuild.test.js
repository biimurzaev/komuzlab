const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path');
const S = require('../score');
const K = require('../melody');
const A = require('../songs/attack');
const D = require('../songs/dracula');
const { spell } = require('./attack-score');

const FIX = path.join(__dirname, 'fixtures');
// the page's melUnpack: saved {p,b,sec,sl} -> [[ps],b,sec,sl]
const melUnpack = m => m.map(x => Array.isArray(x) ? x : [x.p, x.b, x.sec || null, !!x.sl]);
// tunings are saved with string keys "1","2","3"
const numT = t => { const o = {}; for (const k in t) o[+k] = +t[k]; return o; };
const docMel = doc => doc.mel && doc.mel.length ? melUnpack(doc.mel) : K.melFromTab(doc.tab, numT(doc.tabTuning || doc.tuning));
const mid = name => { const p = spell(name); return S.diaToMidi(p.dia, p.alter); };
const pitchesOf = bars => bars.flatMap(b => b.split('|').map(s => s.trim().split(/\s+/)[0]).filter(p => p !== 'r'))
  .flatMap(p => p.split('+')).map(mid);
const evs = sc => sc.bars.flatMap(b => b.ev);

test('round trip keeps every saved song and every built-in melody', () => {
  const songs = fs.readdirSync(path.join(FIX, 'songs')).filter(f => f.endsWith('.json'))
    .map(f => { const doc = JSON.parse(fs.readFileSync(path.join(FIX, 'songs', f), 'utf8')); return { name: f + ' ' + doc.title, mel: docMel(doc) }; });
  const lib = JSON.parse(fs.readFileSync(path.join(FIX, 'lib.json'), 'utf8')).map(x => ({ name: 'LIB ' + x.title, mel: x.mel }));
  assert.ok(songs.length >= 10 && lib.length >= 12, 'fixtures present');
  let checked = 0;
  for (const s of songs.concat(lib)) {
    assert.ok(s.mel.length > 0, s.name + ' has notes');
    const sc = S.fromMel(s.mel);
    assert.equal(S.melPrint(S.toMel(sc)), S.melPrint(s.mel), s.name);
    sc.bars.forEach((_, i) => assert.equal(S.barStatus(sc, i).state, 'ok', s.name + ' bar ' + i));
    checked++;
  }
  console.log('round trip: ' + songs.length + ' saved songs + ' + lib.length + ' LIB melodies = ' + checked + ' checked, 0 skipped');
});

test('fromMel keeps a short final bar', () => {
  const mel = [];
  for (let i = 0; i < 75; i++) mel.push([[60 + (i % 5)], 0.5, null, false]); // 37.5 beats
  const sc = S.fromMel(mel);
  assert.equal(sc.bars.length, 10);
  const st = S.barStatus(sc, 9);
  assert.equal(st.state, 'ok');
  assert.ok(Math.abs(st.used - 1.5) < 1e-9);
  for (let i = 0; i < 9; i++) assert.equal(S.barStatus(sc, i).used, 4);
  assert.equal(S.melPrint(S.toMel(sc)), S.melPrint(mel));
});

test('long note ties across two bar lines', () => {
  // 6-beat note starting on the 4th beat of bar 1: quarter | whole | quarter, tied
  const mel = [[[60], 3, 'A', false], [[67, 64], 6, null, true], [[62], 1, null, false]];
  const sc = S.fromMel(mel);
  assert.equal(sc.bars.length, 3);
  assert.equal(sc.bars[0].sec, 'A');
  const chain = [sc.bars[0].ev[1], sc.bars[1].ev[0], sc.bars[2].ev[0]];
  assert.deepEqual(chain.map(e => e.base + '.' + e.dots), ['q.0', 'w.0', 'q.0']);
  assert.deepEqual(chain.map(e => !!e.tie), [true, true, false]);
  assert.deepEqual(chain.map(e => !!e.sl), [false, false, true]);
  chain.forEach(e => assert.deepEqual(e.ps.map(p => p.m), [67, 64]));
  assert.deepEqual(S.toMel(sc), mel);
});

test('a note crossing one bar line uses dotted values where exact', () => {
  const sc = S.fromMel([[[60], 2.5, null, false], [[62], 3, null, false], [[64], 2.5, null, false]]);
  // D starts at 2.5: 1.5 in bar 1 (dotted quarter) + 1.5 in bar 2 (dotted quarter)
  const d = evs(sc).filter(e => e.ps[0].m === 62);
  assert.deepEqual(d.map(e => e.base + '.' + e.dots), ['q.1', 'q.1']);
  assert.equal(S.melPrint(S.toMel(sc)), S.melPrint([[[60], 2.5, null, false], [[62], 3, null, false], [[64], 2.5, null, false]]));
});

test('pitches are spelt by the key: flats in flat keys, sharps otherwise', () => {
  const mel = [[[70], 1, null, false], [[66], 1, null, false], [[71], 1, null, false], [[61], 1, null, false]];
  const flat = S.fromMel(mel, { key: -1 }), sharp = S.fromMel(mel, { key: 1 });
  assert.equal(flat.bars[0].key, -1);
  // key -1: Bb (in key, no accidental), Gb, B natural, Db
  assert.deepEqual(evs(flat).map(e => e.ps[0].dia), [spell('Bb4').dia, spell('Gb4').dia, spell('B4').dia, spell('Db4').dia]);
  assert.deepEqual(evs(flat).map(e => e.ps[0].shown), [undefined, -1, 0, -1]);
  // key 1: A#, F# (in key), B, C#
  assert.deepEqual(evs(sharp).map(e => e.ps[0].dia), [spell('A#4').dia, spell('F#4').dia, spell('B4').dia, spell('C#4').dia]);
  assert.deepEqual(evs(sharp).map(e => e.ps[0].shown), [1, undefined, undefined, 1]);
  // every spelling sounds right
  for (const sc of [flat, sharp]) for (const e of evs(sc)) for (const p of e.ps) {
    const pc = ((p.m % 12) + 12) % 12;
    assert.ok([0, 1, -1].includes(p.m - S.diaToMidi(p.dia, 0)), 'alter in range for ' + p.m + ' ' + pc);
  }
  // C flat in G flat major (key -6)
  const cb = S.fromMel([[[71], 1, null, false]], { key: -6 }).bars[0].ev[0].ps[0];
  assert.deepEqual([cb.m, cb.dia, cb.shown], [71, spell('C5').dia, undefined]);
});

test('a section starting mid-bar gets its own bar; the cut bar is a short time signature', () => {
  const mel = [[[60], 4, 'A', false], [[62], 1.5, null, false], [[64], 1, 'B', false], [[65], 4, null, false]];
  const sc = S.fromMel(mel);
  assert.equal(sc.bars[0].sec, 'A');
  assert.deepEqual(sc.bars[1].ts, [3, 8]);
  assert.equal(sc.bars[2].sec, 'B');
  assert.deepEqual(sc.bars[2].ts, [4, 4]);
  assert.equal(sc.bars[3].ts, undefined);
  sc.bars.forEach((_, i) => assert.equal(S.barStatus(sc, i).state, 'ok'));
  assert.equal(S.melPrint(S.toMel(sc)), S.melPrint(mel));
});

test('a section starting inside the first bar makes the notes before it a pickup', () => {
  const mel = [[[60], 0.5, null, false], [[62], 4, 'A', false]];
  const sc = S.fromMel(mel);
  assert.equal(sc.pickup, 0.5);
  assert.deepEqual(sc.bars[0].ts, [4, 4]);
  assert.equal(sc.bars[1].sec, 'A');
  sc.bars.forEach((_, i) => assert.equal(S.barStatus(sc, i).state, 'ok'));
  assert.equal(S.melPrint(S.toMel(sc)), S.melPrint(mel));
});

test('fromMel options: ts, tempo, pickup', () => {
  const mel = [[[67], 1, null, false], [[72], 3, null, false], [[71], 3, null, false], [[72], 3, null, false]];
  const sc = S.fromMel(mel, { ts: [3, 4], tempo: 120, pickup: 1 });
  assert.equal(sc.tempo, 120);
  assert.equal(sc.pickup, 1);
  assert.deepEqual(sc.bars[0].ts, [3, 4]);
  assert.deepEqual(sc.bars.map(b => b.ev.map(e => e.base + '.' + e.dots).join(' ')), ['q.0', 'h.1', 'h.1', 'h.1']);
  assert.equal(S.melPrint(S.toMel(sc)), S.melPrint(mel));
});

test('one-third beats group into triplets', () => {
  const t = 1 / 3;
  const mel = [[[60], t, null, false], [[62], t, null, false], [[64], t, null, false], [[65], 2 * t, null, false], [[67], t, null, false],
    [[69], 2, null, false]];
  const sc = S.fromMel(mel);
  const e = evs(sc);
  assert.deepEqual(e.map(x => x.base + (x.tup ? 't' : '')), ['8t', '8t', '8t', 'qt', '8t', 'h']);
  assert.equal(S.melPrint(S.toMel(sc)), S.melPrint(mel));
});

test('dotted sixteenths: odd eighth positions are written exactly', () => {
  // 0.375 + 0.625: the 0.625 is 16th + dotted 16th (greedy 8th + 32nd would not be writable)
  const mel = [[[60], 0.375, null, false], [[62], 0.625, null, false], [[64], 3.375, null, false], [[65], 0.625, null, false]];
  const sc = S.fromMel(mel);
  sc.bars.forEach((_, i) => assert.equal(S.barStatus(sc, i).state, 'ok'));
  assert.equal(S.melPrint(S.toMel(sc)), S.melPrint(mel));
});

test('a note that would need a 32nd at the bar line starts a new bar instead', () => {
  // 0.375 puts the grid off by an eighth of a beat: the 0.25 note at 3.875 cannot be split 0.125 + 0.125
  const mel = [[[59], 4, null, false], [[60], 0.375, null, false], [[62], 3.5, null, false], [[64], 0.25, null, false], [[65], 4, null, false]];
  const sc = S.fromMel(mel);
  assert.deepEqual(sc.bars[1].ts, [31, 32]);
  assert.deepEqual(sc.bars[2].ev[0].ps.map(p => p.m), [64]);
  assert.deepEqual(sc.bars[2].ts, [4, 4]);
  // in the first bar the same cut makes a pickup
  assert.equal(S.fromMel(mel.slice(1)).pickup, 3.875);
  sc.bars.forEach((_, i) => assert.equal(S.barStatus(sc, i).state, 'ok'));
  assert.equal(S.melPrint(S.toMel(sc)), S.melPrint(mel));
});

test('a length that cannot be written is reported, not changed', () => {
  assert.throws(() => S.fromMel([[[60], 0.2, null, false], [[62], 0.8, null, false]]), /beats/);
  assert.throws(() => S.fromMel([[[60], 1 / 3, null, false], [[62], 1, null, false]]), /beats/); // thirds not filling a beat
});

test('guessKey', () => {
  const attack = pitchesOf(A.SECTIONS.Theme.concat(A.SECTIONS.Climb.slice(0, 4)));
  assert.equal(S.guessKey(attack), -1);
  assert.equal(S.guessKey(D.build(['Intro']).mel.flatMap(e => e[0])), 1);
  assert.equal(S.guessKey([60, 62, 64, 65, 67, 69, 71, 72]), 0);
  assert.equal(S.guessKey([]), 0);
});

test('fromMel guesses the key when none is given', () => {
  const sc = S.fromMel(D.build(['Intro']).mel);
  assert.equal(sc.bars[0].key, 1);
});
