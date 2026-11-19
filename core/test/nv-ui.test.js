/* Play mode (the komuz neck in perspective): its DOM-free rules, taken from komuzlab.html between the nv-pure markers,
   and the markup contract the later steps build on. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* nv-pure:start'), b = html.indexOf('/* nv-pure:end */');
const N = new Function(html.slice(a, b) + '\nreturn {nvState, nvEase, nvLit, nvMoving, NV_FLASH};')();

test('nvState: defaults when nothing is saved', () => {
  for (const s of [null, undefined, 'x', 7])
    assert.deepStrictEqual(N.nvState(s), { view: 'side', zoom: 0.35, show: 'tab', names: true });
});
test('nvState: keeps valid saved values, drops bad ones, clamps zoom', () => {
  assert.deepStrictEqual(N.nvState({ view: 'rise', zoom: 0.8, show: 'sheet', names: false }), { view: 'rise', zoom: 0.8, show: 'sheet', names: false });
  assert.deepStrictEqual(N.nvState({ view: 'top', zoom: 'big', show: 'staff', names: 1 }), { view: 'side', zoom: 0.35, show: 'tab', names: true });
  assert.strictEqual(N.nvState({ zoom: 3 }).zoom, 1);
  assert.strictEqual(N.nvState({ zoom: -1 }).zoom, 0);
  assert.strictEqual(N.nvState({ zoom: NaN }).zoom, 0.35);
});
test('nvEase: moves part way, then lands exactly on the target', () => {
  assert.strictEqual(N.nvEase(0, 1, 0.5), 0.5);
  let v = 0; for (let i = 0; i < 40; i++) v = N.nvEase(v, 1, 0.3);
  assert.strictEqual(v, 1);
  assert.strictEqual(N.nvEase(2, 2, 0.1), 2);
});
test('nvLit: a pressed spot stays lit for NV_FLASH seconds', () => {
  assert.ok(N.NV_FLASH > 0.4 && N.NV_FLASH < 1);
  const fl = [{ s: 1, off: 0, t0: 10 }, { s: 3, off: 7, t0: 10.5 }];
  assert.deepStrictEqual(N.nvLit(fl, 10.1).map(f => f.s), [1, 3]);
  assert.deepStrictEqual(N.nvLit(fl, 10 + N.NV_FLASH + 0.01).map(f => f.s), [3]);
  assert.deepStrictEqual(N.nvLit(fl, 12), []);
});
test('nvMoving: frames run only while something moves', () => {
  const still = { blend: 1, amp: 0, ampTo: 0, lit: 0, playing: false, easing: false };
  assert.strictEqual(N.nvMoving(still), false);
  assert.strictEqual(N.nvMoving({ ...still, blend: 0.4 }), true); // camera gliding
  assert.strictEqual(N.nvMoving({ ...still, amp: 0.3 }), true); // float settling
  assert.strictEqual(N.nvMoving({ ...still, ampTo: 1 }), true);
  assert.strictEqual(N.nvMoving({ ...still, lit: 2 }), true); // a pressed spot fading
  assert.strictEqual(N.nvMoving({ ...still, playing: true }), true);
  assert.strictEqual(N.nvMoving({ ...still, easing: true }), true); // zoom focus or band easing
});

test('Play mode markup: the neck, the strip and one bar', () => {
  const s = html.indexOf('<div id="play"'), e = html.indexOf('<dialog', s);
  const m = html.slice(s, e);
  for (const id of ['nvStage', 'nvNeck', 'nvStripWrap', 'nvStrip', 'pExit', 'nvSongs', 'nvPlay', 'nvTempo', 'nvZoom', 'nvSec', 'nvLoop', 'pFull', 'nvMenu', 'nvNames', 'nvReal', 'nmWait'])
    assert.ok(m.includes(`id="${id}"`), id);
  assert.match(m, /id="nvStripWrap"[^>]*hidden/);
  assert.match(m, /id="nmWait"[^>]*hidden/);
  assert.match(m, /id="nvTempo"[^>]*min="40"[^>]*max="160"[^>]*step="5"/);
  for (const v of ['side', 'rise']) assert.ok(m.includes(`data-nvview="${v}"`), v);
  for (const v of ['tab', 'sheet']) assert.ok(m.includes(`data-nvshow="${v}"`), v);
  assert.ok(m.includes('>Across<') && m.includes('>Up the neck<'));
});
test('the old Play mode is gone', () => {
  for (const id of ['pcv', 'pSet', 'pSetBtn', 'pTune', 'pPos', 'pChord', 'pSp', 'pN', 'pSnap', 'pFlip'])
    assert.ok(!html.includes(`id="${id}"`), id);
  for (const fn of ['pLayout', 'pDraw', 'pFrame', 'pKick', 'pSetMode', 'pStrike', 'pChordText', 'savePlay', 'data-pm'])
    assert.ok(!html.includes(fn), fn);
  assert.ok(!/\.pseg\b/.test(html));
});
test('Play mode keeps the router hooks', () => {
  assert.match(html, /function openPlayMode\(\)/);
  assert.match(html, /function closePlayMode\(\)/);
  assert.match(html, /function nvDraw\(tm\)/);
  assert.match(html, /function nvFlash\(s,off\)/);
});
