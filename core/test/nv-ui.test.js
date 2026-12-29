/* Play mode (the komuz neck in perspective): its DOM-free rules, taken from komuzlab.html between the nv-pure markers,
   and the markup contract the later steps build on. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* nv-pure:start'), b = html.indexOf('/* nv-pure:end */');
const N = new Function(html.slice(a, b) + '\nreturn {nvState, nvEase, nvLit, nvMoving, NV_FLASH, nvRange, nvBars, nvFlickDir, nvReach, nvPulse, nvLibList, nvLate, nvSpaceToggles, nvLanes, nvStaffSp};')();

test('nvState: defaults when nothing is saved', () => {
  for (const s of [null, undefined, 'x', 7])
    assert.deepStrictEqual(N.nvState(s), { view: 'side', zoom: 0.35, show: 'tab', names: true, neck: 'fingers', bg: 'wall', hand: true, handStyle: 'ghost' });
});
test('nvState: keeps valid saved values, drops bad ones, clamps zoom', () => {
  assert.equal(N.nvState({ show: 'nums' }).show, 'nums');
  assert.deepStrictEqual(N.nvState({ view: 'rise', zoom: 0.8, show: 'sheet', names: false, neck: 'nums', bg: 'wall', hand: false, handStyle: 'color' }), { view: 'rise', zoom: 0.8, show: 'sheet', names: false, neck: 'nums', bg: 'wall', hand: false, handStyle: 'color' });
  assert.deepStrictEqual(N.nvState({ view: 'top', zoom: 'big', show: 'staff', names: 1, hand: 'yes', handStyle: 'neon' }), { view: 'side', zoom: 0.35, show: 'tab', names: true, neck: 'fingers', bg: 'wall', hand: true, handStyle: 'ghost' });
  assert.strictEqual(N.nvState({ zoom: 3 }).zoom, 1);
  assert.strictEqual(N.nvState({ zoom: -1 }).zoom, 0);
  assert.strictEqual(N.nvState({ zoom: NaN }).zoom, 0.35);
});
test('nvMenu markup includes Show playing hand toggle (#nvHand)', () => {
  assert.match(html, /id="nvHand"/);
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

const TL = { ev: [], len: 12, secs: [{ name: 'A', b: 0 }, { name: 'B', b: 4 }, { name: 'A', b: 8 }] };
test('nvRange: Whole song, or one section up to the next', () => {
  assert.deepStrictEqual(N.nvRange(TL, ''), { a: 0, b: 12 });
  assert.deepStrictEqual(N.nvRange(TL, '1'), { a: 4, b: 8 });
  assert.deepStrictEqual(N.nvRange(TL, '2'), { a: 8, b: 12 }, 'the last section ends with the song');
  assert.deepStrictEqual(N.nvRange(TL, '7'), { a: 0, b: 12 }, 'a stale choice plays the whole song');
  assert.deepStrictEqual(N.nvRange({ ev: [], len: 5, secs: [] }, '0'), { a: 0, b: 5 });
});
test('nvBars: a line every bar of the time signature, 4/4 when none, after the pickup', () => {
  assert.deepStrictEqual(N.nvBars(10, null, 0), [0, 4, 8]);
  assert.deepStrictEqual(N.nvBars(9, [3, 4], 0), [0, 3, 6, 9]);
  assert.deepStrictEqual(N.nvBars(7, [6, 8], 1), [0, 1, 4, 7]);
  assert.deepStrictEqual(N.nvBars(8, [2, 4], 0, b => b * 2), [0, 4, 8], 'bar starts mapped like the notes (swing)');
});
test('nvFlickDir: a fast release snaps to the section behind the motion, a slow one stays', () => {
  assert.strictEqual(N.nvFlickDir(0.5), 0);
  assert.strictEqual(N.nvFlickDir(-0.8), 0);
  assert.strictEqual(N.nvFlickDir(1.2), -1, 'dragged right = back in time: the previous section');
  assert.strictEqual(N.nvFlickDir(-2), 1);
});
test('nvReach: presses beyond the komuz reach (14) play nothing', () => {
  assert.strictEqual(N.nvReach({ s: 1, off: 14 }), true);
  assert.strictEqual(N.nvReach({ s: 2, off: 15 }), false);
  assert.strictEqual(N.nvReach({ s: 3, off: 16 }), false);
  assert.strictEqual(N.nvReach(null), false);
});
test('nvPulse: the note glow pulses, but not under reduced motion', () => {
  assert.strictEqual(N.nvPulse(0.7, false), 0.7);
  assert.strictEqual(N.nvPulse(0.7, true), 0);
});

test('nvLate: a note more than 50 ms overdue is skipped (a throttled background tab must not play notes in clumps)', () => {
  assert.strictEqual(N.nvLate(10, 10), false);
  assert.strictEqual(N.nvLate(10.2, 10), false, 'ahead of time');
  assert.strictEqual(N.nvLate(9.96, 10), false, 'a little late still sounds');
  assert.strictEqual(N.nvLate(9.9, 10), true);
  assert.strictEqual(N.nvLate(9, 10), true);
});
test('nvSpaceToggles: in Play mode Space plays/pauses, except in a field that types or ticks with Space', () => {
  assert.strictEqual(N.nvSpaceToggles('BODY', ''), true);
  assert.strictEqual(N.nvSpaceToggles('BUTTON', 'submit'), true, 'a focused button (Play after a click) does not also activate');
  assert.strictEqual(N.nvSpaceToggles('CANVAS', ''), true);
  assert.strictEqual(N.nvSpaceToggles('INPUT', 'range'), true);
  assert.strictEqual(N.nvSpaceToggles('INPUT', 'search'), false);
  assert.strictEqual(N.nvSpaceToggles('INPUT', 'checkbox'), false);
  assert.strictEqual(N.nvSpaceToggles('SELECT', ''), false);
  assert.strictEqual(N.nvSpaceToggles('TEXTAREA', ''), false);
  assert.strictEqual(N.nvSpaceToggles('DIV', '', true), false, 'contenteditable');
});
test('nvLanes: the tab strip at full height is as before; at 84 px the lanes, labels and names still fit apart', () => {
  assert.deepStrictEqual(N.nvLanes(132), { pos: 12, lanes: [34, 64, 94], box: 18, sec: 120 });
  const s = N.nvLanes(84);
  assert.strictEqual(s.lanes.length, 3);
  assert.ok(s.pos + 6 <= s.lanes[0] - s.box / 2, 'the [position] label clears string 1');
  for (let i = 1; i < 3; i++) assert.ok(s.lanes[i] - s.lanes[i - 1] >= s.box, 'lane boxes do not overlap');
  assert.ok(s.sec - 6 >= s.lanes[2] + s.box / 2, 'section names clear string 3');
  assert.ok(s.sec + 6 <= 84);
});
test('nvStaffSp: staff line spacing is 9 px on the full strip and shrinks on a short one', () => {
  assert.strictEqual(N.nvStaffSp(132), 9);
  assert.strictEqual(N.nvStaffSp(200), 9);
  assert.ok(N.nvStaffSp(84) < 9 && N.nvStaffSp(84) >= 5);
});

const L = require('../library');
test('nvLibList: your playable songs newest first, then the built-ins in order, both narrowed by the search', () => {
  const mine = [
    { title: 'Old tab', tab: '1:0', updated: 1 },
    { title: 'Only chords', chords: 'Am G', updated: 9 },
    { title: 'New melody', mel: [{ p: [50], b: 1 }], updated: 5 },
    { title: 'Empty', tab: '', mel: [], updated: 7 }];
  const built = [{ sg: { title: 'Für Elise', by: 'Beethoven', updated: 3 } }, { sg: { title: 'Kara Zhorgo', by: 'Folk', updated: 2 } }, { sg: { title: 'Ode', by: 'Beethoven', updated: 1 } }];
  const all = N.nvLibList(mine, built, '', L.searchLocal);
  assert.deepStrictEqual(all.mine.map(s => s.title), ['New melody', 'Old tab'], 'only songs with a tab or melody, newest first');
  assert.deepStrictEqual(all.built.map(x => x.sg.title), ['Für Elise', 'Kara Zhorgo', 'Ode']);
  const bee = N.nvLibList(mine, built, 'beethoven', L.searchLocal);
  assert.deepStrictEqual(bee.mine, []);
  assert.deepStrictEqual(bee.built.map(x => x.sg.title), ['Für Elise', 'Ode']);
  assert.deepStrictEqual(N.nvLibList(mine, built, 'fur', L.searchLocal).built.map(x => x.sg.title), ['Für Elise'], 'accents fold');
  assert.deepStrictEqual(N.nvLibList(mine, built, 'old', L.searchLocal).mine.map(s => s.title), ['Old tab']);
});
test('Play mode songs sheet: a search box and one list over the stage, hidden at first', () => {
  const s = html.indexOf('<div id="play"'), e = html.indexOf('<dialog', s);
  const m = html.slice(s, e);
  assert.match(m, /id="nvLib"[^>]*hidden/);
  for (const id of ['nvLibQ', 'nvLibList']) assert.ok(m.includes(`id="${id}"`), id);
  assert.match(m, /id="nvLibQ"[^>]*type="search"|type="search"[^>]*id="nvLibQ"/);
  assert.match(html, /function nvPick\(it\)/);
});
test('openLib can load a song without leaving the screen (Play mode keeps its route)', () => {
  assert.match(html, /if\(opts\.stay\)\{refreshView\(\);ctxUpdate\(\)\}else setView\('tabs'\)/);
});

test('Play mode markup: the neck, the strip and one bar', () => {
  const s = html.indexOf('<div id="play"'), e = html.indexOf('<dialog', s);
  const m = html.slice(s, e);
  for (const id of ['nvStage', 'nvNeck', 'nvStripWrap', 'nvStrip', 'pExit', 'nvSongs', 'nvPlay', 'nvTempo', 'nvZoom', 'nvSec', 'nvLoop', 'pFull', 'nvMenu', 'nvNames', 'nvReal', 'nmWait'])
    assert.ok(m.includes(`id="${id}"`), id);
  assert.match(m, /id="nvStripWrap"[^>]*hidden/);
  assert.doesNotMatch(m, /id="nmWait"[^>]*hidden/); // Wait for me is built
  assert.match(m, /id="nvTempo"[^>]*min="40"[^>]*max="160"[^>]*step="5"/);
  for (const v of ['side', 'rise', 'front']) assert.ok(m.includes(`data-nvview="${v}"`), v);
  for (const v of ['tab', 'sheet']) assert.ok(m.includes(`data-nvshow="${v}"`), v);
  assert.ok(m.includes('>Across<') && m.includes('>Up the neck<'));
});
test('Restart: a "Back to start" button next to Play goes to the start of the song or section', () => {
  const s = html.indexOf('id="nvSongCtl"'), ctl = html.slice(s, html.indexOf('id="nvTempo"', s));
  assert.match(ctl, /<button class="pbtn" id="nvBack" aria-label="Back to start"><svg class="ic" aria-hidden="true"><use href="#i-skip-back"\/><\/svg><\/button>\s*<button class="btn small" id="nvPlay"/);
  assert.match(html, /\$\('nvBack'\)\.onclick=\(\)=>nvSeek\(nvRng\(\)\.a\)/);
});
test('a short screen (phone on its side): one bar row, Show/Camera/Zoom in the menu, an 84 px strip', () => {
  assert.match(html, /@media \(max-height:500px\)\{[^\n]*\.nv-strip\{height:84px\}/);
  assert.match(html, /@media \(max-height:500px\)\{[^\n]*\.nv-bar\{flex-wrap:nowrap/);
  const s = html.indexOf('id="nvMenu"'), m = html.slice(s, html.indexOf('</div>\n    </div>', s));
  assert.match(m, /id="nvMenuView"[^>]*hidden/);
  for (const id of ['nvShow', 'nvCam', 'nvZoomLab']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /const nvShort=matchMedia\('\(max-height:500px\)'\)/);
});
test('the strip released after a tap with nothing playing does not cut ringing notes', () => {
  assert.match(html, /if\(d\.was\)\{Transport\.cut\(\);if\(nvClock\.beat<nvRng\(\)\.b-1e-6\)nvPlay\(\);else nvPlayUI\(\)\}/);
});
test('keys in Play mode: the komuz keyboard plays notes but Space does not strum and Enter adds no chord', () => {
  assert.match(html, /if\(!kb\.on\|\|pOpen\)return;/);
  assert.match(html, /function nvKeys\(e\)/);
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
  assert.match(html, /function nvLoad\(\)/);
  assert.match(html, /function nvStop\(\)/);
});
