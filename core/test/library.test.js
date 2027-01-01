/* KLib: ease score, neck-strip range, shelf rules, guest/account merge, local search. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const K = require('../melody');
const L = require('../library');

const FIX = path.join(__dirname, 'fixtures');
const saved = fs.readdirSync(path.join(FIX, 'songs')).map(f => {
  const j = JSON.parse(fs.readFileSync(path.join(FIX, 'songs', f), 'utf8'));
  return { id: f.replace(/\.json$/, ''), ...(j.data || j) };
});
const lib = JSON.parse(fs.readFileSync(path.join(FIX, 'lib.json'), 'utf8'));
const byTitle = t => saved.find(s => s.title === t) || lib.find(s => s.title === t);
const DAD = { 1: 50, 2: 57, 3: 50 };
const pack = mel => mel.map(e => ({ p: e[0], b: e[1], sec: e[2], sl: !!e[3] }));
const song = (id, title, ps, extra) => ({ id, title, tuning: DAD, mel: ps.map(p => ({ p: [p], b: 1, sec: null, sl: false })), updated: 1, ...extra });

/* ---------- ease ---------- */
test('ease: shape, version and level thresholds', () => {
  const e = L.ease(byTitle('Ode to Joy'), K);
  assert.strictEqual(typeof e.score, 'number');
  assert.strictEqual(e.version, 1);
  assert.ok(['easy', 'medium', 'hard'].includes(e.level));
  assert.strictEqual(L.levelOf(2.99), 'easy');
  assert.strictEqual(L.levelOf(3), 'medium');
  assert.strictEqual(L.levelOf(5.99), 'medium');
  assert.strictEqual(L.levelOf(6), 'hard');
});
test('ease: Ode to Joy and Twinkle are easy; Attack and Маш камбаркан are hard', () => {
  for (const t of ['Ode to Joy', 'Twinkle, Twinkle, Little Star']) assert.strictEqual(L.ease(byTitle(t), K).level, 'easy', t);
  for (const t of ['Attack', 'Маш камбаркан']) assert.strictEqual(L.ease(byTitle(t), K).level, 'hard', t);
});
test('ease: no-tuning songs use the new tuning brain (original octave, 0 jumps on Ode & Twinkle)', () => {
  for (const t of ['Ode to Joy', 'Twinkle, Twinkle, Little Star']) {
    const sg = byTitle(t);
    const e = L.ease(sg, K);
    assert.ok(e.tuning, t + ' picks a tuning');
    const f = K.fitMelody(sg.mel, e.tuning, {});
    assert.ok(f.toks, t + ' fits in its ranked tuning');
    assert.strictEqual(f.oct, 0, t + ' stays at written octave 0');
    assert.strictEqual(Math.max(0, f.toks.filter(x => x.pos != null).length - 1), 0, t + ' plays in 1 fixed position (0 jumps)');
  }
});
test('ease: ordering on fixtures (easy tunes below the hard ones)', () => {
  const s = t => L.ease(byTitle(t), K).score;
  assert.ok(s('Twinkle, Twinkle, Little Star') < s('Attack'));
  assert.ok(s('Ode to Joy') < s('Маш камбаркан'));
  assert.ok(s('Dracula Verse') < s('Dracula'));
});
test('ease: accepts saved docs (packed mel, string tuning keys/values) and built-ins (unpacked, no tuning)', () => {
  const att = byTitle('Attack');
  const strT = { ...att, tuning: { '1': '52', '2': '60', '3': '47' } };
  assert.strictEqual(L.ease(strT, K).score, L.ease(att, K).score);
  const ode = byTitle('Ode to Joy');
  assert.strictEqual(L.ease({ title: 'x', mel: pack(ode.mel) }, K).score, L.ease(ode, K).score);
});
test('ease: a song with no fit or no notes is hard, not an error', () => {
  assert.strictEqual(L.ease({ title: 'wide', tuning: DAD, mel: [[[30], 1, null, false], [[90], 1, null, false]] }, K).level, 'hard');
  assert.strictEqual(L.ease({ title: 'empty', tuning: DAD, mel: [] }, K).level, 'hard');
});
test('ease: an old song with only a tab is scored from the tab', () => {
  const e = L.ease({ title: 'tab only', tuning: DAD, tab: '[1] 1¹ 2¹ 3¹ 0² 1² 0² 3¹ 1¹' }, K);
  assert.strictEqual(e.level, 'easy');
});

