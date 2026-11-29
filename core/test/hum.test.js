const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path');
const H = require('../hum');

const SR = 16000;
const hz = m => 440 * Math.pow(2, (m - 69) / 12);

// deterministic noise
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; }; }

/* notes: [{t0, t1, midi, amp?, vib?:{cents, rate}, scoop?:{semis, dur}}] -> hum-like signal (fundamental + 2 harmonics) */
function synth(dur, notes, extra) {
  const pcm = new Float32Array(Math.round(dur * SR));
  for (const n of notes) {
    const a = n.amp || 0.3, i0 = Math.round(n.t0 * SR), i1 = Math.round(n.t1 * SR);
    let ph = 0;
    for (let i = i0; i < i1 && i < pcm.length; i++) {
      const t = (i - i0) / SR;
      let m = n.midi;
      if (n.vib) m += n.vib.cents / 100 * Math.sin(2 * Math.PI * n.vib.rate * t);
      if (n.scoop && t < n.scoop.dur) m -= n.scoop.semis * (1 - t / n.scoop.dur);
      ph += 2 * Math.PI * hz(m) / SR;
      const env = Math.min(1, t / 0.01, (i1 - i) / SR / 0.01);
      pcm[i] += a * env * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph));
    }
  }
  if (extra) extra(pcm);
  return pcm;
}

// melody on a 120 bpm sixteenth grid (beat = 0.5 s), onsets in beats, lengths in beats
const beatsToNotes = (spec, bpm, gap) => {
  const sb = 60 / bpm; let b = 0; const out = [];
  for (const [midi, len] of spec) { out.push({ t0: b * sb, t1: (b + len) * sb - (gap || 0.03), midi }); b += len; }
  return out;
};

test('tapTempo: 4 taps 500 ms apart -> 120', () => {
  assert.equal(H.tapTempo([0, 500, 1000, 1500]), 120);
});
test('tapTempo: fewer than 4 taps -> null', () => {
  assert.equal(H.tapTempo([0, 500, 1000]), null);
  assert.equal(H.tapTempo([]), null);
});
test('tapTempo: a gap over 2 s resets the run', () => {
  assert.equal(H.tapTempo([0, 300, 600, 900, 5000, 5600, 6200]), null);
  assert.equal(H.tapTempo([0, 300, 600, 900, 5000, 5600, 6200, 6800]), 100);
});
test('tapTempo: uses the last 8 taps only', () => {
  const t = [0, 1000, 2000]; // slow taps first
  for (let i = 1; i <= 8; i++) t.push(2000 + i * 500);
  assert.equal(H.tapTempo(t), 120);
});
test('tapTempo: clamped to 30..240 and rounded', () => {
  assert.equal(H.tapTempo([0, 100, 200, 300]), 240);
  assert.equal(H.tapTempo([0, 1900, 3800, 5700]), 32);
  assert.equal(H.tapTempo([0, 1999, 3998, 5997]), 30);
  assert.equal(H.tapTempo([0, 701, 1402, 2103]), 86);
});

test('pitchFrames: a 220 Hz hum is found within 10 cents, silence is unvoiced', () => {
  const pcm = synth(1, [{ t0: 0.2, t1: 0.8, midi: 57 }]);
  const fr = H.pitchFrames(pcm, SR);
  assert.ok(fr.length >= 95 && fr.length <= 101, 'frames ' + fr.length);
  const mid = fr.filter(f => f.t > 0.3 && f.t < 0.7);
  for (const f of mid) {
    assert.ok(f.f, 'voiced at ' + f.t);
    assert.ok(Math.abs(1200 * Math.log2(f.f / 220)) < 10, f.f);
    assert.ok(f.clarity < 0.2);
  }
  for (const f of fr.filter(f => f.t < 0.15)) assert.ok(f.rms < 1e-6);
});

const melOf = (pcm, opts) => H.analyze(pcm, SR, Object.assign({ bpm: 120, ts: [4, 4], startT: 0 }, opts)).mel;
const simple = mel => mel.map(e => [e[0][0], e[1]]);

test('synthetic melody (legato steps and repeated notes) -> exact mel at 120 bpm sixteenths', () => {
  const spec = [[60, 1], [62, 0.5], [64, 0.5], [64, 0.25], [65, 0.25], [67, 0.5], [67, 1], [65, 0.75], [64, 0.25], [62, 2]];
  const pcm = synth(9, beatsToNotes(spec, 120, 0.035));
  const mel = melOf(pcm, { tuning: null });
  assert.deepEqual(simple(mel), spec);
  for (const e of mel) { assert.equal(e[2], null); assert.equal(e[3], false); }
});

