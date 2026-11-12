/* KomuzLab score core: the sheet-music model, bar checking and pure editing operations. No DOM.
   Works in Node (module.exports) and in the page (self.KScore).

   Score  = {v:1, tempo, pickup (beats, 0 = none), bars:Bar[]}
   Bar    = {ev:Ev[], ts?:[n,d], key?:fifths, clef?:'treble'|'bass', sec?, repStart?, repEnd?, ending?:1|2, tempo?}
            ts/key/clef/tempo only where they change; bar 0 always has ts, key, clef.
   Ev     = {base:'w'|'h'|'q'|'8'|'16', dots:0|1, tup?:3, rest?:true, ps:[{m, dia, shown?}] (high -> low, [] for rests),
             tie?:true, sl?:true, look?:{slur?, dyn?, ferm?, stacc?, acc?}}
   Cursor = {bar, ev}   ev === bars[bar].ev.length means "end of bar".
   Pitches: m = MIDI, dia = octave*7 + step (C4 = 28), shown = accidental drawn, only where the key signature and
   earlier accidentals in the bar do not already imply it. Beats are quarter notes. Ops never mutate their input. */
(function(root){
'use strict';

const EPS = 1e-9;
const BASE_BEATS = { w: 4, h: 2, q: 1, '8': 0.5, '16': 0.25 };
const VALUES = [['w', 4], ['h', 2], ['q', 1], ['8', 0.5], ['16', 0.25]];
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

/* accidental in effect at the cursor for this staff step: the last one on the same dia earlier in the bar, else the key */
function alterAt(score, cur, dia) {
  const bar = score.bars[cur.bar];
  for (let i = Math.min(cur.ev, bar.ev.length) - 1; i >= 0; i--) {
    const ps = bar.ev[i].ps || [];
    for (let j = ps.length - 1; j >= 0; j--) if (ps[j].dia === dia) return alterOf(ps[j]);
  }
  return keyAlter(ctx(score, cur.bar).key, dia);
}

/* recompute every `shown` from the pitches: a pitch shows its accidental when it differs from what is in effect */
function respell(score) {
  score.bars.forEach((bar, bi) => {
    const key = ctx(score, bi).key, cur = {};
    for (const ev of bar.ev) for (const p of ev.ps || []) {
      const a = alterOf(p), want = p.dia in cur ? cur[p.dia] : keyAlter(key, p.dia);
      if (a !== want) p.shown = a; else delete p.shown;
      cur[p.dia] = a;
    }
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

function remove(score, cur) {
  const s = clone(score), bar = s.bars[cur.bar];
  if (cur.ev < bar.ev.length) {
    bar.ev.splice(cur.ev, 1);
    return { score: respell(s), cur: { bar: cur.bar, ev: cur.ev } };
  }
  if (bar.ev.length) {
    bar.ev.pop();
    return { score: respell(s), cur: { bar: cur.bar, ev: bar.ev.length } };
  }
  if (cur.bar === 0) return { score: s, cur: { bar: 0, ev: 0 } };
  s.bars.splice(cur.bar, 1);
  return { score: respell(s), cur: { bar: cur.bar - 1, ev: s.bars[cur.bar - 1].ev.length } };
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
  if (barIdx > 0) {
    const prev = ctx(s, barIdx - 1);
    for (const k of CTX_KEYS) if (bar[k] != null && JSON.stringify(bar[k]) === JSON.stringify(prev[k])) delete bar[k];
  }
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
   first pass only. Look-only fields are ignored. */
function toMel(score) {
  const mel = [], seen = new Set();
  let sec = null, tied = false;
  for (const bi of playOrder(score)) {
    const bar = score.bars[bi];
    if (bar.sec && !seen.has(bi)) sec = bar.sec;
    seen.add(bi);
    for (const ev of bar.ev) {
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

const KScore = {
  newScore, evBeats, ctx, barCap, barStatus, diaToMidi, alterAt, splitBeats, respell,
  place, addToChord, remove, setLength, setAlter, octave, toggleTie, toggleSlide, setBar, setLook,
  playOrder, toMel, melPrint,
};
if (typeof module !== 'undefined' && module.exports) module.exports = KScore; else root.KScore = KScore;
})(typeof self !== 'undefined' ? self : this);