/* ---------- strip ---------- */
test('strip: lowest..highest note as semitones above the lowest open string', () => {
  const r = L.strip({ tuning: DAD, oct: 0, mel: pack([[[50], 1], [[52], 1], [[62], 1]]) }, DAD);
  assert.deepStrictEqual(r, { lo: 0, hi: 12 });
  const ode = L.strip(byTitle('Ode to Joy'), { 1: 52, 2: 57, 3: 50 });
  assert.ok(ode.lo >= 0 && ode.hi > ode.lo && ode.hi - ode.lo <= 14, JSON.stringify(ode));
});
test('strip: no notes -> null', () => {
  assert.strictEqual(L.strip({ tuning: DAD, mel: [] }, DAD), null);
});

/* ---------- shelves ---------- */
test('newShelves: one default shelf', () => {
  const s = L.newShelves();
  assert.strictEqual(s.length, 1);
  assert.deepStrictEqual({ ...s[0], id: 'x' }, { id: 'x', name: 'My songs', order: 0, songIds: [] });
  assert.ok(s[0].id);
});
test('addShelf: up to 3, then MAX_SHELVES; input not mutated', () => {
  const a = L.newShelves();
  const b = L.addShelf(a, 'Kuu');
  assert.strictEqual(a.length, 1);
  const c = L.addShelf(b, 'Anime');
  assert.deepStrictEqual(c.map(s => [s.name, s.order]), [['My songs', 0], ['Kuu', 1], ['Anime', 2]]);
  assert.notStrictEqual(c[1].id, c[2].id);
  assert.throws(() => L.addShelf(c, 'Fourth'), /MAX_SHELVES/);
});
test('renameShelf, moveShelf keep order fields consistent', () => {
  let s = L.addShelf(L.addShelf(L.newShelves(), 'B'), 'C');
  const [a, b, c] = s.map(x => x.id);
  s = L.renameShelf(s, b, '  Modern  ');
  assert.strictEqual(s[1].name, 'Modern');
  s = L.moveShelf(s, c, 0);
  assert.deepStrictEqual(s.map(x => x.id), [c, a, b]);
  assert.deepStrictEqual(s.map(x => x.order), [0, 1, 2]);
  s = L.moveShelf(s, c, 9);
  assert.deepStrictEqual(s.map(x => x.id), [a, b, c]);
});
test('deleteShelf: refuses the last shelf; returns the rest', () => {
  const one = L.newShelves();
  assert.throws(() => L.deleteShelf(one, one[0].id), /LAST_SHELF/);
  let s = L.addShelf(one, 'B');
  s = L.setSongShelves(s, 'song1', [s[1].id]);
  const r = L.deleteShelf(s, s[0].id);
  assert.deepStrictEqual(r.map(x => [x.name, x.order, x.songIds]), [['B', 0, ['song1']]]);
});
test('setSongShelves: song on exactly the given shelves, once', () => {
  let s = L.addShelf(L.addShelf(L.newShelves(), 'B'), 'C');
  s = L.setSongShelves(s, 'x', [s[0].id, s[2].id]);
  s = L.setSongShelves(s, 'x', [s[0].id, s[2].id]);
  assert.deepStrictEqual(s.map(x => x.songIds), [['x'], [], ['x']]);
  s = L.setSongShelves(s, 'x', [s[1].id]);
  assert.deepStrictEqual(s.map(x => x.songIds), [[], ['x'], []]);
});

