/* KomuzLab hum core: humming -> notes. No DOM.
   Works in Node (module.exports) and in the page (self.KHum).

   tapTempo(timesMs) -> bpm|null       >= 4 taps in the current run (a gap > 2000 ms starts a new run); mean interval of
                                        the last <= 8 taps; clamped 30..240; rounded.
   pitchFrames(pcm, sr, {hop, win, fmin, fmax}) -> [{t, f|null, clarity, rms}]
                                        YIN (cumulative mean normalised difference, parabolic interpolation). t = window
                                        centre (s); clarity = YIN aperiodicity at the chosen lag (0 = perfectly periodic);
                                        rms over the central 20 ms of the window (sharper in time than the window).
   segment(frames, {minNote, jump, gateRms, clarityMax, gap, dip}) -> [{t0, t1, midi}]
                                        voiced = clear enough and above the level gate (default: 10 % of the loud
                                        level); 5-frame median smoothing; a run ends on an unvoiced gap >= `gap` (0.03 s); inside
                                        a run a note splits on a pitch jump > `jump` semitones held >= minNote, or on a
                                        deep level dip (re-articulated repeated note). Short gliding pieces (scoops,
                                        fall-offs) join the note they lead into / out of; other pieces < minNote join a
                                        legato neighbour or are dropped. Neighbouring notes of the same pitch (+-0.5 st) less than
                                        `join` (0.08 s) apart with no level dip between them are one note broken by a
                                        clarity glitch (click bleed) and are joined. midi = median (float) of the note's own frames.
   quantize(segs, {bpm, ts, startT, unit, latencyMs, snapKey}) -> mel  ([[midi], beats, null, false][])
                                        beat 0 = startT (+ latency); onsets/ends rounded to `unit` beats (0.25 sixteenths,
                                        0.5 "simpler rhythm"); a note up to half a beat early snaps onto beat 0; notes
                                        before beat -1 are dropped; rests lengthen the previous note, leading rests are
                                        dropped; two notes on one grid point -> the longer one stays. snapKey (default off): see snapToKey.
   chooseOctave(mel, tuning) -> semitone shift (multiple of 12) that best fits the playable range
                                        (lowest open string .. string 2 + 12): 0 when the take already fits; else least beats*semitones outside, then the
                                        mean pitch nearest a point 40 % up the range, then the smallest shift.
   grid(segs, opts) -> {mel, startBeat} what quantize does, plus the grid beat of the first note. Cheap: the preview
                                        re-quantises a take's cached segs with it (Simpler rhythm, Snap to key).
   downsample(pcm, sr, to) -> {pcm, sr} windowed-sinc low-pass and resample to `to` Hz (16000); sample n stays at
                                        time n / to. A take already at or below `to` is returned as it is.
   downsampleLen(n, sr, to), downsampleRange(pcm, sr, to, out, i0, i1) -> the same in slices: fills out[i0 .. i1-1].
   framesRange(pcm, sr, k0, k1, o) -> the frames k0 .. k1-1 of pitchFrames(pcm, sr, o), computed from that slice only
                                        (for analysing a long take in pieces without blocking); frameCount(n, sr, o).
   analyze(pcm, sr, opts) -> {mel, bpm, startBeat, octave, segs}
                                        all of the above; startBeat = grid beat of the first note (negative = pickup);
                                        the octave shift is applied only when opts.tuning is given. */
