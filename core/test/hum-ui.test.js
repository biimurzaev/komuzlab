/* Hum window maths (meter, metronome beats, blink and its flash cap, count-in, calibration offset, tap tempo per click,
   lanes, pcm join), taken from komuzlab.html between the hum-pure markers. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* hum-pure:start'), b = html.indexOf('/* hum-pure:end */');
assert.ok(a > 0 && b > a, 'hum-pure block present');
const H = new Function(html.slice(a, b) + '\nreturn {humMeter,humBeatSec,humDue,humBlinkEvery,humBlinkOn,humBlink,humCountAt,humTapOffset,humTapBpm,humRange,humJoin,humToBeat,humPickup,humShift,humLen,humOns,humSong,humClip};')();
const near = (x, y, e = 1e-9) => assert.ok(Math.abs(x - y) <= e, `${x} ≈ ${y}`);
const M = (ts, e) => H.humMeter(ts, e);

test('meter: simple time clicks the beat note; 6/8, 9/8, 12/8 click the dotted quarter (or eighths when asked)', () => {
  assert.deepStrictEqual(M([4, 4]), { beat: 1, n: 4, compound: false });
  assert.deepStrictEqual(M([2, 2]), { beat: 2, n: 2, compound: false });
  assert.deepStrictEqual(M([3, 8]), { beat: 0.5, n: 3, compound: false });
  assert.deepStrictEqual(M([6, 8]), { beat: 1.5, n: 2, compound: true });
  assert.deepStrictEqual(M([12, 8]), { beat: 1.5, n: 4, compound: true });
  assert.deepStrictEqual(M([9, 8]), { beat: 1.5, n: 3, compound: true });
  assert.deepStrictEqual(M([6, 8], true), { beat: 0.5, n: 6, compound: true });
});

test('beat length in seconds (bpm is quarter notes)', () => {
  near(H.humBeatSec(120, M([4, 4])), 0.5);
  near(H.humBeatSec(120, M([6, 8])), 0.75);
  near(H.humBeatSec(120, M([6, 8], true)), 0.25);
  near(H.humBeatSec(60, M([2, 2])), 2);
});

test('humDue: clicks from nextK up to the lookahead edge, accent on beat 1 of each bar, count-in numbers', () => {
  const d = H.humDue(120, M([3, 4]), 10, 0, 11.6);
  assert.deepStrictEqual(d.map(x => x.k), [0, 1, 2, 3]);
  d.forEach((x, i) => near(x.t, 10 + i * 0.5));
  assert.deepStrictEqual(d.map(x => x.accent), [true, false, false, true]);
  assert.deepStrictEqual(d.map(x => x.count), [3, 2, 1, 0]);
  assert.deepStrictEqual(H.humDue(120, M([3, 4]), 10, 4, 12.01).map(x => x.k), [4]);
  assert.deepStrictEqual(H.humDue(120, M([4, 4]), 0, 6, 100, 8).map(x => x.k), [6, 7]);
  assert.deepStrictEqual(H.humDue(120, M([4, 4]), 0, 8, 100, 8), []);
  // 6/8: two dotted-quarter clicks a bar, count-in 2·1
  const e = H.humDue(120, M([6, 8]), 0, 0, 3);
  assert.deepStrictEqual(e.map(x => [x.k, x.accent, x.count]), [[0, true, 2], [1, false, 1], [2, true, 0], [3, false, 0]]);
});