/* ---------- merge ---------- */
function shelvesOf(names, ids) {
  return names.map((name, i) => ({ id: 'sh-' + name, name, order: i, songIds: ids[i] }));
}
test('merge keeps ≤3 shelves and every song (Review Focus 1)', () => {
  const lsongs = [song('g1', 'One', [50]), song('g2', 'Two', [52]), song('g3', 'Three', [54])];
  const asongs = [song('a1', 'Four', [55]), song('a2', 'Five', [57]), song('a3', 'Six', [59])];
  const local = { songs: lsongs, shelves: shelvesOf(['My songs', 'Kuu', 'Pop'], [['g1'], ['g2'], ['g3']]), favs: [] };
  const account = { songs: asongs, shelves: shelvesOf(['My songs', 'Anime', 'Modern'], [['a1'], ['a2'], ['a3']]).map(s => ({ ...s, id: 'A' + s.id })), favs: [] };
  const m = L.merge(local, account);
  assert.ok(m.shelves.length <= 3);
  assert.deepStrictEqual(m.shelves.map(s => s.order), m.shelves.map((_, i) => i));
  const ids = new Set(m.songs.map(s => s.id));
  for (const s of [...lsongs, ...asongs]) assert.ok(ids.has(s.id), 'lost ' + s.id);
  const onShelf = new Set(m.shelves.flatMap(s => s.songIds));
  for (const s of [...lsongs, ...asongs]) assert.ok(onShelf.has(s.id), 'off shelf ' + s.id);
  // same-name shelf merged, extra shelves' songs went to the account's first shelf
  assert.deepStrictEqual(m.shelves.map(s => s.name), ['My songs', 'Anime', 'Modern']);
  assert.ok(m.shelves[0].songIds.includes('g2') && m.shelves[0].songIds.includes('g3'));
  assert.match(m.summary.note, /Kuu/);
  assert.match(m.summary.note, /Pop/);
  assert.strictEqual(m.summary.added, 3);
});
test('merge dedupes the same song saved as guest and in the account (Review Focus 2)', () => {
  const a = song('a1', 'Kara Jorgo', [50, 52, 54], { updated: 5 });
  const g = song('g9', '  kara jorgo ', [50, 52, 54], { updated: 3 });
  const local = { songs: [g, song('g2', 'Other', [57])], shelves: shelvesOf(['My songs', 'Kuu'], [['g2'], ['g9']]), favs: ['f1'] };
  const account = { songs: [a], shelves: shelvesOf(['My songs'], [['a1']]), favs: ['f1', 'f2'] };
  const m = L.merge(local, account);
  assert.strictEqual(m.songs.filter(s => /kara jorgo/i.test(s.title)).length, 1);
  assert.strictEqual(m.songs.length, 2);
  // the guest shelf now points at the account copy
  const kuu = m.shelves.find(s => s.name === 'Kuu');
  assert.deepStrictEqual(kuu.songIds, ['a1']);
  assert.ok(!m.shelves.some(s => s.songIds.includes('g9')));
  assert.deepStrictEqual(m.favs, ['f1', 'f2']);
  assert.strictEqual(m.summary.added, 1);
  assert.strictEqual(m.summary.merged, 1);
});
test('merge: same id keeps one copy, the newer content', () => {
  const m = L.merge(
    { songs: [song('x', 'Old name', [50], { updated: 9 })], shelves: L.newShelves(), favs: [] },
    { songs: [song('x', 'Older', [50], { updated: 2 })], shelves: L.newShelves(), favs: [] });
  assert.strictEqual(m.songs.length, 1);
  assert.strictEqual(m.songs[0].title, 'Old name');
  assert.strictEqual(m.shelves.length, 1);
  assert.strictEqual(m.summary.note, '');
});
test('merge: different songs with the same title stay separate', () => {
  const m = L.merge({ songs: [song('g', 'Song', [50])], shelves: [], favs: [] }, { songs: [song('a', 'Song', [52])], shelves: [], favs: [] });
  assert.strictEqual(m.songs.length, 2);
  assert.strictEqual(m.shelves.length, 1); // never fewer than one shelf
});
test('merge: favourite objects deduped by song id', () => {
  const m = L.merge({ songs: [], shelves: [], favs: [{ songId: 's1' }, { songId: 's3' }] }, { songs: [], shelves: [], favs: [{ songId: 's1' }, { songId: 's2' }] });
  assert.deepStrictEqual(m.favs.map(f => f.songId).sort(), ['s1', 's2', 's3']);
});

