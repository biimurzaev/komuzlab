/* KomuzLab service worker: makes the app work offline on its own site (never in the claude.ai artifact, where the
   page does not register it). URLs are relative to this file, so it works under a GitHub Pages sub-path.
   - shell (the page, manifest, icons): precached on install; the page itself is network-first so updates arrive.
   - libraries and fonts (Google Fonts CSS and files, jsDelivr packages such as three.js and VexFlow): stale-while-
     revalidate in a runtime cache. They are fetched with CORS so a failed answer is never stored as an opaque one.
   VERSION is stamped by tools/build-site.js with a hash of the site; a new value makes the page offer "Update". */
const VERSION = 'ef6cf50849';
const SHELL = 'komuzlab-shell-' + VERSION;
const RUNTIME = 'komuzlab-runtime-v1'; // versioned library URLs never change, so this cache outlives app versions
const SHELL_URLS = ['./', 'manifest.webmanifest', 'songbook.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/komuz.svg', 'icons/apple-touch-icon.png'];
const SHELL_PATHS = new Set(SHELL_URLS.map((u) => new URL(u, self.location.href).pathname));
const RUNTIME_HOSTS =['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_URLS.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('komuzlab-') && k !== SHELL && k !== RUNTIME) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'skipWaiting') self.skipWaiting();
  // warm: fetch libraries the user has not opened yet (three.js for the launch screen, VexFlow for Write)
  if (d.type === 'warm' && Array.isArray(d.urls)) e.waitUntil(Promise.all(d.urls.filter(isRuntime).map(async (u) => {
    const c = await caches.open(RUNTIME);
    if (!(await c.match(u))) await refresh(c, u).catch(() => {});
  })));
});

function isRuntime(u) { try { return RUNTIME_HOSTS.includes(new URL(u).hostname) } catch (e) { return false } }

async function refresh(cache, url) {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (res.ok) await cache.put(url, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;

  if (req.mode === 'navigate') { e.respondWith(page(req)); return }
  // same-origin: only the shell files are cached (a dev server may serve other things, such as a test PDF)
  if (url.origin === self.location.origin && SHELL_PATHS.has(url.pathname)) { e.respondWith(staleWhileRevalidate(SHELL, req, () => fetch(req))); return }
  if (RUNTIME_HOSTS.includes(url.hostname)) { e.respondWith(staleWhileRevalidate(RUNTIME, req, null)); return }
});

// network-first: the newest page when online, the cached one offline
async function page(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') await cache.put(req, res.clone());
    return res;
  } catch (err) {
    return (await cache.match(req, { ignoreSearch: true })) || (await cache.match('./')) || Response.error();
  }
}

async function staleWhileRevalidate(name, req, fetcher) {
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreVary: true });
  const net = (fetcher ? fetcher().then(async (res) => { if (res.ok && res.type === 'basic') await cache.put(req, res.clone()); return res })
                       : refresh(cache, req.url).catch(() => fetch(req)));
  if (hit) { net.catch(() => {}); return hit }
  return net;
}
