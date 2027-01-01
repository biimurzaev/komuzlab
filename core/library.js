/* KomuzLab library core: ease score, neck-strip range, shelf rules, guest/account merge and local search. No DOM.
   Works in Node (module.exports) and in the page (self.KLib). Uses KCore (melody.js) and KScore (score.js).
   Song  = the saved song doc: {id, title, artist?, by?, tuning:{1,2,3}, tabTuning?, tab?, mel:[{p,b,sec,sl}] | [[ps],b,sec,sl],
           oct?, chordMode?, ease?, updated, ...}
   Shelf = {id, name, order (0..2), songIds[]}. All ops return new arrays and never mutate their input. */
(function(root){
'use strict';

const MAX_SHELVES = 3;
const EASE_VERSION = 1;
const EASY_BELOW = 3, MEDIUM_BELOW = 6;
const DEFAULT_TUNING = { 1: 52, 2: 57, 3: 50 };
// tried for songs that carry no tuning (built-in melodies); the easiest fit wins
const COMMON_TUNINGS = [DEFAULT_TUNING, { 1: 50, 2: 57, 3: 50 }, { 1: 52, 2: 57, 3: 52 }, { 1: 55, 2: 59, 3: 52 }, { 1: 50, 2: 57, 3: 47 }, { 1: 48, 2: 55, 3: 52 }];
const NO_FIT = 9.9;

const getK = k => k || root.KCore || (typeof require === 'function' ? require('./melody.js') : null);
const getS = () => root.KScore || (typeof require === 'function' ? require('./score.js') : null);

function normTuning(t) {
  if (!t) return null;
  const o = { 1: Number(t[1] != null ? t[1] : t['1']), 2: Number(t[2] != null ? t[2] : t['2']), 3: Number(t[3] != null ? t[3] : t['3']) };
  return [1, 2, 3].every(s => Number.isFinite(o[s])) ? o : null;
}
const sameTuning = (a, b) => { a = normTuning(a); b = normTuning(b); return !!a && !!b && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]; };
/* mel in the unpacked form fitMelody takes: [[pitches], beats, sec, slide] */
function unpack(mel) {
  if (!Array.isArray(mel)) return [];
  return mel.map(e => Array.isArray(e) ? [e[0].slice(), e[1], e[2] || null, !!e[3]] : [(e.p || []).slice(), e.b, e.sec || null, !!e.sl])
    .filter(e => e[0].length);
}
function levelOf(score) { return score < EASY_BELOW ? 'easy' : score < MEDIUM_BELOW ? 'medium' : 'hard'; }

/* fitted tokens of a song in tuning t: from the mel when there is one, else from the stored tab */
function songToks(song, t, K) {
  const mel = unpack(song.mel);
  if (mel.length) {
    // original-octave-first (0, else -1), plus 3% out-of-reach margin for songs > 100 notes
    let r = K.fitMelody(mel, t, { oct: song.oct != null ? song.oct : undefined, chordMode: song.chordMode, secOct: song.secOct, allowMargin: true, fast: true });
    if (!r.toks && song.oct != null) r = K.fitMelody(mel, t, { chordMode: song.chordMode, secOct: song.secOct, allowMargin: true, fast: true });
    return r.toks ? { toks: r.toks, t, oct: r.oct } : null;
  }
  if (song.tab) {
    const toks = K.parseTab(song.tab).toks;
    if (toks.some(K.isNote)) return { toks, t: normTuning(song.tabTuning) || t, oct: 0 };
  }
  return null;
}

/* lower = easier. Features from the fitted tab: position changes per 16 notes, share of notes on string 3 (fretted
   ones count more), highest window, length, fastest note value. */
function scoreToks(toks, K) {
  const notes = toks.filter(K.isNote);
  if (!notes.length) return NO_FIT;
  const n = notes.length;
  const changes = Math.max(0, toks.filter(x => x.pos != null).length - 1);
  const pc16 = changes / n * 16;
  const s3 = notes.filter(x => x.s === 3).length / n, s3f = notes.filter(x => x.s === 3 && x.f > 0).length / n;
  const hiW = Math.max(0, ...notes.filter(x => x.f > 0 || (x.extra || []).some(e => e.f > 0)).map(x => x.w));
  const minD = Math.min(...notes.map(x => x.d || 1));
  const score = 1.0 * pc16
    + 2 * s3 + 6 * s3f
    + 0.10 * Math.max(0, hiW - 2)
    + 0.8 * Math.max(0, Math.log2(n / 16))
    + (minD < 0.5 - 1e-9 ? 1 : 0);
  return Math.round(score * 100) / 100;
}

/* ease(song, KCore, {tuning?, tunings?}) -> {score, level, version, tuning, oct} */
function ease(song, KC, opts) {
  const K = getK(KC); opts = opts || {};
  const own = normTuning(opts.tuning) || normTuning(song.tuning);
  let cands = own ? [own] : (opts.tunings || []).map(normTuning).filter(Boolean);
  if (!own && !cands.length) {
    const mel = unpack(song.mel);
    if (mel.length && typeof K.recommendTunings === 'function') {
      try {
        const recs = K.recommendTunings(mel, { limit: 3, closest: false, allowMargin: true });
        cands = recs.map(x => normTuning(x.t)).filter(Boolean);
      } catch (e) { cands = []; }
    }
    if (!cands.length) cands = COMMON_TUNINGS.map(normTuning).filter(Boolean);
  }
  let best = null;
  for (const t of cands) {
    const f = songToks(song, t, K);
    const score = f ? scoreToks(f.toks, K) : NO_FIT;
    const oct = f && f.oct != null ? f.oct : 99;
    const isZero = oct === 0 ? 0 : 1;
    if (!best || (f && !best.fit) || (!!f === best.fit && (isZero < best.isZero || (isZero === best.isZero && score < best.score)))) {
      best = { score, t, oct, isZero, fit: !!f };
    }
  }
  const score = best ? best.score : NO_FIT;
  return { score, level: levelOf(score), version: EASE_VERSION, tuning: best ? best.t : null, oct: best && best.oct !== 99 ? best.oct : 0 };
}

/* strip(song, tuning) -> {lo, hi}: the song's lowest and highest note as semitones above the lowest open string
   (for the mini neck); null when nothing fits */
function strip(song, tuning, KC) {
  const K = getK(KC);
  const t = normTuning(tuning) || normTuning(song.tuning) || DEFAULT_TUNING;
  const f = songToks(song, t, K);
  if (!f) return null;
  const base = Math.min(f.t[1], f.t[2], f.t[3]);
  let lo = Infinity, hi = -Infinity, w = 2;
  for (const k of f.toks) {
    if (k.pos != null) { w = k.pos; continue; }
    if (!K.isNote(k)) continue;
    for (const nn of [k, ...(k.extra || [])]) { const p = K.pitchOf(f.t, nn, k.w || w) - base; if (p < lo) lo = p; if (p > hi) hi = p; }
  }
  return lo === Infinity ? null : { lo, hi };
}

/* ---------- shelves ---------- */
let seq = 0;
const newId = p => (p || 'sh') + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);
const reorder = list => list.map((s, i) => ({ ...s, order: i, songIds: s.songIds.slice() }));
const sorted = shelves => (shelves || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0));
const cleanName = (name, fallback) => String(name == null ? '' : name).trim().slice(0, 40) || fallback;