test('rests fold into the previous note; leading silence dropped', () => {
  // silence 1 beat, C 1 beat, rest 1 beat, D 1 beat
  const pcm = synth(3, [{ t0: 0.5, t1: 0.98, midi: 60 }, { t0: 1.5, t1: 1.98, midi: 62 }]);
  const r = H.analyze(pcm, SR, { bpm: 120, ts: [4, 4], startT: 0 });
  assert.deepEqual(simple(r.mel), [[60, 2], [62, 1]]);
  assert.equal(r.startBeat, 1);
  assert.equal(r.bpm, 120);
});

test('a note up to half a beat early snaps onto beat 1', () => {
  const pcm = synth(3, [{ t0: 0.3, t1: 1.48, midi: 60 }, { t0: 1.5, t1: 2.48, midi: 62 }]);
  const r = H.analyze(pcm, SR, { bpm: 120, ts: [4, 4], startT: 0.5 });
  assert.ok(Object.is(r.startBeat, 0), 'startBeat is +0, not -0');
  assert.deepEqual(simple(r.mel), [[60, 2], [62, 2]]);
  for (const e of r.mel) assert.ok(!Object.is(e[1], -0));
});

test('latencyMs shifts the grid', () => {
  // everything recorded 100 ms late
  const spec = [[60, 1], [62, 1], [64, 1]];
  const pcm = synth(2.5, beatsToNotes(spec, 120).map(n => ({ ...n, t0: n.t0 + 0.1, t1: n.t1 + 0.1 })));
  const r = H.analyze(pcm, SR, { bpm: 120, ts: [4, 4], startT: 0, latencyMs: 100 });
  assert.equal(r.startBeat, 0);
  assert.deepEqual(simple(r.mel), spec);
});

test('vibrato (+-40 cents, 5 Hz) and a scoop inside one held note -> one note', () => {
  const pcm = synth(3, [{ t0: 0, t1: 1.97, midi: 62, vib: { cents: 40, rate: 5 }, scoop: { semis: 2, dur: 0.12 } }]);
  assert.deepEqual(simple(melOf(pcm)), [[62, 4]]);
  const pcm2 = synth(3, [{ t0: 0, t1: 0.95, midi: 60, scoop: { semis: 3, dur: 0.15 } },
    { t0: 1, t1: 1.95, midi: 64, vib: { cents: 40, rate: 5 }, scoop: { semis: 1.5, dur: 0.1 } }]);
  assert.deepEqual(simple(melOf(pcm2)), [[60, 2], [64, 2]]);
});

test('wide vibrato (+-70 cents, 5 Hz) on a held note -> one note', () => {
  const pcm = synth(3, [{ t0: 0, t1: 1.97, midi: 62, vib: { cents: 70, rate: 5 } }]);
  assert.deepEqual(simple(melOf(pcm)), [[62, 4]]);
  const pcm2 = synth(4, [{ t0: 0, t1: 0.97, midi: 60, vib: { cents: 70, rate: 5.5 } }, { t0: 1, t1: 2.97, midi: 64, vib: { cents: 70, rate: 4.5 } }]);
  assert.deepEqual(simple(melOf(pcm2)), [[60, 2], [64, 4]]);
});

test('a 3-frame clarity glitch (30 ms of noise at hum level) inside a held note -> still one note', () => {
  const r = rng(5);
  for (const at of [0.7, 1.0, 1.33]) {
    const pcm = synth(3, [{ t0: 0, t1: 1.97, midi: 64 }], p => {
      for (let i = Math.round(at * SR); i < (at + 0.03) * SR; i++) p[i] = 0.4 * r();
    });
    assert.deepEqual(simple(melOf(pcm)), [[64, 4]], 'glitch at ' + at);
  }
});

const clickTrack = (amp, beats, seed) => {
  const r = rng(seed || 7);
  return pcm => {
    for (let b = 0; b < beats; b++) {
      const i0 = Math.round(b * 0.5 * SR);
      let lp = 0;
      for (let i = 0; i < 0.015 * SR && i0 + i < pcm.length; i++) {
        lp += 0.5 * (r() - lp); // band-limited-ish noise
        pcm[i0 + i] += amp * lp * (1 - i / (0.015 * SR));
      }
    }
  };
};