test('flash cap: never more than 3 blinks a second, beat 1 always kept', () => {
  assert.equal(H.humBlinkEvery(120, M([4, 4])), 1);
  assert.equal(H.humBlinkEvery(180, M([4, 4])), 1);
  assert.equal(H.humBlinkEvery(240, M([4, 4])), 2);
  assert.equal(H.humBlinkEvery(240, M([6, 8], true)), 3);
  assert.equal(H.humBlinkEvery(240, M([4, 16] /* 16th clicks */)), 6);
  const rate = (bpm, m, beats) => {
    const ev = H.humBlinkEvery(bpm, m), on = [];
    for (let k = 0; k < beats; k++) if (H.humBlinkOn(k, m.n, ev)) on.push(k);
    const b = H.humBeatSec(bpm, m);
    for (let i = 1; i < on.length; i++) assert.ok((on[i] - on[i - 1]) * b >= 1 / 3 - 1e-9, `${bpm} ${JSON.stringify(m)} gap ${on[i - 1]}->${on[i]}`);
    for (let k = 0; k < beats; k += m.n) if (ev <= m.n) assert.ok(on.includes(k), 'beat 1 kept');
    return on;
  };
  for (const bpm of [30, 90, 150, 200, 240]) for (const ts of [[2, 4], [3, 4], [4, 4], [5, 4], [3, 8], [6, 8], [2, 2], [7, 8], [4, 16]]) {
    rate(bpm, M(ts), 64); rate(bpm, M(ts, true), 64);
  }
  assert.deepStrictEqual(rate(240, M([4, 4]), 8), [0, 2, 4, 6]);
  assert.deepStrictEqual(rate(240, M([3, 4]), 9), [0, 3, 6]);
});

test('humBlink: bright on the beat, fades within the beat, beat 1 brighter, dark before start, after the cap and on capped beats', () => {
  const m = M([4, 4]);
  const on1 = H.humBlink(120, m, 2, 2.0);
  assert.equal(on1.k, 0); assert.equal(on1.accent, true); near(on1.level, 1);
  const on2 = H.humBlink(120, m, 2, 2.5);
  assert.equal(on2.accent, false); assert.ok(on2.level > 0.4 && on2.level < 1);
  assert.equal(H.humBlink(120, m, 2, 2.9).level, 0);
  const mid = H.humBlink(120, m, 2, 2.1);
  assert.ok(mid.level > 0 && mid.level < 1);
  assert.equal(H.humBlink(120, m, 2, 1.9).level, 0);
  assert.equal(H.humBlink(120, m, 2, 2 + 8 * 0.5 + 0.01, 8).level, 0);
  // 240 bpm: every 2nd beat only
  assert.ok(H.humBlink(240, m, 0, 0.001).level > 0.9);
  assert.equal(H.humBlink(240, m, 0, 0.251).level, 0);
  assert.ok(H.humBlink(240, m, 0, 0.501).level > 0.4);
});

test('humCountAt: one bar of count-in numbers n..1, then 0', () => {
  const at = t => H.humCountAt(100, M([4, 4]), 0, t);
  const b = 0.6;
  assert.equal(at(-0.1), 0);
  assert.deepStrictEqual([0.01, b + 0.01, 2 * b + 0.01, 3 * b + 0.01, 4 * b + 0.01].map(at), [4, 3, 2, 1, 0]);
  assert.equal(H.humCountAt(120, M([6, 8]), 0, 0.01), 2);
  assert.equal(H.humCountAt(120, M([6, 8], true), 0, 0.01), 6);
});

test('humTapOffset: median of tap - nearest click in ms; needs 5 matches; one tap per click', () => {
  const clicks = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
  assert.equal(H.humTapOffset([0.03, 0.54, 1.02, 1.56, 2.04, 2.5, 3.05, 3.52], clicks, 0.5), 35);
  assert.equal(H.humTapOffset([-0.04, 0.46, 0.97, 1.45, 1.96], clicks, 0.5), -40);
  assert.equal(H.humTapOffset([0.03, 0.54, 1.02, 1.56], clicks, 0.5), null);
  assert.equal(H.humTapOffset([0.02, 0.1, 0.52, 0.75, 1.02, 1.52, 2.02], clicks, 0.5), 20);
});

