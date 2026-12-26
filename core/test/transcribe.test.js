const test = require('node:test');
const assert = require('node:assert/strict');
const KScore = require('../score.js');
const KCore = require('../melody.js');
const KTranscribe = require('../transcribe.js');

const SAMPLE_BUNDLE = {
  title: 'Kyrgyz Melody',
  bpm: 120,
  ts: [4, 4],
  tracks: {
    vocal: [
      { midi: 64, t0: 0.0, t1: 0.5, vel: 0.9 },
      { midi: 67, t0: 0.5, t1: 1.0, vel: 0.85 },
    ],
    lead: [
      { midi: 69, t0: 1.0, t1: 1.5, vel: 0.8 },
    ],
    chords: [
      { name: 'Am', t0: 0.0, t1: 1.0, notes: [57, 60, 64] },
      { name: 'F', t0: 1.0, t1: 2.0, notes: [53, 57, 60] },
    ],
  },
  lyrics: [
    { text: 'Ala', t0: 0.02, t1: 0.45 },
    { text: 'Too', t0: 0.52, t1: 0.95 },
  ],
};

test('mixTracks combines vocal + lead + chords + lyrics into mel and KScore', () => {
  const out = KTranscribe.mixTracks(SAMPLE_BUNDLE, { vocal: true, lead: true, chords: true, lyrics: true }, KScore);
  assert.equal(out.title, 'Kyrgyz Melody');
  assert.equal(out.bpm, 120);
  assert.equal(out.mel.length, 3);
  assert.deepEqual(out.mel[0][0], [64]);
  assert.deepEqual(out.mel[2][0], [69]);

  assert.ok(out.score);
  const evs = out.score.bars[0].ev;
  assert.equal(evs[0].lyric, 'Ala');
  assert.equal(evs[0].chord, 'Am');
  assert.equal(evs[1].lyric, 'Too');
  assert.equal(evs[2].chord, 'F');
});

test('mixTracks respects track toggles (lead only, no lyrics)', () => {
  const out = KTranscribe.mixTracks(SAMPLE_BUNDLE, { vocal: false, lead: true, chords: false, lyrics: false }, KScore);
  assert.equal(out.mel.length, 2); // leading rest + lead note at beat 2
  assert.deepEqual(out.mel[0][0], []);
  assert.deepEqual(out.mel[1][0], [69]);
  assert.equal(out.events[1].lyric, null);
  assert.equal(out.events[1].chord, null);
});

test('mixTracks chords-only mode emits chord voicings as playable notes', () => {
  const out = KTranscribe.mixTracks(SAMPLE_BUNDLE, { vocal: false, lead: false, chords: true, lyrics: false }, KScore);
  assert.equal(out.mel.length, 2);
  assert.deepEqual(out.mel[0][0], [64, 60, 57]);
  assert.equal(out.events[0].chord, 'Am');
});

test('mixTracks inserts rests for gaps so notes keep their real beat timing', () => {
  const gapped = {
    title: 'Gapped',
    bpm: 120,
    ts: [4, 4],
    tracks: {
      vocal: [
        { midi: 64, t0: 0.0, t1: 0.25, vel: 0.9 },
        { midi: 67, t0: 1.5, t1: 2.0, vel: 0.9 },
      ],
      lead: [],
      chords: [],
    },
    lyrics: [],
  };
  const out = KTranscribe.mixTracks(gapped, { vocal: true, lead: false, chords: false, lyrics: false }, KScore);
  assert.equal(out.mel[0][1], 0.5);
  assert.deepEqual(out.mel[1][0], []); // rest filling the gap
  assert.equal(out.mel[1][1], 2.5);
  assert.deepEqual(out.mel[2][0], [67]);
});