test('louder click bleed (2x and 3x) over held notes -> held notes stay whole', () => {
  const spec = [[60, 2], [64, 4], [62, 1], [60, 1]];
  for (const amp of [0.8, 1.2]) {
    const pcm = synth(9, beatsToNotes(spec, 120, 0.06), clickTrack(amp, 18, 13));
    assert.deepEqual(simple(melOf(pcm)), spec, 'click amp ' + amp);
    assert.deepEqual(melOf(synth(9, [], clickTrack(amp, 18, 13))), [], 'clicks alone, amp ' + amp);
  }
  const short = [[60, 1], [64, 1.5], [62, 0.5], [60, 2]];
  for (const amp of [0.8, 1.2]) assert.deepEqual(simple(melOf(synth(6, beatsToNotes(short, 120, 0.06), clickTrack(amp, 12, 21)))), short, 'amp ' + amp);
});

test('metronome click bursts on every beat (speaker bleed) -> no extra notes', () => {
  const spec = [[60, 1], [64, 1.5], [62, 0.5], [60, 2]];
  const r = rng(7);
  const clicks = pcm => {
    for (let b = 0; b < 12; b++) {
      const i0 = Math.round(b * 0.5 * SR);
      let lp = 0;
      for (let i = 0; i < 0.015 * SR && i0 + i < pcm.length; i++) {
        lp += 0.5 * (r() - lp); // band-limited-ish noise
        pcm[i0 + i] += 0.4 * lp * (1 - i / (0.015 * SR));
      }
    }
  };
  const pcm = synth(6, beatsToNotes(spec, 120, 0.06), clicks);
  assert.deepEqual(simple(melOf(pcm)), spec);
  // clicks alone -> nothing
  const only = synth(6, [], clicks);
  assert.deepEqual(melOf(only), []);
});

test('breath / room noise below the voicing gate -> rests, not notes', () => {
  const r = rng(3);
  const noise = pcm => { for (let i = 0; i < pcm.length; i++) pcm[i] += 0.01 * r(); };
  // C 1 beat, 1 beat of noise only, E 1 beat, 1.5 beats noise, G 1 beat
  const pcm = synth(4, [{ t0: 0, t1: 0.48, midi: 60 }, { t0: 1, t1: 1.48, midi: 64 }, { t0: 2.25, t1: 2.73, midi: 67 }], noise);
  assert.deepEqual(simple(melOf(pcm)), [[60, 2], [64, 2.5], [67, 1]]);
  // louder breathy noise burst (unpitched) between notes
  const r2 = rng(11);
  const breath = pcm => { for (let i = Math.round(0.55 * SR); i < 0.95 * SR; i++) pcm[i] += 0.15 * r2(); };
  const pcm2 = synth(2, [{ t0: 0, t1: 0.48, midi: 60 }, { t0: 1, t1: 1.48, midi: 62 }], breath);
  assert.deepEqual(simple(melOf(pcm2)), [[60, 2], [62, 1]]);
});

test('very fast notes: sixteenths at 120 bpm come out as sixteenths', () => {
  const spec = [[60, 0.25], [62, 0.25], [64, 0.25], [65, 0.25], [67, 0.25], [65, 0.25], [64, 0.25], [62, 0.25], [60, 1]];
  const pcm = synth(4, beatsToNotes(spec, 120, 0.02));
  assert.deepEqual(simple(melOf(pcm)), spec);
});

test('Simpler rhythm: unit 0.5 snaps sloppy timing to eighths', () => {
  // eighths and quarters hummed with +-50..70 ms timing errors
  const jit = [0, 0.06, -0.05, -0.06, 0.06, -0.05, 0];
  const spec = [[60, 0.5], [62, 0.5], [64, 1], [65, 0.5], [64, 0.5], [62, 1], [60, 1]];
  let b = 0;
  const notes = spec.map(([m, l], i) => { const n = { t0: b * 0.5 + jit[i], t1: (b + l) * 0.5 + (jit[i + 1] || 0) - 0.03, midi: m }; b += l; return n; });
  notes[0].t0 = 0;
  const pcm = synth(5, notes);
  assert.deepEqual(simple(melOf(pcm, { unit: 0.5 })), spec);
  const fine = melOf(pcm, { unit: 0.25 });
  for (const e of fine) assert.equal(e[1] * 4 % 1, 0);
  // sixteenth runs under Simpler rhythm: every length a whole number of eighths, total beats kept
  const fast = [[60, 0.25], [62, 0.25], [64, 0.25], [65, 0.25], [67, 1]];
  const m2 = melOf(synth(3, beatsToNotes(fast, 120, 0.02)), { unit: 0.5 });
  for (const e of m2) assert.equal(e[1] * 2 % 1, 0, 'eighths: ' + e[1]);
  assert.equal(m2.reduce((a, e) => a + e[1], 0), 2);
});

