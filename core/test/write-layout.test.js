/* The Write view's DOM-free layout helpers, taken from komuzlab.html between the wr-pure markers. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const K = require('../score');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* wr-pure:start'), b = html.indexOf('/* wr-pure:end */');
assert.ok(a > 0 && b > a, 'wr-pure block found');
const W = new Function(html.slice(a, b) +
  '\nreturn {wrKeySpec, wrVfKey, WR_ACC, wrPackLines, wrStretch, wrTupGroups, wrFallbackX, wrBarNoteWidth,' +
  ' wrTopDia, wrYToDia, wrDiaToY, wrDragDia, wrNearDia, wrNoteName, wrSemitone, wrPrevAt, wrEditTarget, wrRefDia, wrHit,' +
  ' wrClampZoom, wrZoomStep, wrKeyName, wrParseTs, wrPickupBeats, wrPerLine, WR_PAGE};')();

test('key specs and staff keys', () => {
  assert.equal(W.wrKeySpec(0), 'C');
  assert.equal(W.wrKeySpec(-1), 'F');
  assert.equal(W.wrKeySpec(2), 'D');
  assert.equal(W.wrKeySpec(-7), 'Cb');
  assert.equal(W.wrKeySpec(9), 'C#');
  assert.equal(W.wrVfKey(28), 'c/4');
  assert.equal(W.wrVfKey(38), 'f/5');
  assert.equal(W.wrVfKey(27), 'b/3');
  assert.equal(W.WR_ACC[-1], 'b');
  assert.equal(W.WR_ACC[0], 'n');
});

test('bars pack greedily into lines, a line start pays for clef and key', () => {
  const bars = [{ start: 150, mid: 100 }, { start: 150, mid: 100 }, { start: 150, mid: 100 }, { start: 150, mid: 100 }];
  assert.deepEqual(W.wrPackLines(bars, 300).map(l => [l.from, l.to]), [[0, 2], [2, 4]]);
  assert.deepEqual(W.wrPackLines(bars, 349).map(l => [l.from, l.to]), [[0, 2], [2, 4]]);
  assert.deepEqual(W.wrPackLines(bars, 350).map(l => [l.from, l.to]), [[0, 3], [3, 4]]);
  // a bar wider than the line still gets a line of its own
  assert.deepEqual(W.wrPackLines([{ start: 500, mid: 400 }, { start: 90, mid: 50 }], 300).map(l => [l.from, l.to]), [[0, 1], [1, 2]]);
  assert.deepEqual(W.wrPackLines([], 300), []);
});

test('lines stretch to the width through the notes part only', () => {
  const w = W.wrStretch([150, 100], [80, 30], 300, false);
  assert.ok(Math.abs(w[0] + w[1] - 300) < 1e-9);
  assert.ok(Math.abs((w[0] - 150) - (w[1] - 100)) < 1e-9); // both note parts are 70 wide, so equal shares
  assert.deepEqual(W.wrStretch([100], [40], 300, true), [100]); // short last line stays short
  assert.ok(Math.abs(W.wrStretch([250], [40], 300, true)[0] - 300) < 1e-9);
  // too wide: the minimums are real, so it is never squeezed (the single bar scrolls in its box)
  assert.deepEqual(W.wrStretch([330], [80], 300, false), [330]);
  assert.deepEqual(W.wrStretch([400], [80], 300, false), [400]);
});

test('triplet groups', () => {
  const t = (base, o) => Object.assign({ base, dots: 0, tup: 3, ps: [] }, o);
  const p = base => ({ base, dots: 0, ps: [] });
  assert.deepEqual(W.wrTupGroups([t('8'), t('8'), t('8'), t('8'), t('8'), t('8')], K.evBeats), [[0, 1, 2], [3, 4, 5]]);
  assert.deepEqual(W.wrTupGroups([t('q'), t('8'), p('q'), t('q'), t('q'), t('q')], K.evBeats), [[0, 1], [3, 4, 5]]);
  assert.deepEqual(W.wrTupGroups([t('16'), t('16'), t('16'), p('8')], K.evBeats), [[0, 1, 2]]);
  assert.deepEqual(W.wrTupGroups([t('8'), p('8')], K.evBeats), [[0]]); // an unfinished run is still bracketed
  assert.deepEqual(W.wrTupGroups([p('q')], K.evBeats), []);
});

