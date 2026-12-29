/* KomuzLab tab layout core: the fitted tab laid out in bars. No DOM.
   Works in Node (module.exports) and in the page (self.KTabLayout). Needs KScore (score.js) for songs with a score.

   barsForSong({score, mel, toks, ts, pickup}) -> Bar[] in playing order (repeats written out)
     Bar   = {i, n (bar number shown: 0 for a pickup bar, else 1..), src (score bar index or null), beats (length of
              the bar), cell (beats one equal width cell stands for: a whole bar), offset (beats of empty cell before
              the bar's content: a pickup sits at the end of its cell), events:Event[], marks:Mark[]}
     Event = {tokIndex, ni (index among note tokens), start (beats into the bar), dur (beats inside this bar),
              tieOut? (the note carries on into the next bar), cont? (the carried part, at the start of a bar)}
     Mark  = {tokIndex, start, sec?|pos?}  a section or position token, at the start of the note after it
   Bars come from `score` when it has bars and its played beats match the mel; otherwise bars of `ts` (default 4/4)
   with a `pickup` bar (beats) first. Note tokens are matched to bars by cumulative beats (token d), one note token
   per mel event. A note crossing a bar line stays in the bar it starts in; the rest goes to the next bar as `cont`.
   Rests in a score lengthen the note before them (as in KScore.toMel); leading rests shift the first note. */