test('quantize directly: collisions, rests, latency, early notes', () => {
  const segs = [{ t0: -0.2, t1: 0.45, midi: 60.2 }, { t0: 0.5, t1: 0.7, midi: 61.8 }, { t0: 1.5, t1: 1.98, midi: 64.4 }];
  assert.deepEqual(H.quantize(segs, { bpm: 120, ts: [4, 4], startT: 0, unit: 0.25 }),
    [[[60], 1, null, false], [[62], 2, null, false], [[64], 1, null, false]]);
  assert.deepEqual(H.quantize([], { bpm: 120 }), []);
});

test('snapKey: an ambiguous out-of-key pitch snaps to the nearest scale note of the guessed key; default off', () => {
  // C major line, one note between F# and G (66.45), one clean F# (66.1)
  const ms = [60, 62, 64, 65, 67, 69, 65, 64, 62, 60, 66.45, 66.1, 63.4];
  const segs = ms.map((m, i) => ({ t0: i * 0.5, t1: i * 0.5 + 0.45, midi: m }));
  const o = { bpm: 120, startT: 0 };
  assert.deepEqual(H.quantize(segs, o).map(e => e[0][0]), [60, 62, 64, 65, 67, 69, 65, 64, 62, 60, 66, 66, 63]);
  assert.deepEqual(H.quantize(segs, { ...o, snapKey: true }).map(e => e[0][0]), [60, 62, 64, 65, 67, 69, 65, 64, 62, 60, 67, 66, 64]);
  // a take in Eb major: the in-between 54.4 (F#/G) goes to G, not F#
  const eb = [51, 53, 55, 58, 56, 55, 53, 51, 54.4].map((m, i) => ({ t0: i * 0.5, t1: i * 0.5 + 0.45, midi: m }));
  assert.equal(H.quantize(eb, { ...o, snapKey: true })[8][0][0], 55);
  // analyze passes it through
  const spec = [[60, 1], [62, 1], [64, 1], [65, 1]];
  assert.deepEqual(simple(melOf(synth(3, beatsToNotes(spec, 120)), { snapKey: true })), spec);
});

test('chooseOctave: shifts a take hummed an octave or two off into the tuning range', () => {
  const tun = { 1: 52, 2: 60, 3: 47 }; // range 47..72
  const mel = [[[48], 1, null, false], [[55], 1, null, false], [[60], 1, null, false]];
  assert.equal(H.chooseOctave(mel, tun), 0);
  const up = (d) => mel.map(e => [[e[0][0] + d], e[1], null, false]);
  assert.equal(H.chooseOctave(up(-12), tun), 12);
  assert.equal(H.chooseOctave(up(-24), tun), 24);
  assert.equal(H.chooseOctave(up(24), tun), -24);
  assert.equal(H.chooseOctave(up(12), tun), 0); // already fits: the sung octave is kept
  assert.equal(H.chooseOctave([], tun), 0);
  // a high tuning: range 64..81
  assert.equal(H.chooseOctave([[[55], 1, null, false], [[60], 1, null, false], [[62], 1, null, false]], { 1: 64, 2: 69, 3: 64 }), 12);
});

test('analyze applies the octave choice when a tuning is given', () => {
  const pcm = synth(2, [{ t0: 0, t1: 0.95, midi: 40 }, { t0: 1, t1: 1.95, midi: 43 }]);
  const r = H.analyze(pcm, SR, { bpm: 120, startT: 0, tuning: { 1: 52, 2: 60, 3: 47 } });
  assert.deepEqual(simple(r.mel), [[52, 2], [55, 2]]);
  assert.equal(r.octave, 12);
});

// ---- real takes (ground truth unknown; the user says 84-85 bpm) ----
const FX = path.join(__dirname, 'fixtures', 'hum');
const load = f => { const b = fs.readFileSync(path.join(FX, f)); const a = new Float32Array(b.length >> 1); for (let i = 0; i < a.length; i++) a[i] = b.readInt16LE(i * 2) / 32768; return a; };
const BPM = 84.5;

