// Draws the KomuzLab app icon (a komuz: pear-shaped flat body, long neck, small head, 3 strings) in madder on paper.
// One geometry feeds both the SVG (icons/komuz.svg) and the PNGs (icons/icon-192.png, icon-512.png, icon-maskable-512.png),
// which are rasterised here in plain JS (4x4 supersampling) and encoded with pngjs from omr/node_modules.
// Run: node tools/make-icons.js
const fs = require('fs'), path = require('path');
const { PNG } = require(path.join(__dirname, '..', 'omr', 'node_modules', 'pngjs'));
const OUT = path.join(__dirname, '..', 'icons');
const PAPER = [0xF4, 0xED, 0xE3], MADDER = [0x8A, 0x3B, 0x2E];

// geometry in a 512 box. Body: four cubic segments; neck and head polygons; strings and bridge in paper.
const body = [[231, 250], [[225, 300], [180, 318], [182, 375]], [[184, 425], [222, 450], [256, 450]], [[290, 450], [328, 425], [330, 375]], [[332, 318], [287, 300], [281, 250]]];
const neck = [[240, 262], [240, 92], [272, 92], [272, 262]];
const head = [[236, 96], [244, 50], [268, 50], [276, 96]];
const strings = [[[250, 62], [240, 432]], [[256, 62], [256, 432]], [[262, 62], [272, 432]]];
const SW = 5; // string width
const bridge = [[226, 398], [286, 398], [286, 408], [226, 408]];

function bez(p0, c1, c2, p3, n = 24) { const o = []; for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; o.push([u*u*u*p0[0] + 3*u*u*t*c1[0] + 3*u*t*t*c2[0] + t*t*t*p3[0], u*u*u*p0[1] + 3*u*u*t*c1[1] + 3*u*t*t*c2[1] + t*t*t*p3[1]]) } return o }
function bodyPoly() { let cur = body[0]; const pts = [cur]; for (const [c1, c2, p] of body.slice(1)) { pts.push(...bez(cur, c1, c2, p)); cur = p } return pts }
function lineQuad([a, b], w) { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), nx = -dy / L * w / 2, ny = dx / L * w / 2; return [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]] }

// layers: [colour, polygons]; transform maps the 512 mark into the icon (scale about 256,250 then centre)
function layers() { return [[MADDER, [bodyPoly(), neck, head]], [PAPER, [...strings.map(s => lineQuad(s, SW)), bridge]]] }
const tf = (s) => ([x, y]) => [256 + (x - 256) * s, 256 + (y - 250) * s];

function inPoly(x, y, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c } return c }
function inRound(x, y, size, r) { const cx = Math.min(Math.max(x, r), size - r), cy = Math.min(Math.max(y, r), size - r); return (x - cx) ** 2 + (y - cy) ** 2 <= r * r }

function render(size, scale, corner) {
  const png = new PNG({ width: size, height: size }), k = size / 512, SS = 4;
  const L = layers().map(([col, polys]) => [col, polys.map(p => p.map(tf(scale)).map(([x, y]) => [x * k, y * k]))]);
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const x = px + (sx + .5) / SS, y = py + (sy + .5) / SS;
      if (corner && !inRound(x, y, size, corner * k)) continue;
      let col = PAPER; for (const [c, polys] of L) if (polys.some(p => inPoly(x, y, p))) col = c;
      r += col[0]; g += col[1]; b += col[2]; a++;
    }
    const i = (py * size + px) * 4, n = SS * SS;
    png.data[i] = a ? r / a : 0; png.data[i + 1] = a ? g / a : 0; png.data[i + 2] = a ? b / a : 0; png.data[i + 3] = Math.round(255 * a / n);
  }
  return PNG.sync.write(png);
}

function svg(scale, corner) {
  const f = tf(scale), P = (pts) => 'M' + pts.map(f).map(([x, y]) => x.toFixed(1) + ' ' + y.toFixed(1)).join('L') + 'Z';
  const hex = (c) => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  const [[mc, mp], [pc, pp]] = layers();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${corner}" fill="${hex(PAPER)}"/>` +
    `<path fill="${hex(mc)}" d="${mp.map(P).join('')}"/><path fill="${hex(pc)}" d="${pp.map(P).join('')}"/></svg>\n`;
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'komuz.svg'), svg(1, 96));
fs.writeFileSync(path.join(OUT, 'icon-192.png'), render(192, 1, 96));
fs.writeFileSync(path.join(OUT, 'icon-512.png'), render(512, 1, 96));
// maskable: full bleed, mark shrunk into the 80% safe circle
fs.writeFileSync(path.join(OUT, 'icon-maskable-512.png'), render(512, 0.78, 0));
fs.writeFileSync(path.join(OUT, 'apple-touch-icon.png'), render(180, 0.86, 0));
console.log('icons written to', OUT);
