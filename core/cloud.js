/* KomuzLab cloud: the signed-in library on Supabase (songs, shelves, favourites, reports, admin) behind one small
   interface, with an offline outbox and a per-account cache. No DOM. Works in Node (module.exports) and in the page
   (self.KCloud). Uses KLib (library.js) for fold/merge/tuning helpers.

   KCloud.create({url, anonKey, client?, storage?, online?, redirectTo?}) -> api   (Supabase; the client library is
     imported from jsDelivr only on first use, unless `client` is given)
   KCloud.fake({storage?, offline?, user?, persist?}) -> api + api.fake               (in memory, for tests and the
     page's localhost-only ?fakecloud=1 switch; persist: true keeps its "server" in storage key komuz-fakecloud)

   api: ready (promise), signInGoogle(), signOut(), user(), onAuth(cb) -> unsubscribe, onError(cb),
        listMine(), upsertSong(song), deleteSong(id), shelves.get() / shelves.put(list), favs.list() / favs.add(shared) /
        favs.remove(id), favs.check() -> {updates, dropped}, favs.refresh(id), search({q, tuning, level, limit, offset}),
        recommended(limit), report(songId, reason), isAdmin(), review(songId, 'approve'|'remove'), pin(songId, on),
        admin.list() -> {queue, pinned}, admin.recomputeEase(fn, version), deleteAccount(), syncGuest(local), cached(),
        pending(), flush()
   App song (the doc the page saves, id = uuid) <-> songs row {id, data (the doc without id/visibility), title, artist,
   tuning_name (Do-Re-Mi, as the page names tunings), ease, ease_version, visibility}.
   Offline: every write goes to the outbox (storage komuz-outbox; one entry per kind+id, the last write wins and
   keeps the first one's place) and the account cache (storage komuz-cloud-cache, per user) at once, then the outbox
   is sent in order whenever we are online (on each write, on the browser's `online` event and on sign-in; after a
   network or server error it is tried again after 5 s, 30 s, then every 2 min). Sending an entry twice is harmless.
   Reads of your own data come from the server when online and nothing is waiting to be sent, else from the cache.
   A sign-out the page did not ask for (expired session, signed out in another tab) wipes the account's cache and
   outbox from the device just like signOut(). */