// The plan's first bound (Eb3..Bb3 +-2) came from a crude probe; the take clearly goes down to B2/C3 after 9.4 s
// (YIN aperiodicity ~0.00 there), so the bound is Bb2 (46) .. C4 (60).
test('real take1 (12.9 s): 14-22 notes in Bb2..C4, none shorter than 0.08 s, fast', () => {
  const pcm = load('take1.pcm16');
  const segs = H.segment(H.pitchFrames(pcm, SR));
  // time only the full analysis of the 12.9 s take; 2.5 s leaves room for a busy machine
  const t = Date.now();
  const r = H.analyze(pcm, SR, { bpm: BPM, ts: [4, 4], startT: 0 });
  assert.ok(Date.now() - t < 2500, 'took ' + (Date.now() - t) + ' ms');
  assert.ok(segs.length >= 14 && segs.length <= 22, 'segments ' + segs.length);
  for (const s of segs) {
    assert.ok(s.t1 - s.t0 >= 0.08, 'short ' + JSON.stringify(s));
    assert.ok(s.midi >= 46 && s.midi <= 60, 'out of range ' + s.midi);
  }
  assert.ok(r.mel.length >= 14 && r.mel.length <= 22, 'mel ' + r.mel.length);
  for (const e of r.mel) { assert.ok(e[1] > 0 && e[1] * 4 % 1 === 0, 'beats ' + e[1]); assert.ok(e[0][0] >= 46 && e[0][0] <= 60); }
});

// take 2 moves between D3 and B3, so the bound is Bb2 (46) .. D4 (62)
for (const f of ['take2.pcm16']) {
  test('real ' + f + ': 10-40 notes in Bb2..D4, none shorter than 0.08 s, mel on the sixteenth grid at 84.5 bpm', () => {
    const pcm = load(f);
    const segs = H.segment(H.pitchFrames(pcm, SR));
    assert.ok(segs.length >= 10 && segs.length <= 40, 'segments ' + segs.length);
    for (const s of segs) {
      assert.ok(s.t1 - s.t0 >= 0.08, 'short ' + JSON.stringify(s));
      assert.ok(s.midi >= 46 && s.midi <= 62, 'out of range ' + s.midi);
    }
    const r = H.analyze(pcm, SR, { bpm: BPM, ts: [4, 4], startT: 0 });
    assert.ok(r.mel.length >= 10 && r.mel.length <= 40, 'mel ' + r.mel.length);
    for (const e of r.mel) { assert.ok(e[1] > 0 && e[1] * 4 % 1 === 0); assert.ok(e[0][0] >= 46 && e[0][0] <= 62); }
  });
}

/* ---- helpers for the preview: downsampling, analysing in pieces, re-quantising cached segments ---- */
test('downsample: 48 kHz and 44.1 kHz takes come out at 16 kHz with the same notes at the same times', () => {
  for (const sr of [48000, 44100]) {
    const n = Math.round(2 * sr), pcm = new Float32Array(n);
    // La3 for 0.2..0.9 s, Do4 for 1.1..1.8 s, plus a 9 kHz tone that must not alias into the voice band
    for (let i = 0; i < n; i++) {
      const t = i / sr, f = t >= 0.2 && t < 0.9 ? hz(57) : t >= 1.1 && t < 1.8 ? hz(60) : 0;
      pcm[i] = (f ? 0.3 * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(4 * Math.PI * f * t)) : 0) + 0.2 * Math.sin(2 * Math.PI * 9000 * t);
    }
    const d = H.downsample(pcm, sr, 16000);
    assert.equal(d.sr, 16000);
    assert.equal(d.pcm.length, Math.floor(n / (sr / 16000)));
    const segs = H.segment(H.pitchFrames(d.pcm, d.sr));
    assert.equal(segs.length, 2, sr + ': two notes');
    assert.deepStrictEqual(segs.map(s => Math.round(s.midi)), [57, 60]);
    assert.ok(Math.abs(segs[0].t0 - 0.2) < 0.03 && Math.abs(segs[1].t0 - 1.1) < 0.03, 'onsets kept');
    // the 9 kHz tone is gone: silence between the notes stays quiet
    let e = 0; for (let i = Math.round(0.95 * 16000); i < Math.round(1.05 * 16000); i++) e += d.pcm[i] * d.pcm[i];
    assert.ok(Math.sqrt(e / 1600) < 0.01, 'no aliasing');
  }
  const same = new Float32Array(100);
  assert.strictEqual(H.downsample(same, 16000, 16000).pcm, same);
  assert.strictEqual(H.downsample(same, 12000, 16000).sr, 12000);
});