function newShelves() { return [{ id: newId(), name: 'My songs', order: 0, songIds: [] }]; }
function addShelf(shelves, name) {
  const list = sorted(shelves);
  if (list.length >= MAX_SHELVES) throw new Error('MAX_SHELVES');
  return reorder([...list, { id: newId(), name: cleanName(name, 'Shelf ' + (list.length + 1)), songIds: [] }]);
}
function renameShelf(shelves, id, name) {
  return reorder(sorted(shelves).map(s => s.id === id ? { ...s, name: cleanName(name, s.name) } : s));
}
function moveShelf(shelves, id, toIndex) {
  const list = sorted(shelves), i = list.findIndex(s => s.id === id);
  if (i < 0) return reorder(list);
  const [s] = list.splice(i, 1);
  list.splice(Math.max(0, Math.min(list.length, toIndex)), 0, s);
  return reorder(list);
}
/* the songs stay in the library; only the shelf goes */
function deleteShelf(shelves, id) {
  const list = sorted(shelves);
  if (list.length <= 1 && list.some(s => s.id === id)) throw new Error('LAST_SHELF');
  return reorder(list.filter(s => s.id !== id));
}
function setSongShelves(shelves, songId, shelfIds) {
  const want = new Set(shelfIds || []);
  return reorder(sorted(shelves).map(s => {
    const ids = s.songIds.filter(x => x !== songId);
    if (want.has(s.id)) ids.push(songId);
    return { ...s, songIds: ids };
  }));
}

