const test = require('node:test'), assert = require('node:assert');
const K = require('../melody'), S = require('../score'), L = require('../tablayout'), D = require('../songs/dracula');
const unpack = m => m.map(e => [e.p.slice(), e.b, e.sec || null, !!e.sl]);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, (msg || '') + ' ' + a + ' vs ' + b);
const notesOf = bars => bars.flatMap(b => b.events.filter(e => !e.cont));
// every note token appears exactly once as a starting event, in token order
const allOnce = (bars, toks) => assert.deepEqual(notesOf(bars).map(e => e.tokIndex), toks.map((t, i) => K.isNote(t) ? i : -1).filter(i => i >= 0));

test('Attack (no score) -> 18 bars of 4 beats, every bar full', () => {
  const doc = require('./fixtures/songs/s1794560000000.json'), mel = unpack(doc.mel);
  const toks = K.fitMelody(mel, doc.tuning, { oct: doc.oct, chordMode: doc.chordMode }).toks;
  const bars = L.barsForSong({ mel, toks });
  assert.equal(bars.length, 18);
  bars.forEach((b, i) => {
    assert.equal(b.beats, 4, 'bar ' + (i + 1));
    assert.equal(b.n, i + 1);
    near(b.events.reduce((a, e) => a + e.dur, 0), 4, 'bar ' + (i + 1) + ' filled');
  });
  allOnce(bars, toks);
  assert.ok(bars[0].marks.some(m => m.sec === 'Theme' && m.start === 0), 'section mark at bar 1');
});

/* Dracula Intro as written on the sheet: 4/4, the fermata bar held as a 4/4 bar tied into a 2/4 bar */
function draculaIntroScore() {
  const { bars } = D.build(['Intro']), out = [];
  bars.Intro.forEach((evs, i) => {
    const mel = [];
    for (const e of evs) { if (!e.ps) { mel[mel.length - 1][1] += e.b; continue; } mel.push([e.ps, e.b, null, false]); }
    const s = S.fromMel(mel, { ts: [4, 4], key: 1 });
    s.bars.forEach(b => { if (out.length) { delete b.ts; delete b.key; delete b.clef; } out.push(b); });
  });
  out[4].ts = [2, 4]; // the rest of the held E4
  out[5].ts = [4, 4]; // back to 4/4
  return { v: 1, tempo: 120, pickup: 0, bars: out };
}

test('Dracula Intro with its 2/4 fermata bar: no drift after it', () => {
  const score = draculaIntroScore(), mel = S.toMel(score);
  const toks = K.fitMelody(mel, { 1: 50, 2: 57, 3: 47 }, { chordMode: 'together' }).toks;
  const bars = L.barsForSong({ score, mel, toks });
  assert.equal(bars.length, 13);
  assert.deepEqual(bars.map(b => b.beats), [4, 4, 4, 4, 2, 4, 4, 4, 4, 4, 4, 4, 4]);
  // the held E4 starts in bar 4 and carries into the 2/4 bar
  const held = bars[3].events[bars[3].events.length - 1];
  assert.ok(held.tieOut, 'tie out of bar 4');
  assert.ok(bars[4].events.length === 1 && bars[4].events[0].cont && bars[4].events[0].tokIndex === held.tokIndex);
  near(bars[4].events[0].dur, 2);
  // bar 6 (the first chord bar) starts on beat 0 with the D4+F#4+B4 chord: no drift
  const first = bars[5].events[0];
  near(first.start, 0); near(first.dur, 4); assert.ok(!first.cont);
  assert.ok(toks[first.tokIndex].extra && toks[first.tokIndex].extra.length, 'a chord');
  bars.slice(5).forEach((b, k) => near(b.events.reduce((a, e) => a + e.dur, 0), 4, 'bar ' + (k + 6)));
  allOnce(bars, toks);
});

test('Dracula Intro fixture without a score: 4/4 bars, the last one does not fill', () => {
  const doc = require('./fixtures/songs/s1794470400000.json'), mel = unpack(doc.mel);
  const toks = K.fitMelody(mel, doc.tuning, { oct: doc.oct, chordMode: doc.chordMode }).toks;
  const bars = L.barsForSong({ mel, toks });
  assert.equal(bars.length, 13);
  assert.ok(bars.every(b => b.beats === 4));
  near(bars[12].events.reduce((a, e) => a + e.dur, 0), 2, 'last bar half full');
  allOnce(bars, toks);
});