test('humTapBpm: taps follow the clicks, bpm stays in quarter notes', () => {
  assert.equal(H.humTapBpm(120, M([4, 4])), 120);
  assert.equal(H.humTapBpm(160, M([6, 8], true)), 80);
  assert.equal(H.humTapBpm(60, M([6, 8])), 90);
  assert.equal(H.humTapBpm(50, M([2, 2])), 100);
  assert.equal(H.humTapBpm(null, M([4, 4])), null);
  assert.equal(H.humTapBpm(200, M([3, 8])), 100);
  assert.equal(H.humTapBpm(40, M([6, 8], true)), 30);
});

test('humRange: lanes keep their span and follow the voice by octaves', () => {
  assert.deepStrictEqual(H.humRange([48, 67], 55), [48, 67]);
  assert.deepStrictEqual(H.humRange([48, 67], 70), [60, 79]);
  assert.deepStrictEqual(H.humRange([48, 67], 40), [36, 55]);
  assert.deepStrictEqual(H.humRange([48, 67], null), [48, 67]);
});

test('humToBeat: recording time -> quarter beats after beat 1, latency taken off', () => {
  near(H.humToBeat(12.5, 10, 0.1, 120), 4.8);
  near(H.humToBeat(10, 10, 0, 60), 0);
});

test('humJoin: chunks become one Float32Array', () => {
  const j = H.humJoin([new Float32Array([1, 2]), new Float32Array([3]), new Float32Array(0)]);
  assert.ok(j instanceof Float32Array);
  assert.deepStrictEqual(Array.from(j), [1, 2, 3]);
  assert.equal(H.humJoin([]).length, 0);
});

/* ---- after Stop: notes -> a new song, or a clipboard for the sheet ---- */
const K = require('../score');
const N = (m, b) => [[m], b, null, false];
const beatsOf = evs => evs.reduce((t, e) => t + K.evBeats(e), 0);

test('humPickup: beats in the first bar so the later bar lines stay on the metronome grid', () => {
  assert.equal(H.humPickup(0, 4), 0);
  assert.equal(H.humPickup(4, 4), 0);
  assert.equal(H.humPickup(-0.75, 4), 0.75); // sung in the count-in: a pickup
  assert.equal(H.humPickup(-1, 3), 1);
  assert.equal(H.humPickup(2.25, 4), 1.75); // first note on beat 3¼ of bar 1
  assert.equal(H.humPickup(9.5, 4), 2.5);
  assert.equal(H.humPickup(1.5, 3), 1.5); // 6/8
});

test('humLen and humShift', () => {
  assert.deepStrictEqual([0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3.75, 4].map(H.humLen), ['¼', '½', '¾', '1', '1¼', '1½', '2', '3¾', '4']);
  const mel = [N(55, 1), N(57, 0.5)];
  assert.strictEqual(H.humShift(mel, 0), mel);
  assert.deepStrictEqual(H.humShift(mel, -12), [N(43, 1), N(45, 0.5)]);
  assert.deepStrictEqual(mel, [N(55, 1), N(57, 0.5)], 'input untouched');
});

test('humOns: where each note starts and in which bar of the metronome grid', () => {
  const ons = H.humOns([N(60, 0.75), N(62, 1), N(64, 2.25), N(65, 1)], -0.75, 4);
  assert.deepStrictEqual(ons.map(o => o.on), [-0.75, 0, 1, 3.25]);
  assert.deepStrictEqual(ons.map(o => o.bar), [-1, 0, 0, 0]);
  assert.deepStrictEqual(H.humOns([N(60, 3), N(62, 1), N(64, 1)], 0, 4).map(o => o.bar), [0, 0, 1]);
});