test('a bar that cannot be drawn still gets one x per event, spread over its note area', () => {
  assert.deepEqual(W.wrFallbackX(4, 100, 180), [110, 130, 150, 170]);
  assert.deepEqual(W.wrFallbackX(1, 0, 50), [25]);
  assert.deepEqual(W.wrFallbackX(0, 0, 50), []);
});

test('bar note width: tight span plus stave padding, air, flags and ledger lines', () => {
  assert.equal(W.wrBarNoteWidth(0, 0), 36);
  assert.equal(W.wrBarNoteWidth(100, 8), 100 + 22 + 12);
  assert.equal(W.wrBarNoteWidth(100, 8, 2, 1), 100 + 22 + 12 + 12 + 4);
  // an Attack-like bar of 7 events (span ~97, one flag) and one of 5 (~60) share a 296-unit phone line after clef + key (52)
  // and a mid-line barline (5)
  assert.ok(52 + W.wrBarNoteWidth(97.5, 7, 1, 0) + 5 + W.wrBarNoteWidth(60, 5, 0, 0) <= 296);
});

test('pointer y -> staff step, by clef', () => {
  // treble: top line F5 = 38, bottom line E4 = 30, the space below it D4 = 29
  assert.equal(W.wrYToDia(54, 54, 10, 'treble'), 38);
  assert.equal(W.wrYToDia(94, 54, 10, 'treble'), 30);
  assert.equal(W.wrYToDia(99, 54, 10, 'treble'), 29);
  assert.equal(W.wrYToDia(97.6, 54, 10, 'treble'), 29); // snaps to the nearest line/space
  assert.equal(W.wrYToDia(96.4, 54, 10, 'treble'), 30);
  // zoom 2: everything doubles
  assert.equal(W.wrYToDia(108 + 80, 108, 20, 'treble'), 30);
  // bass: top line A3 = 26, bottom line G2 = 18
  assert.equal(W.wrYToDia(54, 54, 10, 'bass'), 26);
  assert.equal(W.wrYToDia(94, 54, 10, 'bass'), 18);
  // kept within 4 ledger lines
  assert.equal(W.wrYToDia(-500, 54, 10, 'treble'), 46);
  assert.equal(W.wrYToDia(900, 54, 10, 'treble'), 22);
  for (const clef of ['treble', 'bass']) for (let d = W.wrTopDia(clef) - 12; d <= W.wrTopDia(clef) + 4; d++)
    assert.equal(W.wrYToDia(W.wrDiaToY(d, 30, 12, clef), 30, 12, clef), d);
});

test('touch drag moves one step per `step` px', () => {
  assert.equal(W.wrDragDia(30, 0, 8, 'treble'), 30);
  assert.equal(W.wrDragDia(30, -8, 8, 'treble'), 31);
  assert.equal(W.wrDragDia(30, -24, 8, 'treble'), 33);
  assert.equal(W.wrDragDia(30, 13, 8, 'treble'), 28);
  assert.equal(W.wrDragDia(30, -1000, 8, 'treble'), 46);
});

test('Do-Re-Mi: nearest octave to the reference', () => {
  assert.equal(W.wrNearDia(1, 34), 36); // Re near Si4 -> Re5
  assert.equal(W.wrNearDia(3, 36), 38); // Fa near Re5 -> Fa5
  assert.equal(W.wrNearDia(2, 38), 37); // Mi near Fa5 -> Mi5
  assert.equal(W.wrNearDia(0, 37), 35); // Do near Mi5 -> Do5 (2 down, not 5 up)
  assert.equal(W.wrNearDia(4, 35), 32); // Sol near Do5 -> Sol4 (3 down)
  assert.equal(W.wrNearDia(3, 35), 38); // Fa near Do5 -> Fa5 (3 up)
  for (let r = 20; r < 50; r++) for (let st = 0; st < 7; st++) {
    const d = W.wrNearDia(st, r);
    assert.equal(((d % 7) + 7) % 7, st);
    assert.ok(Math.abs(d - r) <= 3);
  }
});