test('pickup: bar 0 holds the pickup, bars after it are whole', () => {
  const mel = [[[60], 1, null, false], [[62], 4, null, false], [[64], 2, null, false], [[65], 2, null, false]];
  const toks = mel.map(e => ({ f: 0, s: 1, w: 2, d: e[1], sl: false }));
  const bars = L.barsForSong({ mel, toks, pickup: 1 });
  assert.equal(bars.length, 3);
  assert.equal(bars[0].beats, 1); assert.equal(bars[0].n, 0); assert.equal(bars[0].cell, 4); assert.equal(bars[0].offset, 3);
  assert.equal(bars[1].n, 1);
  near(bars[1].events[0].start, 0); assert.equal(bars[1].events[0].tokIndex, 1);
  assert.deepEqual(bars[2].events.map(e => [e.tokIndex, e.start]), [[2, 0], [3, 2]]);
  // the same from a score with a pickup
  const score = S.fromMel(mel, { ts: [4, 4], pickup: 1, key: 0 });
  const sb = L.barsForSong({ score, mel, toks });
  assert.deepEqual(sb.map(b => [b.beats, b.n]), [[1, 0], [4, 1], [4, 2]]);
});

test('3/4 song without a score uses the song ts', () => {
  const mel = [[[60], 3, null, false], [[62], 1.5, null, false], [[64], 1.5, null, false]];
  const bars = L.barsForSong({ mel, ts: [3, 4] });
  assert.deepEqual(bars.map(b => b.beats), [3, 3]);
  assert.deepEqual(bars.map(b => b.events.length), [1, 2]);
  assert.equal(bars[0].events[0].tokIndex, 0); // without toks: one pseudo token per mel event
});