test('downsampleRange: a take resampled in slices gives exactly the samples of one pass', () => {
  for (const sr of [48000, 44100]) {
    const n = Math.round(0.7 * sr), pcm = new Float32Array(n);
    for (let i = 0; i < n; i++) pcm[i] = 0.3 * Math.sin(2 * Math.PI * hz(57) * i / sr) + 0.1 * Math.sin(2 * Math.PI * 9000 * i / sr);
    const whole = H.downsample(pcm, sr, 16000).pcm, len = H.downsampleLen(n, sr, 16000);
    assert.equal(len, whole.length);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i += 777) H.downsampleRange(pcm, sr, 16000, out, i, i + 777);
    assert.deepStrictEqual(Array.from(out), Array.from(whole), sr + ': same samples');
  }
  assert.equal(H.downsampleLen(1000, 16000, 16000), 1000);
});

test('framesRange: a take analysed in pieces gives exactly the frames of one pass', () => {
  const pcm = synth(1.3, [{ t0: 0.1, t1: 0.6, midi: 55 }, { t0: 0.7, t1: 1.2, midi: 59 }]);
  const whole = H.pitchFrames(pcm, SR), total = H.frameCount(pcm.length, SR);
  assert.equal(total, whole.length);
  const parts = [];
  for (let k = 0; k < total; k += 37) parts.push(...H.framesRange(pcm, SR, k, k + 37));
  assert.deepStrictEqual(parts, whole);
  assert.deepStrictEqual(H.framesRange(pcm, SR, total, total + 5), []);
  assert.equal(H.frameCount(100, SR), 0);
});

test('grid: cached segments re-quantise without new pitch detection (sixteenths, eighths, snap to key)', () => {
  // 120 bpm; beat 0 at 1.0 s. Onsets at beats 0, 0.75, 1.25, 2 (sixteenth grid)
  const segs = [{ t0: 1.0, t1: 1.36, midi: 60.1 }, { t0: 1.375, t1: 1.6, midi: 62 }, { t0: 1.625, t1: 1.98, midi: 64.05 }, { t0: 2.0, t1: 2.9, midi: 65.6 }];
  const o = { bpm: 120, ts: [4, 4], startT: 1.0, latencyMs: 0 };
  const a = H.grid(segs, { ...o, unit: 0.25 });
  assert.deepStrictEqual(a.mel.map(e => [e[0][0], e[1]]), [[60, 0.75], [62, 0.5], [64, 0.75], [66, 1.75]]);
  assert.equal(a.startBeat, 0);
  assert.deepStrictEqual(H.quantize(segs, { ...o, unit: 0.25 }), a.mel);
  const b = H.grid(segs, { ...o, unit: 0.5 });
  assert.ok(b.mel.every(e => Math.abs(e[1] * 2 - Math.round(e[1] * 2)) < 1e-9), 'eighths only');
  assert.deepStrictEqual(b.mel.map(e => e[0][0]), [60, 62, 64, 66]);
  // Do Re Mi Fa Sol Fa + a note sung between Fa and Fa#: with snapKey it goes to Fa; without, it rounds to Fa#
  const more = segs.slice(0, 3).concat([65, 67, 65, 65.6].map((m, i) => ({ t0: 2 + i * 0.5, t1: 2.45 + i * 0.5, midi: m })));
  assert.deepStrictEqual(H.grid(more, { ...o, unit: 0.25 }).mel.map(e => e[0][0]), [60, 62, 64, 65, 67, 65, 66]);
  assert.deepStrictEqual(H.grid(more, { ...o, unit: 0.25, snapKey: true }).mel.map(e => e[0][0]), [60, 62, 64, 65, 67, 65, 65]);
  // a pickup: the same notes with beat 0 half a second later start at beat -1
  assert.equal(H.grid(segs, { ...o, unit: 0.25, startT: 1.5 }).startBeat, -1);
  // the latency shifts the grid like startT does
  assert.deepStrictEqual(H.grid(segs, { ...o, unit: 0.25, startT: 0.9, latencyMs: 100 }), a);
  assert.deepStrictEqual(segs[0], { t0: 1.0, t1: 1.36, midi: 60.1 }, 'segments untouched');
});