test('humSong: bars of the take, guessed key, tempo, pickup from the count-in, last bar filled with rests', () => {
  const mel = [N(62, 0.75), N(60, 1), N(62, 1), N(64, 2), N(65, 1.5), N(67, 0.5)]; // starts 0.75 before beat 0
  const s = H.humSong(K, mel, { ts: [4, 4], tempo: 84, startBeat: -0.75 });
  assert.equal(s.tempo, 84);
  assert.equal(s.pickup, 0.75);
  assert.deepStrictEqual(K.ctx(s, 0).ts, [4, 4]);
  assert.equal(K.ctx(s, 0).key, K.guessKey([62, 60, 62, 64, 65, 67]));
  assert.equal(beatsOf(s.bars[0].ev), 0.75);
  for (let i = 1; i < s.bars.length; i++) assert.equal(K.barStatus(s, i).used, 4, 'bar ' + i + ' full');
  const last = s.bars[s.bars.length - 1].ev;
  assert.ok(last[last.length - 1].rest, 'padded with rests');
  // the notes are all there, in order, with their lengths
  assert.deepStrictEqual(K.toMel(s).map(e => [e[0][0], e[1]]).slice(0, 5), mel.slice(0, 5).map(e => [e[0][0], e[1]]));
  // on the bar line: no pickup; a full last bar gets no rests
  const t = H.humSong(K, [N(60, 2), N(62, 2)], { ts: [4, 4], tempo: 100, startBeat: 0 });
  assert.equal(t.pickup, 0);
  assert.equal(t.bars.length, 1);
  assert.ok(t.bars[0].ev.every(e => !e.rest));
  // 3/4, first note on beat 2 of the first bar
  const u = H.humSong(K, [N(60, 1), N(62, 1), N(64, 3)], { ts: [3, 4], tempo: 90, startBeat: 1 });
  assert.equal(u.pickup, 2);
  assert.deepStrictEqual(u.bars.map((b, i) => K.barStatus(u, i).used), [2, 3]);
});

test('humClip: notes -> clipboard; pasteAt overwrites forward from the cursor, the rest of the sheet stays', () => {
  const mel = [N(57, 0.5), N(59, 0.5), N(60, 1.25), N(62, 0.75), N(64, 2.5)]; // 5.5 beats
  const clip = H.humClip(K, mel, 0);
  assert.equal(clip.beats, 5.5);
  assert.equal(clip.key, 0);
  assert.ok(clip.events.every(e => !e.rest), 'no padding: the clip ends where the last note ends');
  assert.ok(!clip.events[clip.events.length - 1].tie);
  assert.equal(H.humClip(K, [], 0), null);
  // a sheet of two 4/4 bars of quarter notes on La, Hum here with the cursor after the first note
  const sheet = K.fromMel(Array.from({ length: 8 }, () => N(69, 1)), { ts: [4, 4], key: 0, tempo: 60 });
  const res = K.pasteAt(sheet, { bar: 0, ev: 1 }, clip);
  assert.equal(res.score.tempo, 60);
  assert.deepStrictEqual(K.ctx(res.score, 0).ts, [4, 4]);
  assert.equal(res.score.bars.length, 2);
  res.score.bars.forEach((b, i) => assert.equal(K.barStatus(res.score, i).state, 'ok'));
  const out = K.toMel(res.score).map(e => [e[0][0], e[1]]);
  // the quarter cut by the end of the paste keeps no new attack: what is left of it is a rest (toMel adds a rest to the note before)
  assert.deepStrictEqual(out, [[69, 1], [57, 0.5], [59, 0.5], [60, 1.25], [62, 0.75], [64, 3], [69, 1]]);
  assert.deepStrictEqual(res.range.a, { bar: 0, ev: 1 });
  assert.ok(res.range.b.bar === 1);
  assert.deepStrictEqual(K.toMel(sheet).map(e => e[1]), [1, 1, 1, 1, 1, 1, 1, 1], 'the sheet passed in is untouched');
  // spelt in the key at the cursor: Si♭ in Fa major is a flat, not La♯
  const flat = H.humClip(K, [N(70, 1)], -1).events[0].ps[0];
  assert.deepStrictEqual(flat, K.spellIn(70, -1));
});