test('note names', () => {
  assert.equal(W.wrNoteName(37, 0), 'Mi5');
  assert.equal(W.wrNoteName(30, 0), 'Mi4');
  assert.equal(W.wrNoteName(34, -1), 'Si♭4');
  assert.equal(W.wrNoteName(31, 1), 'Fa♯4');
  assert.equal(W.wrNoteName(32, 0), 'Sol4');
  assert.equal(W.wrNoteName(28, 0), 'Do4');
  assert.equal(W.wrNoteName(26, 0), 'La3');
});

test('semitone steps respell', () => {
  assert.deepEqual(W.wrSemitone(30, 0, 1), { dia: 31, alter: 0 });   // Mi -> Fa
  assert.deepEqual(W.wrSemitone(31, 0, 1), { dia: 31, alter: 1 });   // Fa -> Fa#
  assert.deepEqual(W.wrSemitone(31, 1, 1), { dia: 32, alter: 0 });   // Fa# -> Sol
  assert.deepEqual(W.wrSemitone(34, -1, -1), { dia: 33, alter: 0 }); // Sib -> La
  assert.deepEqual(W.wrSemitone(33, 0, -1), { dia: 33, alter: -1 }); // La -> Lab
  assert.deepEqual(W.wrSemitone(28, 0, -1), { dia: 27, alter: 0 });  // Do4 -> Si3
  for (let d = 20; d < 45; d++) for (const a of [-1, 0, 1]) for (const dir of [1, -1]) {
    const r = W.wrSemitone(d, a, dir);
    assert.equal(K.diaToMidi(r.dia, r.alter), K.diaToMidi(d, a) + dir);
  }
});

test('previous event and the Do-Re-Mi reference pitch', () => {
  const n = dia => ({ base: '8', dots: 0, ps: [{ m: K.diaToMidi(dia, 0), dia }] });
  const r = { base: '8', dots: 0, rest: true, ps: [] };
  const bars = [{ ev: [n(36), n(38)] }, { ev: [r] }, { ev: [] }];
  assert.deepEqual(W.wrPrevAt(bars, { bar: 0, ev: 2 }), { bar: 0, ev: 1 });
  assert.deepEqual(W.wrPrevAt(bars, { bar: 2, ev: 0 }), { bar: 1, ev: 0 });
  assert.deepEqual(W.wrPrevAt(bars, { bar: 1, ev: 0 }), { bar: 0, ev: 1 });
  assert.equal(W.wrPrevAt(bars, { bar: 0, ev: 0 }), null);
  assert.equal(W.wrRefDia(bars, { bar: 2, ev: 0 }, 'treble'), 38); // skips the rest
  assert.equal(W.wrRefDia(bars, { bar: 0, ev: 1 }, 'treble'), 36);
  assert.equal(W.wrRefDia(bars, { bar: 0, ev: 0 }, 'treble'), 34); // nothing before: middle line
  assert.equal(W.wrRefDia([{ ev: [] }], { bar: 0, ev: 0 }, 'bass'), 22);
});