test('mixTracks uses whole-track octave centering instead of folding single notes', () => {
  const highBundle = {
    title: 'High Piano Melody',
    bpm: 120,
    ts: [4, 4],
    tracks: {
      vocal: [
        { midi: 71, t0: 0.0, t1: 0.5 },
        { midi: 72, t0: 0.5, t1: 1.0 },
        { midi: 74, t0: 1.0, t1: 1.5 },
        { midi: 76, t0: 1.5, t1: 2.0 },
        { midi: 77, t0: 2.0, t1: 2.5 },
      ],
      lead: [],
      chords: [],
    },
    lyrics: [],
  };
  const out = KTranscribe.mixTracks(highBundle, { vocal: true, lead: false, chords: false, lyrics: false }, KScore);
  const pitches = out.mel.map((x) => x[0][0]);
  const diffs = pitches.slice(1).map((p, i) => p - pitches[i]);
  assert.deepEqual(diffs, [1, 2, 2, 1]);
  assert.ok(Math.max(...pitches) <= 73, `Expected shifted melody <= 73, got ${Math.max(...pitches)}`);

  // Melody crossing the old 48 floor must stay strictly stepwise (no +11 tear!)
  const crossBundle = {
    title: 'Low Cross',
    bpm: 120,
    ts: [4, 4],
    tracks: {
      vocal: [
        { midi: 47, t0: 0.0, t1: 0.5 },
        { midi: 48, t0: 0.5, t1: 1.0 },
        { midi: 50, t0: 1.0, t1: 1.5 },
      ],
      lead: [],
      chords: [],
    },
    lyrics: [],
  };
  const out2 = KTranscribe.mixTracks(crossBundle, { vocal: true, lead: false, chords: false, lyrics: false }, KScore);
  const p2 = out2.mel.map((x) => x[0][0]);
  assert.deepEqual(p2.slice(1).map((p, i) => p - p2[i]), [1, 2]);
});

test('mixTracks gives vocal priority over lead and keeps bass strictly below melody', () => {
  const bundle = {
    title: 'Voice Priority',
    bpm: 120,
    ts: [4, 4],
    tracks: {
      vocal: [{ midi: 64, t0: 0.0, t1: 0.5, beat: 0, dur: 1 }],
      lead: [
        { midi: 75, t0: 0.0, t1: 0.5, beat: 0, dur: 1 }, // stray high synth blip must NOT hijack vocal!
        { midi: 67, t0: 1.0, t1: 1.5, beat: 2, dur: 1 }, // break lead note plays cleanly
      ],
      bass: [{ midi: 52, t0: 0.0, t1: 0.5, beat: 0, dur: 1 }],
      chords: [],
    },
    lyrics: [],
  };
  const out = KTranscribe.mixTracks(bundle, { vocal: true, lead: true, bass: true, chords: false, lyrics: false }, KScore);
  assert.equal(out.mel[0][0][0], 64); // vocal stays top melody note
  assert.ok(out.mel[0][0].length <= 3); // playable on 3 komuz strings
  assert.ok(out.mel[0][0].every((p, idx) => idx === 0 || p < out.mel[0][0][0]));
  assert.deepEqual(out.mel[2][0], [67]); // break lead preserved on beat 2
});

test('mixTracks honors grid beat/dur fields and finds zero-miss Komuz tuning via KCore', () => {
  const arenaBundle = {
    title: 'Arena Mirage',
    bpm: 118,
    key: 'G# minor',
    ts: [4, 4],
    tracks: {
      vocal: [
        { midi: 68, beat: 0.0, dur: 0.5, t0: 0.0, t1: 0.25 },
        { midi: 73, beat: 0.5, dur: 0.5, t0: 0.25, t1: 0.5 },
        { midi: 75, beat: 1.0, dur: 0.5, t0: 0.5, t1: 0.75 },
        { midi: 76, beat: 1.5, dur: 0.5, t0: 0.75, t1: 1.0 },
        { midi: 75, beat: 2.0, dur: 1.0, t0: 1.0, t1: 1.5 },
      ],
      lead: [],
      chords: [{ name: 'G#m', beat: 0.0, dur: 2.0, t0: 0.0, t1: 1.0, notes: [56, 59, 63] }],
    },
    lyrics: [{ text: 'mi', beat: 0.0, t0: 0.0, t1: 0.25 }],
  };
  const out = KTranscribe.mixTracks(arenaBundle, { vocal: true, lead: true, chords: true, lyrics: true }, KScore);
  const playable = out.mel.filter((x) => x[0] && x[0].length > 0);
  const recs = KCore.recommendTunings(playable, { limit: 3, closest: true });
  assert.ok(recs.length >= 1);
  assert.ok(!recs[0].misses);
  const fitted = KCore.fitMelody(playable, recs[0].t, { chordMode: 'melody', fast: true });
  assert.ok(fitted.toks && fitted.toks.length >= 5);
});