/* ---------- merge (guest library into the account) ---------- */
/* fold: one spelling for search and dedupe. Kyrgyz/Russian Cyrillic is written in Latin letters first ("Кара Жорго"
   -> "kara jorgo", "Күү" -> "kuu"), then accents go ("Küü" -> "kuu"). Same rules as norm() in supabase/schema.sql. */
const CYR_MULTI = { 'ё': 'yo', 'ч': 'ch', 'ш': 'sh', 'щ': 'sh', 'ю': 'yu', 'я': 'ya', 'ц': 'ts' };
const CYR_FROM = 'абвгдежзийклмнңоөпрстуүфхыэъь', CYR_TO = 'abvgdejziyklmnnooprstuufhye';
const CYR_RE = new RegExp('[' + Object.keys(CYR_MULTI).join('') + CYR_FROM + ']', 'g');
const fold = s => String(s || '').toLowerCase()
  .replace(CYR_RE, c => CYR_MULTI[c] || CYR_TO[CYR_FROM.indexOf(c)] || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function songKey(s) {
  const title = fold(s.title).trim();
  const mel = unpack(s.mel);
  const KS = getS();
  return title + '\n' + (mel.length && KS ? KS.melPrint(mel) : 'tab:' + String(s.tab || '').trim());
}
const favKey = f => typeof f === 'string' ? f : (f && (f.songId || f.fromId || f.id)) || JSON.stringify(f);

/* merge(local, account) -> {songs, shelves, favs, summary:{added, merged, moved:[names], note, text}}
   Songs dedupe by id or by title (case-insensitive) + note print; the account's id is kept, the newer content wins.
   Shelves dedupe by name; more than 3 -> the extra shelves' songs go onto the account's first shelf. */
function merge(local, account) {
  local = local || {}; account = account || {};
  const songs = [], byId = new Map(), byKey = new Map(), idMap = new Map();
  const put = s => { songs.push(s); byId.set(s.id, songs.length - 1); byKey.set(songKey(s), songs.length - 1); };
  (account.songs || []).forEach(s => put({ ...s, id: s.id != null ? s.id : newId('s') }));
  let added = 0, merged = 0;
  for (const s0 of local.songs || []) {
    const s = { ...s0, id: s0.id != null ? s0.id : newId('s') };
    let i = byId.has(s.id) ? byId.get(s.id) : byKey.get(songKey(s));
    if (i == null) { put(s); added++; idMap.set(s0.id, s.id); continue; }
    const a = songs[i];
    if ((s.updated || 0) > (a.updated || 0)) { songs[i] = { ...s, id: a.id }; byKey.set(songKey(songs[i]), i); }
    idMap.set(s0.id, a.id); merged++;
  }
  const mapIds = ids => [...new Set((ids || []).map(x => idMap.has(x) ? idMap.get(x) : x))];

  let shelves = sorted(account.shelves).map(s => ({ ...s, songIds: (s.songIds || []).slice() }));
  const nameKey = n => String(n || '').trim().toLowerCase();
  for (const ls of sorted(local.shelves)) {
    const ids = mapIds(ls.songIds);
    const same = shelves.find(s => nameKey(s.name) === nameKey(ls.name));
    if (same) { same.songIds = [...new Set([...same.songIds, ...ids])]; continue; }
    const id = shelves.some(s => s.id === ls.id) ? newId() : ls.id;
    shelves.push({ ...ls, id, songIds: ids });
  }
  if (!shelves.length) shelves = newShelves();
  const moved = [];
  if (shelves.length > MAX_SHELVES) {
    const extra = shelves.splice(MAX_SHELVES);
    for (const s of extra) {
      const fresh = s.songIds.filter(x => !shelves[0].songIds.includes(x));
      if (fresh.length) { moved.push(s.name); shelves[0].songIds = [...shelves[0].songIds, ...fresh]; }
    }
  }
  shelves = reorder(shelves);

  const favs = [], seen = new Set();
  const mapFav = f => { const k = favKey(f); if (!idMap.has(k) || idMap.get(k) === k) return f;
    const to = idMap.get(k); return typeof f === 'string' ? to : { ...f, ...(f.songId != null ? { songId: to } : f.fromId != null ? { fromId: to } : { id: to }) }; };
  for (const f of [...(account.favs || []), ...(local.favs || []).map(mapFav)]) { const k = favKey(f); if (!seen.has(k)) { seen.add(k); favs.push(f); } }

  const q = n => '"' + n + '"';
  const note = moved.length ? 'Only ' + MAX_SHELVES + ' shelves fit: the songs from ' + moved.map(q).join(', ') + ' are now on ' + q(shelves[0].name) + '.' : '';
  const text = added ? 'Added ' + added + ' song' + (added === 1 ? '' : 's') + ' from this device' : '';
  return { songs, shelves, favs, summary: { added, merged, moved, note, text } };
}

/* ---------- songs file (.json) ---------- */
const FILE_KEYS = ['title', 'tuning', 'chords', 'chordPins', 'tab', 'tabTuning', 'mel', 'oct', 'secOct', 'chordMode', 'updated', 'tempo', 'by', 'desc', 'swing', 'score', 'scorePrint', 'pickup', 'ts', 'ease'];
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
function fileSong(d) {
  if (!isObj(d) || typeof d.id !== 'string' || !/^[\w-]{1,80}$/.test(d.id) || !isObj(d.data)) return null;
  const s = d.data, mel = s.mel == null ? [] : s.mel;
  if (typeof s.title !== 'string' || !s.title.trim() || !normTuning(s.tuning) || (s.tabTuning != null && !normTuning(s.tabTuning))) return null;
  if (!Array.isArray(mel) || !mel.every(e => isObj(e) && Number.isFinite(e.b) && (e.p == null || (Array.isArray(e.p) && e.p.every(Number.isFinite))))) return null;
  if (['tab', 'chords', 'by', 'desc'].some(k => s[k] != null && typeof s[k] !== 'string')) return null;
  if (!mel.length && !String(s.tab || '').trim()) return null;
  const out = { id: d.id };
  for (const k of FILE_KEYS) if (s[k] !== undefined) out[k] = s[k];
  return out;
}
/* importFile(text, {songs, shelves}) -> {songs, shelves, text}; throws when the file holds no usable song.
   The file: {docs:[{id, data}]}, one doc per song and an optional 'shelves' doc ({list}). Merged with merge() above;
   a different song whose title is taken gets " (2)", since saving finds songs by title. The library passed in is not changed. */
function importFile(text, cur) {
  const wrong = 'This is not a KomuzLab songs file, or it is damaged. Nothing was changed.';
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error(wrong); }
  if (!isObj(j) || !Array.isArray(j.docs)) throw new Error(wrong);
  const docs = j.docs.filter(d => !(isObj(d) && d.id === 'shelves')), songs = docs.map(fileSong).filter(Boolean);
  if (!songs.length) throw new Error(wrong);
  const ids = new Set(songs.map(s => s.id)), sd = j.docs.find(d => isObj(d) && d.id === 'shelves');
  const list = isObj(sd) && isObj(sd.data) && Array.isArray(sd.data.list) ? sd.data.list : [];
  const shelves = list.filter(s => isObj(s) && typeof s.id === 'string' && s.id && Array.isArray(s.songIds))
    .map(s => ({ id: s.id, name: cleanName(s.name, 'Shelf'), order: Number(s.order) || 0, songIds: s.songIds.filter(x => ids.has(x)) })).filter(s => s.songIds.length);
  const was = new Map(cur.songs.map(s => [s.id, s])), m = merge({ songs, shelves }, cur);
  const low = s => String(s.title || '').toLowerCase(), used = new Set(cur.songs.map(low));
  for (const s of m.songs) { if (was.has(s.id)) continue;
    const base = s.title; let k = 2; while (used.has(low(s))) s.title = base + ' (' + k++ + ')';
    used.add(low(s)); }
  const n = (x, one, many) => x + ' ' + (x === 1 ? one : many || one + 's'), { added, merged, moved, note } = m.summary;
  const updated = m.songs.filter(s => was.has(s.id) && (s.updated || 0) > (was.get(s.id).updated || 0)).length, bad = docs.length - songs.length;
  const out = [added && 'Added ' + n(added, 'song') + '.', updated && 'Updated ' + n(updated, 'song') + '.',
    !added && !updated && 'Nothing new: ' + n(merged, 'song was', 'songs were') + ' already here.',
    ...shelves.filter(s => !moved.includes(s.name)).map(s => s.name + ' shelf: ' + n(s.songIds.length, 'song') + '.'),
    note, bad && n(bad, 'entry', 'entries') + ' could not be read.'];
  return { songs: m.songs, shelves: m.shelves, text: out.filter(Boolean).join(' ') };
}