test('merge: extra shelves with no songs to move give no note; a second merge of the same data gives none', () => {
  const local = { songs: [song('g1', 'One', [50])], shelves: shelvesOf(['Kuu', 'Pop', 'Empty'], [['g1'], [], []]), favs: [] };
  const account = { songs: [song('a1', 'Four', [55])], shelves: shelvesOf(['My songs', 'Anime', 'Kuu'], [['a1'], [], []]).map(s => ({ ...s, id: 'A' + s.id })), favs: [] };
  const m = L.merge(local, account);
  assert.strictEqual(m.summary.note, '');
  assert.deepStrictEqual(m.summary.moved, []);
  const local2 = { songs: [song('g1', 'One', [50]), song('g2', 'Two', [52])], shelves: shelvesOf(['Kuu', 'Pop', 'Rock'], [['g1'], ['g2'], []]), favs: [] };
  const acc2 = { songs: [song('a1', 'Four', [55])], shelves: shelvesOf(['My songs', 'Anime', 'Modern'], [['a1'], [], []]).map(s => ({ ...s, id: 'A' + s.id })), favs: [] };
  const m1 = L.merge(local2, acc2);
  assert.match(m1.summary.note, /Kuu/);
  assert.match(m1.summary.note, /Pop/);
  assert.doesNotMatch(m1.summary.note, /Rock/);
  const m2 = L.merge(local2, m1);
  assert.strictEqual(m2.summary.note, '');
  assert.strictEqual(m2.songs.length, 3);
});
test('merge: favourites follow deduped song ids', () => {
  const a = song('a1', 'Kara Jorgo', [50, 52], { updated: 5 });
  const g = song('g9', 'Kara Jorgo', [50, 52], { updated: 3 });
  const m = L.merge({ songs: [g], shelves: [], favs: ['g9', { songId: 'g9' }] }, { songs: [a], shelves: [], favs: ['a1'] });
  assert.deepStrictEqual(m.favs, ['a1']);
});
test('merge: newer local content replacing an account song still dedupes a later local copy of it', () => {
  const a = song('x', 'Old', [50], { updated: 1 });
  const g1 = song('x', 'New', [52], { updated: 9 });
  const g2 = song('g2', 'new', [52], { updated: 2 });
  const m = L.merge({ songs: [g1, g2], shelves: shelvesOf(['My songs'], [['g2']]), favs: [] }, { songs: [a], shelves: [], favs: [] });
  assert.strictEqual(m.songs.length, 1);
  assert.deepStrictEqual(m.shelves[0].songIds, ['x']);
});
test('merge: titles that differ only by accents are the same song', () => {
  const m = L.merge({ songs: [song('g', 'Frere Jacques', [50])], shelves: [], favs: [] }, { songs: [song('a', 'Frère Jacques', [50])], shelves: [], favs: [] });
  assert.strictEqual(m.songs.length, 1);
});

/* ---------- searchLocal ---------- */
test('searchLocal: a stored ease from another formula version is recomputed', () => {
  const att = { ...byTitle('Attack'), id: 'att', ease: { score: 0.1, level: 'easy', version: 0 } };
  const att2 = { ...byTitle('Attack'), id: 'att2', ease: 0.1, easeVersion: 0 };
  assert.deepStrictEqual(ids(L.searchLocal([att, att2], { level: 'easy' }, [])), []);
  assert.deepStrictEqual(ids(L.searchLocal([att, att2], { level: 'hard' }, [])).sort(), ['att', 'att2']);
  const cur = { id: 'c', title: 'c', ease: { score: 0.1, version: L.EASE_VERSION } };
  assert.deepStrictEqual(ids(L.searchLocal([cur], { level: 'easy' }, [])), ['c']);
});
const S = [
  { id: '1', title: 'Kara Jorgo', artist: 'Traditional', tuning: DAD, ease: 2, updated: 3 },
  { id: '2', title: 'Ode to Joy', by: 'Beethoven', tuning: { 1: 52, 2: 57, 3: 50 }, ease: 1, updated: 9 },
  { id: '3', title: 'Маш камбаркан', artist: 'Кыргыз эл', tuning: DAD, ease: 8, updated: 1 },
  { id: '4', title: 'Frère Jacques', tuning: { '1': '50', '2': '57', '3': '50' }, ease: 4, updated: 5 },
];
const SH = [{ id: 'a', name: 'My songs', order: 0, songIds: ['1', '3'] }, { id: 'b', name: 'Kuu', order: 1, songIds: ['2'] }];
const ids = r => r.map(s => s.id);
test('searchLocal: q over title/artist/by, case- and accent-insensitive', () => {
  assert.deepStrictEqual(ids(L.searchLocal(S, { q: 'jorgo' }, SH)), ['1']);
  assert.deepStrictEqual(ids(L.searchLocal(S, { q: 'FRERE' }, SH)), ['4']);
  assert.deepStrictEqual(ids(L.searchLocal(S, { q: 'beethoven' }, SH)), ['2']);
  assert.deepStrictEqual(ids(L.searchLocal(S, { q: 'кыргыз' }, SH)), ['3']);
  assert.deepStrictEqual(ids(L.searchLocal(S, { q: 'trad jorgo' }, SH)), ['1']);
});
test('searchLocal: filters by shelf, tuning, level', () => {
  assert.deepStrictEqual(ids(L.searchLocal(S, { shelfId: 'a' }, SH)), ['1', '3']);
  assert.deepStrictEqual(ids(L.searchLocal(S, { tuning: DAD, sort: 'az' }, SH)).sort(), ['1', '3', '4']);
  assert.deepStrictEqual(ids(L.searchLocal(S, { level: 'easy', sort: 'az' }, SH)), ['1', '2']);
  assert.deepStrictEqual(ids(L.searchLocal(S, { level: 'hard' }, SH)), ['3']);
});
test('searchLocal: sorts recent (default), az, ease; input not mutated', () => {
  const before = ids(S);
  assert.deepStrictEqual(ids(L.searchLocal(S, {}, SH)), ['2', '4', '1', '3']);
  assert.deepStrictEqual(ids(L.searchLocal(S, { sort: 'az' }, SH)).filter(x => x !== '3'), ['4', '1', '2']); // Cyrillic vs Latin order follows the viewer's locale
  assert.deepStrictEqual(ids(L.searchLocal(S, { sort: 'ease' }, SH)), ['2', '1', '4', '3']);
  assert.deepStrictEqual(ids(S), before);
});

