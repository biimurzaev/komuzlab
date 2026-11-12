/* Pull the built-in LIB melodies out of komuzlab.html into core/test/fixtures/lib.json as [{title, mel}].
   The LIB array literal is evaluated in a bare node:vm context; mel uses the page's melOf conversion.
   Usage: node core/test/tools/extract-lib.js [path/to/komuzlab.html] */
const fs = require('fs'), path = require('path'), vm = require('vm');

const root = path.join(__dirname, '..', '..', '..');
const html = fs.readFileSync(process.argv[2] || path.join(root, 'komuzlab.html'), 'utf8');
const lines = html.split(/\r?\n/);
const start = lines.findIndex(l => l.startsWith('const LIB=['));
if (start < 0) throw new Error('const LIB=[ not found');
const end = lines.findIndex((l, i) => i > start && l.trim() === '];');
if (end < 0) throw new Error('end of LIB not found');
const src = '[' + lines.slice(start + 1, end).join('\n') + ']';
const LIB = vm.runInNewContext(src, Object.create(null), { timeout: 2000 });

// same as the page's melOf
const melOf = n => n.map(x => [Array.isArray(x[5]) && x[5].length ? x[5].slice() : [x[0]], x[1], x[2] || null, !!x[3]]);
const out = LIB.map(sg => ({ title: sg.title, mel: melOf(sg.n) }));
const file = path.join(root, 'core', 'test', 'fixtures', 'lib.json');
fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
console.log('wrote', out.length, 'melodies to', path.relative(root, file));
