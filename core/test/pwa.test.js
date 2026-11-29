/* pwaEligible: the service worker is registered only on KomuzLab's own site, never in the claude.ai artifact. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* pwa-pure:start'), b = html.indexOf('/* pwa-pure:end */');
const { pwaEligible } = new Function(html.slice(a, b) + '\nreturn {pwaEligible};')();
const site = { hasSW: true, secure: true, framed: false };

test('own site and localhost register', () => {
  for (const host of ['someone.github.io', 'localhost', '127.0.0.1', 'komuz.example.org'])
    assert.strictEqual(pwaEligible({ ...site, host }), true, host);
});
test('claude.ai, frames, insecure origins and missing service workers do not', () => {
  for (const host of ['claude.ai', 'www.claude.ai', 'abc.claudeusercontent.com', 'claudeusercontent.com'])
    assert.strictEqual(pwaEligible({ ...site, host }), false, host);
  assert.strictEqual(pwaEligible({ ...site, host: 'someone.github.io', framed: true }), false);
  assert.strictEqual(pwaEligible({ ...site, host: 'someone.github.io', secure: false }), false);
  assert.strictEqual(pwaEligible({ ...site, host: 'someone.github.io', hasSW: false }), false);
  assert.strictEqual(pwaEligible(null), false);
  assert.strictEqual(pwaEligible({ ...site, host: 'notclaude.ai' }), true); // only claude.ai and its subdomains
});
test('manifest is relative to the site folder', () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.strictEqual(m.start_url, './');
  assert.strictEqual(m.scope, './');
  assert.strictEqual(m.display, 'standalone');
  for (const ic of m.icons) {
    assert.ok(!ic.src.startsWith('/'), ic.src);
    assert.ok(fs.existsSync(path.join(root, ic.src)), ic.src);
  }
  assert.ok(m.icons.some(i => i.purpose === 'maskable'));
});
test('every precached shell file exists', () => {
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const urls = JSON.parse(sw.match(/const SHELL_URLS = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  for (const u of urls) if (u !== './') assert.ok(fs.existsSync(path.join(root, u)), u);
});