(function(root){
'use strict';

function tapTempo(times) {
  if (!times || times.length < 4) return null;
  let s = times.length - 1;
  while (s > 0 && times[s] - times[s - 1] <= 2000) s--;
  const run = times.slice(s).slice(-8);
  if (run.length < 4) return null;
  const mean = (run[run.length - 1] - run[0]) / (run.length - 1);
  if (!(mean > 0)) return null;
  return Math.round(Math.min(240, Math.max(30, 60000 / mean)));
}

function pitchFrames(pcm, sr, o) {
  o = o || {};
  const hop = Math.max(1, Math.round((o.hop || 0.01) * sr)), W = Math.round((o.win || 0.04) * sr);
  const tMin = Math.max(2, Math.floor(sr / (o.fmax || 1000))), tMax = Math.ceil(sr / (o.fmin || 70));
  const L = W - tMax, TH = 0.15;
  if (L < 16) throw new Error('window too short for fmin');
  const R = Math.max(1, Math.round(0.01 * sr)); // half of the 20 ms rms span
  const d = new Float64Array(tMax + 2), out = [];
  for (let s = 0; s + W <= pcm.length; s += hop) {
    const c = s + (W >> 1);
    let e = 0;
    for (let i = c - R; i < c + R; i++) e += pcm[i] * pcm[i];
    const rms = Math.sqrt(e / (2 * R)), t = c / sr;
    let en = 0;
    for (let j = 0; j < W; j++) en += pcm[s + j] * pcm[s + j];
    if (en < 1e-10 * W) { out.push({ t, f: null, clarity: 1, rms }); continue; }
    // difference function
    for (let tau = 1; tau <= tMax; tau++) {
      let acc = 0;
      for (let j = 0; j < L; j++) { const x = pcm[s + j] - pcm[s + j + tau]; acc += x * x; }
      d[tau] = acc;
    }
    // cumulative mean normalised difference (in place)
    d[0] = 1;
    let run = 0;
    for (let tau = 1; tau <= tMax; tau++) { run += d[tau]; d[tau] = run > 0 ? d[tau] * tau / run : 1; }
    let best = -1;
    for (let tau = tMin; tau <= tMax; tau++) {
      if (d[tau] < TH) { while (tau + 1 <= tMax && d[tau + 1] < d[tau]) tau++; best = tau; break; }
    }
    if (best < 0) { best = tMin; for (let tau = tMin; tau <= tMax; tau++) if (d[tau] < d[best]) best = tau; }
    let tau = best;
    if (best > tMin && best < tMax) {
      const a = d[best - 1], b = d[best], g = d[best + 1], den = a - 2 * b + g;
      if (den > 0) tau = best + 0.5 * (a - g) / den;
    }
    const clarity = Math.max(0, d[best]);
    out.push({ t, f: clarity < 0.6 && best > tMin && best < tMax ? sr / tau : null, clarity, rms });
  }
  return out;
}

const frameGeo = (sr, o) => { o = o || {}; return { hop: Math.max(1, Math.round((o.hop || 0.01) * sr)), W: Math.round((o.win || 0.04) * sr) }; };
function frameCount(n, sr, o) { const g = frameGeo(sr, o); return n < g.W ? 0 : Math.floor((n - g.W) / g.hop) + 1; }
function framesRange(pcm, sr, k0, k1, o) {
  const g = frameGeo(sr, o), total = frameCount(pcm.length, sr, o);
  k0 = Math.max(0, k0); k1 = Math.min(total, k1);
  if (k1 <= k0) return [];
  const a = k0 * g.hop, out = pitchFrames(pcm.subarray(a, (k1 - 1) * g.hop + g.W), sr, o);
  // frame centres are whole samples: the same t as in one pass over the whole take
  for (let i = 0; i < out.length; i++) out[i].t = (a + i * g.hop + (g.W >> 1)) / sr;
  return out;
}

function downsampleLen(n, sr, to) { to = to || 16000; return sr > to ? Math.floor(n / (sr / to)) : n; }
function downsample(pcm, sr, to) {
  to = to || 16000;
  if (!(sr > to)) return { pcm, sr };
  const out = new Float32Array(downsampleLen(pcm.length, sr, to));
  return { pcm: downsampleRange(pcm, sr, to, out, 0, out.length), sr: to };
}
/* output samples i0 .. i1-1 of downsample(pcm, sr, to), written into out (length downsampleLen): the same numbers as
   one pass, so a long take can be resampled in short slices without blocking */
function downsampleRange(pcm, sr, to, out, i0, i1) {
  to = to || 16000;
  const r = sr / to, H = Math.ceil(8 * r), fc = 0.92 / r; // cut-off a little under the new Nyquist, in cycles per input sample * 2
  i0 = Math.max(0, i0); i1 = Math.min(out.length, i1);
  for (let i = i0; i < i1; i++) {
    const c = i * r, j0 = Math.max(0, Math.ceil(c - H)), j1 = Math.min(pcm.length - 1, Math.floor(c + H));
    let acc = 0, wsum = 0;
    for (let j = j0; j <= j1; j++) {
      const x = j - c, px = Math.PI * x * fc;
      const w = (Math.abs(px) < 1e-9 ? 1 : Math.sin(px) / px) * (0.5 + 0.5 * Math.cos(Math.PI * x / (H + 1)));
      acc += pcm[j] * w; wsum += w;
    }
    out[i] = wsum ? acc / wsum : 0;
  }
  return out;
}

const median = a => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const toMidi = f => 69 + 12 * Math.log2(f / 440);

function segment(frames, o) {
  o = o || {};
  const minNote = o.minNote != null ? o.minNote : 0.08, jump = o.jump != null ? o.jump : 0.75;
  const clarityMax = o.clarityMax != null ? o.clarityMax : 0.2, gapS = o.gap != null ? o.gap : 0.03;
  const dipRatio = o.dip != null ? o.dip : 0.35, joinS = o.join != null ? o.join : 0.08;
  const n = frames.length;
  if (!n) return [];
  const hop = n > 1 ? (frames[n - 1].t - frames[0].t) / (n - 1) : 0.01;
  let gate = o.gateRms;
  if (gate == null) {
    const r = frames.map(f => f.rms).sort((a, b) => a - b);
    gate = Math.max(0.002, 0.1 * r[Math.min(r.length - 1, Math.floor(r.length * 0.95))]);
  }
  const voiced = frames.map(f => !!f.f && f.clarity <= clarityMax && f.rms >= gate);
  const kNote = Math.max(1, Math.round(minNote / hop)), kGap = Math.max(1, Math.round(gapS / hop));

  // runs of voiced frames (gaps shorter than kGap bridged)
  const runs = [];
  for (let i = 0; i < n;) {
    if (!voiced[i]) { i++; continue; }
    const idx = [i];
    let j = i + 1, miss = 0;
    for (; j < n; j++) {
      if (voiced[j]) { idx.push(j); miss = 0; } else if (++miss >= kGap) break;
    }
    runs.push(idx);
    i = j;
  }

  const items = []; // {i0, i1 (frame indices, inclusive), core (smoothed midi of the note itself)}
  for (const idx of runs) {
    if (idx.length < 2) continue;
    const raw = idx.map(i => toMidi(frames[i].f));
    // octave-error repair: a frame an octave off the run's local median is folded back
    const m = raw.map((v, k) => {
      const ctx = median(raw.slice(Math.max(0, k - 5), k + 6));
      const off = Math.round((v - ctx) / 12) * 12;
      return Math.abs(v - off - ctx) < 1.5 ? v - off : v;
    }).map((v, k, a) => median(a.slice(Math.max(0, k - 2), k + 3)));
    const rms = idx.map(i => frames[i].rms);

    // pitch splits
    let pieces = [];
    // reference = median of the last 0.3 s of the note: longer than one vibrato cycle (>= ~3.5 Hz), so crests of a
    // wide vibrato never read as a jump
    const refN = Math.max(2, Math.round(0.3 / hop));
    let s = 0;
    for (let j = 1; j < m.length; j++) {
      const ref = median(m.slice(Math.max(s, j - refN), j));
      const dv = m[j] - ref;
      if (Math.abs(dv) <= jump) continue;
      if (j + kNote > m.length) break;
      let ok = true;
      for (let q = j; q < j + kNote; q++) if (Math.abs(m[q] - ref) <= jump || Math.sign(m[q] - ref) !== Math.sign(dv)) { ok = false; break; }
      if (ok) { pieces.push([s, j]); s = j; }
    }
    pieces.push([s, m.length]);

    // level-dip splits inside a piece (a repeated note re-articulated without a full gap)
    const win = Math.max(2, Math.round(0.15 / hop));
    pieces = pieces.flatMap(([a, b]) => {
      const cut = [];
      let from = a;
      for (let j = a + 1; j < b - 1; j++) {
        if (!(rms[j] <= rms[j - 1] && rms[j] <= rms[j + 1])) continue;
        let pl = 0, pr = 0;
        for (let q = Math.max(from, j - win); q < j; q++) pl = Math.max(pl, rms[q]);
        for (let q = j + 1; q < Math.min(b, j + win); q++) pr = Math.max(pr, rms[q]);
        if (rms[j] < dipRatio * Math.min(pl, pr) && j - from >= kNote && b - j >= kNote) { cut.push([from, j]); from = j; }
      }
      cut.push([from, b]);
      return cut;
    });

    // pieces -> notes; core frames keep the pitch of the note itself (scoops excluded)
    let notes = pieces.map(([a, b]) => ({ a, b, core: m.slice(a, b) }));
    const len = p => p.b - p.a, range = p => Math.max(...p.core) - Math.min(...p.core);
    const glideShort = Math.round(0.16 / hop);
    let changed = true;
    while (changed && notes.length > 1) {
      changed = false;
      for (let k = 0; k < notes.length; k++) {
        const p = notes[k], nx = notes[k + 1], pv = notes[k - 1];
        const isGlide = len(p) <= glideShort && range(p) > 0.5;
        // wide vibrato cut into half cycles: a short piece between two pieces of one pitch, within 1.6 st of them,
        // is the same note swinging (all three join, every frame counts for the pitch); a short piece at either end
        // of a run next to such a note is its last/first swing
        if (pv && nx && len(p) <= glideShort && Math.abs(median(pv.core) - median(nx.core)) < 0.5 &&
          Math.abs(median(p.core) - median(pv.core)) < 1.6) {
          pv.b = nx.b; pv.core = pv.core.concat(p.core, nx.core); pv.vib = true; notes.splice(k, 2); changed = true; break;
        }
        const nb = !nx ? pv : !pv ? nx : null;
        if (nb && nb.vib && len(p) <= Math.round(0.25 / hop) && Math.abs(median(p.core) - median(nb.core)) < 1.6) {
          if (nb === pv) { pv.b = p.b; pv.core = pv.core.concat(p.core); } else { nx.a = p.a; nx.core = p.core.concat(nx.core); }
          notes.splice(k, 1); changed = true; break;
        }
        // scoop into the next note
        if (nx && isGlide && Math.abs(p.core[p.core.length - 1] - median(nx.core)) < 1.2) { nx.a = p.a; notes.splice(k, 1); changed = true; break; }
        // fall-off out of the previous note
        if (pv && isGlide && Math.abs(p.core[0] - median(pv.core)) < 1.2) { pv.b = p.b; notes.splice(k, 1); changed = true; break; }
        if (len(p) < kNote) {
          const tgt = !pv ? nx : !nx ? pv : Math.abs(median(pv.core) - median(p.core)) <= Math.abs(median(nx.core) - median(p.core)) ? pv : nx;
          if (tgt === nx) nx.a = p.a; else pv.b = p.b;
          notes.splice(k, 1); changed = true; break;
        }
      }
    }
    for (const p of notes) items.push({ i0: idx[p.a], i1: idx[p.b - 1], core: p.core });
  }

  // re-join a note broken by a clarity glitch (click bleed, a rough frame): same pitch, gap < joinS and no level dip
  // between them (a re-sung repeated note always dips: a silence or a re-attack)
  const win = Math.max(2, Math.round(0.15 / hop));
  const peak = (a, b) => { let p = 0; for (let i = Math.max(0, a); i <= Math.min(n - 1, b); i++) p = Math.max(p, frames[i].rms); return p; };
  for (let k = 0; k + 1 < items.length;) {
    const A = items[k], B = items[k + 1];
    const gapT = frames[B.i0].t - frames[A.i1].t;
    let low = Infinity;
    for (let i = A.i1; i <= B.i0; i++) low = Math.min(low, frames[i].rms);
    const ref = Math.min(peak(A.i1 - win, A.i1), peak(B.i0, B.i0 + win));
    if (gapT < joinS && Math.abs(median(A.core) - median(B.core)) <= 0.5 && low >= dipRatio * ref) {
      A.i1 = B.i1; A.core = A.core.concat(B.core); items.splice(k + 1, 1);
    } else k++;
  }
  const segs = [];
  for (const p of items) {
    const t0 = frames[p.i0].t, t1 = frames[p.i1].t;
    if (t1 - t0 < minNote) continue;
    segs.push({ t0, t1, midi: median(p.core) });
  }
  return segs;
}

function grid(segs, o) {
  o = o || {};
  const spb = 60 / (o.bpm || 120), unit = o.unit || 0.25, z = (o.startT || 0) + (o.latencyMs || 0) / 1000;
  const q = b => Math.round(b / unit + 1e-9) * unit;
  const ns = [];
  for (const s of segs) {
    const b0 = (s.t0 - z) / spb, b1 = (s.t1 - z) / spb;
    if (b0 < -1) continue;
    const on = (b0 < 0 && b0 >= -0.5 ? 0 : q(b0)) + 0; // + 0: never -0
    const end = Math.max(on + unit, q(b1));
    const n = { on, end, midi: Math.round(s.midi), f: s.midi, dur: s.t1 - s.t0 };
    const last = ns[ns.length - 1];
    if (last && on <= last.on) {
      if (n.dur > last.dur) { last.midi = n.midi; last.f = n.f; last.dur = n.dur; }
      last.end = Math.max(last.end, end);
      continue;
    }
    ns.push(n);
  }
  if (o.snapKey && ns.length) snapToKey(ns);
  const mel = ns.map((n, i) => [[n.midi], (i + 1 < ns.length ? ns[i + 1].on : Math.max(n.end, n.on + unit)) - n.on, null, false]);
  return { mel, startBeat: ns.length ? ns[0].on : 0 };
}

/* snapKey: guess the key from the rounded pitches (KScore.guessKey); a note whose rounded pitch is outside that
   major/natural-minor scale and that was sung >= 0.3 st away from it (in between two semitones) goes to the nearest
   scale note; an out-of-key note sung cleanly (< 0.3 st off) is kept */
const MAJOR = [0, 2, 4, 5, 7, 9, 11], mod12 = x => ((x % 12) + 12) % 12;
function kscore() {
  if (root && root.KScore) return root.KScore;
  if (typeof require === 'function') return require('./score');
  throw new Error('KHum snapKey needs KScore');
}
function snapToKey(ns) {
  const key = kscore().guessKey(ns.map(n => n.midi)), tonic = mod12(7 * key);
  const inKey = m => MAJOR.includes(mod12(m - tonic));
  for (const n of ns) {
    if (inKey(n.midi) || Math.abs(n.f - n.midi) < 0.3) continue;
    const c = [n.midi - 1, n.midi + 1].filter(inKey).sort((a, b) => Math.abs(a - n.f) - Math.abs(b - n.f));
    if (c.length) n.midi = c[0];
  }
}

const quantize = (segs, o) => grid(segs, o).mel;

function chooseOctave(mel, tuning) {
  if (!mel || !mel.length || !tuning) return 0;
  const opens = [tuning[1], tuning[2], tuning[3]].filter(v => v != null);
  const lo = Math.min(...opens), hi = (tuning[2] != null ? tuning[2] : Math.max(...opens)) + 12;
  const aim = lo + 0.4 * (hi - lo);
  let wsum = 0, msum = 0;
  for (const e of mel) for (const p of e[0]) { wsum += e[1]; msum += e[1] * p; }
  const mean = msum / wsum;
  const outside = sh => { let out = 0; for (const e of mel) for (const p of e[0]) { const v = p + sh; out += e[1] * (v < lo ? lo - v : v > hi ? v - hi : 0); } return out; };
  if (outside(0) === 0) return 0; // already playable: keep the sung octave
  let best = null;
  for (let sh = -48; sh <= 48; sh += 12) {
    const c = { sh, out: outside(sh), dist: Math.abs(mean + sh - aim) };
    if (!best || c.out < best.out - 1e-9 || (Math.abs(c.out - best.out) <= 1e-9 &&
      (c.dist < best.dist - 1e-9 || (Math.abs(c.dist - best.dist) <= 1e-9 && Math.abs(sh) < Math.abs(best.sh))))) best = c;
  }
  return best.sh;
}

function analyze(pcm, sr, o) {
  o = o || {};
  const frames = pitchFrames(pcm, sr, o.pitch);
  const segs = segment(frames, o.segment);
  const g = grid(segs, o);
  let octave = 0, mel = g.mel;
  if (o.tuning) {
    octave = chooseOctave(mel, o.tuning);
    if (octave) mel = mel.map(e => [e[0].map(p => p + octave), e[1], e[2], e[3]]);
  }
  return { mel, bpm: o.bpm || 120, startBeat: g.startBeat, octave, segs };
}

const KHum = { tapTempo, pitchFrames, framesRange, frameCount, downsample, downsampleLen, downsampleRange, segment, quantize, grid, chooseOctave, analyze };
if (typeof module !== 'undefined' && module.exports) module.exports = KHum; else root.KHum = KHum;
})(typeof self !== 'undefined' ? self : this);
