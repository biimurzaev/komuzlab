/* KomuzLab core: tab notation, fingering, harmony & tuning engine. No DOM.
   Works in Node (module.exports) and in the page (self.KCore).
   Decision engine replaced with the real-hand-tested Komuz Tuning Lab engine:
   - Middle string (S2) always strictly highest when recommending tunings (S2 > S1 & S2 > S3)
   - S3 melody: open or thumb strictly on position 2 & 3 (never regular fingers on S3)
   - Shift timing: prefers jumping during longer notes/gaps, avoids tight jumps in fast runs
   - Real-hand chord comfort ordering: B (9/10) > D/G (7-8/10) > A (6/10) > H (5/10) > E (4/10) > F (4/10) > C (2/10)
   - Chord priority: open S3 + 2 pressed on S1/S2 -> optional index barre -> 3->2->1 fallback
   - Optional key detection & consonant drone filter (detectKey, isConsonant) */
(function (root) {
  'use strict';

  // strings 1..3: 1 = farthest from face (top), 3 = nearest (bottom).
  // Window w = semitone under the index finger (frets w..w+3).
  const POSNAME = { 1: '0.5', 2: '1', 3: '1.5', 4: '2', 5: '3', 7: '4', 9: '5' };
  const NAMEPOS = { '0.5': 1, '1': 2, '1.5': 3, '2': 4, '3': 5, '4': 7, '5': 9 };
  const MAXW = 11; // window 11 = frets 11–14 above the open string
  const REACH = MAXW + 3; // 14 semitones above open string
  const LONG_SONG_MIN = 101; // strictly > 100 notes qualifies for the 3% out-of-reach margin
  const LONG_SONG_MARGIN = 0.03;
  const isAcceptableFit = (noteCount, missCount) =>
    missCount === 0 || (noteCount >= LONG_SONG_MIN && missCount / noteCount <= LONG_SONG_MARGIN);
  const NECK_DOTS = [2, 4, 5, 7, 9, 13];
  const onDot = (off) => NECK_DOTS.includes(off);
  const SUP = { 1: '¹', 2: '²', 3: '³' };
  const posTag = (w) => POSNAME[w] || ('+' + w);
  const isNote = (t) => !!t && t.f != null;

  // ===== Real-hand-tested scoring weights (lower cost = better) =====
  const JUMP = 28;                 // strong bias toward fewest positions & jumps
  const JUMP_STEP = 0.6;           // prefer smaller shifts when jump count ties
  const SHIFT_EASY = -4;           // reward jumps placed during long notes (>= 1.5 beats)
  const SHIFT_TIGHT = 18;          // penalize jumps on short notes (<= 0.5 beats)
  const SHIFT_VERY_TIGHT = 36;     // penalize jumps inside very fast runs (<= 0.25 beats)
  const S3_COST = 1.4;             // exported alias: S3 open melody penalty
  const S3_OPEN = 1.4;             // S3 is least likely to be played for single melody notes
  const S3_OPEN_CHORD = 0.5;       // In chords, open S3 + pressing S1/S2 is easiest & cleanest
  const S3_THUMB_LONG = 4.5;       // thumb on pos 2 or 3 when note has room (>= 0.75 beat)
  const S3_THUMB_SHORT = 11.0;     // thumb on fast/short note is much harder
  const HOME = 0.08;               // gently prefer lower positions near the nut when tied
  const STRING_CROSS = 0.18;       // slight preference for staying on the same string
  const HIGH_FINGER = 0.06;        // gentle bias for index/middle over pinky when tied
  const SLIDE_CROSS = 2.5;         // sliding prefers staying on one string
  const SLIDE_OPEN = 1.5;          // sliding into an open string is awkward

  // User-tested real-hand chord comfort penalties (0 = 9/10 gold standard):
  const CHORD_B = 0.0;             // 9/10: S1 1 fret higher than S2 (mid on far, idx on mid)
  const CHORD_DG = 0.6;            // 7-8/10: S1 2+ frets higher than S2 (ring on far, idx on mid)
  const CHORD_A = 1.8;             // 6/10: S1 1 fret lower than S2 (idx on far, mid on mid)
  const CHORD_H = 2.8;             // 5/10: S1 2+ frets lower than S2 (idx on far, ring on mid)
  const CHORD_BARRE = 3.4;         // 4/10: full 3-string barre (flat neck contact challenge)
  const CHORD_RING_S1 = 0.3;       // ring on S1 (Shape E)
  const CHORD_RING_S2 = 0.9;       // ring on S2 (Shape F, slightly harder than E)
  const CHORD_SAME_FRET = 7.5;     // 2/10: two adjacent strings at same fret (Shape C)
  const CHORD_SAME_FRET_FAST = 3.5;

  // Optional music-theory harmony helpers (key detection & clash blocker)
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
  const MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 10];
  const DISSONANT_INTERVALS = new Set([1, 6, 11]); // minor 2nd, tritone, major 7th

  function isConsonant(midiA, midiB) {
    const d = Math.abs(Math.round(midiA) - Math.round(midiB)) % 12;
    return !DISSONANT_INTERVALS.has(d);
  }

  function detectKey(mel) {
    if (!mel || !mel.length) return null;
    const pcCount = new Array(12).fill(0);
    for (const ev of mel) {
      const ps = Array.isArray(ev) ? ev[0] : ev.ps;
      const w = (Array.isArray(ev) ? ev[1] : ev.d) || 1;
      for (const m of ps) pcCount[((Math.round(m) % 12) + 12) % 12] += w;
    }
    const firstP = Array.isArray(mel[0]) ? mel[0][0][0] : mel[0].ps[0];
    const lastEv = mel[mel.length - 1];
    const lastP = Array.isArray(lastEv) ? lastEv[0][0] : lastEv.ps[0];
    const firstPc = ((Math.round(firstP) % 12) + 12) % 12;
    const lastPc = ((Math.round(lastP) % 12) + 12) % 12;

    let best = null;
    for (let root = 0; root < 12; root++) {
      for (const [mode, intervals] of [['major', MAJOR_INTERVALS], ['minor', MINOR_INTERVALS]]) {
        const set = new Set(intervals.map((i) => (root + i) % 12));
        let score = 0;
        for (let pc = 0; pc < 12; pc++) {
          score += set.has(pc) ? pcCount[pc] : -pcCount[pc] * 1.4;
        }
        if (firstPc === root) score += 0.6;
        if (lastPc === root) score += 0.8;
        if (!best || score > best.score) {
          best = { root, mode, name: NOTE_NAMES[root] + ' ' + mode, scale: [...set], score };
        }
      }
    }
    return best;
  }

  function tuningHarmonyBonus(t, keyInfo) {
    if (!keyInfo) return 0;
    const scaleSet = new Set(keyInfo.scale);
    const fifth = (keyInfo.root + 7) % 12;
    const fourth = (keyInfo.root + 5) % 12;
    let bonus = 0;
    for (const s of [1, 2, 3]) {
      const pc = ((t[s] % 12) + 12) % 12;
      if (pc === keyInfo.root) bonus += 3;
      else if (pc === fifth) bonus += 2.5;
      else if (pc === fourth) bonus += 1.2;
      else if (scaleSet.has(pc)) bonus += 0.5;
      else bonus -= 2;
    }
    return bonus;
  }

  function shiftTimingCost(gapBeats) {
    if (gapBeats >= 1.5) return SHIFT_EASY;
    if (gapBeats >= 0.75) return 0;
    if (gapBeats > 0.25) return SHIFT_TIGHT;
    return SHIFT_VERY_TIGHT;
  }

  function durSuf(d) {
    if (!d || d === 1) return '';
    const q4 = d * 4;
    const q6 = d * 6;
    if (Math.abs(q4 - Math.round(q4)) > 1e-6 && Math.abs(q6 - Math.round(q6)) <= 1e-6) {
      return durSuf(d * 1.5) + 't';
    }
    if (d < 1) {
      return d <= 0.16 ? ',,,' : d <= 0.2 ? ',,,.' : d <= 0.3 ? ',,' : d <= 0.4 ? ',,.' : d <= 0.6 ? ',' : ',.';
    }
    const n = Math.floor(d + 1e-9);
    const fr = Math.round((d - n) * 4) / 4;
    return '-'.repeat(n - 1) + (fr >= 0.5 ? '.' : '') + (fr === 0.25 || fr === 0.75 ? "'" : '');
  }

  function sufDur(suf) {
    if (suf.endsWith('t')) return (sufDur(suf.slice(0, -1)) * 2) / 3;
    const c = (suf.match(/,/g) || []).length;
    const dot = suf.includes('.');
    if (c) return (c >= 3 ? 0.125 : c === 2 ? 0.25 : 0.5) * (dot ? 1.5 : 1);
    return 1 + (suf.match(/-/g) || []).length + (dot ? 0.5 : 0) + (suf.match(/'/g) || []).length * 0.25;
  }

  /* tab text -> tokens. A note: finger^string (1¹). A chord: notes joined by + (1¹+0²), duration suffix once after the group. */
  function parseTab(txt) {
    const out = [];
    const errs = [];
    let w = 2;
    const src = String(txt || '').replace(/¹/g, '^1').replace(/²/g, '^2').replace(/³/g, '^3');
    const NOTE = '([0-4])\\s*\\^\\s*([1-3])';
    const re = new RegExp(
      '\\{([^}]*)\\}|\\[([^\\]]*)\\]|(' +
        NOTE.replace(/\(/g, '(?:') +
        '(?:\\s*\\+\\s*' +
        NOTE.replace(/\(/g, '(?:') +
        ')*)([,.\'\\-t]*)(\\/?)|([0-4])\\s*\\/\\s*([1-3])([,.\'\\-t]*)|(\\S+)',
      'g'
    );
    let mt;
    while ((mt = re.exec(src))) {
      if (mt[1] != null) {
        const n = mt[1].trim();
        if (n) out.push({ sec: n });
        continue;
      }
      if (mt[2] != null) {
        const k = mt[2].trim().replace(/^\+/, '');
        let ww = NAMEPOS[k];
        if (ww == null && /^\+\d+$/.test(mt[2].trim())) ww = Number(k);
        if (ww == null || ww < 1) {
          errs.push('Unknown position [' + mt[2] + ']');
          continue;
        }
        w = ww;
        out.push({ pos: w });
        continue;
      }
      if (mt[3] != null) {
        const parts = [...mt[3].matchAll(/([0-4])\s*\^\s*([1-3])/g)].map((p) => ({
          f: Number(p[1]),
          s: Number(p[2]),
        }));
        const tok = { f: parts[0].f, s: parts[0].s, w, d: sufDur(mt[4] || ''), sl: mt[5] === '/' };
        if (parts.length > 1) tok.extra = parts.slice(1);
        out.push(tok);
        continue;
      }
      if (mt[6] != null) {
        out.push({ f: Number(mt[6]), s: Number(mt[7]), w, d: sufDur(mt[8] || ''), sl: false });
        continue;
      }
      if (mt[9] === '/') {
        const last = [...out].reverse().find(isNote);
        if (last) {
          last.sl = true;
          continue;
        }
      }
      errs.push('Can\'t read "' + mt[9] + '"');
    }
    return { toks: out, errs };
  }

  function noteText(n) {
    return n.f + SUP[n.s];
  }

  function tokText(t) {
    if (t.miss) return '';
    if (t.sec != null) return '{' + String(t.sec).replace(/[{}]/g, '') + '}';
    if (t.pos != null) return '[' + posTag(t.pos) + ']';
    return [t, ...(t.extra || [])].map(noteText).join('+') + durSuf(t.d) + (t.sl ? '/' : '');
  }

  /* sounding pitch of a fretted/open note in window w */
  const pitchOf = (t, n, w) => t[n.s] + (n.f === 0 ? 0 : w + n.f - 1);

  /* ===== Real-hand-tested chord extras (3 -> 2 -> 1 fallback, Open S3 priority, user comfort scores) ===== */
  function chordPairComfort(allNotes, w, dur) {
    const f1 = allNotes.find((n) => n.s === 1 && n.f > 0);
    const f2 = allNotes.find((n) => n.s === 2 && n.f > 0);
    const s3 = allNotes.find((n) => n.s === 3 && n.f > 0);
    let c = 0;

    if (s3) {
      // Optional barre rule: index barres across strings at w, optional ring at w+2
      c += CHORD_BARRE;
      const ringS2 = allNotes.some((n) => n.s === 2 && n.f === 3);
      const ringS1 = allNotes.some((n) => n.s === 1 && n.f === 3);
      if (ringS2) c += CHORD_RING_S2;
      else if (ringS1) c += CHORD_RING_S1;
      return c;
    }

    if (allNotes.some((n) => n.s === 3 && n.f === 0)) {
      c += S3_OPEN_CHORD;
    }

    if (f1 && f2) {
      const diff = f1.f - f2.f; // positive => higher finger on far string S1 (clean!)
      if (diff === 0) c += CHORD_SAME_FRET + (dur != null && dur < 0.75 ? CHORD_SAME_FRET_FAST : 0);
      else if (diff === 1) c += CHORD_B;
      else if (diff >= 2) c += CHORD_DG;
      else if (diff === -1) c += CHORD_A;
      else c += CHORD_H;
    }
    return c;
  }

  /* chord tones playable together with the melody note in window w:
     one per string, no duplicate pitch classes; prioritizes open S3 + clean S1/S2 diagonals (B > D/G > A > H > E > F > C). */
  function chordExtras(ps, m, t, w, tok) {
    const used = new Set([tok.s]);
    const out = [];
    const others = [...new Set(ps)].filter((p) => p !== m).sort((a, b) => b - a);
    const played = new Set([((m % 12) + 12) % 12]);
    const allSoFar = [tok];

    for (const p0 of others) {
      if (used.size >= 3) break;
      const pc = ((p0 % 12) + 12) % 12;
      if (played.has(pc)) continue; // never repeat the same pitch class across two strings

      let best = null;
      let bestCost = Infinity;

      for (const p of [p0, p0 - 12, p0 + 12, p0 - 24, p0 + 24]) {
        const octPen = p === p0 ? 0 : Math.abs(p - p0) * 0.01;
        for (const s of [1, 2, 3]) {
          if (used.has(s)) continue;
          const off = p - t[s];
          let f = null;
          if (off === 0) {
            f = 0;
          } else if (s === 3) {
            // Optional barre on S3 only (never random single finger on S3)
            if (off === w && allSoFar.every((x) => x.f === 0 || x.f === 1 || x.f === 3)) {
              f = 1;
            }
          } else if (off >= w && off <= w + 3) {
            f = off - w + 1;
          }
          if (f == null) continue;

          const cand = { f, s };
          const c = chordPairComfort([...allSoFar, cand], w, tok.d) + octPen + (s === 3 && f === 0 ? 0.05 : 0);
          if (c < bestCost) {
            bestCost = c;
            best = cand;
          }
        }
      }

      if (best) {
        out.push(best);
        allSoFar.push(best);
        used.add(best.s);
        played.add(pc);
      }
    }
    return out;
  }

  /* ===== Struck-mode event options in window w (verbatim port of komuz-tuning-lab/engine.js) =====
     - Single notes: S1/S2 open or [w..w+3]; S3 open or thumb strictly at w+1 / w+2.
     - Chords: if S3 is fretted, index barres at w and at most one string uses ring at w+2.
     - 3 -> 2 -> 1 fallback ladder keeping the melody top note when a literal chord can't be fingered. */
  const STRUCK_PERMS_2 = [[1, 2], [2, 1], [1, 3], [3, 1], [2, 3], [3, 2]];
  const STRUCK_PERMS_3 = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]];
  function exactStruckOpts(pitches, dur, t, w, maxOff) {
    const opts = [];
    if (pitches.length === 1) {
      const m = pitches[0];
      for (const s of [1, 2, 3]) {
        const off = m - t[s];
        if (off < 0 || off > maxOff) continue;
        if (off === 0) {
          opts.push({
            cost: s === 3 ? S3_OPEN : 0,
            primaryString: s,
            notes: [{ s, offset: 0, midi: m, finger: 0 }],
          });
        } else if (s === 3) {
          if (off === w + 1 || off === w + 2) {
            opts.push({
              cost: dur >= 0.75 ? S3_THUMB_LONG : S3_THUMB_SHORT,
              primaryString: 3,
              notes: [{ s: 3, offset: off, midi: m, finger: off - w + 1 }],
            });
          }
        } else if (off >= w && off <= w + 3) {
          const finger = off - w + 1;
          opts.push({
            cost: (finger - 1) * HIGH_FINGER,
            primaryString: s,
            notes: [{ s, offset: off, midi: m, finger }],
          });
        }
      }
      return opts;
    }

    const perms = pitches.length === 2 ? STRUCK_PERMS_2 : STRUCK_PERMS_3;
    const topM = pitches[pitches.length - 1];
    for (const perm of perms) {
      const assigned = [];
      let valid = true;
      for (let i = 0; i < pitches.length; i++) {
        const s = perm[i];
        const m = pitches[i];
        const off = m - t[s];
        if (off < 0 || off > maxOff) { valid = false; break; }
        assigned.push({ s, offset: off, midi: m });
      }
      if (!valid) continue;

      const s3Note = assigned.find((n) => n.s === 3);
      const s3Fretted = !!s3Note && s3Note.offset > 0;

      if (s3Fretted) {
        let barreValid = false;
        let ringCount = 0;
        let ok = true;
        const notes = [];
        for (const n of assigned) {
          if (n.offset === 0) notes.push({ ...n, finger: 0, role: 'open' });
          else if (n.offset === w) { barreValid = true; notes.push({ ...n, finger: 1, role: 'barre' }); }
          else if (n.offset === w + 2) { ringCount++; notes.push({ ...n, finger: 3, role: 'ring' }); }
          else { ok = false; break; }
        }
        if (!ok || !barreValid || ringCount > 1) continue;
        if (s3Note.offset !== w && assigned.filter((n) => n.offset === w).length < 1) continue;
        const ringS2 = notes.some((n) => n.role === 'ring' && n.s === 2);
        const cost = CHORD_BARRE + (ringCount ? (ringS2 ? CHORD_RING_S2 : CHORD_RING_S1) : 0);
        const topNt = notes.find((n) => n.midi === topM) || notes[0];
        opts.push({ cost, primaryString: topNt.s, notes: notes.sort((a, b) => a.s - b.s) });
      } else {
        let ok = true;
        let cost = s3Note ? S3_OPEN_CHORD : 0;
        const notes = [];
        for (const n of assigned) {
          if (n.offset === 0) notes.push({ ...n, finger: 0, role: 'open' });
          else if (n.offset >= w && n.offset <= w + 3) {
            const f = n.offset - w + 1;
            cost += (f - 1) * 0.12;
            notes.push({ ...n, finger: f, role: 'finger' });
          } else { ok = false; break; }
        }
        if (!ok) continue;
        const f1 = notes.find((n) => n.s === 1 && n.offset > 0);
        const f2 = notes.find((n) => n.s === 2 && n.offset > 0);
        if (f1 && f2) {
          const diff = f1.offset - f2.offset;
          if (diff === 0) cost += CHORD_SAME_FRET + (dur < 0.75 ? CHORD_SAME_FRET_FAST : 0);
          else if (diff === 1) cost += CHORD_B;
          else if (diff >= 2) cost += CHORD_DG;
          else if (diff === -1) cost += CHORD_A;
          else cost += CHORD_H;
        }
        const topNt = notes.find((n) => n.midi === topM) || notes[0];
        opts.push({ cost, primaryString: topNt.s, notes: notes.sort((a, b) => a.s - b.s) });
      }
    }
    return opts;
  }

  function struckEventOptsInWindow(ps, dur, t, w, maxOff) {
    const uniq = [...new Set(ps)].sort((a, b) => a - b).slice(-3);
    let list = exactStruckOpts(uniq, dur, t, w, maxOff);
    if (!list.length && uniq.length > 1) {
      const topNote = uniq[uniq.length - 1];
      if (uniq.length >= 3) {
        for (let j = uniq.length - 2; j >= 0; j--) {
          const sub = exactStruckOpts([uniq[j], topNote], dur, t, w, maxOff);
          if (sub.length) list.push(...sub.map((o) => ({ ...o, cost: o.cost + 5, chordFallback: 2 })));
        }
      }
      if (!list.length) list = exactStruckOpts([topNote], dur, t, w, maxOff).map((o) => ({ ...o, cost: o.cost + 9, chordFallback: 1 }));
    }
    if (!list.length) return null;
    list.sort((a, b) => a.cost - b.cost);
    return list[0];
  }

  function fingerStruck(events, t, opts) {
    const maxW = Math.min(MAXW, opts.maxW || MAXW);
    const maxOff = maxW + 3;
    const partial = !!opts.partial;
    const harmonyFilter = opts.harmonyFilter != null ? !!opts.harmonyFilter : true;
    const W = [];
    for (let w = 1; w <= maxW; w++) if (!opts.ws || opts.ws.includes(w)) W.push(w);
    const n = events.length;
    if (!n) return { cost: 0, toks: [], miss: [] };

    const INF = 1e9;
    const mel = events.map((e) => Math.max(...e.ps));
    const perEv = events.map((e) => {
      const d = e.d != null ? e.d : 1;
      return W.map((w) => struckEventOptsInWindow(e.ps, d, t, w, maxOff));
    });

    const miss = [];
    perEv.forEach((row, i) => { if (!row.some(Boolean)) miss.push(i); });
    if (miss.length && !partial) return { cost: INF, toks: null, miss };

    let prev = W.map((w) => ({ c: (w - 1) * HOME, bk: null, opt: null }));
    const trail = [];
    for (let i = 0; i < n; i++) {
      const row = perEv[i];
      if (!row.some(Boolean)) {
        const cur = prev.map((p, wi) => ({ c: p.c, bk: wi, opt: null }));
        trail.push(cur);
        prev = cur;
        continue;
      }
      const prevD = i > 0 && events[i - 1].d != null ? events[i - 1].d : 1;
      const prevSl = i > 0 && !!events[i - 1].sl;
      const cur = W.map(() => ({ c: INF, bk: null, opt: null }));
      for (let wi = 0; wi < W.length; wi++) {
        const bestLocal = row[wi];
        if (!bestLocal) continue;
        const w = W[wi];
        const hasFretted = bestLocal.notes.some((nt) => nt.offset > 0);
        const topOff = bestLocal.notes.find((nt) => nt.midi === mel[i]);
        const isOpenTop = topOff ? topOff.offset === 0 : false;
        for (let pwi = 0; pwi < W.length; pwi++) {
          const pc = prev[pwi].c;
          if (pc >= INF) continue;
          const pw = W[pwi];
          const pOpt = prev[pwi].opt;
          let c = pc + bestLocal.cost + (hasFretted ? (w - 1) * HOME : 0);
          if (i > 0) {
            if (pw !== w) c += JUMP + Math.abs(w - pw) * JUMP_STEP + shiftTimingCost(prevD);
            else if (pOpt && pOpt.primaryString !== bestLocal.primaryString) {
              c += prevSl ? SLIDE_CROSS : (isOpenTop && bestLocal.primaryString !== 3 ? 0 : STRING_CROSS);
            }
            if (prevSl && isOpenTop) c += SLIDE_OPEN;
          }
          if (c < cur[wi].c) cur[wi] = { c, bk: pwi, opt: bestLocal };
        }
      }
      if (partial && cur.every((st) => st.c >= INF)) {
        if (!miss.includes(i)) miss.push(i);
        const carry = prev.map((p, wi) => ({ c: p.c, bk: wi, opt: null }));
        trail.push(carry);
        prev = carry;
        continue;
      }
      trail.push(cur);
      prev = cur;
    }

    let bi = 0;
    for (let wi = 1; wi < prev.length; wi++) if (prev[wi].c < prev[bi].c) bi = wi;
    if (prev[bi].c >= INF) return { cost: INF, toks: null, miss };

    const picks = [];
    let wi = bi;
    for (let i = n - 1; i >= 0; i--) {
      const st = trail[i][wi];
      picks.unshift({ w: W[wi], opt: st.opt });
      wi = st.bk;
    }

    const keyInfo = opts.keyInfo !== undefined
      ? opts.keyInfo
      : (harmonyFilter ? detectKey(events.map((e) => [e.ps, e.d])) : null);
    const scaleSet = keyInfo ? new Set(keyInfo.scale) : null;

    const toks = [];
    let shown = null;
    let elapsedBeats = 0;
    let lastStrikeBeat = -99;

    picks.forEach((p, i) => {
      const e = events[i];
      const d = e.d != null ? e.d : 1;
      const restBefore = e.restBefore || 0;
      if (!p.opt) {
        if (e.sec) toks.push({ sec: e.sec });
        toks.push({ miss: true, m: mel[i], d: e.d });
        elapsedBeats += d + restBefore;
        return;
      }

      const finalNotes = p.opt.notes.map((nt) => ({ ...nt }));
      const isStrongSpot =
        i === 0 ||
        !!e.sec ||
        restBefore > 0 ||
        e.ps.length > 1 ||
        d >= 1.25 ||
        elapsedBeats - lastStrikeBeat >= 4;

      if (finalNotes.length < 3 && isStrongSpot) {
        const usedStrings = new Set(finalNotes.map((nt) => nt.s));
        for (const ds of [3, 1, 2]) {
          if (usedStrings.has(ds)) continue;
          const dm = t[ds];
          if (harmonyFilter) {
            const pc = ((dm % 12) + 12) % 12;
            const inKey = !scaleSet || scaleSet.has(pc);
            const noClash = finalNotes.every((fn) => isConsonant(fn.midi, dm));
            if (!inKey || !noClash) continue;
          }
          finalNotes.push({ s: ds, offset: 0, midi: dm, finger: 0, drone: true });
          usedStrings.add(ds);
          if (finalNotes.length >= 3) break;
        }
        finalNotes.sort((a, b) => a.s - b.s);
      }

      if (finalNotes.length >= 2) lastStrikeBeat = elapsedBeats;
      elapsedBeats += d + restBefore;

      if (finalNotes.some((nt) => nt.offset > 0) && p.w !== shown) {
        toks.push({ pos: p.w });
        shown = p.w;
      }
      const main = finalNotes.find((nt) => nt.midi === mel[i]) || finalNotes[0];
      const others = finalNotes.filter((nt) => nt !== main);
      const tok = { f: main.finger, s: main.s, w: p.w, d: e.d, sl: !!e.sl };
      if (others.length) tok.extra = others.map((nt) => ({ f: nt.finger, s: nt.s }));
      if (e.sec) toks.push({ sec: e.sec });
      toks.push(tok);
    });

    for (let i = 1; i < toks.length; i++) {
      if (toks[i].sec != null && toks[i - 1].pos != null) {
        const s = toks[i];
        toks[i] = toks[i - 1];
        toks[i - 1] = s;
      }
    }

    return { cost: prev[bi].c, toks, miss };
  }

  /* ---------- Fingering (DP over 4-finger positions) ----------
     events: [{ps:[pitches], d, sl, sec?}], melody note = highest pitch.
     Returns {cost, toks|null, miss}.
     opts.partial: a note no string reaches becomes a miss token {miss:true,m,d}.
     opts.abort: give up early once every state exceeds this bound. */
  function finger(events, t, opts) {
    opts = opts || {};
    if (opts.playMode === 'struck' || opts.struck) return fingerStruck(events, t, opts);
    const maxW = Math.min(MAXW, opts.maxW || MAXW);
    const chords = !!opts.chords;
    const partial = !!opts.partial;
    const W = [];
    for (let w = 1; w <= maxW; w++) {
      if (!opts.ws || opts.ws.includes(w)) W.push(w);
    }
    const n = events.length;
    if (!n) return { cost: 0, toks: [], miss: [] };

    const INF = 1e9;
    const mel = events.map((e) => Math.max(...e.ps));
    const opt = mel.map((m) => {
      const o = [];
      for (let s = 1; s <= 3; s++) {
        const off = m - t[s];
        if (off === 0) o.push({ s, off: 0 });
        else if (s === 3) {
          // S3 melody notes are played by thumb strictly on w+1 or w+2, so valid offsets are 2..maxW+2
          if (off >= 2 && off <= maxW + 2) o.push({ s, off });
        } else if (off >= 1 && off <= maxW + 3) {
          o.push({ s, off });
        }
      }
      return o;
    });

    const miss = [];
    opt.forEach((o, i) => {
      if (!o.length) miss.push(i);
    });
    if (miss.length && !partial) return { cost: INF, toks: null, miss };

    const lim = opts.abort || INF;
    let prev = W.map((w) => ({ c: (w - 1) * HOME, bk: null, op: null }));
    const trail = [];

    for (let i = 0; i < n; i++) {
      if (!opt[i].length) {
        const cur = prev.map((p, wi) => ({ c: p.c, bk: wi, op: null }));
        trail.push(cur);
        prev = cur;
        continue;
      }

      const d = events[i].d != null ? events[i].d : 1;
      const prevD = i > 0 && events[i - 1].d != null ? events[i - 1].d : 1;
      const prevSl = i > 0 && !!events[i - 1].sl;
      const cur = W.map(() => ({ c: INF, bk: null, op: null }));

      for (let wi = 0; wi < W.length; wi++) {
        const w = W[wi];
        for (let oi = 0; oi < opt[i].length; oi++) {
          const op = opt[i][oi];
          if (op.off > 0) {
            if (op.s === 3) {
              // S3 melody rule: thumb ONLY on 2nd (w+1) or 3rd (w+2) note of the position
              if (op.off !== w + 1 && op.off !== w + 2) continue;
            } else {
              if (op.off < w || op.off > w + 3) continue;
            }
          }

          let noteCost = 0;
          if (op.s === 3) {
            noteCost = op.off === 0 ? S3_OPEN : d >= 0.75 ? S3_THUMB_LONG : S3_THUMB_SHORT;
          } else if (op.off > 0) {
            noteCost = (op.off - w) * HIGH_FINGER;
          }
          const frettedCost = op.off > 0 ? (w - 1) * HOME : 0;

          for (let pwi = 0; pwi < W.length; pwi++) {
            const pc = prev[pwi].c;
            if (pc >= INF) continue;
            const pw = W[pwi];
            const pop = prev[pwi].op;
            let c = pc + noteCost + frettedCost;

            if (i > 0) {
              if (pw !== w) {
                const dist = Math.abs(w - pw);
                c += JUMP + dist * JUMP_STEP + shiftTimingCost(prevD);
              } else if (pop && pop.s !== op.s) {
                c += prevSl ? SLIDE_CROSS : (op.off === 0 && op.s !== 3 ? 0 : STRING_CROSS);
              }
              if (prevSl && op.off === 0) c += SLIDE_OPEN;
            }

            if (c < cur[wi].c) cur[wi] = { c, bk: pwi, op };
          }
        }
      }

      if (partial && cur.every((st) => st.c >= INF)) {
        if (!miss.includes(i)) miss.push(i);
        const carry = prev.map((p, wi) => ({ c: p.c, bk: wi, op: null }));
        trail.push(carry);
        prev = carry;
        continue;
      }

      trail.push(cur);
      prev = cur;
      if (lim < INF) {
        let mn = INF;
        for (let wi = 0; wi < cur.length; wi++) if (cur[wi].c < mn) mn = cur[wi].c;
        if (mn >= lim) return { cost: INF, toks: null, miss, aborted: true };
      }
    }

    let bi = 0;
    for (let wi = 1; wi < prev.length; wi++) {
      if (prev[wi].c < prev[bi].c) bi = wi;
    }
    if (prev[bi].c >= INF) return { cost: INF, toks: null, miss };

    const picks = [];
    let wi = bi;
    for (let i = n - 1; i >= 0; i--) {
      const st = trail[i][wi];
      picks.unshift({ w: W[wi], op: st.op });
      wi = st.bk;
    }

    const toks = [];
    let shown = null;
    picks.forEach((p, i) => {
      const e = events[i];
      if (!p.op) {
        if (e.sec) toks.push({ sec: e.sec });
        toks.push({ miss: true, m: mel[i], d: e.d });
        return;
      }
      if (p.op.off > 0 && p.w !== shown) {
        toks.push({ pos: p.w });
        shown = p.w;
      }
      const tok = { f: p.op.off === 0 ? 0 : p.op.off - p.w + 1, s: p.op.s, w: p.w, d: e.d, sl: !!e.sl };
      if (chords) {
        const extra = chordExtras(e.ps, mel[i], t, p.w, tok);
        if (extra.length) tok.extra = extra;
      }
      if (e.sec) toks.push({ sec: e.sec });
      toks.push(tok);
    });

    // Keep section marker before a position change token
    for (let i = 1; i < toks.length; i++) {
      if (toks[i].sec != null && toks[i - 1].pos != null) {
        const s = toks[i];
        toks[i] = toks[i - 1];
        toks[i - 1] = s;
      }
    }

    return { cost: prev[bi].c, toks, miss };
  }

  /* Cost-only twin of finger() — guaranteed identical costs & tie rules for fast tuning search. */
  function fingerCost(top, sl, t, lim, du) {
    const n = top.length;
    const INF = 1e9;
    if (!n) return 0;
    lim = lim || INF;

    let pc = new Float64Array(MAXW + 1);
    let ps = new Int8Array(MAXW + 1);
    let cc = new Float64Array(MAXW + 1);
    let cs = new Int8Array(MAXW + 1);

    for (let w = 1; w <= MAXW; w++) pc[w] = (w - 1) * HOME;

    for (let i = 0; i < n; i++) {
      const m = top[i];
      const d = du && du[i] != null ? du[i] : 1;
      const prevD = i > 0 && du && du[i - 1] != null ? du[i - 1] : 1;
      const prevSl = i > 0 && !!sl[i - 1];
      const shiftCost = i > 0 ? shiftTimingCost(prevD) : 0;
      let mn = INF;

      for (let w = 1; w <= MAXW; w++) {
        let best = INF;
        let bs = 0;

        for (let s = 1; s <= 3; s++) {
          const off = m - t[s];
          if (off < 0 || off > REACH) continue;
          if (off > 0) {
            if (s === 3) {
              if (off !== w + 1 && off !== w + 2) continue;
            } else {
              if (off < w || off > w + 3) continue;
            }
          }

          let noteCost = 0;
          if (s === 3) {
            noteCost = off === 0 ? S3_OPEN : d >= 0.75 ? S3_THUMB_LONG : S3_THUMB_SHORT;
          } else if (off > 0) {
            noteCost = (off - w) * HIGH_FINGER;
          }
          const frettedCost = off > 0 ? (w - 1) * HOME : 0;

          for (let pw = 1; pw <= MAXW; pw++) {
            const pval = pc[pw];
            if (pval >= INF) continue;
            let c = pval + noteCost + frettedCost;
            if (i > 0) {
              if (pw !== w) {
                c += JUMP + Math.abs(w - pw) * JUMP_STEP + shiftCost;
              } else if (ps[pw] && ps[pw] !== s) {
                c += prevSl ? SLIDE_CROSS : (off === 0 && s !== 3 ? 0 : STRING_CROSS);
              }
              if (prevSl && off === 0) c += SLIDE_OPEN;
            }
            if (c < best) {
              best = c;
              bs = s;
            }
          }
        }

        cc[w] = best;
        cs[w] = bs;
        if (best < mn) mn = best;
      }

      if (mn >= INF) return INF;
      if (mn >= lim) return -1;
      const xp = pc; pc = cc; cc = xp;
      const xs = ps; ps = cs; cs = xs;
    }

    let b = INF;
    for (let w = 1; w <= MAXW; w++) if (pc[w] < b) b = pc[w];
    return b;
  }

  /* ---------- whole-song fitting ---------- */
  const tops = (mel) => mel.map((x) => Math.max(...x[0]));
  function secsOf(mel) {
    let cur = null;
    return mel.map((x) => {
      if (x[2]) cur = x[2];
      return cur;
    });
  }
  function shiftSections(mel, secOct) {
    if (!secOct || !Object.keys(secOct).some((k) => secOct[k])) return mel;
    const secs = secsOf(mel);
    return mel.map((x, i) => {
      const k = secs[i] != null ? secOct[secs[i]] | 0 : 0;
      return k ? [x[0].map((p) => p + 12 * k), x[1], x[2], x[3]] : x;
    });
  }
  const reachable = (m, t, playMode) => {
    const struck = playMode === 'struck';
    for (let s = 1; s <= 3; s++) {
      const off = m - t[s];
      if (off === 0) return true;
      if (s === 3) {
        if (struck ? (off >= 1 && off <= REACH - 1) : (off >= 2 && off <= REACH - 1)) return true;
      } else if (off >= 1 && off <= REACH) {
        return true;
      }
    }
    return false;
  };

  function classifyShiftEase(gapBeats) {
    if (gapBeats >= 1.5) return 'easy';
    if (gapBeats >= 0.75) return 'moderate';
    return 'tight';
  }

  function noteRoleInTok(nt, w, hasFrettedS3, isChord) {
    if (nt.f === 0) return 'open';
    if (nt.s === 3) {
      if (!isChord) return 'thumb';
      return nt.f === 1 ? 'barre' : nt.f === 3 ? 'ring' : 'thumb';
    }
    if (hasFrettedS3) {
      return nt.f === 1 ? 'barre' : nt.f === 3 ? 'ring' : 'finger';
    }
    return 'finger';
  }

  /* Port of komuz-tuning-lab's heat map, segment timeline & 0-100 Ease Score analyzer. */
  function analyzeTuning(mel, t, opts) {
    opts = opts || {};
    const struck = opts.playMode === 'struck';
    const oct = opts.oct != null ? opts.oct : 0;
    const fOpts = {
      chords: struck || opts.chordMode === 'together',
      playMode: struck ? 'struck' : 'melody',
      harmonyFilter: opts.harmonyFilter,
      partial: true,
    };
    const src = shiftSections(mel || [], opts.secOct);
    const evs = src.map((x) => ({ ps: x[0].map((p) => p + 12 * oct), d: x[1], sec: x[2] || null, sl: !!x[3] }));
    let toks = opts.toks;
    let totalCost = opts.cost != null ? opts.cost : 0;
    if (!toks) {
      const r = finger(evs, t, fOpts);
      toks = r.toks || [];
      totalCost = r.cost;
    }

    const mkLine = (openMidi) => Array.from({ length: REACH + 1 }, (_, off) => ({
      offset: off,
      midi: openMidi + off,
      total: 0,
      open: 0,
      finger: 0,
      thumb: 0,
      barre: 0,
      ring: 0,
    }));
    const heatmap = { 1: mkLine(t[1]), 2: mkLine(t[2]), 3: mkLine(t[3]) };

    const noteToks = [];
    let curW = 1;
    let curSec = null;
    for (const k of toks) {
      if (k.sec != null) { curSec = k.sec; continue; }
      if (k.pos != null) { curW = k.pos; continue; }
      if (k.miss) {
        noteToks.push({ miss: true, d: k.d != null ? k.d : 1, w: curW, sec: curSec });
        curSec = null;
        continue;
      }
      if (isNote(k)) {
        const w = k.w != null ? k.w : curW;
        noteToks.push({ ...k, w, d: k.d != null ? k.d : 1, sec: curSec });
        curSec = null;
      }
    }

    const n = noteToks.length;
    const frettedPositions = new Set();
    let missCount = 0, s3Open = 0, s3Thumb = 0, s3Barre = 0, strikeCount = 0;
    let jumpCount = 0, easyJumps = 0, moderateJumps = 0, tightJumps = 0;
    const segments = [];
    let lastWin = null;

    for (let i = 0; i < n; i++) {
      const nt = noteToks[i];
      const gapBeats = i > 0 ? noteToks[i - 1].d : 0;
      const isJump = i > 0 && lastWin != null && nt.w !== lastWin && !nt.miss;
      const jumpFrom = isJump ? lastWin : null;
      const shiftEase = isJump ? classifyShiftEase(gapBeats) : null;

      if (isJump) {
        jumpCount++;
        if (shiftEase === 'easy') easyJumps++;
        else if (shiftEase === 'moderate') moderateJumps++;
        else tightJumps++;
      }

      if (nt.miss) {
        missCount++;
      } else {
        const all = [nt, ...(nt.extra || [])];
        const isChord = all.length > 1;
        const hasFrettedS3 = all.some((x) => x.s === 3 && x.f > 0);
        if (all.some((x) => x.f > 0)) {
          frettedPositions.add(nt.w);
          lastWin = nt.w;
        } else if (lastWin == null) {
          lastWin = nt.w;
        }
        if (isChord) strikeCount++;
        for (const a of all) {
          const off = a.f === 0 ? 0 : nt.w + a.f - 1;
          const cell = heatmap[a.s] && heatmap[a.s][off];
          const role = noteRoleInTok(a, nt.w, hasFrettedS3, isChord);
          if (cell) {
            cell.total++;
            if (cell[role] != null) cell[role]++;
          }
          if (a.s === 3) {
            if (role === 'open') s3Open++;
            else if (role === 'thumb') s3Thumb++;
            else if (role === 'barre' || role === 'ring') s3Barre++;
          }
        }
      }

      const lastSeg = segments[segments.length - 1];
      if (!lastSeg || isJump) {
        segments.push({
          w: nt.w,
          posTag: posTag(nt.w),
          startIndex: i,
          endIndex: i,
          noteCount: 1,
          beats: nt.d,
          label: nt.sec || null,
          jumpFrom: isJump ? { from: jumpFrom, to: nt.w, gapBeats, ease: shiftEase } : null,
        });
      } else {
        lastSeg.endIndex = i;
        lastSeg.noteCount++;
        lastSeg.beats += nt.d;
        if (!lastSeg.label && nt.sec) lastSeg.label = nt.sec;
      }
    }

    const windowsUsed = [...frettedPositions].sort((a, b) => a - b);
    const positionsUsed = windowsUsed.length;
    const fitsInOnePosition = missCount === 0 && positionsUsed <= 1;
    const s3Total = s3Open + s3Thumb + s3Barre;

    const noteScale = Math.max(12, n);
    const rawPenalty =
      (missCount / noteScale) * 140 +
      Math.max(0, positionsUsed - 1) * 5 +
      (jumpCount / noteScale) * 110 +
      (tightJumps / noteScale) * 180 +
      (moderateJumps / noteScale) * 45 +
      (s3Thumb / noteScale) * 65 +
      (struck ? 0 : (s3Open / noteScale) * 12);
    const score = missCount === n && n > 0 ? 0 : Math.max(1, Math.min(100, Math.round(100 - rawPenalty)));

    let altWindows = [];
    if (!opts.skipAltWindows && src.length && (src.length <= 250 || opts.findAltWindows)) {
      for (let w = 1; w <= MAXW; w++) {
        const r = finger(evs, t, { ...fOpts, partial: false, ws: [w] });
        if (!r.toks) continue;
        const usesW = r.toks.some((k) => isNote(k) && k.f > 0);
        if (!usesW && altWindows.length) continue;
        altWindows.push({
          w,
          posTag: posTag(w),
          cost: Number(r.cost.toFixed(2)),
          s3Thumb: r.toks.filter((k) => isNote(k) && k.s === 3 && k.f > 0).length,
        });
      }
    }

    return {
      heatmap,
      segments,
      altWindows,
      stats: {
        reachable: missCount === 0,
        misses: missCount,
        positionsUsed,
        windowsUsed,
        fitsInOnePosition,
        jumpCount,
        easyJumps,
        moderateJumps,
        tightJumps,
        s3Open,
        s3Thumb,
        s3Barre,
        s3Total,
        strikeCount,
        totalCost: Number((totalCost || 0).toFixed(2)),
        score,
      },
    };
  }

  function fitMelody(mel, t, opts) {
    opts = opts || {};
    const struck = opts.playMode === 'struck';
    const pm = struck ? 'struck' : 'melody';
    const chords = struck || opts.chordMode === 'together';
    const fOpts = { chords, playMode: pm, harmonyFilter: opts.harmonyFilter, ws: opts.ws };
    const src = shiftSections(mel, opts.secOct);
    const top = tops(src);
    const evAt = (k) => src.map((x) => ({ ps: x[0].map((p) => p + 12 * k), d: x[1], sec: x[2] || null, sl: !!x[3] }));
    const ks = opts.oct != null ? [opts.oct] : [0, -1, 1, -2, 2, -3, 3];
    let best = null;

    for (const k of ks) {
      if (!top.every((m) => reachable(m + 12 * k, t, pm))) continue;
      const r = finger(evAt(k), t, fOpts);
      if (!r.toks) continue;
      if (opts.oct == null && k === 0 && !opts.cheapest) {
        best = { toks: r.toks, oct: 0, cost: r.cost };
        break;
      }
      const sc = r.cost + Math.abs(k) * 0.05;
      if (!best || sc < best.sc) best = { sc, toks: r.toks, oct: k, cost: r.cost };
    }

    if (best) {
      return opts.partial || opts.allowMargin
        ? { toks: best.toks, oct: best.oct, cost: best.cost, missing: [] }
        : { toks: best.toks, oct: best.oct, cost: best.cost };
    }

    // 3% out-of-reach allowance for long songs (> 100 notes): keep original octave first, else -1, else fewest misses
    if (opts.allowMargin && src.length >= LONG_SONG_MIN) {
      const secs = secsOf(src);
      let mBest = null;
      for (const k of ks) {
        const preMiss = top.filter((m) => !reachable(m + 12 * k, t, pm)).length;
        if (preMiss / src.length > LONG_SONG_MARGIN) continue;
        const r = finger(evAt(k), t, { ...fOpts, partial: true });
        if (!r.toks) continue;
        const mc = r.miss.length;
        if (mc / src.length > LONG_SONG_MARGIN) continue;
        if (!mBest || (opts.oct == null && k === 0) || (k === -1 && mBest.oct !== 0 && !opts.cheapest) || mc < mBest.mc || (mc === mBest.mc && r.cost < mBest.cost)) {
          mBest = { toks: r.toks, oct: k, cost: r.cost, mc, miss: r.miss };
          if (opts.oct == null && k === 0 && !opts.cheapest) break;
        }
      }
      if (mBest) {
        return {
          toks: mBest.toks,
          oct: mBest.oct,
          cost: mBest.cost,
          marginFit: true,
          missing: mBest.miss.map((i) => ({ i, sec: secs[i], m: top[i] + 12 * mBest.oct })),
        };
      }
    }

    const reason = opts.oct != null ? 'octave' : 'range';
    if (!opts.partial || !src.length) {
      return { toks: null, oct: opts.oct != null ? opts.oct : null, cost: Infinity, reason };
    }

    let bk = ks[0];
    let bn = Infinity;
    for (const k of ks) {
      const n = top.filter((m) => !reachable(m + 12 * k, t, pm)).length;
      if (n < bn) {
        bn = n;
        bk = k;
      }
    }
    const r = finger(evAt(bk), t, { ...fOpts, partial: true });
    const secs = secsOf(src);
    return {
      toks: r.toks,
      oct: bk,
      cost: r.cost,
      reason,
      missing: r.miss.map((i) => ({ i, sec: secs[i], m: top[i] + 12 * bk })),
    };
  }

  /* ---------- tuning recommendations (full komuz-tuning-lab brain) ----------
     Tests all safe tunings (S2 strictly higher than S1 & S3, lo..hi) with:
     - Original octave (0) prioritized before shifts (-1, +1, -2, +2)
     - 1-position fits prioritized, then 0-100 Ease Score + key harmony bonus
     - Supports >100-note 3% margin when 0-miss pool is empty */
  const outerHigh = (t) => (Math.max(t[1], t[3]) > 58 ? 8 * (Math.max(t[1], t[3]) - 58) : 0);
  const tdist = (a, b) => (a && b ? Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) + Math.abs(a[3] - b[3]) : 0);
  const recCache = new Map();

  function fitsOnePosFast(uniqTop, t, playMode) {
    const struck = playMode === 'struck';
    for (let w = 1; w <= MAXW; w++) {
      let ok = true;
      for (let i = 0; i < uniqTop.length; i++) {
        const m = uniqTop[i];
        const o1 = m - t[1], o2 = m - t[2], o3 = m - t[3];
        const p1 = o1 === 0 || (o1 >= w && o1 <= w + 3);
        const p2 = o2 === 0 || (o2 >= w && o2 <= w + 3);
        const p3 = o3 === 0 || (struck ? (o3 === w || o3 === w + 1 || o3 === w + 2) : (o3 === w + 1 || o3 === w + 2));
        if (!p1 && !p2 && !p3) { ok = false; break; }
      }
      if (ok) return true;
    }
    return false;
  }

  function runTuningBrain(mel, opts) {
    opts = opts || {};
    const lo = opts.lo != null ? opts.lo : 44;
    const hi = opts.hi != null ? opts.hi : 59;
    const limit = opts.limit || 5;
    const N = opts.slice || 120;
    const cur = opts.cur || null;
    const struck = opts.playMode === 'struck';
    const pm = struck ? 'struck' : 'melody';
    const useHarmony = opts.harmonyFilter != null ? !!opts.harmonyFilter : struck;
    const octShifts = opts.octaveShifts || [0, -1, 1, -2, 2];

    const src = shiftSections(mel, opts.secOct);
    if (!src.length) {
      return { totalTested: 0, uniqueTunings: 0, physicallyReachable: 0, onePositionCount: 0, detectedKey: null, results: [], usedMargin: false };
    }

    const top = tops(src);
    const mn = Math.min(...top);
    const mx = Math.max(...top);
    const sl = src.length > N ? src.slice(0, N) : src;
    const stop = tops(sl);
    const ssl = sl.map((x) => !!x[3]);
    const sdu = sl.map((x) => x[1]);
    const key = stop.join(',') + '|' + ssl.map((x) => (x ? 1 : 0)).join('') + '|' + sdu.join(',');
    const baseKey = detectKey(src.map((x) => [x[0], x[1]]));

    let memo = recCache.get(key);
    if (!memo) {
      memo = new Map();
      recCache.set(key, memo);
      if (recCache.size > 8) recCache.delete(recCache.keys().next().value);
    }

    const rk =
      'brain2|' +
      (sl === src ? '' : top.join(',')) +
      '|' + lo + '|' + hi + '|' + limit + '|' +
      (opts.closest ? 'c' : '') +
      (opts.allowMargin !== false ? 'm' : '') +
      (struck ? 's' : '') +
      (useHarmony ? 'h' : '') +
      octShifts.join(',') + '|' +
      (cur ? cur[1] + ',' + cur[2] + ',' + cur[3] : '');
    if (memo.has(rk)) {
      const cached = memo.get(rk);
      return { ...cached, results: cached.results.map((x) => ({ ...x, t: { ...x.t } })) };
    }

    let uniqueTunings = 0;
    for (let b = lo + 1; b <= hi; b++) uniqueTunings += (b - lo) * (b - lo);
    const totalTested = uniqueTunings * octShifts.length;
    let physicallyReachable = 0;
    let onePositionCount = 0;
    const out = [];
    const seenSig = new Set();

    for (const k of octShifts) {
      const L = mn + 12 * k;
      const H = mx + 12 * k;
      const ktFull = top.map((m) => m + 12 * k);
      const uniqFull = [...new Set(ktFull)];
      const kt = stop.map((m) => m + 12 * k);
      const shiftedSrc = k ? src.map((x) => [x[0].map((p) => p + 12 * k), x[1], x[2], x[3]]) : src;
      const keyInfo = detectKey(shiftedSrc.map((x) => [x[0], x[1]]));
      const harmWeight = struck && useHarmony ? 1.1 : 0.35;
      const cands = [];

      for (let b = lo + 1; b <= hi; b++) {
        for (let a = lo; a < b; a++) {
          for (let c = lo; c < b; c++) {
            const t = { 1: a, 2: b, 3: c };
            if (L < Math.min(a, b, c) || H > Math.max(a, b, c) + REACH) continue;
            if (!uniqFull.every((m) => reachable(m, t, pm))) continue;
            physicallyReachable++;
            const onePos = fitsOnePosFast(uniqFull, t, pm);
            if (onePos) onePositionCount++;
            const harm = tuningHarmonyBonus(t, keyInfo);
            const pre =
              (onePos ? 0 : 1000) +
              outerHigh(t) * 20 -
              harm * (struck && useHarmony ? 2.5 : 0.8) +
              (cur ? 0.05 * tdist(t, cur) : 0);
            cands.push({ t, onePos, harm, pre, oh: outerHigh(t), mk: a + ',' + b + ',' + c + '|' + k });
          }
        }
      }

      if (!cands.length) continue;
      cands.sort((x, y) => x.pre - y.pre);

      // Screen top candidates with fast fingerCost (preserving strong 1-position & low-cost diversity)
      const screenPool = cands.slice(0, Math.min(cands.length, Math.max(96, limit * 16)));
      const screened = [];
      for (const c of screenPool) {
        let cost = memo.get(c.mk);
        if (cost == null) {
          cost = fingerCost(kt, ssl, c.t, 0, sdu);
          if (cost >= 1e9) cost = Infinity;
          memo.set(c.mk, cost);
        }
        if (cost === Infinity) continue;
        screened.push({ ...c, fastCost: cost });
      }
      screened.sort((x, y) => {
        if (x.onePos !== y.onePos) return x.onePos ? -1 : 1;
        if ((x.oh === 0) !== (y.oh === 0)) return x.oh === 0 ? -1 : 1;
        const sa = x.fastCost - x.harm * harmWeight * 2;
        const sb = y.fastCost - y.harm * harmWeight * 2;
        return sa - sb;
      });

      const detailPool = screened.slice(0, Math.min(screened.length, Math.max(limit * 5, 24)));
      const evaluated = [];
      const fullEv = shiftedSrc.map((x) => ({ ps: x[0], d: x[1], sec: x[2] || null, sl: !!x[3] }));
      const fOpts = { chords: struck, playMode: pm, harmonyFilter: useHarmony, keyInfo };

      for (const c of detailPool) {
        const r = finger(fullEv, c.t, fOpts);
        if (!r.toks) continue;
        const a = analyzeTuning(src, c.t, { toks: r.toks, oct: k, cost: r.cost, playMode: pm, harmonyFilter: useHarmony, skipAltWindows: true });
        if (!a.stats.reachable) continue;
        const effScore = a.stats.score + c.harm * harmWeight;
        evaluated.push({
          t: c.t,
          oct: k,
          cost: r.cost,
          score: effScore,
          easeScore: a.stats.score,
          harmBonus: c.harm,
          oh: c.oh,
          stats: a.stats,
          segments: a.segments,
          heatmap: a.heatmap,
          toks: r.toks,
          misses: 0,
        });
      }

      evaluated.sort((x, y) => {
        if (x.stats.fitsInOnePosition !== y.stats.fitsInOnePosition) return x.stats.fitsInOnePosition ? -1 : 1;
        if ((x.oh === 0) !== (y.oh === 0)) return x.oh === 0 ? -1 : 1;
        if (Math.abs(x.score - y.score) > 0.5) return y.score - x.score;
        if (x.stats.score !== y.stats.score) return y.stats.score - x.stats.score;
        if (x.stats.tightJumps !== y.stats.tightJumps) return x.stats.tightJumps - y.stats.tightJumps;
        if (x.stats.positionsUsed !== y.stats.positionsUsed) return x.stats.positionsUsed - y.stats.positionsUsed;
        if (x.stats.jumpCount !== y.stats.jumpCount) return x.stats.jumpCount - y.stats.jumpCount;
        if (Math.abs(x.cost - y.cost) > 0.1) return x.cost - y.cost;
        return cur ? tdist(x.t, cur) - tdist(y.t, cur) : 0;
      });

      for (const x of evaluated) {
        if (out.length >= limit) break;
        const used = [1, 2, 3].filter((s) => x.toks.some((q) => isNote(q) && (q.s === s || (q.extra || []).some((e) => e.s === s))));
        const sig = x.oct + '|' + used.map((s) => s + ':' + x.t[s]).join(',');
        if (seenSig.has(sig)) continue;
        seenSig.add(sig);
        const { toks: _t, oh: _oh, ...item } = x;
        out.push(item);
      }
      if (out.length >= limit) break;
    }

    let usedMargin = false;
    if (!out.length && (opts.closest || opts.allowMargin !== false)) {
      const cls = closestTunings(src, top, { lo, hi, limit, cur, playMode: pm, harmonyFilter: useHarmony });
      for (const x of cls) {
        if (opts.closest || isAcceptableFit(src.length, x.misses)) {
          if (x.misses && isAcceptableFit(src.length, x.misses)) usedMargin = true;
          out.push(x);
        }
      }
    }

    const res = { totalTested, uniqueTunings, physicallyReachable, onePositionCount, detectedKey: baseKey, results: out, usedMargin };
    memo.set(rk, { ...res, results: res.results.map((x) => ({ ...x, t: { ...x.t } })) });
    return res;
  }

  function recommendTunings(mel, opts) {
    return runTuningBrain(mel, opts).results;
  }

  function closestTunings(src, top, o) {
    const pm = o.playMode === 'struck' ? 'struck' : 'melody';
    const hist = new Map();
    top.forEach((m) => hist.set(m, (hist.get(m) || 0) + 1));
    const ps = [...hist.keys()];
    const cands = [];
    for (const k of [0, -1, 1, -2, 2]) {
      for (let b = o.lo + 1; b <= o.hi; b++) {
        for (let a = o.lo; a < b; a++) {
          for (let c = o.lo; c < b; c++) {
            const t = { 1: a, 2: b, 3: c };
            let miss = 0;
            for (const m of ps) if (!reachable(m + 12 * k, t, pm)) miss += hist.get(m);
            cands.push({
              t,
              oct: k,
              misses: miss,
              pre: miss * 10 + (k ? 1 : 0) + outerHigh(t) + (o.cur ? 0.05 * tdist(t, o.cur) : 0),
            });
          }
        }
      }
    }
    cands.sort((x, y) => x.pre - y.pre);
    const out = [];
    const sl = src.map((e) => !!e[3]);
    for (const x of cands) {
      if (out.length >= o.limit) break;
      if (x.misses > cands[0].misses + 3) break;
      if (out.some((p) => tdist(p.t, x.t) < 2)) continue;
      const keep = top.map((m, i) => (reachable(m + 12 * x.oct, x.t, pm) ? i : -1)).filter((i) => i >= 0);
      const cost = fingerCost(keep.map((i) => top[i] + 12 * x.oct), keep.map((i) => sl[i]), x.t, 0, keep.map((i) => src[i][1]));
      if (cost >= 1e9) continue;
      const r = finger(src.map((e) => ({ ps: e[0].map((p) => p + 12 * x.oct), d: e[1], sec: e[2] || null, sl: !!e[3] })), x.t, { partial: true, playMode: pm, harmonyFilter: o.harmonyFilter });
      const a = analyzeTuning(src, x.t, { toks: r.toks, oct: x.oct, cost: r.cost, playMode: pm, harmonyFilter: o.harmonyFilter, skipAltWindows: true });
      out.push({ t: x.t, oct: x.oct, cost, score: a.stats.score, easeScore: a.stats.score, stats: a.stats, segments: a.segments, heatmap: a.heatmap, misses: x.misses });
    }
    return out.sort((x, y) => x.misses - y.misses || Math.abs(x.oct) - Math.abs(y.oct) || y.easeScore - x.easeScore || x.cost - y.cost);
  }

  /* a tab (older songs) -> mel, keeping every note as it sounds */
  function melFromTab(tab, t) {
    const out = [];
    let sec = null;
    for (const k of parseTab(tab).toks) {
      if (k.sec != null) {
        sec = k.sec;
        continue;
      }
      if (!isNote(k)) continue;
      const ps = [k, ...(k.extra || [])].map((n) => pitchOf(t, n, k.w)).sort((a, b) => b - a);
      out.push([ps, k.d, sec, !!k.sl]);
      sec = null;
    }
    return out;
  }

  const KCore = {
    POSNAME,
    NAMEPOS,
    MAXW,
    REACH,
    LONG_SONG_MIN,
    LONG_SONG_MARGIN,
    isAcceptableFit,
    NECK_DOTS,
    onDot,
    S3_COST,
    posTag,
    isNote,
    durSuf,
    sufDur,
    parseTab,
    tokText,
    pitchOf,
    finger,
    fitMelody,
    analyzeTuning,
    runTuningBrain,
    melFromTab,
    secsOf,
    shiftSections,
    recommendTunings,
    fingerCost,
    outerHigh,
    isConsonant,
    detectKey,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = KCore;
  else root.KCore = KCore;
})(typeof self !== 'undefined' ? self : this);