(function(root){
'use strict';
const EPS = 1e-6;
const isNote = t => !!t && t.f != null;
const tsBeats = ts => ts[0] * 4 / ts[1];

function scoreBars(KS, score) {
  const order = KS.playOrder(score), out = [];
  let lead = 0, sounding = false;
  order.forEach((bi, k) => {
    const bar = score.bars[bi], cap = KS.barCap(score, bi);
    let used = 0;
    for (const ev of bar.ev) {
      const b = KS.evBeats(ev);
      if (!sounding && (ev.rest || !ev.ps || !ev.ps.length)) lead += b; else sounding = true;
      used += b;
    }
    const pick = bi === 0 && score.pickup > 0, full = tsBeats(KS.ctx(score, bi).ts);
    const beats = Math.max(cap, used);
    out.push({ src: bi, beats, used, cell: pick ? Math.max(full, beats) : beats, offset: pick ? Math.max(0, full - beats) : 0, pick });
  });
  return { bars: out, lead };
}

function barsForSong(o) {
  const mel = o.mel || [];
  const toks = o.toks || mel.map(e => ({ f: 0, s: 1, d: e[1] }));
  const total = toks.reduce((a, t) => a + (isNote(t) ? t.d || 0 : 0), 0);
  const KS = o.KScore || (typeof root.KScore !== 'undefined' ? root.KScore : (typeof require === 'function' ? require('./score') : null));
  let plan = null;
  if (o.score && o.score.bars && o.score.bars.length && KS) {
    try {
      const p = scoreBars(KS, o.score);
      const sum = p.bars.reduce((a, b) => a + b.used, 0) - p.lead;
      if (Math.abs(sum - total) < 1e-4) plan = p;
    } catch (e) { plan = null; }
  }
  const ts = o.ts && o.ts[0] && o.ts[1] ? o.ts : [4, 4], full = tsBeats(ts);
  let bars, lead = 0;
  if (plan) { bars = plan.bars; lead = plan.lead; }
  else {
    bars = [];
    const pickup = o.pickup > 0 && o.pickup < full - EPS ? o.pickup : 0;
    let t = 0;
    if (pickup) { bars.push({ src: null, beats: pickup, used: pickup, cell: full, offset: full - pickup, pick: true }); t = pickup; }
    while (t < total - EPS || !bars.length) { bars.push({ src: null, beats: full, used: full, cell: full, offset: 0 }); t += full; }
  }
  // bar start times in played beats
  let acc = 0;
  const hasPick = bars.length && bars[0].pick;
  const out = bars.map((b, i) => {
    const r = { i, n: hasPick ? i : i + 1, src: b.src, beats: b.beats, cell: b.cell, offset: b.offset, events: [], marks: [], t0: acc, t1: acc + b.used };
    acc += b.used;
    return r;
  });
  const barAt = (t, from) => {
    let k = from;
    while (k < out.length - 1 && t >= out[k].t1 - EPS) k++;
    return k;
  };
  let t = lead, k = 0, ni = 0, pending = [];
  toks.forEach((tok, ti) => {
    if (!isNote(tok)) {
      if (tok && (tok.sec != null || tok.pos != null)) pending.push(ti);
      return;
    }
    k = barAt(t, k);
    const bar = out[k];
    for (const pi of pending) {
      const m = { tokIndex: pi, start: t - bar.t0 };
      if (toks[pi].sec != null) m.sec = toks[pi].sec; else m.pos = toks[pi].pos;
      bar.marks.push(m);
    }
    pending = [];
    const d = tok.d || 0, end = t + d;
    // the last bar takes whatever is left (an overlong last note in a mel without a score)
    const inBar = k === out.length - 1 ? d : Math.min(d, bar.t1 - t);
    const ev = { tokIndex: ti, ni, start: t - bar.t0, dur: inBar };
    bar.events.push(ev);
    let left = d - inBar, j = k + 1;
    if (left > EPS) ev.tieOut = true;
    while (left > EPS && j < out.length) {
      const b = out[j], take = j === out.length - 1 ? left : Math.min(left, b.t1 - b.t0);
      const c = { tokIndex: ti, ni, start: 0, dur: take, cont: true };
      left -= take;
      if (left > EPS) c.tieOut = true;
      b.events.push(c);
      j++;
    }
    t = end; ni++;
  });
  if (pending.length && out.length) {
    const bar = out[out.length - 1];
    for (const pi of pending) {
      const m = { tokIndex: pi, start: Math.max(0, t - bar.t0) };
      if (toks[pi].sec != null) m.sec = toks[pi].sec; else m.pos = toks[pi].pos;
      bar.marks.push(m);
    }
  }
  out.forEach(b => { delete b.t0; delete b.t1; });
  return out;
}

/* bars per line: a forced 1/2/4, or Auto by the tab box's content width in CSS px */
function perLineFor(width, setting) {
  const n = Number(setting);
  if (n === 1 || n === 2 || n === 4) return n;
  return width < 520 ? 1 : width < 900 ? 2 : 4;
}

/* phones, Auto: two bars side by side while the notes keep at least 16 px between them, else one */
function phonePer(bars, width) {
  const cell = width / 2 - 34;
  for (const b of bars) {
    const at = b.events.filter(e => !e.cont).map(e => e.start);
    for (let i = 1; i < at.length; i++) if ((at[i] - at[i - 1]) / b.cell * cell < 16 - EPS) return 1;
  }
  return 2;
}

/* the first and last note (ni) that start in each bar; a bar that only carries a held note takes the note it carries */
function barNotes(bars) {
  let last = 0;
  return bars.map(b => {
    const own = b.events.filter(e => !e.cont).map(e => e.ni);
    const from = own.length ? own[0] : last, to = own.length ? own[own.length - 1] : last;
    last = to;
    return { from, to, held: !own.length };
  });
}

function toLines(bars, per) {
  const lines = [];
  for (let i = 0; i < bars.length; i += per) lines.push(bars.slice(i, i + per));
  return lines;
}

/* ---------- sheet music ABC engraving + 1-to-1 note-to-SVG-element map ----------
   Respects time signature & pickup, beams 8th/16th notes within each beat, and returns:
   { abc, partToNote: number[], noteToParts: number[][] } */
const SH_FL = ['C', 'D', 'D', 'E', 'E', 'F', 'G', 'G', 'A', 'A', 'B', 'B'];
const SH_FA = [0, -1, 0, -1, 0, 0, -1, 0, -1, 0, -1, 0];
const SH_UNITS = [16, 12, 8, 6, 4, 3, 2, 1];
const SH_SUP = ['', '¹', '²', '³'];

function sheetABC(notes, opts) {
  opts = opts || {};
  const ts = opts.ts && opts.ts[0] && opts.ts[1] ? opts.ts : [4, 4];
  const barU = Math.max(4, Math.round(tsBeats(ts) * 4));
  const beamU = (ts[1] === 8 && ts[0] % 3 === 0) ? 6 : 4;
  const pickRaw = Math.round((opts.pickup || 0) * 4);
  const pickU = pickRaw > 0 && pickRaw < barU ? pickRaw : 0;
  const sup = opts.sup || SH_SUP;
  const fing = !!opts.fing;

  // 1. Split every note into bar-respecting rhythmic units (in 1/16ths)
  let inPickup = pickU > 0;
  let posInBar = 0;
  let barCap = inPickup ? pickU : barU;
  const flat = [];
  const noteToParts = [];

  (notes || []).forEach((n, i) => {
    let u = Math.max(1, Math.round((n.d || 1) * 4));
    const parts = [];
    while (u > 0) {
      const room = barCap - posInBar;
      const k = SH_UNITS.find(x => x <= Math.min(u, room)) || 1;
      posInBar += k;
      u -= k;
      const barEnd = posInBar >= barCap;
      if (barEnd) {
        posInBar = 0;
        if (inPickup) { inPickup = false; barCap = barU; }
      }
      parts.push({ u: k, barEnd, posAfter: posInBar });
    }
    const indices = [];
    parts.forEach((p, j) => {
      indices.push(flat.length);
      flat.push({ n, i, j, partsLen: parts.length, u: p.u, barEnd: p.barEnd, posAfter: p.posAfter });
    });
    noteToParts.push(indices);
  });

  // 2. Emit ABC tokens with beat-grouped beaming and 1-to-1 partToNote mapping
  let body = '', acc = {}, bars = 0;
  const partToNote = [];
  flat.forEach((p, idx) => {
    const n = p.n;
    partToNote.push(p.i);
    const m = n.m + 12, pc = ((m % 12) + 12) % 12, o = Math.floor(m / 12) - 1;
    const L = SH_FL[pc], a = SH_FA[pc];
    const letter = o >= 5 ? L.toLowerCase() + "'".repeat(o - 5) : L + ','.repeat(Math.max(0, 4 - o));
    let pre = '';
    if (p.j === 0) {
      if (n.sec) pre += `"^${String(n.sec).replace(/"/g, "'")}"`;
      if (fing && !n.miss) pre += `"_${n.f}${sup[n.s] || ''}"`;
      const pv = notes[p.i - 1];
      if (pv && pv.sl && pv.s === n.s) pre += '!slide!';
    }
    const cur = acc[letter] ?? 0;
    let ac = '';
    if (a !== cur) { ac = a === -1 ? '_' : '='; acc[letter] = a; }
    const tiedOut = p.j < p.partsLen - 1;
    body += pre + ac + letter + (p.u === 1 ? '' : p.u) + (tiedOut ? '-' : '');
    if (p.barEnd) {
      bars++; acc = {};
      body += bars % 4 === 0 ? ' |\n' : ' | ';
    } else {
      const next = flat[idx + 1];
      const canBeam = !tiedOut && p.u <= 3 && next && next.u <= 3 && (p.posAfter % beamU !== 0);
      body += canBeam ? '' : ' ';
    }
  });
  body = body.trimEnd();
  if (!/\|\s*$/.test(body)) body += ' |]'; else body = body.replace(/\|\s*$/, '|]');
  const title = (opts.title || 'KomuzLab').replace(/\n/g, ' ');
  const tempo = opts.tempo || 90;
  const abc = `X:1\nT:${title}\nM:${ts[0]}/${ts[1]}\nL:1/16\nQ:${opts.swing ? '"Swing" ' : ''}1/4=${tempo}\nK:C clef=treble-8\n${body}\n`;
  return { abc, partToNote, noteToParts };
}

/* MusicXML 4.0 generator for OpenSheetMusicDisplay (OSMD) and export.
   Supports real time signatures, pickup measures, chords (n.ex), ties across barlines,
   section rehearsal marks, slides, and optional komuz fingering labels (<lyric>).
   Returns { xml, noteBeats } where noteBeats[i] is the exact start beat of note i. */
const XTYPE = { 1: ['16th', 0], 2: ['eighth', 0], 3: ['eighth', 1], 4: ['quarter', 0], 6: ['quarter', 1], 8: ['half', 0], 12: ['half', 1], 16: ['whole', 0] };
function toMusicXML(notes, opts) {
  opts = opts || {};
  const ts = opts.ts && opts.ts[0] && opts.ts[1] ? opts.ts : [4, 4];
  const barU = Math.max(4, Math.round(tsBeats(ts) * 4));
  const pickRaw = Math.round((opts.pickup || 0) * 4);
  const pickU = pickRaw > 0 && pickRaw < barU ? pickRaw : 0;
  const tempo = Math.round(Number(opts.tempo) || 90);
  const title = String(opts.title || 'KomuzLab song');
  const sup = opts.sup || SH_SUP;
  const fing = !!opts.fing;
  const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let inPickup = pickU > 0, posInBar = 0, barCap = inPickup ? pickU : barU, curBeat = 0;
  const noteBeats = [];
  const meas = [];
  let mHeader = '', mItems = [], mno = inPickup ? 0 : 1, first = true, usedInCur = 0;

  const openBar = () => {
    const imp = (inPickup && mno === 0) ? ' implicit="yes"' : '';
    mHeader = `<measure number="${mno}"${imp}>` + (first
      ? `<attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>${ts[0]}</beats><beat-type>${ts[1]}</beat-type></time><clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${tempo}</per-minute></metronome></direction-type><sound tempo="${tempo}"/></direction>`
      : '');
    mItems = [];
    first = false;
    usedInCur = 0;
  };
  openBar();

  const beamGroupOf = (posStart, has16OrDot) => {
    if (ts[1] === 8 && ts[0] % 3 === 0) return Math.floor(posStart / 6);
    if (ts[0] === 4 && ts[1] === 4 && !has16OrDot) return Math.floor(posStart / 8);
    return Math.floor(posStart / 4);
  };

  const flushBar = (isFinal) => {
    // Assign level-1 (eighth/16th) and level-2 (16th) beams within beat/half-bar groups
    const noteIdxs = [];
    mItems.forEach((it, idx) => { if (it.kind === 'note') noteIdxs.push(idx); });
    // Determine if each half-bar (in 4/4) is pure 8ths
    const halfDirty = {};
    mItems.forEach(it => {
      if (it.kind === 'note' && it.u !== 2) halfDirty[Math.floor(it.posStart / 8)] = true;
      if (it.kind === 'rest') halfDirty[Math.floor(it.posStart / 8)] = true;
    });
    // Build contiguous level-1 beam runs
    const runs = [];
    let curRun = [];
    const pushRun = () => { if (curRun.length >= 2) runs.push(curRun); curRun = []; };
    mItems.forEach((it, idx) => {
      if (it.kind !== 'note' || it.u > 3) { pushRun(); return; }
      const g = beamGroupOf(it.posStart, !!halfDirty[Math.floor(it.posStart / 8)]);
      if (curRun.length) {
        const prev = mItems[curRun[curRun.length - 1]];
        const prevG = beamGroupOf(prev.posStart, !!halfDirty[Math.floor(prev.posStart / 8)]);
        if (g !== prevG || prev.posEnd !== it.posStart) pushRun();
      }
      curRun.push(idx);
    });
    pushRun();

    runs.forEach(run => {
      run.forEach((idx, k) => {
        const it = mItems[idx];
        const b1 = k === 0 ? 'begin' : (k === run.length - 1 ? 'end' : 'continue');
        it.beams.push(`<beam number="1">${b1}</beam>`);
      });
      // Level-2 beams for 16th notes (u === 1) inside this run
      let sub = [];
      const flushSub = () => {
        if (!sub.length) return;
        if (sub.length === 1) {
          const pos = sub[0];
          const hook = pos === 0 ? 'forward hook' : 'backward hook';
          mItems[run[pos]].beams.push(`<beam number="2">${hook}</beam>`);
        } else {
          sub.forEach((pos, k) => {
            const b2 = k === 0 ? 'begin' : (k === sub.length - 1 ? 'end' : 'continue');
            mItems[run[pos]].beams.push(`<beam number="2">${b2}</beam>`);
          });
        }
        sub = [];
      };
      run.forEach((idx, k) => {
        if (mItems[idx].u === 1) sub.push(k);
        else flushSub();
      });
      flushSub();
    });

    const body = mItems.map(it => {
      if (it.kind === 'note') return it.pre + it.beams.join('') + it.post + it.extras;
      return it.xml;
    }).join('');
    const fin = isFinal ? '<barline location="right"><bar-style>light-heavy</bar-style></barline>' : '';
    meas.push(mHeader + body + fin + '</measure>');
  };

  const emitPitch = (m) => {
    const pc = ((m % 12) + 12) % 12, o = Math.floor(m / 12) - 1;
    return `<pitch><step>${SH_FL[pc]}</step>${SH_FA[pc] ? '<alter>-1</alter>' : ''}<octave>${o}</octave></pitch>`;
  };

  (notes || []).forEach((n, i) => {
    noteBeats.push(curBeat);
    let u = Math.max(1, Math.round((n.d || 1) * 4));
    curBeat += u / 4;
    const parts = [];
    while (u > 0) {
      const room = barCap - posInBar;
      const k = SH_UNITS.find(x => x <= Math.min(u, room)) || 1;
      const posStart = posInBar;
      posInBar += k;
      const posEnd = posInBar;
      u -= k;
      const barEnd = posInBar >= barCap;
      if (barEnd) {
        posInBar = 0;
        if (inPickup) { inPickup = false; barCap = barU; }
      }
      parts.push({ u: k, posStart, posEnd, barEnd });
    }
    const pv = notes[i - 1], slideIn = pv && pv.sl && pv.s === n.s;
    const slideOut = n.sl && notes[i + 1] && notes[i + 1].s === n.s;
    const extras = Array.isArray(n.ex) ? n.ex : [];

    parts.forEach((p, j) => {
      if (j === 0 && n.sec) mItems.push({ kind: 'raw', xml: `<direction placement="above"><direction-type><rehearsal>${esc(n.sec)}</rehearsal></direction-type></direction>` });
      const [ty, dot] = XTYPE[p.u] || ['quarter', 0];
      const tieS = j < parts.length - 1, tieE = j > 0;
      let nots = '';
      if (tieE) nots += '<tied type="stop"/>';
      if (tieS) nots += '<tied type="start"/>';
      if (j === 0 && slideIn) nots += '<slide type="stop" number="1"/>';
      if (j === parts.length - 1 && slideOut) nots += '<slide type="start" number="1" line-type="solid"/>';
      const pc = ((n.m % 12) + 12) % 12;
      const lyric = (j === 0 && fing && !n.miss)
        ? `<lyric number="1"><syllabic>single</syllabic><text>${esc(n.f + (sup[n.s] || ''))}</text></lyric>`
        : '';
      const pre = `<note>${emitPitch(n.m)}<duration>${p.u}</duration>${tieE ? '<tie type="stop"/>' : ''}${tieS ? '<tie type="start"/>' : ''}<voice>1</voice><type>${ty}</type>${dot ? '<dot/>' : ''}${SH_FA[pc] ? '<accidental>flat</accidental>' : ''}`;
      const post = `${nots ? '<notations>' + nots + '</notations>' : ''}${lyric}</note>`;
      const extrasXml = extras.map(ex => {
        const epc = ((ex.m % 12) + 12) % 12;
        return `<note><chord/>${emitPitch(ex.m)}<duration>${p.u}</duration>${tieE ? '<tie type="stop"/>' : ''}${tieS ? '<tie type="start"/>' : ''}<voice>1</voice><type>${ty}</type>${dot ? '<dot/>' : ''}${SH_FA[epc] ? '<accidental>flat</accidental>' : ''}</note>`;
      }).join('');
      mItems.push({ kind: 'note', u: p.u, posStart: p.posStart, posEnd: p.posEnd, pre, post, extras: extrasXml, beams: [] });

      usedInCur += p.u;
      if (p.barEnd) {
        flushBar(false);
        mno++;
        openBar();
      }
    });
  });

  if (usedInCur > 0 || !meas.length) {
    let rem = barCap - usedInCur;
    let rPos = usedInCur;
    while (rem > 0) {
      const k = SH_UNITS.find(x => x <= rem) || 1;
      const [ty, dot] = XTYPE[k] || ['quarter', 0];
      mItems.push({ kind: 'rest', posStart: rPos, xml: `<note><rest/><duration>${k}</duration><voice>1</voice><type>${ty}</type>${dot ? '<dot/>' : ''}</note>` });
      rPos += k;
      rem -= k;
    }
    flushBar(true);
  } else if (meas.length) {
    meas[meas.length - 1] = meas[meas.length - 1].replace('</measure>', '<barline location="right"><bar-style>light-heavy</bar-style></barline></measure>');
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n<score-partwise version="4.0"><work><work-title>${esc(title)}</work-title></work><identification><encoding><software>KomuzLab</software></encoding></identification><part-list><score-part id="P1"><part-name>Komuz</part-name></score-part></part-list><part id="P1">${meas.join('')}</part></score-partwise>\n`;
  return { xml, noteBeats };
}

const KTabLayout = { barsForSong, perLineFor, phonePer, barNotes, toLines, sheetABC, toMusicXML };
if (typeof module !== 'undefined' && module.exports) module.exports = KTabLayout; else root.KTabLayout = KTabLayout;
})(typeof self !== 'undefined' ? self : this);
