/* Hum window maths (metronome beats, blink, count-in, calibration offset, tap tempo per click, lanes, pcm join),
   taken from komuzlab.html between the hum-pure markers. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* hum-pure:start'), b = html.indexOf('/* hum-pure:end */');
assert.ok(a > 0 && b > a, 'hum-pure block present');
const H = new Function(html.slice(a, b) + '\nreturn {humBeatSec,humDue,humBlink,humCountAt,humTapOffset,humTapBpm,humRange,humJoin,humToBeat};')();
const near = (x, y, e = 1e-9) => assert.ok(Math.abs(x - y) <= e, `${x} ≈ ${y}`);

test('beat length follows the beat note of the time signature (bpm is quarter notes)', () => {
  near(H.humBeatSec(120, [4, 4]), 0.5);
  near(H.humBeatSec(120, [6, 8]), 0.25);
  near(H.humBeatSec(60, [2, 2]), 2);
});

test('humDue: clicks from nextK up to the lookahead edge, accent on beat 1 of each bar, count-in numbers', () => {
  const d = H.humDue(120, [3, 4], 10, 0, 11.6);
  assert.deepStrictEqual(d.map(x => x.k), [0, 1, 2, 3]);
  d.forEach((x, i) => near(x.t, 10 + i * 0.5));
  assert.deepStrictEqual(d.map(x => x.accent), [true, false, false, true]);
  assert.deepStrictEqual(d.map(x => x.count), [3, 2, 1, 0]);
  // continues where the last tick stopped, never repeats a click
  const e = H.humDue(120, [3, 4], 10, 4, 12.01);
  assert.deepStrictEqual(e.map(x => x.k), [4]);
  // a cap (calibration: 8 clicks)
  assert.deepStrictEqual(H.humDue(120, [4, 4], 0, 6, 100, 8).map(x => x.k), [6, 7]);
  assert.deepStrictEqual(H.humDue(120, [4, 4], 0, 8, 100, 8), []);
});

test('humBlink: bright on the beat, fades within the beat, beat 1 brighter, dark before start and after the cap', () => {
  const on1 = H.humBlink(120, [4, 4], 2, 2.0);
  assert.equal(on1.k, 0); assert.equal(on1.accent, true); near(on1.level, 1);
  const on2 = H.humBlink(120, [4, 4], 2, 2.5);
  assert.equal(on2.accent, false); assert.ok(on2.level > 0.4 && on2.level < 1);
  const late = H.humBlink(120, [4, 4], 2, 2.5 + 0.4);
  assert.equal(late.level, 0);
  const mid = H.humBlink(120, [4, 4], 2, 2.1);
  assert.ok(mid.level > 0 && mid.level < 1);
  assert.equal(H.humBlink(120, [4, 4], 2, 1.9).level, 0);
  assert.equal(H.humBlink(120, [4, 4], 2, 2 + 8 * 0.5 + 0.01, 8).level, 0);
});

test('humCountAt: one bar of count-in numbers n..1, then 0', () => {
  const at = t => H.humCountAt(100, [4, 4], 0, t);
  const b = 0.6;
  assert.equal(at(-0.1), 0);
  assert.deepStrictEqual([0.01, b + 0.01, 2 * b + 0.01, 3 * b + 0.01, 4 * b + 0.01].map(at), [4, 3, 2, 1, 0]);
  assert.equal(H.humCountAt(120, [6, 8], 0, 0.01), 6);
});

test('humTapOffset: median of tap - nearest click in ms; needs 5 matches; one tap per click', () => {
  const clicks = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
  const taps = [0.03, 0.54, 1.02, 1.56, 2.04, 2.5, 3.05, 3.52];
  assert.equal(H.humTapOffset(taps, clicks, 0.5), 35);
  assert.equal(H.humTapOffset([-0.04, 0.46, 0.97, 1.45, 1.96], clicks, 0.5), -40);
  assert.equal(H.humTapOffset([0.03, 0.54, 1.02, 1.56], clicks, 0.5), null);
  // stray double taps on one click keep the closer one; a tap far between clicks (> 1/3 beat) is ignored
  assert.equal(H.humTapOffset([0.02, 0.1, 0.52, 0.75, 1.02, 1.52, 2.02], clicks, 0.5), 20);
});

test('humTapBpm: taps follow the clicks, bpm stays in quarter notes', () => {
  assert.equal(H.humTapBpm(120, [4, 4]), 120);
  assert.equal(H.humTapBpm(160, [6, 8]), 80);
  assert.equal(H.humTapBpm(50, [2, 2]), 100);
  assert.equal(H.humTapBpm(null, [4, 4]), null);
  assert.equal(H.humTapBpm(200, [3, 8]), 100);
  assert.equal(H.humTapBpm(40, [6, 8]), 30);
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
