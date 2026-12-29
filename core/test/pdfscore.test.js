const test = require('node:test'), assert = require('node:assert');
const P = require('../pdfscore');

// Helper: build a SMuFL text item at (x, y) with font size fs (1em = 4 staff spaces, sp = fs/4)
const item = (str, x, y, fs = 20) => ({ str, x, y, fs });
// Treble staff helper: yG = G4 line, sp = fs/4, half-space = sp/2
const yOf = (yG, step, fs = 20) => yG + step * (fs / 8);

test('hasMusicGlyphs: detects SMuFL digital sheets and rejects scanned/plain PDFs', () => {
  assert.equal(P.hasMusicGlyphs([{ items: [] }]), false);
  assert.equal(P.hasMusicGlyphs([{ items: [item('Harry Potter Theme', 100, 700, 18)] }]), false);
  assert.equal(P.hasMusicGlyphs([{
    items: [item('\uE050', 50, 600), item('\uE0A4', 90, 600), item('\uE0A3', 120, 605)],
  }]), true);
});

test('readVectorPages: Harry Potter Theme opening (3/4, 1 sharp, tempo 150, dotted + flagged 8th)', () => {
  const fs = 20, yG = 600; // sp = 5, step = 2.5
  const items = [
    item('Harry Potter Theme', 200, 740, 22),
    item('\uECA5', 80, 640, 14),
    item('= 150', 90, 640, 11),
    // Clef G4, Key sig F#5 (step +6), Time sig 3/4
    item('\uE050', 50, yG, fs),
    item('\uE262', 66, yOf(yG, 6, fs), fs),
    item('\uE083', 78, yOf(yG, 4, fs), fs),
    item('\uE084', 78, yOf(yG, 0, fs), fs),
    // Bar 1: half rest + B4 quarter (step +2 -> MIDI 71)
    item('\uE4E4', 96, yOf(yG, 2, fs), fs),
    item('\uE0A4', 125, yOf(yG, 2, fs), fs),
    // Bar 2: E5 dotted quarter (step +5 -> 76), G5 eighth (step +7 -> 79), F#5 quarter (step +6 -> 78)
    item('\uE0A4', 155, yOf(yG, 5, fs), fs),
    item('\uE1E7', 164, yOf(yG, 5, fs), fs),
    item('\uE0A4', 185, yOf(yG, 7, fs), fs),
    item('\uE241', 185, yOf(yG, 0, fs), fs),
    item('\uE0A4', 210, yOf(yG, 6, fs), fs),
    // Bar 3: E5 half (76) + B5 quarter (step +9 -> 83)
    item('\uE0A3', 245, yOf(yG, 5, fs), fs),
    item('\uE0A4', 280, yOf(yG, 9, fs), fs),
    // Bar 4: A5 dotted half (step +8 -> 81)
    item('\uE0A3', 315, yOf(yG, 8, fs), fs),
    item('\uE1E7', 324, yOf(yG, 8, fs), fs),
  ];
  const barlines = [
    { x: 142, y0: yG - 6, y1: yG + 16 },
    { x: 230, y0: yG - 6, y1: yG + 16 },
    { x: 300, y0: yG - 6, y1: yG + 16 },
  ];
  const r = P.readVectorPages([{ items, barlines, beams: [] }], { part: 'upper' });
  assert.equal(r.pagesWithMusic, 1);
  assert.deepEqual(r.ts, [3, 4]);
  assert.equal(r.tempo, 150);
  assert.deepEqual(r.notes.map(n => n.m), [71, 76, 79, 78, 76, 83, 81]);
  assert.deepEqual(r.notes.map(n => n.b), [1, 1.5, 0.5, 1, 2, 1, 3]);
});

test('readVectorPages: accidentals apply within a bar and reset across barlines', () => {
  const fs = 20, yG = 600;
  const items = [
    item('\uE050', 50, yG, fs),
    // Bar 1: D#5 (step +4, sharp -> 75), D5 again in same bar (still 75), D natural (74)
    item('\uE262', 92, yOf(yG, 4, fs), fs),
    item('\uE0A4', 100, yOf(yG, 4, fs), fs),
    item('\uE0A4', 125, yOf(yG, 4, fs), fs),
    item('\uE261', 142, yOf(yG, 4, fs), fs),
    item('\uE0A4', 150, yOf(yG, 4, fs), fs),
    // Bar 2: D5 (74, reset) + Bb4 (step +2, flat -> 70)
    item('\uE0A4', 190, yOf(yG, 4, fs), fs),
    item('\uE260', 212, yOf(yG, 2, fs), fs),
    item('\uE0A4', 220, yOf(yG, 2, fs), fs),
  ];
  const barlines = [{ x: 170, y0: yG - 6, y1: yG + 16 }];
  const r = P.readVectorPages([{ items, barlines, beams: [] }], { part: 'upper' });
  assert.deepEqual(r.notes.map(n => n.m), [75, 75, 74, 74, 70]);
});

