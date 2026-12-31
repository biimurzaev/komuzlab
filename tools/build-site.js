// Builds the GitHub Pages site into site/: komuzlab.html becomes index.html (so https://<user>.github.io/<repo>/ is
// the app and the manifest's start_url "./" is the page itself), next to manifest.webmanifest, sw.js and icons/.
// sw.js gets VERSION stamped with a hash of everything it ships, so each deploy that changes a file gives a new
// service worker and the page offers "Update available · Reload". All URLs are relative, so any sub-path works.
// Run: node tools/build-site.js   (then publish the site/ folder)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..'), out = path.join(root, 'site');
const files = { 'index.html': 'komuzlab.html', 'manifest.webmanifest': 'manifest.webmanifest' };
if (fs.existsSync(path.join(root, 'songbook.json'))) files['songbook.json'] = 'songbook.json';
for (const f of fs.readdirSync(path.join(root, 'icons'))) files['icons/' + f] = 'icons/' + f;
// site-config.json ({supabaseUrl, supabaseAnonKey}: the public anon key only, never the service key) turns on sign-in
// and the shared library. It is not in git (copy site-config.example.json); without it the site gets an empty one ({}),
// which the page reads as "no sign-in" (and no 404 shows in the console).
const hasConfig = fs.existsSync(path.join(root, 'site-config.json'));
if (hasConfig) {
  const key = String(JSON.parse(fs.readFileSync(path.join(root, 'site-config.json'), 'utf8')).supabaseAnonKey || '');
  if (/^sb_secret_/.test(key) || /service_role/.test(Buffer.from(key.split('.')[1] || '', 'base64').toString()))
    throw new Error('site-config.json holds a service key. Use the anon (public) key.');
  files['site-config.json'] = 'site-config.json';
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
const hash = crypto.createHash('sha256');
for (const [to, from] of Object.entries(files)) {
  const buf = fs.readFileSync(path.join(root, from));
  hash.update(to).update(buf);
  fs.writeFileSync(path.join(out, to), buf);
}
let sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
hash.update(sw);
const version = hash.digest('hex').slice(0, 10);
if (!/const VERSION = 'dev';/.test(sw)) throw new Error('sw.js: VERSION line not found');
sw = sw.replace(/const VERSION = 'dev';/, `const VERSION = '${version}';`);
fs.writeFileSync(path.join(out, 'sw.js'), sw);
if (!hasConfig) fs.writeFileSync(path.join(out, 'site-config.json'), '{}\n');
const hasEngine = fs.existsSync(path.join(root, 'engine-url.json'));
fs.writeFileSync(path.join(out, 'engine-url.json'), hasEngine ? fs.readFileSync(path.join(root, 'engine-url.json')) : '{}\n');
fs.writeFileSync(path.join(out, '.nojekyll'), ''); // serve files as they are
console.log(`site/ built (${Object.keys(files).length + 1} files, version ${version}; ${hasConfig ? 'site-config.json copied: sign-in on' : 'no site-config.json: an empty one written, sign-in off'})`);
