/* KomuzLab score core: the sheet-music model, bar checking and pure editing operations. No DOM.
   Works in Node (module.exports) and in the page (self.KScore).

   Score  = {v:1, tempo, pickup (beats, 0 = none), bars:Bar[]}
   Bar    = {ev:Ev[], ts?:[n,d], key?:fifths, clef?:'treble'|'bass', sec?, repStart?, repEnd?, ending?:1|2, tempo?}
            ts/key/clef/tempo only where they change; bar 0 always has ts, key, clef.
   Ev     = {base:'w'|'h'|'q'|'8'|'16'|'32', dots:0|1, tup?:3, rest?:true, ps:[{m, dia, shown?}] (high -> low, [] for rests),
             tie?:true, sl?:true, sec?:string (a section starting on this event, mid-bar),
             look?:{slur?, dyn?, ferm?, stacc?, acc?}}
   Cursor = {bar, ev}   ev === bars[bar].ev.length means "end of bar".
   Pitches: m = MIDI, dia = octave*7 + step (C4 = 28), shown = accidental drawn, only where the key signature and
   earlier accidentals in the bar do not already imply it. Beats are quarter notes. Ops never mutate their input. */
(function(root){
'use strict';

const EPS = 1e-9;
const BASE_BEATS = { w: 4, h: 2, q: 1, '8': 0.5, '16': 0.25, '32': 0.125 };
const VALUES = [['w', 4], ['h', 2], ['q', 1], ['8', 0.5], ['16', 0.25], ['32', 0.125]];
const STEP_SEMI = [0, 2, 4, 5, 7, 9, 11];
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];  // B E A D G C F
const BAR_KEYS = ['ts', 'key', 'clef', 'sec', 'repStart', 'repEnd', 'ending', 'tempo'];
const CTX_KEYS = ['ts', 'key', 'clef', 'tempo'];

const clone = x => structuredClone(x);
const mod7 = n => ((n % 7) + 7) % 7;

function newScore(opts) {
  opts = opts || {};
  const ts = opts.ts || [4, 4], key = opts.key || 0, tempo = opts.tempo || 90;
  return { v: 1, tempo, pickup: opts.pickup || 0, bars: [{ ev: [], ts: ts.slice(), key, clef: opts.clef || 'treble' }] };
}

function evBeats(ev) {
  let b = BASE_BEATS[ev.base] * (ev.dots ? 1.5 : 1);
  if (ev.tup === 3) b = b * 2 / 3;
  return b;
}

/* effective ts/key/clef/tempo at bar i */
function ctx(score, i) {
  const c = { ts: [4, 4], key: 0, clef: 'treble', tempo: score.tempo };
  for (let b = 0; b <= i && b < score.bars.length; b++) {
    const bar = score.bars[b];
    for (const k of CTX_KEYS) if (bar[k] != null) c[k] = k === 'ts' ? bar.ts.slice() : bar[k];
  }
  return c;
}

function barCap(score, i) {
  if (i === 0 && score.pickup > 0) return score.pickup;
  const ts = ctx(score, i).ts;
  return ts[0] * 4 / ts[1];
}

const barUsed = (score, i) => score.bars[i].ev.reduce((a, e) => a + evBeats(e), 0);

function barStatus(score, i) {
  const used = barUsed(score, i), cap = barCap(score, i);
  const mayBeShort = i === score.bars.length - 1 || (i === 0 && score.pickup > 0);
  let state = 'ok';
  if (used > cap + EPS) state = 'over';
  else if (used < cap - EPS && !mayBeShort) state = 'short';
  return { used, cap, state };
}

function diaToMidi(dia, alter) {
  const oct = Math.floor(dia / 7);
  return 12 * (oct + 1) + STEP_SEMI[mod7(dia)] + (alter || 0);
}
const alterOf = p => p.m - diaToMidi(p.dia, 0);

function keyAlter(key, dia) {
  const step = mod7(dia);
  if (key > 0 && SHARP_ORDER.indexOf(step) < key) return 1;
  if (key < 0 && FLAT_ORDER.indexOf(step) < -key) return -1;
  return 0;
}

/* the pitches of bar bi that only continue a tie from the bar before, with the tie chain that follows them in the bar:
   a Set of 'event index:midi'. As on paper, they show no accidental and set none for the rest of the bar. */
function tiedOver(score, bi) {
  const out = new Set(), bar = score.bars[bi], pb = bi > 0 ? score.bars[bi - 1] : null;
  const prev = pb && pb.ev[pb.ev.length - 1];
  let carry = prev && prev.tie && !prev.rest && prev.ps ? prev.ps.map(p => p.m) : [];
  for (let k = 0; k < bar.ev.length && carry.length; k++) {
    const ev = bar.ev[k];
    const hit = ev.rest || !ev.ps ? [] : ev.ps.filter(p => carry.includes(p.m)).map(p => p.m);
    hit.forEach(m => out.add(k + ':' + m));
    carry = ev.tie ? hit : [];
  }
  return out;
}

/* accidental in effect at the cursor for this staff step: the last one on the same dia earlier in the bar, else the key
   (a note tied over from the bar before does not count) */
function alterAt(score, cur, dia) {
  const bar = score.bars[cur.bar], over = tiedOver(score, cur.bar);
  for (let i = Math.min(cur.ev, bar.ev.length) - 1; i >= 0; i--) {
    const ps = bar.ev[i].ps || [];
    for (let j = ps.length - 1; j >= 0; j--) if (ps[j].dia === dia && !over.has(i + ':' + ps[j].m)) return alterOf(ps[j]);
  }
  return keyAlter(ctx(score, cur.bar).key, dia);
}

/* recompute every `shown` from the pitches: a pitch shows its accidental when it differs from what is in effect.
   A note tied over from the bar before shows none and leaves the bar's accidentals as they were. */
function respell(score) {
  score.bars.forEach((bar, bi) => {
    const key = ctx(score, bi).key, cur = {}, over = tiedOver(score, bi);
    bar.ev.forEach((ev, k) => {
      for (const p of ev.ps || []) {
        if (over.has(k + ':' + p.m)) { delete p.shown; continue; }
        const a = alterOf(p), want = p.dia in cur ? cur[p.dia] : keyAlter(key, p.dia);
        if (a !== want) p.shown = a; else delete p.shown;
        cur[p.dia] = a;
      }
    });
  });
  return score;
}

/* beats -> note values, greedy largest-first, a single dot when it is exact; null if not representable */
function splitBeats(beats) {
  const out = [];
  let rem = beats;
  while (rem > EPS) {
    let took = false;
    for (const [base, v] of VALUES) {
      if (Math.abs(rem - v * 1.5) < EPS) { out.push({ base, dots: 1 }); rem = 0; took = true; break; }
      if (v <= rem + EPS) { out.push({ base, dots: 0 }); rem -= v; took = true; break; }
    }
    if (!took) return null;
  }
  return out;
}

const sortPs = ps => ps.sort((a, b) => b.m - a.m);
const pitch = (dia, alter) => ({ m: diaToMidi(dia, alter), dia });
/* index of the event the cursor acts on: the one at cur.ev, or the last one at end of bar; -1 if the bar is empty */
const targetIdx = (score, cur) => {
  const n = score.bars[cur.bar].ev.length;
  return cur.ev < n ? cur.ev : n - 1;
};
const ensureBar = (score, i) => { while (score.bars.length <= i) score.bars.push({ ev: [] }); };
const isFull = (score, i) => Math.abs(barUsed(score, i) - barCap(score, i)) < EPS;

function makeEv(score, cur, o) {
  const ev = { base: o.base, dots: o.dots || 0 };
  if (o.tup === 3) ev.tup = 3;
  if (o.rest) { ev.rest = true; ev.ps = []; }
  else ev.ps = [pitch(o.dia, o.alter != null ? o.alter : alterAt(score, cur, o.dia))];
  return ev;
}

/* cursor at the end of a full bar moves on to the start of the next one */
function advance(score, cur) {
  if (cur.ev === score.bars[cur.bar].ev.length && isFull(score, cur.bar)) {
    ensureBar(score, cur.bar + 1);
    return { bar: cur.bar + 1, ev: 0 };
  }
  return cur;
}

function place(score, cur, o) {
  const s = clone(score);
  let b = cur.bar;
  const bar = s.bars[b];
  // mid-bar: insert before cur.ev, never move anything to other bars
  if (cur.ev < bar.ev.length) {
    bar.ev.splice(cur.ev, 0, makeEv(s, cur, o));
    return { score: respell(s), cur: { bar: b, ev: cur.ev + 1 } };
  }
  let room = barCap(s, b) - barUsed(s, b);
  if (room <= EPS) { // bar already full: start the next one
    ensureBar(s, b + 1);
    return place(s, { bar: b + 1, ev: 0 }, o);
  }
  const ev = makeEv(s, cur, o), d = evBeats(ev);
  const append = () => {
    bar.ev.push(ev);
    return { score: respell(s), cur: advance(s, { bar: b, ev: bar.ev.length }) };
  };
  if (d <= room + EPS || ev.tup) return append();
  // split over bars: [{bar, at, values}]
  const chunks = [];
  let left = d, i = b, at = bar.ev.length;
  while (left > EPS) {
    const exists = i < s.bars.length, nonEmpty = exists && s.bars[i].ev.length > 0;
    const take = i === b ? room : (nonEmpty ? left : Math.min(left, barCap(s, i)));
    const values = splitBeats(take);
    if (!values) return append(); // not writable with plain values: keep it whole (bar goes over)
    chunks.push({ bar: i, at, values });
    left -= take; i++; at = 0;
  }
  const pieces = [];
  for (const c of chunks) {
    ensureBar(s, c.bar);
    const evs = c.values.map(v => {
      const e = clone(ev);
      e.base = v.base; e.dots = v.dots;
      return e;
    });
    s.bars[c.bar].ev.splice(c.at, 0, ...evs);
    evs.forEach((e, k) => pieces.push({ e, bar: c.bar, idx: c.at + k }));
  }
  if (!ev.rest) pieces.slice(0, -1).forEach(p => { p.e.tie = true; });
  const last = pieces[pieces.length - 1];
  return { score: respell(s), cur: advance(s, { bar: last.bar, ev: last.idx + 1 }) };
}

/* apply fn to a clone of the target event; returns {score, cur} (unchanged score clone if no target) */
function editEv(score, cur, fn) {
  const s = clone(score), i = targetIdx(s, cur);
  if (i >= 0) fn(s.bars[cur.bar].ev[i], s, i);
  return { score: respell(s), cur: { bar: cur.bar, ev: cur.ev } };
}

function addToChord(score, cur, o) {
  return editEv(score, cur, (ev, s, i) => {
    const p = pitch(o.dia, o.alter != null ? o.alter : alterAt(score, { bar: cur.bar, ev: i }, o.dia));
    if (ev.rest) { delete ev.rest; ev.ps = []; }
    if (!ev.ps.some(q => q.m === p.m)) ev.ps.push(p);
    sortPs(ev.ps);
  });
}

/* drop ctx keys that equal what is already in effect before bar i */
function dropSame(s, i) {
  if (i <= 0 || i >= s.bars.length) return;
  const prev = ctx(s, i - 1), bar = s.bars[i];
  for (const k of CTX_KEYS) if (bar[k] != null && JSON.stringify(bar[k]) === JSON.stringify(prev[k])) delete bar[k];
}

/* an event's section outlives the event: it moves to the next event in the bar (or the bar, if that event is now
   first), or onto the next bar when it was the last event. A section already there wins. */
function moveSec(s, bi, i, sec) {
  if (sec == null) return;
  const bar = s.bars[bi];
  if (i < bar.ev.length) {
    if (i === 0) { if (bar.sec == null && bar.ev[0].sec == null) bar.sec = sec; }
    else if (bar.ev[i].sec == null) bar.ev[i].sec = sec;
  } else if (bi + 1 < s.bars.length) {
    const next = s.bars[bi + 1];
    if (next.sec == null) next.sec = sec;
  }
}

function remove(score, cur) {
  const s = clone(score), bar = s.bars[cur.bar];
  if (bar.ev.length) {
    const i = cur.ev < bar.ev.length ? cur.ev : bar.ev.length - 1;
    const [gone] = bar.ev.splice(i, 1);
    moveSec(s, cur.bar, i, gone.sec);
    return { score: respell(s), cur: { bar: cur.bar, ev: i } };
  }
  if (cur.bar === 0) return { score: s, cur: { bar: 0, ev: 0 } };
  // empty bar: its settings carry on to the following bar unless that bar sets the same thing
  const next = s.bars[cur.bar + 1];
  if (next) for (const k of BAR_KEYS) if (bar[k] != null && next[k] == null) next[k] = Array.isArray(bar[k]) ? bar[k].slice() : bar[k];
  s.bars.splice(cur.bar, 1);
  dropSame(s, cur.bar);
  return { score: respell(s), cur: { bar: cur.bar - 1, ev: s.bars[cur.bar - 1].ev.length } };
}

/* set (name) or clear (null/'') the section starting at the target event; on a bar's first event (or an empty bar)
   it is the bar's section. Names are kept as typed. */
function setSection(score, cur, name) {
  const s = clone(score), bar = s.bars[cur.bar], i = targetIdx(s, cur);
  const on = name != null && String(name).trim() !== '';
  if (i <= 0) {
    if (on) bar.sec = String(name); else delete bar.sec;
    if (i === 0) delete bar.ev[0].sec;
  } else if (on) bar.ev[i].sec = String(name);
  else delete bar.ev[i].sec;
  return { score: s, cur: { bar: cur.bar, ev: cur.ev } };
}

function setLength(score, cur, o) {
  return editEv(score, cur, ev => {
    ev.base = o.base; ev.dots = o.dots || 0;
    if (o.tup === 3) ev.tup = 3; else delete ev.tup;
  });
}

/* alter the top (melody) pitch of the event */
function setAlter(score, cur, alter) {
  return editEv(score, cur, ev => {
    if (!ev.ps.length) return;
    ev.ps[0].m = diaToMidi(ev.ps[0].dia, alter);
    sortPs(ev.ps);
  });
}

function octave(score, cur, dir) {
  return editEv(score, cur, ev => { for (const p of ev.ps) { p.m += 12 * dir; p.dia += 7 * dir; } });
}

const toggle = k => (score, cur) => editEv(score, cur, ev => {
  if (ev.rest) return;
  if (ev[k]) delete ev[k]; else ev[k] = true;
});
const toggleTie = toggle('tie'), toggleSlide = toggle('sl');

function setLook(score, cur, patch) {
  return editEv(score, cur, ev => {
    const look = Object.assign({}, ev.look);
    for (const k in patch) {
      const v = patch[k];
      if (v == null || v === false || v === '') delete look[k]; else look[k] = v;
    }
    if (Object.keys(look).length) ev.look = look; else delete ev.look;
  });
}

/* change bar settings. ts/key/clef/tempo equal to what is already in effect are not stored (bar 0 always keeps
   ts/key/clef); a null/false/'' value clears the key. Pitches stay; accidentals are re-spelt. */
function setBar(score, barIdx, patch, cur) {
  const s = clone(score), bar = s.bars[barIdx];
  for (const k of BAR_KEYS) {
    if (!(k in patch)) continue;
    const v = patch[k];
    if (v == null || v === false || v === '') {
      if (!(barIdx === 0 && (k === 'ts' || k === 'key' || k === 'clef'))) delete bar[k];
    } else bar[k] = Array.isArray(v) ? v.slice() : v;
  }
  dropSame(s, barIdx);
  return { score: respell(s), cur: cur ? { bar: cur.bar, ev: cur.ev } : undefined };
}

/* bar indices in playing order: repeats played out once, ending:1 bars only on the first pass, ending:2 only on the
   second. A repEnd jumps back to the last repStart (bar 0 if none since the previous repeat). No nesting. */
function playOrder(score) {
  const bars = score.bars, order = [], taken = new Set();
  let i = 0, start = 0, pass = 1, jumpedFrom = -1;
  while (i < bars.length) {
    const bar = bars[i];
    if (pass === 2 && i > jumpedFrom && !bar.ending) { pass = 1; jumpedFrom = -1; start = i; } // repeat done
    if (bar.repStart) start = i;
    if (bar.ending && bar.ending !== pass) { i++; continue; }
    order.push(i);
    if (bar.repEnd && !taken.has(i)) { taken.add(i); jumpedFrom = i; pass = 2; i = start; continue; }
    i++;
  }
  return order;
}

/* score -> the page's unpacked mel: [[pitches high->low], beats, sec|null, slide][] in playing order.
   A tie merges into the next event only when it has the same pitch set (slide then from the last piece); rests
   lengthen the previous event (dropped before the first note); a bar's sec goes on its first sounding event,
   first pass only; an event's own sec wins over the bar's (same rules: first pass only, and on a rest or a merged tie
   continuation it moves on to the next sounding event). A tie is dropped across a repeat jump (the next played bar
   is not the next bar). Look-only fields are ignored. */
function toMel(score) {
  const mel = [], seen = new Set();
  let sec = null, tied = false, prevBi = -1;
  for (const bi of playOrder(score)) {
    const bar = score.bars[bi], first = !seen.has(bi);
    if (bi !== prevBi + 1) tied = false; // repeat jump: a tie never reaches the jumped-to note
    prevBi = bi;
    if (bar.sec && first) sec = bar.sec;
    seen.add(bi);
    for (const ev of bar.ev) {
      if (ev.sec && first) sec = ev.sec;
      const beats = evBeats(ev), last = mel[mel.length - 1];
      if (ev.rest || !ev.ps || !ev.ps.length) {
        if (last) last[1] += beats;
        tied = false;
        continue;
      }
      const ps = ev.ps.map(p => p.m).sort((a, b) => b - a);
      if (tied && last && last[0].length === ps.length && last[0].every((m, k) => m === ps[k])) {
        last[1] += beats;
        last[3] = !!ev.sl;
      } else {
        mel.push([ps, beats, sec, !!ev.sl]);
        sec = null;
      }
      tied = !!ev.tie;
    }
  }
  return mel;
}

/* stable fingerprint of a mel (unpacked [[ps],b,sec,sl] or saved {p,b,sec,sl} form); beats rounded to 1e-6 */
function melPrint(mel) {
  return JSON.stringify(mel.map(e => {
    const [ps, b, sec, sl] = Array.isArray(e) ? e : [e.p, e.b, e.sec, e.sl];
    return [ps.slice().sort((x, y) => y - x), +(+b).toFixed(6), sec == null ? null : String(sec), sl ? 1 : 0];
  }));
}

/* ---------- mel -> score ---------- */
const mod12 = n => ((n % 12) + 12) % 12;
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

/* key signature (fifths, -7..7) whose major/natural-minor scale holds the most of these pitches. Ties go to fewer
   accidentals (then sharps). */
function guessKey(pitches) {
  const hist = new Array(12).fill(0);
  for (const m of pitches || []) hist[mod12(m)]++;
  let best = 0, bestSc = -1;
  for (let a = 0; a <= 7; a++) for (const k of a ? [a, -a] : [0]) {
    const tonic = mod12(7 * k), sc = MAJOR.reduce((s, x) => s + hist[mod12(tonic + x)], 0);
    if (sc > bestSc) { best = k; bestSc = sc; }
  }
  return best;
}

/* MIDI -> {m, dia} spelt in the key: the key's own note when it has one, else a white key natural, else a black
   key as a flat in flat keys and as a sharp otherwise */
function spellIn(m, key) {
  const pc = mod12(m);
  let step = -1, alter = 0;
  for (let s = 0; s < 7 && step < 0; s++) {
    const a = keyAlter(key, s);
    if (mod12(STEP_SEMI[s] + a) === pc) { step = s; alter = a; }
  }
  if (step < 0) {
    step = STEP_SEMI.indexOf(pc);
    if (step < 0) { alter = key < 0 ? -1 : 1; step = STEP_SEMI.indexOf(mod12(pc - alter)); }
  }
  const oct = (m - alter - STEP_SEMI[step]) / 12 - 1;
  return { m, dia: oct * 7 + step };
}

/* lengths in units of 1/48 beat (a dotted 32nd is 9): plain values (dots allowed) and triplet values (sounding 2/3,
   no dots) */
const U = 48;
const PLAIN_U = [], TRIP_U = [];
for (const [base, v] of VALUES) {
  PLAIN_U.push({ u: v * 1.5 * U, base, dots: 1 }, { u: v * U, base, dots: 0 });
  TRIP_U.push({ u: v * U * 2 / 3, base, dots: 0, tup: 3 });
}
/* fewest values summing exactly to n units (longest first); null if there is none. Memoised per table. */
const MIX_U = PLAIN_U.concat(TRIP_U);
const valueMemo = new Map([[PLAIN_U, [[]]], [TRIP_U, [[]]], [MIX_U, [[]]]]);
function unitValues(n, table) {
  const best = valueMemo.get(table);
  for (let i = best.length; i <= n; i++) {
    best[i] = null;
    for (const v of table) {
      if (v.u > i || !best[i - v.u]) continue;
      if (!best[i] || best[i - v.u].length + 1 < best[i].length) best[i] = best[i - v.u].concat(v);
    }
  }
  return best[n] && best[n].slice().sort((a, b) => b.u - a.u);
}
/* beats -> whole units, or null when not on the 1/48 grid */
const toUnits = b => { const u = Math.round(b * U); return Math.abs(u - b * U) < 1e-6 * U && u > 0 ? u : null; };

/* mel ([[pitches high->low], beats, sec|null, slide][]) -> Score. Notes are laid into bars of `ts` (bar 0 holds
   `pickup` beats when > 0); a note crossing bar lines becomes a tie chain (slide on the last piece). Lengths are
   written exactly with plain values down to 32nds, or as triplets when a run of 1/3-beat lengths fills whole beats;
   anything else throws, so the beats never change. A section starting on a bar's first event goes on the bar, one
   starting mid-bar on that event (Ev.sec); bars and time signatures are never changed for it. */
function fromMel(mel, opts) {
  opts = opts || {};
  const ts = (opts.ts || [4, 4]).slice();
  const key = opts.key != null ? opts.key : guessKey(mel.flatMap(e => e[0]));
  const full = toUnits(ts[0] * 4 / ts[1]), pickup = opts.pickup > 0 ? toUnits(opts.pickup) : 0;
  if (!full || pickup == null) throw new Error('bar length not writable in 1/48 beats');
  const bars = [{ ev: [], ts: ts.slice(), key, clef: opts.clef || 'treble' }];
  let cap = pickup || full, pos = 0, tripEnd = -1; // pos: units into the last bar; tripEnd: last index of a triplet run
  const bad = (i, why) => new Error('mel event ' + i + ' (' + mel[i][1] + ' beats): ' + why);
  const bar = () => {
    if (pos >= cap) { bars.push({ ev: [] }); cap = full; pos = 0; }
    return bars[bars.length - 1];
  };

  mel.forEach((e, i) => {
    const [ps, beats, sec, sl] = e, u = toUnits(beats);
    if (u == null) throw bad(i, 'not a whole number of 1/48 beats');
    if (i > tripEnd && u % 3) { // not plain: find the triplet run that fills whole beats from here
      if (bar() && pos % U) throw bad(i, 'triplet run does not start on a beat');
      let acc = 0, j = i;
      for (; j < mel.length; j++) {
        const uj = toUnits(mel[j][1]);
        if (uj == null || uj % 4) throw bad(j, 'not part of a triplet run filling whole beats');
        acc += uj;
        if ((pos + acc) % U === 0) break;
      }
      if (j === mel.length) throw bad(i, 'triplet run does not fill whole beats');
      tripEnd = j;
    }
    const table = i <= tripEnd ? TRIP_U : PLAIN_U;
    const spelt = ps.map(m => spellIn(m, key)).sort((a, b) => b.m - a.m);
    const pieces = [];
    for (let left = u; left > 0;) {
      const b = bar(), take = Math.min(left, cap - pos), vals = unitValues(take, table);
      if (!vals) throw bad(i, 'no note values for ' + take / U + ' beats at a bar line');
      for (const v of vals) {
        const ev = { base: v.base, dots: v.dots, ps: spelt.map(p => ({ m: p.m, dia: p.dia })) };
        if (!spelt.length) ev.rest = true;
        if (v.tup) ev.tup = 3;
        if (sec != null && !pieces.length) { if (b.ev.length) ev.sec = sec; else b.sec = sec; }
        b.ev.push(ev);
        pieces.push(ev);
      }
      pos += take; left -= take;
    }
    pieces.slice(0, -1).forEach(p => { p.tie = true; });
    if (sl) pieces[pieces.length - 1].sl = true;
  });
  return respell({ v: 1, tempo: opts.tempo || 90, pickup: pickup / U, bars });
}

/* ---------- ranges: a contiguous run of events in score order, from position a to b (inclusive) ---------- */
const posCmp = (p, q) => p.bar - q.bar || p.ev - q.ev;

/* [{bar, ev}] of the events from a to b in score order, either order; an end-of-bar position means the bar's last
   event; empty bars hold nothing */
function rangeList(score, a, b) {
  if (!a || !b) return [];
  const fix = p => {
    const bar = Math.max(0, Math.min(p.bar, score.bars.length - 1));
    return { bar, ev: Math.min(p.ev, score.bars[bar].ev.length - 1) };
  };
  let lo = fix(a), hi = fix(b);
  if (posCmp(lo, hi) > 0) [lo, hi] = [hi, lo];
  const out = [];
  for (let bi = lo.bar; bi <= hi.bar; bi++) {
    const n = score.bars[bi].ev.length;
    const from = bi === lo.bar ? Math.max(0, lo.ev) : 0, to = bi === hi.bar ? hi.ev : n - 1;
    for (let k = from; k <= to; k++) out.push({ bar: bi, ev: k });
  }
  return out;
}

/* the event sounding just before position p in score order (bar ends included), or null */
function evBefore(score, p) {
  let bi = p.bar, k = p.ev - 1;
  while (bi >= 0) {
    if (k >= 0 && k < score.bars[bi].ev.length) return score.bars[bi].ev[k];
    bi--;
    if (bi >= 0) k = score.bars[bi].ev.length - 1;
  }
  return null;
}

/* clipboard: {events:[Ev clones], beats, key}. Ties inside the range stay, the tie off the last event goes;
   section markers are not copied. key = the key in effect at the first event (for respelling on paste). */
function copyRange(score, a, b) {
  const list = rangeList(score, a, b);
  const events = list.map(p => {
    const e = clone(score.bars[p.bar].ev[p.ev]);
    delete e.sec;
    return e;
  });
  if (events.length) delete events[events.length - 1].tie;
  return {
    events, beats: events.reduce((t, e) => t + evBeats(e), 0),
    key: list.length ? ctx(score, list[0].bar).key : 0,
  };
}

const restLike = e => {
  const r = { base: e.base, dots: e.dots || 0, rest: true, ps: [] };
  if (e.tup) r.tup = e.tup;
  if (e.sec != null) r.sec = e.sec;
  return r;
};

/* the events from a to b become rests of the same lengths (bars stay full); a tie into the range is dropped */
function clearRange(score, a, b) {
  const s = clone(score), list = rangeList(s, a, b);
  if (!list.length) return { score: s, cur: a ? { bar: a.bar, ev: a.ev } : { bar: 0, ev: 0 } };
  const prev = evBefore(s, list[0]);
  if (prev) delete prev.tie;
  for (const p of list) s.bars[p.bar].ev[p.ev] = restLike(s.bars[p.bar].ev[p.ev]);
  return { score: respell(s), cur: { bar: list[0].bar, ev: list[0].ev } };
}

/* pitches of the events from a to b moved by semis, spelt in each bar's key; ties and rests as they were */
const BLACK = [1, 3, 6, 8, 10];
const sounding = e => e && !e.rest && e.ps && e.ps.length;
const shareNote = (e, f) => sounding(e) && sounding(f) && e.ps.some(p => f.ps.some(q => q.m === p.m));
/* the event right after position p in score order (bar ends included), or null */
function evAfter(score, p) {
  for (let bi = p.bar, k = p.ev + 1; bi < score.bars.length; bi++, k = 0) if (k < score.bars[bi].ev.length) return score.bars[bi].ev[k];
  return null;
}

/* pitches of the events from a to b moved by semis, spelt in each bar's key (in key 0 a black key is a sharp going
   up and a flat going down); rests untouched; ties inside the range kept, a tie across its edges dropped when the
   pitches no longer meet */
function transposeRange(score, a, b, semis) {
  const s = clone(score), list = rangeList(s, a, b);
  for (const p of list) {
    const ev = s.bars[p.bar].ev[p.ev];
    if (!sounding(ev)) continue;
    const key = ctx(s, p.bar).key;
    ev.ps = ev.ps.map(q => {
      const m = q.m + semis;
      return spellIn(m, key === 0 && semis < 0 && BLACK.includes(mod12(m)) ? -1 : key);
    });
    sortPs(ev.ps);
  }
  if (list.length && semis) {
    const first = s.bars[list[0].bar].ev[list[0].ev], lp = list[list.length - 1], last = s.bars[lp.bar].ev[lp.ev];
    const prev = evBefore(s, list[0]), next = evAfter(s, lp);
    if (prev && prev.tie && !shareNote(prev, first)) delete prev.tie;
    if (last.tie && !shareNote(last, next)) delete last.tie;
  }
  return { score: respell(s), cur: a ? { bar: a.bar, ev: a.ev } : { bar: 0, ev: 0 } };
}

/* note values for these beats: plain values, else plain and triplet values; null when there are none */
function valuesFor(beats) {
  const plain = splitBeats(beats);
  if (plain) return plain;
  const u = toUnits(beats), vals = u && unitValues(u, MIX_U);
  return vals ? vals.map(v => (v.tup ? { base: v.base, dots: 0, tup: 3 } : { base: v.base, dots: v.dots })) : null;
}

/* events (tie chain) for `beats` of ev; null when not writable */
function pieceEvs(ev, beats, lastTie) {
  if (Math.abs(beats - evBeats(ev)) < EPS) {
    const e = clone(ev);
    if (lastTie) e.tie = true; else delete e.tie;
    return [e];
  }
  const vals = valuesFor(beats);
  if (!vals) return null;
  return vals.map((v, k) => {
    const e = clone(ev);
    e.base = v.base; e.dots = v.dots;
    if (v.tup) e.tup = 3; else delete e.tup;
    if (k) delete e.sec;
    const tie = k < vals.length - 1 ? !e.rest : lastTie;
    if (tie && !e.rest) e.tie = true; else delete e.tie;
    return e;
  });
}

/* overwrite forward from cur with the clipboard: whatever sounds in [start, start + clip.beats) is replaced (notes
   and rests cut at the span's ends), clip events crossing a bar line become tie chains like place(), bars are
   appended past the end. Pitches keep their sound; when the target key differs from the clipboard's they are spelt
   in the target key. Returns {score, cur after the paste, range:{a, b} of the pasted events}. */
function pasteAt(score, cur, clip) {
  const s = clone(score);
  if (!clip || !clip.events || !clip.events.length) return { score: s, cur: { bar: cur.bar, ev: cur.ev }, range: null };
  let bi = Math.min(cur.bar, s.bars.length - 1);
  const first = s.bars[bi];
  let off = 0;
  for (let k = 0; k < Math.min(cur.ev, first.ev.length); k++) off += evBeats(first.ev[k]);
  if (off >= barCap(s, bi) - EPS) { bi++; off = 0; ensureBar(s, bi); }
  // a tie from the event before the paste start would run into pasted notes (a note cut at the start loses its
  // tie below)
  {
    const evs = s.bars[bi].ev;
    let t = 0, k = 0;
    while (k < evs.length && t + EPS < off) t += evBeats(evs[k++]);
    const before = Math.abs(t - off) < EPS ? evBefore(s, { bar: bi, ev: k }) : null;
    if (before) delete before.tie;
  }

  const queue = clip.events.map(e => {
    const c = clone(e);
    delete c.sec;
    return { ev: c, left: evBeats(c) };
  });
  let rangeA = null, rangeB = null, endCur = null;
  while (queue.length) {
    ensureBar(s, bi);
    const bar = s.bars[bi], cap = barCap(s, bi), key = ctx(s, bi).key;
    // pasted pieces for this bar
    const pasted = [];
    let room = cap - off;
    while (queue.length && room > EPS) {
      const q = queue[0];
      if (q.left <= room + EPS) {
        pasted.push(...(pieceEvs(q.ev, q.left, !!q.ev.tie) || [])); // never more than the bar holds
        room -= q.left;
        queue.shift();
      } else { // crosses the bar line: tied values up to it (triplets too), the rest goes on in the next bar
        const ps = pieceEvs(q.ev, room, !q.ev.rest);
        if (!ps) { // not writable up to the bar line: cut it there, rests where they can be written
          pasted.push(...(pieceEvs(restLike(q.ev), room, false) || []).map(x => { delete x.sec; return x; }));
          queue.shift(); room = 0; continue;
        }
        pasted.push(...ps);
        q.left -= room;
        room = 0;
      }
    }
    if (clip.key != null && clip.key !== key) {
      for (const e of pasted) if (e.ps) { e.ps = e.ps.map(p => spellIn(p.m, key)); sortPs(e.ps); }
    }
    const span = pasted.reduce((t, e) => t + evBeats(e), 0), end = off + span;
    // existing events: keep what lies outside [off, end), cut what straddles its ends
    // existing events: keep what lies outside [off, end); a note cut at the start keeps its head, what is left after
    // the end of a cut note becomes rests (no new attack), and so does the rest of its tie chain
    const head = [], tail = [], secs = [];
    let t = 0, lastOver = null, cutN = 0;
    for (const e of bar.ev) {
      const st = t, en = t + evBeats(e);
      t = en;
      if (en <= off + EPS) { head.push(e); continue; }
      if (st >= end - EPS) { tail.push(e); continue; }
      lastOver = e; cutN = 0;
      if (st < off - EPS) head.push(...(pieceEvs(e, off - st, false) || []));
      else if (e.sec != null) secs.push(e.sec);
      if (en > end + EPS) {
        const tp = pieceEvs(restLike(e), en - end, false);
        if (tp) { tp.forEach(x => delete x.sec); tail.push(...tp); cutN = tp.length; }
      }
    }
    const chainAt = !queue.length && lastOver && lastOver.tie && sounding(lastOver) ? lastOver : null;
    if (secs.length && pasted.length) {
      if (head.length) pasted[0].sec = secs[0];
      else if (bar.sec == null) bar.sec = secs[0];
    }
    bar.ev = head.concat(pasted, tail);
    if (chainAt) { // the cut note's tie chain after the paste: rests
      let pos = { bar: bi, ev: head.length + pasted.length + cutN - 1 }, prev = chainAt;
      for (;;) {
        const nb = pos.ev + 1 < s.bars[pos.bar].ev.length ? { bar: pos.bar, ev: pos.ev + 1 } : (pos.bar + 1 < s.bars.length ? { bar: pos.bar + 1, ev: 0 } : null);
        const ne = nb && s.bars[nb.bar].ev[nb.ev];
        if (!ne || !shareNote(prev, ne)) break;
        s.bars[nb.bar].ev[nb.ev] = restLike(ne);
        if (!ne.tie) break;
        prev = ne; pos = nb;
      }
    }
    if (pasted.length) {
      if (!rangeA) rangeA = { bar: bi, ev: head.length };
      rangeB = { bar: bi, ev: head.length + pasted.length - 1 };
      endCur = { bar: bi, ev: head.length + pasted.length };
    }
    bi++; off = 0;
  }
  return { score: respell(s), cur: endCur, range: { a: rangeA, b: rangeB } };
}

const KScore = {
  rangeList, copyRange, clearRange, transposeRange, pasteAt, spellIn,
  newScore, evBeats, ctx, barCap, barStatus, diaToMidi, alterAt, tiedOver, splitBeats, respell,
  place, addToChord, remove, setLength, setAlter, octave, toggleTie, toggleSlide, setBar, setLook, setSection,
  playOrder, toMel, melPrint, guessKey, fromMel,
};
if (typeof module !== 'undefined' && module.exports) module.exports = KScore; else root.KScore = KScore;
})(typeof self !== 'undefined' ? self : this);