/* ---------- embed ---------- */
test('komuzlab.html embeds core/library.js as <script id="klib"> after the other cores', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
  const src = fs.readFileSync(path.join(__dirname, '..', 'library.js'), 'utf8');
  const i = html.indexOf('<script id="klib">'), h = html.indexOf('<script id="khum">');
  assert.ok(i > h && h > 0);
  assert.ok(html.includes('<script id="klib">\n' + src + '\n</script>'));
});

/* ---------- fold: Cyrillic to Latin, same rules as norm() in supabase/schema.sql ---------- */
test('fold: Kyrgyz Cyrillic and accents fold to one Latin spelling', () => {
  assert.strictEqual(L.fold('Кара Жорго'), 'kara jorgo');
  assert.strictEqual(L.fold('Күү'), 'kuu');
  assert.strictEqual(L.fold('Küü'), 'kuu');
  assert.strictEqual(L.fold('Чоң Ырыс щёлк Юя Цэ ъь й'), 'chon yrys shyolk yuya tse  y');
  const C = [{ id: 'c1', title: 'Кара Жорго' }, { id: 'c2', title: 'Күү' }, { id: 'l1', title: 'Kara Jorgo' }];
  assert.deepStrictEqual(ids(L.searchLocal(C, { q: 'жорго', sort: 'az' }, [])).sort(), ['c1', 'l1']);
  assert.deepStrictEqual(ids(L.searchLocal(C, { q: 'jorgo' }, [])).sort(), ['c1', 'l1']);
  assert.deepStrictEqual(ids(L.searchLocal(C, { q: 'kuu' }, [])), ['c2']);
  assert.strictEqual(L.songKey({ title: 'Кара Жорго', tab: '0 2' }), L.songKey({ title: 'kara jorgo', tab: '0 2' }));
});
test('fold matches norm() in supabase/schema.sql letter by letter', () => {
  const sql = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'supabase', 'schema.sql'), 'utf8');
  const fn = sql.slice(sql.indexOf('create or replace function public.norm'), sql.indexOf('prefix_tsquery'));
  const tr = fn.match(/'([^'a-z]{20,})',\s*'([a-z]{20,})'\)/);
  assert.ok(tr, 'translate(...) found in norm()');
  const from = [...tr[1]], to = [...tr[2]];
  for (let i = 0; i < from.length; i++) {
    assert.strictEqual(to[i] || '', L.fold(from[i]), 'char ' + from[i] + ' at ' + i);
  }
  const reps = [...fn.matchAll(/'([^'\sa-z])', '([a-z]+)'\)/g)];
  assert.strictEqual(reps.length, 14);
  for (const [, c, out] of reps) assert.strictEqual(out, L.fold(c), 'replace ' + c);
});