test('readVectorPages: grand staff selects upper or lower staff according to opts.part', () => {
  const fs = 20, yUp = 600, yLo = 540;
  const items = [
    item('\uE000', 42, 570, fs), // grand staff brace
    item('\uE050', 50, yUp, fs),
    item('\uE0A4', 100, yOf(yUp, 5, fs), fs), // E5 = 76
    item('\uE062', 50, yLo, fs), // bass clef (F3 = 53 at yLo)
    item('\uE0A4', 100, yOf(yLo, 0, fs), fs), // F3 = 53
  ];
  const up = P.readVectorPages([{ items, barlines: [], beams: [] }], { part: 'upper' });
  const lo = P.readVectorPages([{ items, barlines: [], beams: [] }], { part: 'lower' });
  assert.deepEqual(up.notes.map(n => n.m), [76]);
  assert.deepEqual(lo.notes.map(n => n.m), [53]);
});

test('readVectorPages: beams turn black noteheads into 8th (1 beam) and 16th (2 beams) notes', () => {
  const fs = 20, yG = 600;
  const items = [
    item('\uE050', 50, yG, fs),
    item('\uE0A4', 100, yOf(yG, 0, fs), fs), // G4 under 1 beam -> 0.5
    item('\uE0A4', 120, yOf(yG, 1, fs), fs), // A4 under 1 beam -> 0.5
    item('\uE0A4', 150, yOf(yG, 2, fs), fs), // B4 under 2 beams -> 0.25
    item('\uE0A4', 165, yOf(yG, 3, fs), fs), // C5 under 2 beams -> 0.25
    item('\uE0A4', 200, yOf(yG, 4, fs), fs), // D5 un-beamed -> 1
  ];
  const beams = [
    { x0: 99, x1: 122, y: yG + 18 },
    { x0: 149, x1: 167, y: yG + 20 },
    { x0: 149, x1: 167, y: yG + 16 },
  ];
  const r = P.readVectorPages([{ items, barlines: [], beams }], { part: 'upper' });
  assert.deepEqual(r.notes.map(n => n.b), [0.5, 0.5, 0.25, 0.25, 1]);
});

test('readVectorPages: wide-spaced grand staff without font brace and odd staff count still separates upper & lower', () => {
  const fs = 20; // sp = 5; gap = 95 = 19*sp (> 16*sp) and NO \uE000 brace, 5 staves (odd)
  const items = [
    // System 1: solo treble (y=750)
    item('\uE050', 50, 750, fs),
    item('\uE0A4', 100, yOf(750, 5, fs), fs), // E5 = 76
    // System 2: wide treble (y=600) + bass (y=505)
    item('\uE050', 50, 600, fs),
    item('\uE0A4', 100, yOf(600, 4, fs), fs), // D5 = 74
    item('\uE062', 50, 505, fs),
    item('\uE0A4', 100, yOf(505, 0, fs), fs), // F3 = 53
    // System 3: wide treble (y=360) + bass (y=265)
    item('\uE050', 50, 360, fs),
    item('\uE0A4', 100, yOf(360, 3, fs), fs), // C5 = 72
    item('\uE062', 50, 265, fs),
    item('\uE0A4', 100, yOf(265, -2, fs), fs), // D3 = 50
  ];
  const up = P.readVectorPages([{ items, barlines: [], beams: [] }], { part: 'upper' });
  const lo = P.readVectorPages([{ items, barlines: [], beams: [] }], { part: 'lower' });
  assert.deepEqual(up.notes.map(n => n.m), [76, 74, 72], 'upper must not mix in bass notes');
  assert.deepEqual(lo.notes.map(n => n.m), [53, 50], 'lower must only read bass staves');
});

test('readVectorPages: explicit staffPick selects exact staff indices and returns layout', () => {
  const fs = 20;
  const items = [
    item('\uE050', 50, 600, fs),
    item('\uE0A4', 100, yOf(600, 5, fs), fs), // E5 = 76 (staff 0)
    item('\uE062', 50, 510, fs),
    item('\uE0A4', 100, yOf(510, 0, fs), fs), // F3 = 53 (staff 1)
    item('\uE050', 50, 360, fs),
    item('\uE0A4', 100, yOf(360, 3, fs), fs), // C5 = 72 (staff 2)
  ];
  const r = P.readVectorPages([{ items, barlines: [], beams: [] }], { staffPick: [[1]] });
  assert.deepEqual(r.notes.map(n => n.m), [53]);
  assert.ok(Array.isArray(r.layout) && r.layout[0].length === 3);
  assert.equal(r.layout[0][1].selected, true);
  assert.equal(r.layout[0][0].selected, false);
});
