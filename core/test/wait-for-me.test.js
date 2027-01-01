/* Wait for me & pitch detection: octave-safe komuz pitch detection + responsive 70-cent window */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const K = require('../neckview.js');

const hz = m => 440 * Math.pow(2, (m - 69) / 12);
// feeds frames every 40 ms: [midi or null, rms]
function hear(s, frames, t = 0) {
  for (const [m, rms] of frames) { s = K.waitHear(s, m == null ? null : hz(m), rms, t); t += 40; if (s.done) break; }
  return s;
}
const hold = (m, n, rms = 0.1) => Array.from({ length: n }, () => [m, rms]);

// Extract pitchYIN straight from src/app/05-melodies-tuner.js so the test exercises the exact app code
const tunerSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'app', '05-melodies-tuner.js'), 'utf8');
const yinMatch = tunerSrc.match(/function pitchYIN\([\s\S]*?\n\}/);
assert.ok(yinMatch, 'pitchYIN found in 05-melodies-tuner.js');
const pitchYIN = new Function(yinMatch[0] + '\nreturn pitchYIN;')();

function synthPluck(f0, sr, len, h1 = 1.0, h2 = 0.4, h3 = 0.1) {
  const x = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    x[i] = 0.3 * (h1 * Math.sin(2 * Math.PI * f0 * t) + h2 * Math.sin(4 * Math.PI * f0 * t) + h3 * Math.sin(6 * Math.PI * f0 * t));
  }
  return x;
}

test('pitchYIN locks onto true E3 and A3 fundamental even with weak fundamental & strong 2nd harmonic', () => {
  const sr = 12000;
  const len = 1024;
  // Phone-mic bass roll-off spectrum where E3->E4 and A3->A4 otherwise occur
  for (const m of [52, 57, 50, 55, 59]) {
    const f0 = hz(m);
    const got = pitchYIN(synthPluck(f0, sr, len, 0.15, 1.0, 0.2), sr);
    assert.ok(got != null, `detected pitch for MIDI ${m}`);
    const gotMidi = 69 + 12 * Math.log2(got / 440);
    assert.ok(Math.abs(gotMidi - m) < 0.15, `expected MIDI ${m} (${f0.toFixed(1)} Hz), got ${gotMidi.toFixed(2)} (${got.toFixed(1)} Hz)`);
  }
});

test('pitchYIN stays accurate on clean high notes (never drops an octave) and rejects silence', () => {
  const sr = 12000;
  assert.equal(pitchYIN(new Float32Array(1024), sr), null);
  for (const [m, h1, h2, h3] of [[64, 1.0, 0.4, 0.1], [69, 1.0, 0.0, 0.0], [64, 1.0, 0.2, 0.05]]) {
    const f0 = hz(m);
    const got = pitchYIN(synthPluck(f0, sr, 1024, h1, h2, h3), sr);
    assert.ok(got != null);
    const gotMidi = 69 + 12 * Math.log2(got / 440);
    assert.ok(Math.abs(gotMidi - m) < 0.15, `expected MIDI ${m}, got ${gotMidi.toFixed(2)}`);
  }
});

test('the right note held 80 ms counts, a shorter one does not', () => {
  assert.equal(hear(K.waitStart([57]), hold(57, 2)).done, false); // t=0, t=40 (40ms elapsed)
  assert.equal(hear(K.waitStart([57]), hold(57, 3)).done, true);  // t=0, 40, 80 (80ms elapsed)
});
test('within 70 cents counts, past it (and wrong notes like G for E) do not', () => {
  assert.equal(hear(K.waitStart([52]), hold(52.69, 3)).done, true);  // E + 69 cents OK
  assert.equal(hear(K.waitStart([52]), hold(51.31, 3)).done, true);  // E - 69 cents OK
  assert.equal(hear(K.waitStart([52]), hold(52.71, 6)).done, false); // E + 71 cents rejected
  assert.equal(hear(K.waitStart([52]), hold(55, 6)).done, false);    // G when asking for E rejected
});
test('the right note in the wrong octave does not count, and is reported', () => {
  const s = hear(K.waitStart([57]), hold(69, 5));
  assert.equal(s.done, false);
  assert.equal(s.heard, 69);
});
test('any note of a chord counts', () => {
  assert.equal(hear(K.waitStart([57, 64]), hold(64, 3)).done, true);
});
test('a short dropout keeps the note, a long one starts over', () => {
  assert.equal(hear(K.waitStart([57]), [[57, .1], [null, .1], [57, .1]]).done, true);
  assert.equal(hear(K.waitStart([57]), [[57, .1], [null, .1], [null, .1], [null, .1], [57, .1], [57, .1]]).done, false);
});
test('a repeated note must be plucked again: the old one ringing on does not count', () => {
  const ringing = [.1, .09, .08, .07, .06, .05].map(r => [57, r]);
  const s = hear(K.waitStart([57], [57]), ringing);
  assert.equal(s.done, false);
  assert.equal(hear(s, hold(57, 3, .12), 400).done, true);
});
