/* A note tied over a bar line does not carry its accidental into the new bar (printed convention):
   later notes on that staff step follow the key unless they are marked. */
const test = require('node:test'), assert = require('node:assert');
const S = require('../score');

const Q = { base: 'q', dots: 0 };
const put = (r, o) => S.place(r.score, r.cur, o);
const F4 = 31; // dia of F4 (C4 = 28)

// key 0, 4/4: three quarters, then F#4 half split over the bar line (tied), cursor after it in bar 1
const tiedOverFsharp = () => {
  let r = { score: S.newScore({}), cur: { bar: 0, ev: 0 } };
  for (let i = 0; i < 3; i++) r = put(r, { ...Q, dia: 28 });
  r = put(r, { base: 'h', dots: 0, dia: F4, alter: 1 });
  assert.equal(r.score.bars[0].ev[3].tie, true);
  assert.equal(r.score.bars[1].ev[0].ps[0].m, 66);
  assert.deepEqual(r.cur, { bar: 1, ev: 1 });
  return r;
};

test('a tap on the F line after a tied-over F# is F natural', () => {
  const r = put(tiedOverFsharp(), { ...Q, dia: F4 });
  const p = r.score.bars[1].ev[1].ps[0];
  assert.equal(p.m, 65);
  assert.equal(p.shown, undefined, 'F natural in key 0 needs no sign after a tied-over F#');
  assert.equal(S.alterAt(r.score, { bar: 1, ev: 1 }, F4), 0);
});

test('the tied-over note itself shows no accidental; an explicit F# after it shows its sharp', () => {
  const r = put(tiedOverFsharp(), { ...Q, dia: F4, alter: 1 });
  assert.equal(r.score.bars[1].ev[0].ps[0].shown, undefined);
  assert.equal(r.score.bars[1].ev[1].ps[0].m, 66);
  assert.equal(r.score.bars[1].ev[1].ps[0].shown, 1);
});

test('a tie chain inside the new bar is skipped too', () => {
  let r = tiedOverFsharp();
  // tie the continuation on to another F# in the same bar, then tap F
  r.score.bars[1].ev[0].tie = true;
  r = put(r, { ...Q, dia: F4, alter: 1 });
  r = put(r, { ...Q, dia: F4 });
  assert.equal(r.score.bars[1].ev[1].ps[0].shown, undefined, 'tied-in F# is not marked');
  assert.equal(r.score.bars[1].ev[2].ps[0].m, 65);
});

test('within one bar an accidental still lasts to the bar end', () => {
  let r = { score: S.newScore({}), cur: { bar: 0, ev: 0 } };
  r = put(r, { ...Q, dia: F4, alter: 1 });
  r = put(r, { ...Q, dia: F4 });
  assert.equal(r.score.bars[0].ev[1].ps[0].m, 66);
  assert.equal(r.score.bars[0].ev[1].ps[0].shown, undefined);
});
