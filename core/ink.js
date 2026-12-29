/* KomuzLab ink core: DOM-free freehand stroke recognizer for Write Draw mode.
   Works in Node (module.exports) and in the page (self.KInk).

   Strokes are arrays of {x, y} in CSS px relative to the staff SVG (same units as wr.lay).
   Recognized kinds:
     tap     -> {kind:'tap', x, y, hit}
     quarter -> {kind:'quarter', x, y}
     whole   -> {kind:'whole', x, y}
     beam    -> {kind:'beam', notes:[{bar, ev, ...}], line}
     tie     -> {kind:'tie', from:{bar, ev}, to:{bar, ev}}
     lasso   -> {kind:'lasso', notes:[{bar, ev, ...}]}
     none    -> {kind:'none'} */
(function(root){
'use strict';

function inkStats(pts) {
  if (!pts || !pts.length) {
    return { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0, cx: 0, cy: 0, len: 0, direct: 0, closure: 0, maxDev: 0, n: 0 };
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, len = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
    if (i > 0) len += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
  }
  const a = pts[0], b = pts[pts.length - 1];
  const direct = Math.hypot(b.x - a.x, b.y - a.y);
  // max perpendicular distance from the chord connecting start and end
  let maxDev = 0;
  if (direct > 1e-6) {
    const dx = b.x - a.x, dy = b.y - a.y;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      const d = Math.abs(dy * (p.x - a.x) - dx * (p.y - a.y)) / direct;
      if (d > maxDev) maxDev = d;
    }
  }
  return {
    x0, y0, x1, y1,
    w: x1 - x0,
    h: y1 - y0,
    cx: (x0 + x1) / 2,
    cy: (y0 + y1) / 2,
    len,
    direct,
    closure: direct,
    maxDev,
    n: pts.length,
  };
}

function inkPointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const cross = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (cross) inside = !inside;
  }
  return inside;
}

function inkNextBeamLen(base) {
  if (base === '8') return '16';
  if (base === '16' || base === '32') return '32';
  return '8';
}

function cmpPos(a, b) {
  return a.bar !== b.bar ? a.bar - b.bar : a.ev - b.ev;
}

function nearestHead(x, y, heads, maxDist) {
  let best = null, bd = maxDist;
  for (const h of heads) {
    const d = Math.hypot(h.x - x, h.y - y);
    if (d <= bd) { bd = d; best = h; }
  }
  return best;
}

function lineForY(lines, y) {
  if (!lines || !lines.length) return -1;
  const i = lines.findIndex(l => y >= l.y0 && y < l.y1);
  if (i >= 0) return i;
  let best = 0, bd = Infinity;
  lines.forEach((l, k) => {
    const cy = l.staveTopY + l.lineGap * 2;
    const d = Math.abs(y - cy);
    if (d < bd) { bd = d; best = k; }
  });
  return best;
}

function inkBeamTargets(st, lineIdx, heads, gap) {
  const pad = gap * 0.9;
  return heads
    .filter(h => !h.isRest && (lineIdx < 0 || h.line === lineIdx) && h.x >= st.x0 - pad && h.x <= st.x1 + pad)
    .sort(cmpPos);
}

function inkClassify(pts, ctx) {
  if (!pts || !pts.length) return { kind: 'none' };
  ctx = ctx || {};
  const gap = Math.max(6, ctx.lineGap || 10);
  const heads = ctx.noteHeads || [];
  const lines = ctx.lines || [];
  const st = inkStats(pts);

  // 1. Tap
  if (st.n < 2 || (st.len < Math.max(12, gap * 1.1) && Math.max(st.w, st.h) < Math.max(10, gap))) {
    const hit = nearestHead(st.cx, st.cy, heads, gap * 1.9);
    return { kind: 'tap', x: st.cx, y: st.cy, hit: hit || null };
  }

  // 2. Closed loop: lasso (if circling notes and larger than a notehead) or whole note
  const loopClosed = st.n >= 5 && st.len >= gap * 2.2 && st.closure <= Math.max(gap * 2.2, Math.max(st.w, st.h) * 0.45);
  if (loopClosed && st.w >= gap * 0.7 && st.h >= gap * 0.6) {
    const inside = heads.filter(h => inkPointInPoly(h.x, h.y, pts)).sort(cmpPos);
    const big = inside.length >= 2 || st.w > gap * 2.2 || st.h > gap * 2.6;
    if (inside.length >= 1 && (big || st.w > gap * 1.5)) {
      return { kind: 'lasso', notes: inside };
    }
    if (st.w <= gap * 2.8 && st.h <= gap * 2.6) {
      return { kind: 'whole', x: st.cx, y: st.cy };
    }
  }

  // 3. Curved arc ("smile" or "frown") between two existing notes -> tie
  const a = pts[0], b = pts[pts.length - 1];
  const straightness = st.len > 0 ? st.direct / st.len : 1;
  if (st.w >= gap * 1.5 && st.maxDev >= gap * 0.35 && straightness < 0.94 && !loopClosed) {
    const nonRest = heads.filter(h => !h.isRest);
    const ha = nearestHead(a.x, a.y, nonRest, gap * 2.8);
    const hb = nearestHead(b.x, b.y, nonRest, gap * 2.8);
    if (ha && hb && (ha.bar !== hb.bar || ha.ev !== hb.ev)) {
      const pair = [ha, hb].sort(cmpPos);
      return { kind: 'tie', from: { bar: pair[0].bar, ev: pair[0].ev }, to: { bar: pair[1].bar, ev: pair[1].ev } };
    }
  }

  // 4. Horizontal straight line across note stems/heads -> beam
  if (st.w >= gap * 1.6 && st.w >= st.h * 2.0 && straightness >= 0.78) {
    const lineIdx = lineForY(lines, st.cy);
    const targets = inkBeamTargets(st, lineIdx, heads, gap);
    if (targets.length >= 2) {
      return { kind: 'beam', notes: targets, line: lineIdx };
    }
  }

  // 5. Vertical stick -> quarter note at its vertical center
  if (st.h >= gap * 1.35 && st.h >= st.w * 1.65 && straightness >= 0.72) {
    return { kind: 'quarter', x: st.cx, y: st.cy };
  }

  return { kind: 'none' };
}

const KInk = {
  inkStats,
  inkPointInPoly,
  inkNextBeamLen,
  inkBeamTargets,
  inkClassify,
};
if (typeof module !== 'undefined' && module.exports) module.exports = KInk; else root.KInk = KInk;
})(typeof self !== 'undefined' ? self : this);