/* ---------- local search ---------- */
const easeCache = typeof WeakMap === 'function' ? new WeakMap() : null;
function easeOf(s) {
  if (typeof s.ease === 'number' && (s.easeVersion == null || s.easeVersion === EASE_VERSION)) return s.ease;
  if (s.ease && typeof s.ease.score === 'number' && s.ease.version === EASE_VERSION) return s.ease.score;
  if (easeCache && easeCache.has(s)) return easeCache.get(s);
  let v = null;
  try { v = ease(s).score; } catch (e) { v = null; }
  if (easeCache) easeCache.set(s, v);
  return v;
}
/* searchLocal(songs, {q, shelfId, tuning, level, sort:'recent'|'az'|'ease'}, shelves) -> songs */
function searchLocal(songs, opts, shelves) {
  opts = opts || {};
  let out = (songs || []).slice();
  const words = fold(opts.q).split(/\s+/).filter(Boolean);
  if (words.length) out = out.filter(s => { const hay = fold([s.title, s.artist, s.by].join(' ')); return words.every(w => hay.includes(w)); });
  if (opts.shelfId) {
    const sh = (shelves || []).find(x => x.id === opts.shelfId), ids = new Set(sh ? sh.songIds : []);
    out = out.filter(s => ids.has(s.id));
  }
  if (opts.tuning) out = out.filter(s => sameTuning(s.tuning, opts.tuning));
  if (opts.level) out = out.filter(s => { const e = easeOf(s); return e != null && levelOf(e) === opts.level; });
  const sort = opts.sort || 'recent';
  if (sort === 'az') out.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base' }));
  else if (sort === 'ease') out.sort((a, b) => { const x = easeOf(a), y = easeOf(b); return (x == null) - (y == null) || (x || 0) - (y || 0); });
  else out.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  return out;
}

const KLib = { MAX_SHELVES, EASE_VERSION, DEFAULT_TUNING, COMMON_TUNINGS, normTuning, sameTuning, levelOf, ease, strip,
  newShelves, addShelf, renameShelf, moveShelf, deleteShelf, setSongShelves, merge, importFile, songKey, searchLocal, fold };
if (typeof module !== 'undefined' && module.exports) module.exports = KLib; else root.KLib = KLib;
})(typeof self !== 'undefined' ? self : this);