test('a score with repeats is written out in played order', () => {
  const mel = [1, 2, 3, 4].map(k => [[60 + k], 4, null, false]);
  const score = S.fromMel(mel, { ts: [4, 4], key: 0 });
  score.bars[1].repEnd = true; // bars 1-2 repeated
  const played = S.toMel(score);
  assert.equal(played.length, 6);
  const toks = played.map(e => ({ f: 0, s: 1, w: 2, d: e[1], sl: false }));
  const bars = L.barsForSong({ score, mel: played, toks });
  assert.deepEqual(bars.map(b => b.src), [0, 1, 0, 1, 2, 3]);
  assert.deepEqual(bars.map(b => b.n), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(bars.map(b => b.events[0].tokIndex), [0, 1, 2, 3, 4, 5]);
});

test('a score that does not match the mel is ignored (plain 4/4)', () => {
  const mel = [[[60], 4, null, false], [[62], 4, null, false]];
  const score = S.fromMel([[[60], 3, null, false]], { ts: [3, 4], key: 0 });
  const bars = L.barsForSong({ score, mel });
  assert.deepEqual(bars.map(b => b.beats), [4, 4]);
});

test('leading rests in the score shift the first note', () => {
  const mel = [[[60], 3, null, false], [[62], 4, null, false]];
  const score = S.fromMel([[[60], 1, null, false], [[60], 3, null, false], [[62], 4, null, false]], { ts: [4, 4], key: 0 });
  score.bars[0].ev[0] = { base: 'q', dots: 0, rest: true, ps: [] };
  const bars = L.barsForSong({ score, mel });
  near(bars[0].events[0].start, 1);
  near(bars[1].events[0].start, 0);
});

test('a note crossing a bar line stays in its bar with a tie into the next', () => {
  const toks = [{ pos: 2 }, { sec: 'A' }, { f: 1, s: 1, w: 2, d: 3, sl: false }, { f: 2, s: 1, w: 2, d: 3, sl: false }, { pos: 4 }, { f: 1, s: 2, w: 4, d: 2, sl: false }];
  const mel = [[[60], 3, 'A', false], [[62], 3, null, false], [[65], 2, null, false]];
  const bars = L.barsForSong({ mel, toks });
  assert.equal(bars.length, 2);
  assert.deepEqual(bars[0].events.map(e => [e.tokIndex, e.start, e.dur, !!e.tieOut]), [[2, 0, 3, false], [3, 3, 1, true]]);
  assert.deepEqual(bars[1].events.map(e => [e.tokIndex, e.start, e.dur, !!e.cont]), [[3, 0, 2, true], [5, 2, 2, false]]);
  assert.equal(bars[1].events[0].ni, 1); assert.equal(bars[1].events[1].ni, 2);
  assert.deepEqual(bars[0].marks.map(m => [m.tokIndex, m.start]), [[0, 0], [1, 0]]);
  assert.deepEqual(bars[1].marks.map(m => [m.tokIndex, m.start, m.pos]), [[4, 2, 4]]);
});

test('perLineFor thresholds and forced settings', () => {
  assert.equal(L.perLineFor(375, 'auto'), 1);
  assert.equal(L.perLineFor(519, 'auto'), 1);
  assert.equal(L.perLineFor(520, 'auto'), 2);
  assert.equal(L.perLineFor(899, undefined), 2);
  assert.equal(L.perLineFor(900, 'auto'), 4);
  assert.equal(L.perLineFor(1280, 'auto'), 4);
  assert.equal(L.perLineFor(375, 4), 4);
  assert.equal(L.perLineFor(1280, '1'), 1);
  assert.equal(L.perLineFor(1280, 2), 2);
});

test('lines: bars chunked by perLine', () => {
  const bars = Array.from({ length: 5 }, (_, i) => ({ i }));
  assert.deepEqual(L.toLines(bars, 2).map(l => l.map(b => b.i)), [[0, 1], [2, 3], [4]]);
  assert.deepEqual(L.toLines(bars, 4).map(l => l.length), [4, 1]);
});

test('phonePer: two bars a line while notes have room, one when they are dense', () => {
  const bar = d => L.barsForSong({ toks: Array.from({ length: 4 / d }, () => ({ f: 1, s: 2, d })) });
  assert.equal(L.phonePer(bar(1), 343), 2);
  assert.equal(L.phonePer(bar(0.25), 343), 1);
  assert.equal(L.phonePer(bar(0.5), 343), 2);
});

test('barNotes: the notes that start in each bar, and bars that only hold one', () => {
  const bars = L.barsForSong({ toks: [{ f: 1, s: 1, d: 3 }, { f: 2, s: 1, d: 9 }, { f: 3, s: 1, d: 4 }] });
  assert.deepEqual(L.barNotes(bars), [
    { from: 0, to: 1, held: false }, { from: 1, to: 1, held: true }, { from: 1, to: 1, held: true }, { from: 2, to: 2, held: false }]);
});

test('sheetABC: uses song time signature and pickup instead of forcing 4/4', () => {
  const notes = [
    { m: 59, d: 1, f: 0, s: 2 },   // pickup (1 beat)
    { m: 64, d: 1.5, f: 1, s: 1 }, // bar 1: 1.5 + 0.5 + 1 = 3 beats
    { m: 67, d: 0.5, f: 4, s: 1 },
    { m: 66, d: 1, f: 3, s: 1 },
    { m: 64, d: 2, f: 1, s: 1 },   // bar 2: 2 + 1 = 3 beats
    { m: 71, d: 1, f: 4, s: 2 },
  ];
  const r = L.sheetABC(notes, { title: 'Waltz', tempo: 140, ts: [3, 4], pickup: 1, fing: true });
  assert.match(r.abc, /M:3\/4/);
  assert.match(r.abc, /Q:1\/4=140/);
  const body = r.abc.split('K:C clef=treble-8\n')[1].trim();
  const barLines = body.split('|').filter(s => s.trim() && s.trim() !== ']');
  assert.equal(barLines.length, 3, 'pickup + 2 full 3/4 bars');
  assert.equal(r.partToNote.length, notes.length);
  assert.deepEqual(r.partToNote, [0, 1, 2, 3, 4, 5]);
});

test('sheetABC: beams consecutive 8th/16th notes within a beat and breaks across beats', () => {
  const notes = [
    { m: 60, d: 0.5, f: 1, s: 2 },
    { m: 62, d: 0.5, f: 2, s: 2 },
    { m: 64, d: 0.5, f: 3, s: 2 },
    { m: 65, d: 0.5, f: 4, s: 2 },
  ];
  const r = L.sheetABC(notes, { title: 'Beam', tempo: 100, ts: [4, 4], fing: false });
  const body = r.abc.split('K:C clef=treble-8\n')[1].trim();
  // c2d2 e2f2 |] -> beamed in pairs per beat (written an octave up: C4 -> c)
  assert.match(body, /c2d2 e2f2/);
});

test('sheetABC: tied notes crossing a barline map all parts back to the same note index', () => {
  const notes = [
    { m: 60, d: 3, f: 1, s: 2, sec: 'Part A' },
    { m: 62, d: 3, f: 2, s: 2 }, // crosses bar 1 -> bar 2 (1 beat + 2 beats)
    { m: 64, d: 2, f: 3, s: 2 },
  ];
  const r = L.sheetABC(notes, { title: 'Tied', tempo: 90, ts: [4, 4], fing: true });
  // note 0 -> 1 part, note 1 -> 2 tied parts, note 2 -> 1 part => 4 SVG notes total
  assert.deepEqual(r.partToNote, [0, 1, 1, 2]);
  assert.deepEqual(r.noteToParts, [[0], [1, 2], [3]]);
  assert.match(r.abc, /"\^Part A"/);
  assert.match(r.abc, /"_1²"/);
});

test('toMusicXML: real time signature, pickup, chords, komuz fingering lyrics, and beat timeline', () => {
  const notes = [
    { m: 59, d: 1, f: 0, s: 2, sec: 'Intro' },
    { m: 64, d: 2, f: 1, s: 1, ex: [{ m: 57, f: 0, s: 2 }] },
    { m: 67, d: 2, f: 4, s: 1 }, // crosses bar 1 -> bar 2 in 3/4 (1 + 1)
    { m: 66, d: 2, f: 3, s: 1 },
  ];
  const r = L.toMusicXML(notes, { title: 'Waltz', tempo: 120, ts: [3, 4], pickup: 1, fing: true });
  assert.match(r.xml, /<beats>3<\/beats><beat-type>4<\/beat-type>/);
  assert.match(r.xml, /<rehearsal>Intro<\/rehearsal>/);
  assert.match(r.xml, /<chord\/>/);
  assert.match(r.xml, /<lyric[^>]*><syllabic>single<\/syllabic><text>1¹<\/text><\/lyric>/);
  assert.match(r.xml, /<tie type="start"\/>/);
  assert.match(r.xml, /<tie type="stop"\/>/);
  assert.deepEqual(r.noteBeats, [0, 1, 3, 5]);
});

test('toMusicXML: omits fingering lyrics when fing is false', () => {
  const notes = [{ m: 60, d: 1, f: 1, s: 2 }, { m: 62, d: 1, f: 2, s: 2 }];
  const r = L.toMusicXML(notes, { title: 'Plain', tempo: 100, ts: [4, 4], fing: false });
  assert.doesNotMatch(r.xml, /<lyric/);
  assert.deepEqual(r.noteBeats, [0, 1]);
});

test('toMusicXML: beams 8th notes in half-bar groups in 4/4 and 16th notes per beat', () => {
  const eighths = Array.from({ length: 8 }, (_, i) => ({ m: 60 + (i % 4), d: 0.5, f: 1, s: 2 }));
  const r8 = L.toMusicXML(eighths, { title: 'Eighths', tempo: 100, ts: [4, 4], fing: false });
  const b1 = [...r8.xml.matchAll(/<beam number="1">([^<]+)<\/beam>/g)].map(m => m[1]);
  assert.deepEqual(b1, ['begin', 'continue', 'continue', 'end', 'begin', 'continue', 'continue', 'end']);

  const sixteenths = Array.from({ length: 4 }, (_, i) => ({ m: 60 + i, d: 0.25, f: 1, s: 2 }));
  const r16 = L.toMusicXML(sixteenths, { title: 'Sixteenths', tempo: 100, ts: [4, 4], fing: false });
  const b2 = [...r16.xml.matchAll(/<beam number="2">([^<]+)<\/beam>/g)].map(m => m[1]);
  assert.deepEqual(b2, ['begin', 'continue', 'continue', 'end']);
});