test('hit-testing against the layout map', () => {
  const lay = { lines: [
    { y0: 4, y1: 120, staveTopY: 54, lineGap: 10, bars: [
      { i: 0, x0: 1, x1: 150, nx0: 60, nx1: 150, evX: [70, 100, 130] },
      { i: 1, x0: 150, x1: 297, nx0: 155, nx1: 297, evX: [] }] },
    { y0: 120, y1: 230, staveTopY: 170, lineGap: 10, bars: [
      { i: 2, x0: 1, x1: 297, nx0: 60, nx1: 297, evX: [80] }] }] };
  const p = dia => ({ base: 'q', dots: 0, ps: [{ m: K.diaToMidi(dia, 0), dia }] });
  const evs = { 0: [p(36), p(38), { base: 'q', dots: 0, rest: true, ps: [] }], 1: [], 2: [p(20)] };
  const info = i => ({ clef: i === 2 ? 'bass' : 'treble', evs: evs[i] });
  // lines and spaces of bar 1 (index 0)
  assert.equal(W.wrHit(lay, 145, 54, info).dia, 38);
  assert.equal(W.wrHit(lay, 145, 94, info).dia, 30);
  assert.equal(W.wrHit(lay, 145, 99, info).dia, 29);
  // insert index from head centres (heads 12 wide: centres 76, 106, 136)
  assert.equal(W.wrHit(lay, 65, 80, info).ev, 0);
  assert.equal(W.wrHit(lay, 90, 80, info).ev, 1);
  assert.equal(W.wrHit(lay, 145, 80, info).ev, 3);
  // on a head: x within the head and the same staff step (±1)
  let h = W.wrHit(lay, 76, W.wrDiaToY(36, 54, 10, 'treble'), info);
  assert.equal(h.onEv, 0); assert.equal(h.near, 0);
  h = W.wrHit(lay, 76, W.wrDiaToY(32, 54, 10, 'treble'), info);
  assert.equal(h.onEv, undefined); assert.equal(h.near, 0); assert.equal(h.ev, 0);
  assert.equal(W.wrHit(lay, 136, 74, info).onEv, 2); // the rest, near the middle line
  // empty bar; next line in bass clef
  h = W.wrHit(lay, 200, 74, info);
  assert.deepEqual([h.bar, h.ev, h.dia, h.line], [1, 0, 34, 0]);
  h = W.wrHit(lay, 86, 170 + 40, info);
  assert.deepEqual([h.bar, h.dia, h.onEv, h.line], [2, 18, undefined, 1]);
  assert.equal(W.wrHit(lay, 86, W.wrDiaToY(20, 170, 10, 'bass'), info).onEv, 0);
  // outside: nearest line / bar
  assert.equal(W.wrHit(lay, 400, 500, info).bar, 2);
  assert.equal(W.wrHit(lay, -5, 0, info).bar, 0);
  assert.equal(W.wrHit({ lines: [] }, 0, 0, info), null);
});

test('zoom steps', () => {
  assert.equal(W.wrZoomStep(1, 1), 1.25);
  assert.equal(W.wrZoomStep(1, -1), 0.75);
  assert.equal(W.wrZoomStep(3, 1), 4);
  assert.equal(W.wrZoomStep(4, 1), 4);
  assert.equal(W.wrZoomStep(0.75, -1), 0.75);
  assert.equal(W.wrZoomStep(1.8, 1), 2);
  assert.equal(W.wrZoomStep(1.8, -1), 1.5);
  assert.equal(W.wrClampZoom(5), 4);
  assert.equal(W.wrClampZoom(0.2), 0.75);
  assert.equal(W.wrClampZoom(1.234), 1.23);
});

test('edit target: the selection, else the last event before the cursor in score order', () => {
  const n = dia => ({ base: '8', dots: 0, ps: [{ m: K.diaToMidi(dia, 0), dia }] });
  // bar 1 just filled by its 7th note; place() moved the cursor to the new empty bar 2
  const bars = [{ ev: [n(36), n(36), n(38), n(37), n(35), n(35), n(36)] }, { ev: [] }];
  assert.deepEqual(W.wrEditTarget(bars, { bar: 1, ev: 0 }, null), { bar: 0, ev: 6 });
  assert.deepEqual(W.wrEditTarget(bars, { bar: 0, ev: 3 }, null), { bar: 0, ev: 2 });
  assert.deepEqual(W.wrEditTarget(bars, { bar: 1, ev: 0 }, { bar: 0, ev: 1 }), { bar: 0, ev: 1 });
  // a stale selection (deleted event) falls back to the cursor
  assert.deepEqual(W.wrEditTarget(bars, { bar: 1, ev: 0 }, { bar: 1, ev: 0 }), { bar: 0, ev: 6 });
  // a stale cursor past the end of an empty bar, or past the last bar, still finds the note
  assert.deepEqual(W.wrEditTarget(bars, { bar: 1, ev: 3 }, null), { bar: 0, ev: 6 });
  assert.deepEqual(W.wrEditTarget(bars, { bar: 5, ev: 0 }, null), { bar: 0, ev: 6 });
  assert.equal(W.wrEditTarget([{ ev: [] }], { bar: 0, ev: 0 }, null), null);
  // the ops reach it: toggleTie on the target ties the bar-filling D5
  const sc = { v: 1, tempo: 90, pickup: 0, bars: [Object.assign({ ts: [4, 4], key: -1, clef: 'treble' }, bars[0]), bars[1]] };
  assert.equal(K.toggleTie(sc, W.wrEditTarget(sc.bars, { bar: 1, ev: 0 }, null)).score.bars[0].ev[6].tie, true);
});

