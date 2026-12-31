/* komuzlab.html is built from src/, core/ and omr/ (node tools/build.js): the committed page must be what the build makes */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { build } = require('../../tools/build.js');

test('komuzlab.html is up to date with its sources (run node tools/build.js)', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
  assert.ok(build() === page, 'komuzlab.html differs from a fresh build');
});

test('every #i-* SVG sprite icon referenced in komuzlab.html is defined', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
  const syms = new Set([...page.matchAll(/<symbol\s+id=["']([^"']+)["']/g)].map(m => m[1]));
  const missing = [];
  for (const m of page.matchAll(/#i-([a-z0-9-]+)/g)) if (!syms.has('i-' + m[1])) missing.push('#i-' + m[1]);
  for (const m of page.matchAll(/\bICO\(\s*['"]([a-z0-9-]+)['"]/g)) if (!syms.has('i-' + m[1])) missing.push('ICO(' + m[1] + ')');
  for (const m of page.matchAll(/\bicoText\([^,]+,\s*['"]([a-z0-9-]+)['"]/g)) if (!syms.has('i-' + m[1])) missing.push('icoText(' + m[1] + ')');
  assert.deepStrictEqual(missing, [], 'Missing SVG sprite symbols: ' + missing.join(', '));
});

test('sheetSel is declared before playback functions use it, and launch has no auto-download debug hook', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
  assert.match(page, /\blet\s+[^\n;]*\bsheetSel\b/, 'sheetSel must be declared with let');
  assert.doesNotMatch(page, /transparent\.png/, 'temporary PNG auto-download debug hook must be removed');
});

test('every song in songbook.json is fingered with the current Komuz fingering algorithm', () => {
  const K = require('../melody.js');
  const sb = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'songbook.json'), 'utf8'));
  assert.ok(sb.songs && sb.songs.length >= 230, 'songbook.json has songs');
  const stale = [];
  for (const s of sb.songs) {
    const f = K.fitMelody(s.mel, s.tuning, { chordMode: s.chordMode || 'melody', oct: s.oct != null ? s.oct : undefined });
    const tab = f.toks ? f.toks.map(K.tokText).join(' ') : null;
    if (tab !== s.tab) stale.push(s.id + ':' + s.title);
  }
  assert.deepStrictEqual(stale, [], 'Stale or unfitted songbook tabs: ' + stale.join(', '));
});

test('global note system and fingering mode controls exist in komuzlab.html', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
  for (const attr of ['data-notesys="solfege"', 'data-notesys="abc"', 'data-fmode="melody"', 'data-fmode="struck"', 'data-harmopt']) {
    assert.ok(page.includes(attr), 'Missing global control: ' + attr);
  }
});
