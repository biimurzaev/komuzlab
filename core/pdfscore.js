/* KomuzLab vector PDF sheet music reader (SMuFL: MuseScore, SheetMusicGo, Dorico, Finale, Sibelius).
   DOM-free. Works in Node (module.exports) and in the page (self.KPdfScore).
   Falls back cleanly to pixel OMR when a PDF is a scanned image without SMuFL music glyphs. */
(function (root) {
'use strict';

// SMuFL codepoints
const CLEFS = {
  '\uE050': { name: 'treble', diaRef: 32, midOff: 1 },   // G4 (line 2), center B4 (+1 sp)
  '\uE052': { name: 'treble8vb', diaRef: 25, midOff: 1 }, // G3
  '\uE062': { name: 'bass', diaRef: 24, midOff: -1 },     // F3 (line 4), center D3 (-1 sp)
  '\uE05C': { name: 'alto', diaRef: 28, midOff: 0 },      // C4 (line 3)
};
const HEADS = { '\uE0A2': 4, '\uE0A3': 2, '\uE0A4': 1 }; // whole, half, black
const ACCS = { '\uE260': -1, '\uE261': 0, '\uE262': 1, '\uE263': 2, '\uE264': -2 };
const FLAGS = {
  '\uE240': 0.5, '\uE241': 0.5,
  '\uE242': 0.25, '\uE243': 0.25,
  '\uE244': 0.125, '\uE245': 0.125,
};
const DOT = '\uE1E7';
const BRACE = '\uE000';
const RESTS = new Set(['\uE4E3', '\uE4E4', '\uE4E5', '\uE4E6', '\uE4E7']);
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B (diatonic pc: C=0..B=6)
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];  // B E A D G C F
const DIA_SEMI = [0, 2, 4, 5, 7, 9, 11];   // C D E F G A B

function diaToMidi(dia, alter) {
  const oct = Math.floor(dia / 7);
  const pc = ((dia % 7) + 7) % 7;
  return (oct + 1) * 12 + DIA_SEMI[pc] + (alter || 0);
}

function keyMap(fifths) {
  const m = [0, 0, 0, 0, 0, 0, 0];
  if (fifths > 0) for (let i = 0; i < Math.min(7, fifths); i++) m[SHARP_ORDER[i]] = 1;
  else if (fifths < 0) for (let i = 0; i < Math.min(7, -fifths); i++) m[FLAT_ORDER[i]] = -1;
  return m;
}

// Expand multi-character text items into per-glyph items with approximate x
function expandGlyphs(items) {
  const out = [];
  for (const it of items || []) {
    if (!it || !it.str) continue;
    const chars = Array.from(it.str);
    const fs = it.fs || 20;
    const w = it.w || 0;
    if (chars.length === 1) {
      out.push({ ch: chars[0], x: it.x, y: it.y, fs });
    } else {
      const step = w > 0 ? w / chars.length : fs * 0.35;
      for (let k = 0; k < chars.length; k++) {
        if (chars[k] === ' ') continue;
        out.push({ ch: chars[k], x: it.x + k * step, y: it.y, fs });
      }
    }
  }
  return out;
}

function hasMusicGlyphs(pages) {
  let clefs = 0, heads = 0;
  for (const pg of pages || []) {
    for (const g of expandGlyphs(pg.items)) {
      if (CLEFS[g.ch]) clefs++;
      else if (HEADS[g.ch]) heads++;
      if (clefs >= 1 && heads >= 2) return true;
    }
  }
  return false;
}

function findTempo(pages) {
  for (const pg of pages || []) {
    const items = pg.items || [];
    for (const it of items) {
      const m = /=\s*(\d{2,3})\b/.exec(it.str || '');
      if (m) {
        const v = Number(m[1]);
        if (v >= 30 && v <= 280) return v;
      }
    }
  }
  return null;
}

function digitOf(ch) {
  const cp = ch.codePointAt(0);
  return cp >= 0xE080 && cp <= 0xE089 ? cp - 0xE080 : -1;
}

function readVectorPages(pages, opts) {
  opts = opts || {};
  const wantPart = opts.part === 'lower' ? 'lower' : opts.part === 'all' ? 'all' : 'upper';
  const staffPick = Array.isArray(opts.staffPick) ? opts.staffPick : null;
  const notes = [];
  const layout = [];
  let firstTs = null;
  let pagesWithMusic = 0;
  let meas = 1;
  let carryKey = [0, 0, 0, 0, 0, 0, 0];

  (pages || []).forEach((pg, pi) => {
    const glyphs = expandGlyphs(pg.items);
    const barlines = pg.barlines || [];
    const beams = pg.beams || [];

    // 1. Detect staves from clefs
    const rawStaves = [];
    for (const g of glyphs) {
      const c = CLEFS[g.ch];
      if (!c) continue;
      const sp = g.fs / 4;
      rawStaves.push({
        clef: c, x: g.x, yRef: g.y, yMid: g.y + c.midOff * sp,
        fs: g.fs, sp,
      });
    }
    if (!rawStaves.length) { layout.push([]); return; }

    // Keep leftmost clef per horizontal band (ignore mid-staff clef reminders for staff creation)
    rawStaves.sort((a, b) => b.yMid - a.yMid);
    const staves = [];
    for (const st of rawStaves) {
      const dup = staves.find(s => Math.abs(s.yMid - st.yMid) < st.sp * 2.5);
      if (!dup) staves.push(st);
      else if (st.x < dup.x) Object.assign(dup, st);
    }
    staves.sort((a, b) => b.yMid - a.yMid); // top to bottom

    // Compute vertical bands for ownership
    for (let i = 0; i < staves.length; i++) {
      const s = staves[i];
      s.yTop = i === 0 ? s.yMid + s.sp * 8 : (staves[i - 1].yMid + s.yMid) / 2;
      s.yBot = i === staves.length - 1 ? s.yMid - s.sp * 8 : (s.yMid + staves[i + 1].yMid) / 2;
    }

    // 2. Pair grand staves (piano) using brace glyphs, clef pairing (treble+bass), spanning system barlines, and gap clustering
    const braces = glyphs.filter(g => g.ch === BRACE);
    const gaps = [];
    for (let i = 0; i + 1 < staves.length; i++) gaps.push(staves[i].yMid - staves[i + 1].yMid);
    const minGap = gaps.length ? Math.min(...gaps) : 0;
    const maxGap = gaps.length ? Math.max(...gaps) : 0;
    const bimodalGap = gaps.length >= 3 && minGap < maxGap * 0.72;
    const gapCut = (minGap + maxGap) / 2;

    const roles = new Array(staves.length).fill('solo');
    for (let i = 0; i < staves.length; i++) {
      const a = staves[i], b = staves[i + 1];
      if (!b) break;
      const gap = a.yMid - b.yMid;
      const aligned = Math.abs(a.x - b.x) < a.sp * 4;
      const hasBrace = braces.some(br => br.y <= a.yTop && br.y >= b.yBot);
      const clefPair = (a.clef.name === 'treble' || a.clef.name === 'treble8vb') && b.clef.name === 'bass';
      const hasSysBar = barlines.some(bl => Math.abs(bl.x - a.x) < a.sp * 3.5 && bl.y1 >= a.yMid - a.sp && bl.y0 <= b.yMid + a.sp);
      const gapPair = bimodalGap && gap <= gapCut && gap < a.sp * 22;
      const evenClose = staves.length % 2 === 0 && gap < a.sp * 15;
      const paired = aligned && gap < a.sp * 24 && (hasBrace || clefPair || hasSysBar || gapPair || evenClose);
      if (paired) {
        roles[i] = 'upper';
        roles[i + 1] = 'lower';
        i++;
      }
    }

    const hasLower = roles.includes('lower');
    const explicit = staffPick && Array.isArray(staffPick[pi]) ? new Set(staffPick[pi]) : null;
    const selectedSet = new Set();
    staves.forEach((st, idx) => {
      let sel = false;
      if (explicit) sel = explicit.has(idx);
      else if (wantPart === 'all') sel = true;
      else if (wantPart === 'lower') sel = hasLower ? roles[idx] === 'lower' : true;
      else sel = roles[idx] !== 'lower';
      if (sel) selectedSet.add(idx);
    });

    layout.push(staves.map((st, idx) => ({
      idx,
      clef: st.clef.name,
      role: roles[idx],
      yMid: st.yMid,
      yTop: st.yMid + st.sp * 2.5,
      yBot: st.yMid - st.sp * 2.5,
      sp: st.sp,
      x: st.x,
      pageW: pg.w || 612,
      pageH: pg.h || 792,
      selected: selectedSet.has(idx),
    })));

    const chosen = staves.filter((_, idx) => selectedSet.has(idx));

    let pageFound = false;
    for (const st of chosen) {
      const sp = st.sp;
      const onStaff = glyphs.filter(g => g.y <= st.yTop && g.y >= st.yBot);

      // Find first notehead or rest x on this staff (to bound key/time signature region)
      const musicObjs = onStaff.filter(g => HEADS[g.ch] || RESTS.has(g.ch));
      const firstMusicX = musicObjs.length ? Math.min(...musicObjs.map(g => g.x)) : Infinity;

      // Time signature digits
      const tsDigits = onStaff.filter(g => digitOf(g.ch) >= 0 && g.x > st.x && g.x < firstMusicX);
      if (!firstTs && tsDigits.length >= 2) {
        tsDigits.sort((a, b) => b.y - a.y);
        const topY = tsDigits[0].y, botY = tsDigits[tsDigits.length - 1].y;
        const midY = (topY + botY) / 2;
        const num = Number(tsDigits.filter(g => g.y >= midY).sort((a, b) => a.x - b.x).map(g => digitOf(g.ch)).join(''));
        const den = Number(tsDigits.filter(g => g.y < midY).sort((a, b) => a.x - b.x).map(g => digitOf(g.ch)).join(''));
        if (num >= 1 && num <= 16 && [2, 4, 8, 16].includes(den)) firstTs = [num, den];
      } else if (!firstTs) {
        if (onStaff.some(g => g.ch === '\uE08A' && g.x > st.x && g.x < firstMusicX)) firstTs = [4, 4];
        else if (onStaff.some(g => g.ch === '\uE08B' && g.x > st.x && g.x < firstMusicX)) firstTs = [2, 2];
      }
      const tsX = tsDigits.length ? Math.min(...tsDigits.map(g => g.x)) : firstMusicX;

      // Key signature accidentals: chained immediately right of the clef (before time sig, not attached to first note)
      const ksMaxX = tsDigits.length ? tsX - sp * 0.4 : firstMusicX - sp * 2.2;
      const ksCand = onStaff.filter(g => (g.ch === '\uE262' || g.ch === '\uE260') &&
        g.x > st.x + sp * 0.4 && g.x < ksMaxX).sort((a, b) => a.x - b.x);
      const keyAccs = [];
      let prevX = st.x;
      for (const ka of ksCand) {
        if (ka.x - prevX <= (keyAccs.length ? sp * 2.2 : sp * 4.5)) {
          keyAccs.push(ka);
          prevX = ka.x;
        } else break;
      }
      if (keyAccs.length) {
        const sharps = keyAccs.filter(g => g.ch === '\uE262').length;
        const flats = keyAccs.filter(g => g.ch === '\uE260').length;
        carryKey = keyMap(sharps >= flats ? sharps : -flats);
      }

      // Barlines on this staff
      const stBars = barlines
        .filter(b => b.x > st.x + sp * 2 && b.y1 >= st.yMid - sp * 2.5 && b.y0 <= st.yMid + sp * 2.5)
        .map(b => b.x)
        .sort((a, b) => a - b);
      // Beams on this staff
      const stBeams = beams.filter(b => b.y <= st.yTop && b.y >= st.yBot);

      const heads = onStaff.filter(g => HEADS[g.ch] && g.x > st.x + sp).sort((a, b) => a.x - b.x);
      if (!heads.length) continue;
      pageFound = true;

      const accGlyphs = onStaff.filter(g => ACCS[g.ch] != null && !keyAccs.includes(g));
      const dotGlyphs = onStaff.filter(g => g.ch === DOT);
      const flagGlyphs = onStaff.filter(g => FLAGS[g.ch] != null);

      // Group chord noteheads at the same x (within 0.9*sp)
      const groups = [];
      for (const h of heads) {
        const last = groups[groups.length - 1];
        if (last && Math.abs(h.x - last.x) <= sp * 0.9) last.heads.push(h);
        else groups.push({ x: h.x, heads: [h] });
      }

      let barIdx = 0;
      let barAcc = {};
      for (const grp of groups) {
        while (barIdx < stBars.length && grp.x > stBars[barIdx]) {
          barIdx++;
          meas++;
          barAcc = {};
        }

        const ps = [];
        let dur = 1;
        for (const h of grp.heads) {
          const step = Math.round((h.y - st.yRef) / (sp / 2));
          const dia = st.clef.diaRef + step;
          const pc = ((dia % 7) + 7) % 7;

          // Nearest accidental immediately left of this notehead
          let acc = null, bestDx = Infinity;
          for (const ag of accGlyphs) {
            const dx = h.x - ag.x;
            if (dx >= sp * 0.15 && dx <= sp * 3.2 && Math.abs(ag.y - h.y) <= sp * 0.75 && dx < bestDx) {
              bestDx = dx; acc = ACCS[ag.ch];
            }
          }
          if (acc != null) barAcc[dia] = acc;
          const alter = barAcc[dia] != null ? barAcc[dia] : carryKey[pc];
          ps.push(diaToMidi(dia, alter));

          let d = HEADS[h.ch];
          if (d === 1) {
            // Check flag attached to stem
            const fl = flagGlyphs.find(f => Math.abs(f.x - h.x) <= sp * 1.6 && Math.abs(f.y - h.y) <= sp * 5.5);
            if (fl) d = FLAGS[fl.ch];
            else {
              // Count beams covering this note's x
              const nb = stBeams.filter(bm => grp.x >= bm.x0 - sp * 0.7 && grp.x <= bm.x1 + sp * 0.7).length;
              if (nb === 1) d = 0.5;
              else if (nb === 2) d = 0.25;
              else if (nb >= 3) d = 0.125;
            }
          }
          // Augmentation dot
          const hasDot = dotGlyphs.some(dt => {
            const dx = dt.x - h.x;
            return dx >= sp * 0.2 && dx <= sp * 2.5 && Math.abs(dt.y - h.y) <= sp * 0.85;
          });
          if (hasDot) d *= 1.5;
          dur = d;
        }
        ps.sort((a, b) => b - a);
        notes.push({ m: ps[0], b: dur, ps: ps.length > 1 ? ps : undefined, meas });
      }
      meas++;
    }
    if (pageFound) pagesWithMusic++;
  });

  return {
    notes,
    ts: firstTs || [4, 4],
    tempo: findTempo(pages),
    pagesWithMusic,
    badBars: 0,
    sectionBars: [],
    layout,
  };
}

// Extract { items, barlines, beams, w, h } from a pdf.js page object
async function extractPdfPage(page, pdfjsLib) {
  const vp = page.getViewport ? page.getViewport({ scale: 1 }) : { width: 612, height: 792 };
  const tc = await page.getTextContent();
  const items = [];
  for (const it of tc.items || []) {
    if (!it.str) continue;
    const t = it.transform || [1, 0, 0, 1, 0, 0];
    const fs = Math.hypot(t[0], t[1]) || Math.abs(t[3]) || 12;
    items.push({ str: it.str, x: t[4], y: t[5], fs, w: it.width || 0 });
  }
  const barlines = [], beams = [];
  try {
    const ops = await page.getOperatorList();
    const OPS = pdfjsLib.OPS;
    const mul = (m1, m2) => [
      m1[0] * m2[0] + m1[2] * m2[1],
      m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3],
      m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
      m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
    ];
    const pt = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    // Estimate typical staff space from clefs
    const clefFs = items.filter(i => Array.from(i.str).some(c => CLEFS[c])).map(i => i.fs);
    const sp = (clefFs.length ? clefFs[0] : 20) / 4;
    let ctm = [1, 0, 0, 1, 0, 0];
    const stack = [];
    const recordBox = (x0, y0, x1, y1) => {
      const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
      const lx = Math.min(x0, x1), rx = Math.max(x0, x1);
      const by = Math.min(y0, y1), ty = Math.max(y0, y1);
      if (w <= sp * 0.45 && h >= sp * 3.2 && h <= sp * 22) {
        barlines.push({ x: (lx + rx) / 2, y0: by, y1: ty });
      } else if (w >= sp * 1.1 && h >= sp * 0.28 && h <= sp * 1.8) {
        beams.push({ x0: lx, x1: rx, y: (by + ty) / 2 });
      }
    };
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i], a = ops.argsArray[i];
      if (fn === OPS.save) stack.push(ctm.slice());
      else if (fn === OPS.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === OPS.transform) ctm = mul(ctm, a);
      else if (fn === OPS.rectangle) {
        const [x0, y0] = pt(ctm, a[0], a[1]);
        const [x1, y1] = pt(ctm, a[0] + a[2], a[1] + a[3]);
        recordBox(x0, y0, x1, y1);
      } else if (fn === OPS.constructPath && a && a[0] && a[1]) {
        const sub = a[0], coords = a[1];
        let ci = 0, xs = [], ys = [];
        const flush = () => {
          if (xs.length >= 2) {
            recordBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
          }
          xs = []; ys = [];
        };
        for (const op of sub) {
          if (op === OPS.moveTo || op === OPS.lineTo) {
            const [px, py] = pt(ctm, coords[ci++], coords[ci++]);
            xs.push(px); ys.push(py);
          } else if (op === OPS.curveTo) {
            ci += 6;
          } else if (op === OPS.curveTo2 || op === OPS.curveTo3) {
            ci += 4;
          } else if (op === OPS.rectangle) {
            const rx = coords[ci++], ry = coords[ci++], rw = coords[ci++], rh = coords[ci++];
            const [x0, y0] = pt(ctm, rx, ry), [x1, y1] = pt(ctm, rx + rw, ry + rh);
            recordBox(x0, y0, x1, y1);
          } else if (op === OPS.closePath) {
            flush();
          }
        }
        flush();
      }
    }
  } catch (e) {}
  return { items, barlines, beams, w: vp.width, h: vp.height };
}

const KPdfScore = { hasMusicGlyphs, readVectorPages, extractPdfPage, diaToMidi };
if (typeof module !== 'undefined' && module.exports) module.exports = KPdfScore; else root.KPdfScore = KPdfScore;
})(typeof self !== 'undefined' ? self : this);