test('key names: signature with Do-Re-Mi major / minor', () => {
  assert.equal(W.wrKeyName(-1), '1♭ — Fa major / Re minor');
  assert.equal(W.wrKeyName(0), 'no ♯/♭ — Do major / La minor');
  assert.equal(W.wrKeyName(1), '1♯ — Sol major / Mi minor');
  assert.equal(W.wrKeyName(3), '3♯ — La major / Fa♯ minor');
  assert.equal(W.wrKeyName(-2), '2♭ — Si♭ major / Sol minor');
  assert.equal(W.wrKeyName(-5), '5♭ — Re♭ major / Si♭ minor');
  assert.equal(W.wrKeyName(6), '6♯ — Fa♯ major / Re♯ minor');
  assert.equal(W.wrKeyName(-7), '7♭ — Do♭ major / La♭ minor');
  assert.equal(W.wrKeyName(7), '7♯ — Do♯ major / La♯ minor');
});

test('note and key names support A B C mode when abc=true', () => {
  assert.equal(W.wrNoteName(37, 0, true), 'E5');
  assert.equal(W.wrNoteName(34, -1, true), 'B♭4');
  assert.equal(W.wrNoteName(31, 1, true), 'F♯4');
  assert.equal(W.wrNoteName(28, 0, true), 'C4');
  assert.equal(W.wrKeyName(-1, true), '1♭ — F major / D minor');
  assert.equal(W.wrKeyName(0, true), 'no ♯/♭ — C major / A minor');
  assert.equal(W.wrKeyName(3, true), '3♯ — A major / F♯ minor');
});

test('custom time signatures and pickup beats', () => {
  assert.deepEqual(W.wrParseTs('5', '8'), [5, 8]);
  assert.deepEqual(W.wrParseTs(7, 16), [7, 16]);
  assert.equal(W.wrParseTs(5, 3), null);
  assert.equal(W.wrParseTs(0, 4), null);
  assert.equal(W.wrParseTs(2.5, 4), null);
  assert.equal(W.wrParseTs('', 4), null);
  assert.equal(W.wrPickupBeats('1', 4), 1);
  assert.equal(W.wrPickupBeats(1.3, 4), 1.25);
  assert.equal(W.wrPickupBeats(0, 4), 0);
  assert.equal(W.wrPickupBeats(4, 4), 0);
  assert.equal(W.wrPickupBeats('x', 4), 0);
  assert.equal(W.wrPickupBeats(-1, 3), 0);
});

test('a page line holds a set number of bars by the time signature (like A4), whatever the screen', () => {
  assert.equal(W.wrPerLine([4, 4]), 4);
  assert.equal(W.wrPerLine([3, 4]), 4);
  assert.equal(W.wrPerLine([2, 4]), 4);
  assert.equal(W.wrPerLine([6, 8]), 4);
  assert.equal(W.wrPerLine([5, 4]), 3);
  assert.equal(W.wrPerLine([12, 8]), 3);
  assert.equal(W.wrPerLine([7, 4]), 2);
  assert.ok(W.WR_PAGE > 0);
});