(function(root){
'use strict';

const SB_ESM = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const OUTBOX = 'komuz-outbox', CACHE = 'komuz-cloud-cache', MERGED = 'komuz-cloud-merged';
const AUTH_KEY = 'komuz-auth', FAKE_KEY = 'komuz-fakecloud';
const LEVELS = ['easy', 'medium', 'hard'];
const SONG_COLS = 'id,data,title,artist,tuning_name,ease,ease_version,visibility,pinned,hidden,updated_at';
const SHARED_COLS = 'id,owner,data,title,artist,tuning_name,category,ease,ease_version,pinned,updated_at';
const G = typeof globalThis !== 'undefined' ? globalThis : root;

const getL = () => root.KLib || (typeof require === 'function' ? require('./library.js') : null);

/* ---------- small helpers ---------- */
const SOLF = ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Sol♭', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const so = m => SOLF[((m % 12) + 12) % 12];
/* the page's tuningName(): strings 3 · 2 · 1 in Do-Re-Mi ("Re · La · Mi") */
function tuningName(t) { const n = getL().normTuning(t); return n ? so(n[3]) + ' · ' + so(n[2]) + ' · ' + so(n[1]) : null; }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = x => typeof x === 'string' && UUID_RE.test(x);
function uuid() {
  const c = G.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
}
const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
const clamp = (v, lo, hi, d) => { v = Math.floor(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
function netErr(msg) { const e = new Error(msg || 'OFFLINE'); e.code = 'OFFLINE'; e.network = true; return e; }
const isNet = e => !!(e && (e.network || e.code === 'OFFLINE'));
function appErr(code, msg) { const e = new Error(msg || code); e.code = code; return e; }

/* storage: a localStorage-like object, or memory */
function mkStorage(s) {
  if (!s) { try { s = G.localStorage; } catch (e) { s = null; } }
  if (!s) { const m = new Map(); s = { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
  return {
    raw: k => { try { return s.getItem(k); } catch (e) { return null; } },
    get: k => { try { return JSON.parse(s.getItem(k) || 'null'); } catch (e) { return null; } },
    set: (k, v) => { try { s.setItem(k, JSON.stringify(v)); } catch (e) {} },
    remove: k => { try { s.removeItem(k); } catch (e) {} },
  };
}
const defaultOnline = () => { try { return !G.navigator || G.navigator.onLine !== false; } catch (e) { return true; } };

/* ---------- app <-> rows ---------- */
function easeParts(s) {
  const e = s.ease;
  if (typeof e === 'number' && Number.isFinite(e)) return { ease: e, ease_version: s.easeVersion != null ? s.easeVersion : getL().EASE_VERSION };
  if (e && typeof e.score === 'number' && Number.isFinite(e.score)) return { ease: e.score, ease_version: e.version != null ? e.version : null };
  return { ease: null, ease_version: null };
}
function toRow(song) {
  const { id, visibility, ...data } = song;
  const title = String(song.title == null ? '' : song.title).trim().slice(0, 200) || 'Untitled';
  const artist = song.artist ? String(song.artist).trim().slice(0, 200) || null : null;
  return { id, data, title, artist, tuning_name: tuningName(song.tuning), ...easeParts(song), visibility: visibility === 'shared' ? 'shared' : 'private' };
}
function fromRow(r) {
  const d = r.data && typeof r.data === 'object' ? r.data : {};
  const s = { ...d, id: r.id, title: r.title != null ? r.title : d.title };
  if (r.artist != null) s.artist = r.artist;
  s.visibility = r.visibility === 'shared' ? 'shared' : 'private';
  if (r.ease != null) s.ease = { score: r.ease, version: r.ease_version };
  if (!s.updated && r.updated_at) s.updated = Date.parse(r.updated_at) || 0;
  return s;
}
/* a shared-library result: the song plus who uploaded it */
function fromShared(r) {
  const song = fromRow({ ...r, visibility: 'shared' });
  return { id: r.id, title: r.title, artist: r.artist || '', tuningName: r.tuning_name || '', ease: r.ease, level: r.ease_level || null,
    pinned: !!r.pinned, owner: r.owner || null, uploaderName: r.uploader_name || '', uploaderAvatar: r.uploader_avatar || null,
    updatedAt: r.updated_at || null, category: r.category || null, song };
}
const fromShelfRow = r => ({ id: r.id, name: r.name, order: r.ord || 0, songIds: (r.song_ids || []).slice() });
/* shelves -> at most 3 rows with uuid ids (new ids for shelves made on the device) and only uuid song ids */
function rekeyShelves(list) {
  const seen = new Set();
  return (list || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0)).slice(0, getL().MAX_SHELVES).map((s, i) => {
    let id = isUuid(s.id) && !seen.has(s.id) ? s.id : uuid(); seen.add(id);
    return { id, name: String(s.name == null ? '' : s.name).trim().slice(0, 60) || 'Shelf ' + (i + 1), order: i,
      songIds: [...new Set((s.songIds || []).filter(isUuid))] };
  });
}
const shelfRow = s => ({ id: s.id, name: s.name, ord: s.order, song_ids: s.songIds.slice() });
function fromFavRow(r) {
  const snap = r.snapshot && typeof r.snapshot === 'object' ? r.snapshot : {};
  return { ...snap, id: r.id, fromId: r.song_id || null, fromUser: r.from_user || null, fromName: r.from_name || '',
    fromUpdated: r.from_updated ? Date.parse(r.from_updated) || null : null };
}

/* search({q, tuning, level, limit, offset}) -> the search_songs arguments. tuning: a name ("Re · La · Mi") or {1,2,3} */
function searchParams(o) {
  o = o || {};
  const t = o.tuning && typeof o.tuning === 'object' ? tuningName(o.tuning) : (o.tuning ? String(o.tuning).trim() : '');
  return { q: String(o.q == null ? '' : o.q).replace(/\s+/g, ' ').trim().slice(0, 200), tuning: t || null,
    level: LEVELS.includes(o.level) ? o.level : null, lim: clamp(o.limit, 1, 100, 30), off: clamp(o.offset, 0, 1e6, 0) };
}

/* ---------- the shared core: auth state, cache, outbox ---------- */
function core(be, o) {
  o = o || {};
  const L = getL(), st = mkStorage(o.storage);
  const online = typeof o.online === 'function' ? o.online : defaultOnline;
  const hasSession = typeof o.hasSession === 'function' ? o.hasSession : () => !!st.raw(AUTH_KEY);
  let user = null, readyDone = false;
  const subs = new Set(), errSubs = new Set();

  // cache: {last: uid, users: {uid: {user, songs, shelves, favs, at}}}
  const cacheAll = () => { const c = st.get(CACHE); return c && typeof c === 'object' && c.users ? c : { last: null, users: {} }; };
  const cacheOf = uid => { const u = cacheAll().users[uid] || {}; return { user: u.user || null, songs: u.songs || [], shelves: u.shelves || null, favs: u.favs || [] }; };
  function cacheSet(uid, patch) { const c = cacheAll(); c.users[uid] = { ...cacheOf(uid), ...patch, at: Date.now() }; st.set(CACHE, c); }
  function cacheWipe(uid) { const c = cacheAll(); delete c.users[uid]; if (c.last === uid) c.last = null; st.set(CACHE, c); }

  // outbox: [{uid, kind, id, op, payload, seq}]
  const box = () => { const b = st.get(OUTBOX); return Array.isArray(b) ? b : []; };
  let seqN = 0;
  function enqueue(e) {
    const b = box(), ent = { ...e, seq: Date.now().toString(36) + '.' + (seqN++) + '.' + Math.random().toString(36).slice(2, 6) };
    const i = b.findIndex(x => x.uid === e.uid && x.kind === e.kind && x.id === e.id);
    if (i >= 0) b[i] = ent; else b.push(ent);
    st.set(OUTBOX, b); return ent;
  }
  const drop = e => st.set(OUTBOX, box().filter(x => x.seq !== e.seq));
  const mine = uid => box().filter(x => x.uid === uid);
  function send(e) {
    const p = e.payload;
    switch (e.kind + ':' + e.op) {
      case 'song:put': return be.songUpsert(p);
      case 'song:del': return be.songDelete(e.id);
      case 'shelves:put': return be.shelvesPut(p);
      case 'fav:put': return be.favInsert(p);
      case 'fav:del': return be.favDelete(e.id);
      case 'favupd:put': return be.favUpdate(e.id, p);
      case 'report:put': return be.report(p);
      case 'play:put': return be.play(p);
      default: return Promise.resolve();
    }
  }
  let chain = Promise.resolve();
  const refused = new Map(); // seq -> error: a write may be sent by a flush that someone else started
  async function doFlush() {
    const res = { sent: 0, failed: [], pending: 0 }, u = user;
    if (!u) return res;
    while (online()) {
      const e = mine(u.id)[0]; if (!e) break;
      try { await send(e); } catch (err) {
        if (isNet(err)) break;
        // already there (the answer to an earlier send was lost): done
        if (err && err.code === '23505' && (e.kind === 'fav' || e.kind === 'report' || e.kind === 'play')) { drop(e); res.sent++; continue; }
        drop(e); res.failed.push({ entry: e, error: err });
        if (refused.size > 50) refused.clear(); refused.set(e.seq, err);
        errSubs.forEach(f => { try { f(err, e); } catch (x) {} });
        continue;
      }
      drop(e); res.sent++;
    }
    res.pending = mine(u.id).length;
    return res;
  }
  // what could not be sent (network down, server error) is tried again: after 5 s, 30 s, then every 2 min
  const delays = Array.isArray(o.retryDelays) ? o.retryDelays : [5000, 30000, 120000];
  let retryN = 0, retryT = null;
  const retryStop = () => { if (retryT) { clearTimeout(retryT); retryT = null; } };
  function retryPlan(res) {
    retryStop();
    if (!user || !res.pending || !delays.length) { retryN = 0; return; }
    if (res.sent) retryN = 0;
    retryT = setTimeout(() => { retryT = null; flush(); }, delays[Math.min(retryN++, delays.length - 1)]);
    if (retryT && typeof retryT.unref === 'function') retryT.unref();
  }
  function flush() { const p = chain.then(doFlush, doFlush).then(r => { retryPlan(r); return r; }); chain = p.catch(() => {}); return p; }

  const need = () => { if (!user) throw appErr('NOT_SIGNED_IN', 'Sign in first'); return user; };
  async function write(kind, id, op, payload, cacheFn) {
    const u = need();
    if (cacheFn) cacheSet(u.id, cacheFn(cacheOf(u.id)) || {});
    const ent = enqueue({ uid: u.id, kind, id, op, payload });
    const r = await flush();
    const err = refused.get(ent.seq);
    if (err) { refused.delete(ent.seq); throw err; }
    return { queued: box().some(x => x.seq === ent.seq) };
  }
  async function read(key, fetch, map) {
    const u = user; if (!u) return [];
    if (online()) {
      const r = await flush();
      if (!r.pending) {
        try {
          const v = map(await fetch(u) || []);
          if (user && user.id === u.id && !mine(u.id).length) cacheSet(u.id, { [key]: v });
          return v;
        } catch (e) { if (!isNet(e)) throw e; }
      }
    }
    return clone(cacheOf(u.id)[key]) || [];
  }
  const onlineOnly = () => { if (!online()) throw netErr(); };
  /* change a favourite copy in place (its own outbox kind, so a waiting insert of the same copy is still sent first);
     patches made while one is waiting are joined */
  function favPatch(id, patch, map) {
    const u = need(), pend = mine(u.id).find(x => x.kind === 'favupd' && x.id === id);
    return write('favupd', id, 'put', { ...(pend ? pend.payload : {}), ...patch }, c => ({ favs: c.favs.map(f => f.id === id ? map(f) : f) }));
  }
  const unlink = id => favPatch(id, { song_id: null }, f => ({ ...f, fromId: null }));
  let adminOf = null; // {uid, v}: the last answer to "is this account the admin"
  async function adminOnly() { need(); onlineOnly(); if (!(await api.isAdmin())) throw appErr('42501', 'admins only'); }
  const sharedPlus = r => ({ ...fromShared(r), shared: r.visibility !== 'private', hidden: !!r.hidden, reports: (r.reports || []).map(x => ({ reason: x.reason || '', at: x.created_at || null })) });

  function notify() { subs.forEach(cb => { try { cb(user); } catch (e) {} }); }
  function remember(u) { const c = cacheAll(); c.users[u.id] = { ...(c.users[u.id] || {}), user: u }; c.last = u.id; st.set(CACHE, c); }
  function setUser(u) {
    if (!readyDone) return;
    if (u && user && u.id === user.id) { user = u; remember(u); return; }
    if (!u && !user) return;
    user = u || null;
    if (user) { remember(user); flush(); }
    notify();
  }
  be.auth.onChange((u, ev) => {
    // offline the library may fail to refresh the token: keep the account until it really signs out
    if (!u && user && ev !== 'SIGNED_OUT') return;
    // signed out from elsewhere (expired session, another tab): the account leaves this device as with signOut()
    if (!u && user) localSignOut(user);
    setUser(u);
  });
  const ready = (async () => {
    let u = null, failed = false;
    try { u = await be.auth.current(); } catch (e) { failed = true; }
    if (!u && (failed || !online()) && hasSession()) { const c = cacheAll(), l = c.last && c.users[c.last]; if (l && l.user) u = l.user; }
    user = u || null; readyDone = true;
    if (user) { remember(user); flush(); }
    notify();
    return user;
  })();
  if (G.addEventListener && o.listenOnline !== false) try { G.addEventListener('online', () => { flush(); }); } catch (e) {}

  function localSignOut(u) {
    retryStop(); retryN = 0;
    st.set(OUTBOX, box().filter(x => x.uid !== u.id));
    cacheWipe(u.id);
    st.remove(AUTH_KEY); st.remove(AUTH_KEY + '-code-verifier');
  }

  const api = {
    ready,
    user: () => user,
    onAuth(cb) { subs.add(cb); if (readyDone) Promise.resolve().then(() => { if (subs.has(cb)) cb(user); }); return () => subs.delete(cb); },
    onError(cb) { errSubs.add(cb); return () => errSubs.delete(cb); },
    online: () => !!online(),
    pending: () => user ? mine(user.id).length : 0,
    flush,
    cached() { if (!user) return null; const c = cacheOf(user.id); return { songs: clone(c.songs), shelves: clone(c.shelves), favs: clone(c.favs) }; },

    async signInGoogle() { onlineOnly(); return be.auth.signIn({ redirectTo: o.redirectTo }); },
    /* sends what is waiting (when online), then removes this account's cache, outbox and session from the device.
       -> {dropped}: writes that could not be sent (offline) and are gone */
    async signOut() {
      const u = user; if (!u) return { dropped: 0 };
      if (online()) { try { await flush(); } catch (e) {} }
      const dropped = mine(u.id).length;
      localSignOut(u);
      try { await be.auth.signOut(); } catch (e) {}
      if (user) { user = null; notify(); }
      return { dropped };
    },

    listMine: () => read('songs', u => be.songsMine(u.id), rows => rows.map(fromRow)),
    async upsertSong(song) {
      if (!song) throw appErr('BAD_SONG');
      const id = isUuid(song.id) ? song.id : uuid();
      const row = toRow({ ...song, id }), app = { ...clone(song), id, visibility: row.visibility };
      await write('song', id, 'put', row, c => { const i = c.songs.findIndex(s => s.id === id), songs = c.songs.slice();
        if (i >= 0) songs[i] = app; else songs.push(app); return { songs }; });
      return app;
    },
    async deleteSong(id) { await write('song', id, 'del', null, c => ({ songs: c.songs.filter(s => s.id !== id) })); },
    shelves: {
      get: () => read('shelves', () => be.shelvesGet(), rows => rows.map(fromShelfRow).sort((a, b) => a.order - b.order)),
      /* -> the stored list (shelves made on the device get uuid ids here) */
      async put(list) { const app = rekeyShelves(list); await write('shelves', 'all', 'put', app.map(shelfRow), () => ({ shelves: app })); return clone(app); },
    },
    favs: {
      list: () => read('favs', () => be.favsList(), rows => rows.map(fromFavRow)),
      /* shared: a search()/recommended() result -> the snapshot copy {...song, id: favourite id, fromId, fromUser, fromName, fromUpdated} */
      async add(shared) {
        const u = need(), ex = cacheOf(u.id).favs.find(f => f.fromId && f.fromId === shared.id);
        if (ex) return clone(ex);
        const { id: _i, visibility: _v, ...snapshot } = clone(shared.song || shared);
        const row = { id: uuid(), song_id: isUuid(shared.id) ? shared.id : null, snapshot, from_user: shared.owner || null,
          from_name: String(shared.uploaderName || '').slice(0, 80) || null, from_updated: shared.updatedAt || null };
        const app = fromFavRow(row);
        await write('fav', row.id, 'put', row, c => ({ favs: [...c.favs.filter(f => f.id !== row.id), app] }));
        return app;
      },
      async remove(id) { await write('fav', id, 'del', null, c => ({ favs: c.favs.filter(f => f.id !== id) })); },
      /* looks at the originals of your copies (online only). updates: ids of copies whose original is newer
         ("Update available"); dropped: ids of copies whose original is no longer shared: their link is removed
         (fromId null), the copy stays as it is. A copy whose original was deleted has lost its link on the server already.
         An original hidden by reports keeps its link and is passed over until the admin has looked. */
      async check() {
        need(); onlineOnly();
        const linked = (await api.favs.list()).filter(f => f.fromId), updates = [], dropped = [];
        if (!linked.length) return { updates, dropped };
        const rows = await be.songsStamp([...new Set(linked.map(f => f.fromId))]);
        const by = new Map((rows || []).map(r => [r.id, r]));
        for (const f of linked) {
          const r = by.get(f.fromId);
          if (!r || r.visibility !== 'shared') dropped.push(f.id);
          else if (!r.hidden && (Date.parse(r.updated_at) || 0) > (f.fromUpdated || 0)) updates.push(f.id);
        }
        for (const id of dropped) { try { await unlink(id); } catch (e) {} }
        return { updates, dropped };
      },
      /* "Update available", one tap: the copy takes the original's notes as they are now (same copy id, so it stays
         on its shelves). The original is gone: the link is dropped and the copy stays. -> the copy */
      async refresh(id) {
        need(); onlineOnly();
        const f = (await api.favs.list()).find(x => x.id === id);
        if (!f) throw appErr('NOT_FOUND');
        if (!f.fromId) return f;
        const [link] = await be.songsStamp([f.fromId]) || [];
        if (!link || link.visibility !== 'shared') { await unlink(id); return { ...f, fromId: null }; }
        const row = link.hidden ? null : await be.sharedGet(f.fromId);
        if (!row) return f; // hidden until the admin has looked: the copy and its link stay as they are
        const { id: _i, visibility: _v, ...snapshot } = fromRow({ ...row, visibility: 'shared' });
        const app = { ...snapshot, id, fromId: f.fromId, fromUser: f.fromUser, fromName: f.fromName, fromUpdated: Date.parse(row.updated_at) || null };
        await favPatch(id, { snapshot, from_updated: row.updated_at }, () => app);
        return clone(app);
      },
    },
    async search(opts) { onlineOnly(); return (await be.search(searchParams(opts)) || []).map(fromShared); },
    async recommended(limit) { onlineOnly(); return (await be.recommended(clamp(limit, 1, 50, 5)) || []).map(fromShared); },
    async report(songId, reason) {
      const r = String(reason == null ? '' : reason).trim().slice(0, 500) || 'Other';
      await write('report', songId, 'put', { song_id: songId, reason: r });
    },
    /* someone opened a shared song: counted once per person per song per day; never throws */
    async played(songId) { if (!user || !isUuid(songId)) return; try { await write('play', songId, 'put', { song_id: songId }); } catch (e) {} },
    /* is the signed-in account the admin (profiles.is_admin)? false for guests and when it cannot be asked */
    async isAdmin() {
      const u = user; if (!u) return false;
      if (online()) { try { adminOf = { uid: u.id, v: !!(await be.isAdmin()) }; } catch (e) {} }
      return !!(adminOf && adminOf.uid === u.id && adminOf.v);
    },
    async review(songId, action) { need(); if (action !== 'approve' && action !== 'remove') throw appErr('BAD_ACTION'); onlineOnly(); await be.review(songId, action); },
    /* throws NOT_CHANGED when the song is not there or the server left it as it was (only the admin's pin sticks) */
    async pin(songId, on) {
      need(); onlineOnly();
      const rows = await be.pin(songId, !!on);
      if (!rows || !rows[0] || !!rows[0].pinned !== !!on) throw appErr('NOT_CHANGED', 'the song was not changed');
    },
    admin: {
      /* -> {queue: songs that are hidden or have open reports (also ones the owner has since stopped sharing:
         shared false; reviewing them closes the reports), pinned: the Recommended ones}; each a search result plus
         shared, hidden and reports [{reason, at}] */
      async list() {
        await adminOnly();
        const rows = (await be.adminList() || []).map(sharedPlus);
        return { queue: rows.filter(r => r.reports.length || (r.hidden && r.shared)), pinned: rows.filter(r => r.pinned && r.shared) };
      },
      /* scores again every song whose ease_version is missing or older than version, yours and everyone's
         (the schema lets the admin update any song; ease alone does not move a song's updated_at).
         fn(song) -> {score, version}. -> {checked, updated, failed} */
      async recomputeEase(fn, version) {
        await adminOnly();
        version = version != null ? version : L.EASE_VERSION;
        const res = { checked: 0, updated: 0, failed: 0 };
        let after = null;
        for (;;) {
          const rows = await be.easeStale(version, 100, after) || [];
          if (!rows.length) break;
          after = rows[rows.length - 1].id;
          for (const r of rows) {
            res.checked++;
            try {
              const e = fn(fromRow(r));
              if (!e || typeof e.score !== 'number' || !Number.isFinite(e.score)) throw appErr('BAD_EASE');
              await be.songEase(r.id, e.score, e.version != null ? e.version : version);
              res.updated++;
            } catch (err) { if (isNet(err)) throw err; res.failed++; }
          }
          if (rows.length < 100) break;
        }
        return res;
      },
    },
    /* removes the account with its songs, shelves, favourites and reports, then signs out on this device */
    async deleteAccount() { const u = need(); onlineOnly(); await be.deleteAccount(); localSignOut(u);
      const all = st.get(MERGED); if (all && !Array.isArray(all)) { delete all[u.id]; st.set(MERGED, all); }
      try { await be.auth.signOut(); } catch (e) {} if (user) { user = null; notify(); } },

    /* after every sign-in: the guest library on the device (local = {songs, shelves}) is merged into the account.
       Storage keeps, per account, guest id -> {id: the account song, updated}; a guest song is merged when it is new
       (KLib.merge: no duplicates by id or title + notes, at most 3 shelves) or changed since the last merge (its
       account copy is updated). A song merged before and since deleted from the account is never added again. The
       guest library itself is not changed.
       -> {first, songs, shelves, favs, summary: null | {added, merged, updated, moved, note, text, failed}} */
    async syncGuest(local) {
      const u = need();
      const songs = await api.listMine(), shelves = await api.shelves.get(), favs = await api.favs.list();
      const all = st.get(MERGED), store = all && typeof all === 'object' && !Array.isArray(all) ? all : {};
      const first = !store[u.id], map = { ...(store[u.id] || {}) };
      local = local || {};
      const acc = new Map(songs.map(s => [s.id, s]));
      // the guest copy has no visibility: a shared account song stays shared
      const keep = (a, s) => a && a.visibility === 'shared' && !s.visibility ? { ...s, visibility: 'shared' } : s;
      const fresh = [], ids = new Map();
      let updated = 0, failed = 0, wrote = false;
      for (const s of (local.songs || []).filter(x => x && typeof x === 'object')) {
        const gid = s.id == null ? null : String(s.id), e = gid ? map[gid] : null, at = s.updated || 0;
        if (!e) { const id = isUuid(s.id) ? s.id : uuid(); if (gid) ids.set(s.id, id); fresh.push({ g: gid, song: { ...clone(s), id } }); continue; }
        if (at <= (e.updated || 0)) continue;
        map[gid] = { id: e.id, updated: at };
        const a = acc.get(e.id);
        if (!a || at <= (a.updated || 0)) continue; // deleted from the account, or the account copy is newer
        try { await api.upsertSong(keep(a, { ...clone(s), id: e.id })); updated++; wrote = true; } catch (err) { failed++; }
      }
      let sum = { added: 0, merged: 0, moved: [], note: '', text: '' }, out = shelves;
      if (fresh.length) {
        const lshelves = (local.shelves || []).filter(x => x && Array.isArray(x.songIds))
          .map(x => ({ ...x, id: uuid(), songIds: x.songIds.map(y => ids.get(y)).filter(Boolean) })).filter(x => x.songIds.length);
        const m = L.merge({ songs: fresh.map(x => x.song), shelves: lshelves, favs: [] }, { songs, shelves, favs: [] });
        sum = m.summary;
        for (const s of m.songs) {
          const a = acc.get(s.id);
          if (a && (s.updated || 0) <= (a.updated || 0)) continue;
          try { await api.upsertSong(keep(a, s)); wrote = true; } catch (err) { failed++; }
        }
        try { out = await api.shelves.put(m.shelves); } catch (err) { out = rekeyShelves(m.shelves); }
        wrote = true;
        const got = new Set(m.songs.map(x => x.id));
        for (const x of fresh) {
          if (!x.g) continue;
          const id = got.has(x.song.id) ? x.song.id : (m.songs.find(y => L.songKey(y) === L.songKey(x.song)) || {}).id;
          if (id) map[x.g] = { id, updated: x.song.updated || 0 };
        }
      }
      store[u.id] = map; st.set(MERGED, store);
      const text = sum.text || (updated ? 'Updated ' + updated + ' song' + (updated === 1 ? '' : 's') + ' from this device' : '');
      const any = sum.added || sum.merged || updated || sum.note;
      return { first, songs: wrote ? api.cached().songs : songs, shelves: out, favs, summary: any ? { ...sum, updated, failed, text } : null };
    },
  };
  return api;
}

/* ---------- Supabase backend ---------- */
function normUser(u) {
  if (!u) return null;
  const m = u.user_metadata || {};
  const name = String(m.full_name || m.name || (u.email || '').split('@')[0] || 'Komuz player').trim();
  const av = m.avatar_url || m.picture || null;
  return { id: u.id, name, firstName: name.split(/\s+/)[0], avatar: typeof av === 'string' && /^https:\/\//.test(av) ? av : null, email: u.email || null };
}
function supabaseBackend(o) {
  let cp = null;
  const subs = [];
  // the library's auth callbacks must not await other auth calls: hand off with a timer
  const hook = c => { c.auth.onAuthStateChange((ev, session) => {
    setTimeout(() => subs.forEach(cb => cb(session ? normUser(session.user) : null, ev)), 0); }); return c; };
  // a failed import (offline, library not cached yet) is tried again on the next call
  const getClient = () => cp || (cp = (o.client ? Promise.resolve(o.client)
    : import(SB_ESM).then(m => m.createClient(o.url, o.anonKey, { auth: {
        flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: AUTH_KEY } })))
      .then(hook).catch(e => { cp = null; throw netErr(e && e.message); }));
  const wrap = (e, status) => {
    const err = new Error(e.message || 'error'); err.code = e.code || ''; err.details = e.details || null;
    // PostgREST answers carry a code ('23505', 'P0001', '42501', 'PGRST...'); a fetch failure or a 5xx does not
    if (!e.code && (!status || status >= 500)) { err.network = true; err.code = 'OFFLINE'; }
    return err;
  };
  async function q(f) {
    const c = await getClient(); let res;
    try { res = await f(c); } catch (e) { throw netErr(e && e.message); }
    if (res && res.error) throw wrap(res.error, res.status);
    return res ? res.data : null;
  }
  getClient().catch(() => {});
  return {
    auth: {
      async current() { const c = await getClient(); const { data } = await c.auth.getSession(); return normUser(data && data.session && data.session.user); },
      async signIn(opts) {
        const c = await getClient();
        const { error } = await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: opts && opts.redirectTo } });
        if (error) throw wrap(error);
      },
      async signOut() { const c = await getClient(); await c.auth.signOut({ scope: 'local' }); },
      onChange(cb) { subs.push(cb); },
    },
    songsMine: uid => q(c => c.from('songs').select(SONG_COLS).eq('owner', uid).order('updated_at', { ascending: false }).limit(1000)),
    songUpsert: row => q(c => c.from('songs').upsert(row)),
    songDelete: id => q(c => c.from('songs').delete().eq('id', id)),
    shelvesGet: () => q(c => c.from('shelves').select('id,name,ord,song_ids').order('ord')),
    /* replace the owner's shelves: first remove the ones not in the list (so the 3-shelf limit holds), then upsert */
    async shelvesPut(rows) {
      const have = await q(c => c.from('shelves').select('id'));
      const keep = new Set(rows.map(r => r.id)), gone = (have || []).map(r => r.id).filter(id => !keep.has(id));
      if (gone.length) await q(c => c.from('shelves').delete().in('id', gone));
      if (rows.length) await q(c => c.from('shelves').upsert(rows));
    },
    favsList: () => q(c => c.from('favourites').select('id,song_id,snapshot,from_user,from_name,from_updated,updated_at')),
    favInsert: row => q(c => c.from('favourites').upsert(row, { onConflict: 'id', ignoreDuplicates: true })),
    favDelete: id => q(c => c.from('favourites').delete().eq('id', id)),
    favUpdate: (id, patch) => q(c => c.from('favourites').update(patch).eq('id', id)),
    /* the originals of your copies as they are now: [{id, visibility, hidden, updated_at}] for those that still exist
       (fav_links answers only for songs you have a copy of, hidden or private ones included; 100 ids per request) */
    async songsStamp(ids) {
      const out = [];
      for (let i = 0; i < ids.length; i += 100) out.push(...(await q(c => c.rpc('fav_links', { ids: ids.slice(i, i + 100) })) || []));
      return out;
    },
    async sharedGet(id) {
      const rows = await q(c => c.from('songs').select(SHARED_COLS).eq('id', id).eq('visibility', 'shared').eq('hidden', false).limit(1));
      return rows && rows[0] || null;
    },
    isAdmin: () => q(c => c.rpc('is_admin')),
    /* admins read every song and report (RLS): shared songs that are hidden or pinned, and any song with open reports */
    async adminList() {
      const reps = await q(c => c.from('reports').select('song_id,reason,created_at').eq('status', 'open').order('created_at').limit(1000)) || [];
      const ids = [...new Set(reps.map(r => r.song_id))].slice(0, 100);
      const songs = await q(c => c.from('songs').select(SHARED_COLS + ',hidden,level,visibility')
        .or('and(visibility.eq.shared,hidden.eq.true),and(visibility.eq.shared,pinned.eq.true)' + (ids.length ? ',id.in.(' + ids.join(',') + ')' : ''))
        .order('updated_at', { ascending: false }).limit(500)) || [];
      const owners = [...new Set(songs.map(s => s.owner))];
      const profs = owners.length ? await q(c => c.from('profiles').select('id,display_name,avatar_url').in('id', owners)) || [] : [];
      const pm = new Map(profs.map(p => [p.id, p]));
      return songs.map(s => { const p = pm.get(s.owner) || {};
        return { ...s, ease_level: s.level, uploader_name: p.display_name || '', uploader_avatar: p.avatar_url || null,
          reports: reps.filter(r => r.song_id === s.id) }; });
    },
    easeStale: (version, lim, after) => q(c => { let x = c.from('songs').select('id,owner,data,title,artist,tuning_name,ease,ease_version,visibility')
      .or('ease_version.is.null,ease_version.lt.' + Number(version)); if (after) x = x.gt('id', after); return x.order('id').limit(lim); }),
    songEase: (id, ease, version) => q(c => c.from('songs').update({ ease, ease_version: version }).eq('id', id)),
    search: p => q(c => c.rpc('search_songs', p)),
    recommended: lim => q(c => c.rpc('recommended', { lim })),
    report: row => q(c => c.from('reports').insert(row)),
    play: row => q(c => c.from('plays').insert(row)),
    review: (song, action) => q(c => c.rpc('review_song', { song, action })),
    pin: (id, on) => q(c => c.from('songs').update({ pinned: on }).eq('id', id).select('id,pinned')),
    deleteAccount: () => q(c => c.rpc('delete_my_account')),
  };
}
function create(o) {
  o = o || {};
  if (!o.client && (!o.url || !o.anonKey)) throw new Error('KCloud.create needs url and anonKey');
  return core(supabaseBackend(o), o);
}

/* ---------- in-memory fake (same interface) ---------- */
function lev(a, b) {
  if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
const words = s => getL().fold(s).split(/[^a-z0-9]+/).filter(Boolean);
/* a query word matches a word of the song: as a prefix ("jorg" -> "jorgo"), or with one typo once it has 4 letters */
const wordHit = (w, h) => h.startsWith(w) || (w.length >= 4 && (lev(w, h) <= 1 || lev(w, h.slice(0, w.length)) <= 1));
const levelOf = e => e == null ? null : getL().levelOf(e);

function fake(o) {
  o = o || {};
  const st = mkStorage(o.storage);
  const DEF_USER = { id: '00000000-0000-4000-8000-000000000001', name: 'Test Player', firstName: 'Test', avatar: null, email: 'test@example.com' };
  const fresh = () => ({ profiles: {}, songs: [], shelves: [], favourites: [], reports: [], plays: [], session: null, clock: 0 });
  const db = (o.persist && st.get(FAKE_KEY)) || fresh();
  const save = () => { if (o.persist) st.set(FAKE_KEY, db); };
  let offline = !!o.offline, down = false; // down: online, but the server answers with an error
  const subs = [], log = []; // log: the writes that reached the "server", in order (tests)
  const emit = (u, ev) => subs.forEach(cb => cb(u, ev));
  const chk = () => { if (offline || down) throw netErr(); };
  const ts = () => { db.clock = Math.max(Date.now(), (db.clock || 0) + 1); return new Date(db.clock).toISOString(); };
  const me = () => { if (!db.session) throw appErr('42501', 'not signed in'); return db.session; };
  const userOf = uid => { const p = db.profiles[uid]; return p ? { id: uid, name: p.display_name, firstName: p.display_name.split(/\s+/)[0], avatar: p.avatar_url, email: p.email || null } : null; };
  function addUser(u) {
    if (!db.profiles[u.id]) db.profiles[u.id] = { id: u.id, display_name: u.name || 'Komuz player', avatar_url: u.avatar || null,
      email: u.email || null, is_admin: !!u.isAdmin, created_at: new Date(Date.now() - 30 * 864e5).toISOString() };
    save(); return userOf(u.id);
  }
  const mineRows = (t, uid) => db[t].filter(r => r.owner === uid);
  const limit = (t, uid, n, code) => { if (!db.profiles[uid].is_admin && mineRows(t, uid).length >= n) throw appErr('P0001', code); };
  const isAdmin = () => !!(db.session && db.profiles[db.session] && db.profiles[db.session].is_admin);
  function putSong(uid, row, created) {
    const i = db.songs.findIndex(r => r.id === row.id), ex = db.songs[i];
    if (ex && ex.owner !== uid) throw appErr('42501', 'not your song');
    if (!ex) limit('songs', uid, 500, 'MAX_SONGS');
    const changed = !ex || JSON.stringify([ex.data, ex.title, ex.artist, ex.tuning_name]) !== JSON.stringify([row.data, row.title, row.artist, row.tuning_name]);
    const now = ts();
    const r = { ...(ex || { pinned: false, hidden: false, created_at: created || now }), ...clone(row), owner: uid,
      pinned: ex ? ex.pinned : false, hidden: ex ? ex.hidden : false, updated_at: changed ? now : ex.updated_at };
    if (i >= 0) db.songs[i] = r; else db.songs.push(r);
    save();
  }
  function sharedRow(r) {
    const p = db.profiles[r.owner] || {};
    return { id: r.id, owner: r.owner, title: r.title, artist: r.artist, tuning_name: r.tuning_name, category: r.category || null,
      ease: r.ease, ease_version: r.ease_version, ease_level: levelOf(r.ease), pinned: !!r.pinned, updated_at: r.updated_at,
      uploader_name: p.display_name || '', uploader_avatar: p.avatar_url || null, data: clone(r.data) };
  }
  const visible = () => db.songs.filter(r => r.visibility === 'shared' && !r.hidden);
  const be = {
    auth: {
      async current() { return db.session ? userOf(db.session) : null; },
      async signIn() { chk(); const u = addUser(o.user || DEF_USER); db.session = u.id; save(); emit(u, 'SIGNED_IN'); },
      async signOut() { db.session = null; save(); emit(null, 'SIGNED_OUT'); },
      onChange(cb) { subs.push(cb); },
    },
    async songsMine(uid) { chk(); return clone(mineRows('songs', uid)).sort((a, b) => b.updated_at.localeCompare(a.updated_at)); },
    async songUpsert(row) { chk(); putSong(me(), row); log.push('song:put:' + row.id); },
    async songDelete(id) {
      chk(); const uid = me(); log.push('song:del:' + id);
      db.songs = db.songs.filter(r => !(r.id === id && r.owner === uid));
      db.favourites.forEach(f => { if (f.song_id === id) f.song_id = null; });
      db.reports = db.reports.filter(r => r.song_id !== id); save();
    },
    async shelvesGet() { chk(); return clone(mineRows('shelves', me())).sort((a, b) => a.ord - b.ord); },
    async shelvesPut(rows) {
      chk(); const uid = me(), keep = new Set(rows.map(r => r.id));
      db.shelves = db.shelves.filter(r => r.owner !== uid || keep.has(r.id));
      for (const row of rows) {
        const i = db.shelves.findIndex(r => r.id === row.id);
        if (i >= 0) { if (db.shelves[i].owner !== uid) throw appErr('42501'); db.shelves[i] = { ...clone(row), owner: uid }; continue; }
        if (mineRows('shelves', uid).length >= 3) throw appErr('P0001', 'MAX_SHELVES');
        db.shelves.push({ ...clone(row), owner: uid });
      }
      log.push('shelves:put'); save();
    },
    async favsList() { chk(); return clone(mineRows('favourites', me())); },
    async favInsert(row) {
      chk(); const uid = me();
      if (db.favourites.some(f => f.id === row.id)) return; // on conflict (id) do nothing
      if (row.song_id && db.favourites.some(f => f.owner === uid && f.song_id === row.song_id)) throw appErr('23505', 'already a favourite');
      limit('favourites', uid, 1000, 'MAX_FAVOURITES');
      db.favourites.push({ ...clone(row), owner: uid, updated_at: ts() }); log.push('fav:put:' + row.id); save();
    },
    async favDelete(id) { chk(); const uid = me(); db.favourites = db.favourites.filter(f => !(f.id === id && f.owner === uid)); save(); },
    async favUpdate(id, patch) {
      chk(); const uid = me(), f = db.favourites.find(x => x.id === id && x.owner === uid);
      if (f) { Object.assign(f, clone(patch), { updated_at: ts() }); log.push('fav:upd:' + id); save(); }
    },
    /* fav_links: only songs the caller has a copy of, whatever their state */
    async songsStamp(ids) {
      chk(); const uid = me(), want = new Set(ids), own = new Set(db.favourites.filter(f => f.owner === uid).map(f => f.song_id));
      return db.songs.filter(r => want.has(r.id) && own.has(r.id)).map(r => ({ id: r.id, visibility: r.visibility, hidden: !!r.hidden, updated_at: r.updated_at }));
    },
    async sharedGet(id) { chk(); const r = visible().find(x => x.id === id); return r ? sharedRow(r) : null; },
    async isAdmin() { chk(); return isAdmin(); },
    async adminList() {
      chk(); if (!isAdmin()) throw appErr('42501', 'admins only');
      const open = db.reports.filter(r => r.status === 'open');
      return db.songs.filter(s => (s.visibility === 'shared' && (s.hidden || s.pinned)) || open.some(r => r.song_id === s.id))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .map(s => ({ ...sharedRow(s), visibility: s.visibility, hidden: !!s.hidden, reports: clone(open.filter(r => r.song_id === s.id)) }));
    },
    async easeStale(version, lim, after) {
      chk(); const uid = me(), adm = isAdmin();
      return clone(db.songs.filter(s => (adm || s.owner === uid) && (s.ease_version == null || s.ease_version < version) && (!after || s.id > after))
        .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).slice(0, lim));
    },
    /* as the schema has it: the owner or the admin may write it; ease alone leaves updated_at where it was */
    async songEase(id, ease, version) {
      chk(); const uid = me(), s = db.songs.find(r => r.id === id);
      if (s && (s.owner === uid || isAdmin())) { s.ease = ease; s.ease_version = version; log.push('song:ease:' + id); save(); }
    },
    async search(p) {
      chk();
      const qw = words(p.q);
      const hits = [];
      for (const r of visible()) {
        if (p.tuning && String(r.tuning_name || '').toLowerCase() !== p.tuning.toLowerCase()) continue;
        if (p.level && levelOf(r.ease) !== p.level) continue;
        const hay = words([r.title, r.artist, (db.profiles[r.owner] || {}).display_name, r.tuning_name].join(' '));
        if (qw.length && !qw.every(w => hay.some(h => wordHit(w, h)))) continue;
        const tw = words(r.title);
        const rank = (r.pinned ? 0.5 : 0) + (qw.length && qw.join(' ') === tw.join(' ') ? 1 : 0) + qw.filter(w => tw.some(h => wordHit(w, h))).length * 0.3;
        hits.push({ r, rank });
      }
      hits.sort((a, b) => b.rank - a.rank || (a.r.ease == null) - (b.r.ease == null) || (a.r.ease || 0) - (b.r.ease || 0)
        || b.r.updated_at.localeCompare(a.r.updated_at) || a.r.id.localeCompare(b.r.id));
      return hits.slice(p.off, p.off + p.lim).map(h => ({ ...sharedRow(h.r), rank: h.rank }));
    },
    async recommended(lim) {
      chk(); const old = new Date(Date.now() - 3 * 864e5).toISOString();
      return visible().filter(r => r.pinned || r.created_at < old)
        .sort((a, b) => (b.pinned - a.pinned) || (a.ease == null) - (b.ease == null) || (a.ease || 0) - (b.ease || 0) || b.updated_at.localeCompare(a.updated_at))
        .slice(0, lim).map(sharedRow);
    },
    async play(row) {
      chk(); const uid = me(), s = db.songs.find(r => r.id === row.song_id), day = new Date(ts()).toISOString().slice(0, 10);
      if (!s || s.visibility !== 'shared') throw appErr('42501', 'cannot count this song');
      db.plays = db.plays || [];
      if (db.plays.some(r => r.song_id === row.song_id && r.player === uid && r.day === day)) throw appErr('23505', 'already counted');
      db.plays.push({ song_id: row.song_id, player: uid, day }); save();
    },
    async report(row) {
      chk(); const uid = me(), s = db.songs.find(r => r.id === row.song_id);
      if (!s || s.visibility !== 'shared' || s.owner === uid) throw appErr('42501', 'cannot report this song');
      if (db.reports.some(r => r.song_id === row.song_id && r.reporter === uid)) throw appErr('23505', 'already reported');
      db.reports.push({ id: uuid(), song_id: row.song_id, reporter: uid, reason: row.reason, status: 'open', created_at: ts() });
      if (db.reports.filter(r => r.song_id === row.song_id && r.status === 'open').length >= 3) s.hidden = true;
      save();
    },
    async review(song, action) {
      chk(); if (!isAdmin()) throw appErr('42501', 'admins only');
      const s = db.songs.find(r => r.id === song);
      if (s) { if (action === 'approve') s.hidden = false; else { s.hidden = true; s.visibility = 'private'; } }
      db.reports.forEach(r => { if (r.song_id === song) r.status = 'done'; }); save();
    },
    async pin(id, on) { chk(); if (!isAdmin()) throw appErr('42501', 'admins only'); const s = db.songs.find(r => r.id === id); if (s) s.pinned = on; save();
      return s ? [{ id, pinned: s.pinned }] : []; },
    async deleteAccount() {
      chk(); const uid = me(), gone = new Set(mineRows('songs', uid).map(r => r.id));
      db.songs = db.songs.filter(r => r.owner !== uid); db.shelves = db.shelves.filter(r => r.owner !== uid);
      db.favourites = db.favourites.filter(r => r.owner !== uid); db.favourites.forEach(f => { if (gone.has(f.song_id)) f.song_id = null; });
      db.reports = db.reports.filter(r => r.reporter !== uid && !gone.has(r.song_id));
      delete db.profiles[uid]; db.session = null; save(); emit(null, 'SIGNED_OUT');
    },
  };
  const api = core(be, { storage: o.storage, online: () => !offline, hasSession: () => !!db.session, listenOnline: false, retryDelays: o.retryDelays });
  api.fake = {
    get offline() { return offline; },
    /* going back online sends the outbox, as the browser's `online` event does */
    set offline(v) { offline = !!v; if (!offline) api.flush(); },
    get down() { return down; }, set down(v) { down = !!v; },
    /* the session ends without this page asking (expired, signed out in another tab) */
    expire() { db.session = null; save(); emit(null, 'SIGNED_OUT'); },
    server: db, log, backend: be,
    addUser,
    /* the session becomes this person's (tests: someone else reports, the admin reviews) */
    as(u) { const p = addUser(u); db.session = p.id; save(); emit(p, 'SIGNED_IN'); return p; },
    setAdmin(uid, on) { if (db.profiles[uid]) db.profiles[uid].is_admin = !!on; save(); },
    /* seed(user, songs, {shared, pinned, ageDays}) -> rows: songs owned by someone else (shared by default) */
    seed(u, songs, so) {
      so = so || {}; const p = addUser(u);
      return (songs || []).map(s => { const row = toRow({ ...s, id: isUuid(s.id) ? s.id : uuid(), visibility: so.shared === false ? 'private' : 'shared' });
        putSong(p.id, row, new Date(Date.now() - (so.ageDays != null ? so.ageDays : 30) * 864e5).toISOString());
        const r = db.songs.find(x => x.id === row.id); if (so.pinned) r.pinned = true; save(); return clone(r); });
    },
    reset() { Object.assign(db, fresh()); save(); },
  };
  return api;
}

/* may this song go to the shared library? null: yes; 'image': it carries a picture (a scan must never be shared);
   'size': over 200 kB (or not a song) */
const SHARE_MAX = 200000;
function shareable(song) {
  if (!song || typeof song !== 'object') return 'size';
  let s = ''; try { s = JSON.stringify(song); } catch (e) { return 'size'; }
  return /data:image/i.test(s) ? 'image' : s.length > SHARE_MAX ? 'size' : null;
}

const KCloud = { create, fake, shareable, SB_ESM, AUTH_KEY, OUTBOX, CACHE, uuid, isUuid, tuningName, toRow, fromRow, fromShared,
  rekeyShelves, searchParams, hasSession: s => { try { return !!(s || G.localStorage).getItem(AUTH_KEY); } catch (e) { return false; } } };
if (typeof module !== 'undefined' && module.exports) module.exports = KCloud; else root.KCloud = KCloud;
})(typeof self !== 'undefined' ? self : this);
