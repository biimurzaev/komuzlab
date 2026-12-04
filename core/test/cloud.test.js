/* KCloud with the in-memory fake: sign-in merge, sign-out, the offline outbox, search, and the Supabase query building. */
const test = require('node:test');
const assert = require('node:assert');
const L = require('../library');
const C = require('../cloud');

const DAD = { 1: 50, 2: 57, 3: 50 };
const song = (id, title, ps, extra) => ({ id, title, tuning: DAD, mel: ps.map(p => ({ p: [p], b: 1, sec: null, sl: false })), updated: 1, ...extra });
/* a localStorage stand-in */
function mem(init) {
  const m = new Map(Object.entries(init || {}).map(([k, v]) => [k, JSON.stringify(v)]));
  return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, keys: () => [...m.keys()] };
}
const get = (st, k) => JSON.parse(st.getItem(k) || 'null');
const OTHER = { id: '00000000-0000-4000-8000-0000000000aa', name: 'Aibek Uulu' };
async function signedIn(o) { const api = C.fake(o); await api.ready; await api.signInGoogle(); return api; }

/* ---------- mapping ---------- */
test('song <-> row: data jsonb, title, artist, Do-Re-Mi tuning name, ease, visibility', () => {
  const id = C.uuid();
  const s = { ...song(id, '  Kara Jorgo ', [62, 64, 66]), artist: 'Folk', ease: { score: 2.4, version: 1 }, visibility: 'shared' };
  const r = C.toRow(s);
  assert.strictEqual(r.id, id);
  assert.strictEqual(r.title, 'Kara Jorgo');
  assert.strictEqual(r.artist, 'Folk');
  assert.strictEqual(r.tuning_name, 'Re · La · Re');
  assert.strictEqual(r.ease, 2.4);
  assert.strictEqual(r.ease_version, 1);
  assert.strictEqual(r.visibility, 'shared');
  assert.ok(!('id' in r.data) && !('visibility' in r.data));
  assert.deepStrictEqual(r.data.mel, s.mel);
  const back = C.fromRow({ ...r, updated_at: '2026-11-15T10:00:00Z' });
  assert.strictEqual(back.id, id);
  assert.deepStrictEqual(back.mel, s.mel);
  assert.deepStrictEqual(back.ease, { score: 2.4, version: 1 });
  assert.strictEqual(back.visibility, 'shared');
  assert.strictEqual(C.toRow(song(C.uuid(), '', [62])).title, 'Untitled');
  assert.strictEqual(C.toRow(song(C.uuid(), 'x', [62])).visibility, 'private');
  assert.strictEqual(C.tuningName({ 1: 52, 2: 57, 3: 50 }), 'Re · La · Mi');
});
test('shelves get uuid ids, at most 3, uuid song ids only', () => {
  const a = C.uuid(), keep = C.uuid();
  const out = C.rekeyShelves([{ id: 'sh1', name: 'One', order: 1, songIds: [a, 's-local', a] }, { id: keep, name: 'Zero', order: 0, songIds: [] },
    { id: 'x', name: '', order: 2, songIds: [] }, { id: 'y', name: 'Four', order: 3, songIds: [] }]);
  assert.strictEqual(out.length, 3);
  assert.deepStrictEqual(out.map(s => s.name), ['Zero', 'One', 'Shelf 3']);
  assert.strictEqual(out[0].id, keep);
  assert.ok(out.every(s => C.isUuid(s.id)));
  assert.deepStrictEqual(out[1].songIds, [a]);
  assert.deepStrictEqual(out.map(s => s.order), [0, 1, 2]);
});

/* ---------- sign-in merge, sign-out ---------- */
test('first sign-in merges the guest library into the account and says what it added', async () => {
  const guestSongs = [song('s1', 'Kara Jorgo', [62, 64, 66]), song('s2', 'Mash Botoy', [57, 59, 61]), song('s3', 'Ode to Joy', [66, 66, 67])];
  const guestShelves = [{ id: 'sh1', name: 'My songs', order: 0, songIds: ['s1', 's2'] }, { id: 'sh2', name: 'Kuu', order: 1, songIds: ['s3'] }];
  const st = mem({ 'komuz-songs': guestSongs, 'komuz-shelves': guestShelves });
  const before = [st.getItem('komuz-songs'), st.getItem('komuz-shelves')];
  const api = await signedIn({ storage: st });
  // the account already has "Kara Jorgo" (same title and notes), saved on another device
  const had = await api.upsertSong(song(C.uuid(), 'kara jorgo', [62, 64, 66]));
  const r = await api.syncGuest({ songs: get(st, 'komuz-songs'), shelves: get(st, 'komuz-shelves') });
  assert.strictEqual(r.first, true);
  assert.strictEqual(r.summary.added, 2);
  assert.strictEqual(r.summary.merged, 1);
  assert.strictEqual(r.summary.text, 'Added 2 songs from this device');
  assert.strictEqual(r.songs.length, 3);
  assert.ok(r.songs.every(s => C.isUuid(s.id)), 'account ids are uuids');
  assert.ok(r.songs.some(s => s.id === had.id), 'the account copy keeps its id');
  // the server has them, the shelves point at the account ids
  const mine = await api.listMine();
  assert.deepStrictEqual(mine.map(s => s.title).sort(), ['Mash Botoy', 'Ode to Joy', 'kara jorgo']);
  const sh = await api.shelves.get();
  assert.deepStrictEqual(sh.map(s => s.name), ['My songs', 'Kuu']);
  const idOf = t => mine.find(s => s.title === t).id;
  assert.deepStrictEqual(sh[0].songIds.slice().sort(), [had.id, idOf('Mash Botoy')].sort());
  assert.deepStrictEqual(sh[1].songIds, [idOf('Ode to Joy')]);
  // the guest library on the device is not touched
  assert.deepStrictEqual([st.getItem('komuz-songs'), st.getItem('komuz-shelves')], before);
  // only once per account and device
  const again = await api.syncGuest({ songs: get(st, 'komuz-songs'), shelves: get(st, 'komuz-shelves') });
  assert.strictEqual(again.first, false);
  assert.strictEqual(again.summary, null);
  assert.strictEqual(again.songs.length, 3);
});
test('merge on sign-in keeps at most 3 shelves and every song', async () => {
  const api = await signedIn({ storage: mem() });
  const a = await api.upsertSong(song(C.uuid(), 'A', [60])), b = await api.upsertSong(song(C.uuid(), 'B', [61]));
  await api.shelves.put([{ id: C.uuid(), name: 'One', order: 0, songIds: [a.id] }, { id: C.uuid(), name: 'Two', order: 1, songIds: [b.id] }, { id: C.uuid(), name: 'Three', order: 2, songIds: [] }]);
  const r = await api.syncGuest({ songs: [song('g1', 'G', [70])], shelves: [{ id: 'x', name: 'Guest shelf', order: 0, songIds: ['g1'] }] });
  assert.strictEqual(r.shelves.length, 3);
  const g = r.songs.find(s => s.title === 'G');
  assert.ok(r.shelves[0].songIds.includes(g.id), 'the extra shelf\'s song is on the first shelf');
  assert.match(r.summary.note, /Only 3 shelves fit/);
  assert.strictEqual((await api.shelves.get()).length, 3);
});
test('sign-out removes the account from the device and leaves the guest library', async () => {
  const st = mem({ 'komuz-songs': [song('s1', 'Guest song', [62])], 'komuz-shelves': [{ id: 'sh1', name: 'My songs', order: 0, songIds: ['s1'] }] });
  const before = [st.getItem('komuz-songs'), st.getItem('komuz-shelves')];
  const api = await signedIn({ storage: st });
  const uid = api.user().id, seen = [];
  api.onAuth(u => seen.push(u ? u.id : null));
  await api.upsertSong(song(C.uuid(), 'Account song', [64]));
  await api.listMine();
  assert.strictEqual(get(st, C.CACHE).users[uid].songs.length, 1);
  const r = await api.signOut();
  assert.strictEqual(r.dropped, 0);
  assert.strictEqual(api.user(), null);
  assert.strictEqual(api.cached(), null);
  assert.ok(!get(st, C.CACHE).users[uid], 'account cache gone');
  assert.deepStrictEqual((get(st, C.OUTBOX) || []).filter(e => e.uid === uid), []);
  assert.deepStrictEqual([st.getItem('komuz-songs'), st.getItem('komuz-shelves')], before);
  assert.strictEqual(seen[seen.length - 1], null);
  assert.deepStrictEqual(await api.listMine(), []);
  // the songs are still in the account
  await api.signInGoogle();
  assert.deepStrictEqual((await api.listMine()).map(s => s.title), ['Account song']);
});
test('writes need an account', async () => {
  const api = C.fake({ storage: mem() }); await api.ready;
  await assert.rejects(api.upsertSong(song(C.uuid(), 'x', [60])), e => e.code === 'NOT_SIGNED_IN');
});

/* ---------- offline (Review Focus 5) ---------- */
test('offline: the library opens from the cache, writes queue and are sent in order on reconnect', async () => {
  const st = mem();
  const api = await signedIn({ storage: st, persist: true });
  const a = await api.upsertSong(song(C.uuid(), 'Before', [60]));
  await api.shelves.put([{ id: C.uuid(), name: 'My songs', order: 0, songIds: [a.id] }]);
  await api.listMine(); await api.shelves.get();
  api.fake.log.length = 0;
  api.fake.offline = true;

  const b = await api.upsertSong(song(C.uuid(), 'Offline one', [62]));
  const c = await api.upsertSong(song(C.uuid(), 'Offline two', [64]));
  await api.deleteSong(a.id);
  const shelves = await api.shelves.put([{ ...(await api.shelves.get())[0], songIds: [b.id, c.id] }]);
  assert.strictEqual(api.pending(), 4);
  assert.deepStrictEqual(get(st, C.OUTBOX).map(e => e.kind + ':' + e.op), ['song:put', 'song:put', 'song:del', 'shelves:put']);
  // reads come from the cache and already show the changes
  assert.deepStrictEqual((await api.listMine()).map(s => s.title), ['Offline one', 'Offline two']);
  assert.deepStrictEqual((await api.shelves.get())[0].songIds, [b.id, c.id]);
  assert.deepStrictEqual(api.fake.server.songs.map(r => r.title), ['Before'], 'nothing reached the server');
  await assert.rejects(api.search({ q: 'x' }), e => e.code === 'OFFLINE');

  // the page is closed and opened again, still offline: the same account, the same library
  const again = C.fake({ storage: st, persist: true, offline: true });
  assert.strictEqual((await again.ready).id, api.user().id);
  assert.deepStrictEqual((await again.listMine()).map(s => s.title), ['Offline one', 'Offline two']);
  assert.strictEqual(again.pending(), 4);

  api.fake.offline = false; // like the browser's `online` event
  const r = await api.flush();
  assert.strictEqual(r.pending, 0);
  assert.strictEqual(api.pending(), 0);
  assert.deepStrictEqual(api.fake.log, ['song:put:' + b.id, 'song:put:' + c.id, 'song:del:' + a.id, 'shelves:put']);
  assert.deepStrictEqual(api.fake.server.songs.map(r => r.title).sort(), ['Offline one', 'Offline two']);
  assert.deepStrictEqual(api.fake.server.shelves[0].song_ids, shelves[0].songIds);
  assert.deepStrictEqual((await api.listMine()).map(s => s.title).sort(), ['Offline one', 'Offline two']);
});
test('outbox: one entry per kind and id, the last write wins and keeps its place', async () => {
  const st = mem();
  const api = await signedIn({ storage: st });
  api.fake.offline = true;
  const id = C.uuid(), other = C.uuid();
  await api.upsertSong(song(id, 'First', [60]));
  await api.upsertSong(song(other, 'Other', [61]));
  await api.upsertSong(song(id, 'Second', [60]));
  await api.upsertSong(song(id, 'Third', [60, 62]));
  await api.shelves.put([{ id: C.uuid(), name: 'A', order: 0, songIds: [] }]);
  await api.shelves.put([{ id: C.uuid(), name: 'B', order: 0, songIds: [id] }]);
  let box = get(st, C.OUTBOX);
  assert.deepStrictEqual(box.map(e => e.kind + ':' + e.id), ['song:' + id, 'song:' + other, 'shelves:all']);
  assert.strictEqual(box[0].payload.title, 'Third');
  assert.strictEqual(box[2].payload[0].name, 'B');
  // a delete replaces the waiting save
  await api.deleteSong(id);
  box = get(st, C.OUTBOX);
  assert.deepStrictEqual(box.map(e => e.kind + ':' + e.op), ['song:del', 'song:put', 'shelves:put']);
  api.fake.offline = false; await api.flush();
  assert.deepStrictEqual(api.fake.server.songs.map(r => r.title), ['Other']);
  assert.deepStrictEqual(get(st, C.OUTBOX), []);
});
test('a write the server refuses is dropped and reported, the rest still goes', async () => {
  const api = await signedIn({ storage: mem() });
  const errs = []; api.onError(e => errs.push(e.message));
  api.fake.offline = true;
  await api.report(C.uuid(), 'spam'); // no such shared song: refused
  const s = await api.upsertSong(song(C.uuid(), 'Kept', [60]));
  api.fake.offline = false; await api.flush();
  assert.strictEqual(errs.length, 1);
  assert.strictEqual(api.pending(), 0);
  assert.deepStrictEqual(api.fake.server.songs.map(r => r.id), [s.id]);
});

/* ---------- search (Review Focus 3) ---------- */
async function library() {
  const api = C.fake({ storage: mem() }); await api.ready;
  const DADs = [
    { ...song(C.uuid(), 'Kara Jorgo', [62, 64, 66]), artist: 'Folk dance', ease: { score: 2, version: 1 } },
    { ...song(C.uuid(), 'Күү', [57, 59]), artist: 'Niyazaaly', ease: { score: 7, version: 1 } },
    { ...song(C.uuid(), 'Mash Botoy', [57, 59, 61]), artist: 'Atay Ogonbaev', ease: { score: 4.5, version: 1 }, tuning: { 1: 52, 2: 57, 3: 50 } },
  ];
  api.fake.seed(OTHER, DADs);
  api.fake.seed(OTHER, [song(C.uuid(), 'Kara Jorgo private draft', [60])], { shared: false });
  return api;
}
const titles = r => r.map(x => x.title);
test('search: partial words, typos, Cyrillic, artist, uploader and tuning', async () => {
  const api = await library();
  assert.deepStrictEqual(titles(await api.search({ q: 'jorgo' })), ['Kara Jorgo']);
  assert.deepStrictEqual(titles(await api.search({ q: 'kuu' })), ['Күү']);
  assert.deepStrictEqual(titles(await api.search({ q: 'Кара Жорго' })), ['Kara Jorgo']);
  assert.deepStrictEqual(titles(await api.search({ q: 'kara jor' })), ['Kara Jorgo']);
  assert.deepStrictEqual(titles(await api.search({ q: 'jorgp' })), ['Kara Jorgo']);   // one wrong letter
  assert.deepStrictEqual(titles(await api.search({ q: 'ogonbaev' })), ['Mash Botoy']); // artist
  assert.strictEqual((await api.search({ q: 'aibek' })).length, 3);                    // uploader
  assert.deepStrictEqual(titles(await api.search({ q: 're la mi' })), ['Mash Botoy']); // tuning words
  assert.deepStrictEqual(await api.search({ q: 'zzzz' }), []);
  // guests can search; private songs never show
  assert.strictEqual(api.user(), null);
  assert.ok(!(await api.search({})).some(x => /private/.test(x.title)));
});
test('search: tuning and level filters, paging, result shape', async () => {
  const api = await library();
  assert.deepStrictEqual(titles(await api.search({ tuning: 'Re · La · Mi' })), ['Mash Botoy']);
  assert.deepStrictEqual(titles(await api.search({ tuning: { 1: 52, 2: 57, 3: 50 } })), ['Mash Botoy']);
  assert.deepStrictEqual(titles(await api.search({ level: 'easy' })), ['Kara Jorgo']);
  assert.deepStrictEqual(titles(await api.search({ level: 'hard' })), ['Күү']);
  assert.deepStrictEqual(titles(await api.search({ q: 'kara', level: 'hard' })), []);
  const all = await api.search({});
  assert.deepStrictEqual(titles(all), ['Kara Jorgo', 'Mash Botoy', 'Күү']); // easiest first
  assert.deepStrictEqual(titles(await api.search({ limit: 1, offset: 1 })), ['Mash Botoy']);
  const x = all[0];
  assert.strictEqual(x.uploaderName, 'Aibek Uulu');
  assert.strictEqual(x.level, 'easy');
  assert.strictEqual(x.tuningName, 'Re · La · Re');
  assert.strictEqual(x.song.title, 'Kara Jorgo');
  assert.ok(Array.isArray(x.song.mel));
  assert.deepStrictEqual(titles(await api.recommended(2)), ['Kara Jorgo', 'Mash Botoy']);
});
test('search arguments for search_songs', () => {
  assert.deepStrictEqual(C.searchParams({ q: '  kara   jorgo ', tuning: DAD, level: 'easy', limit: 20, offset: 40 }),
    { q: 'kara jorgo', tuning: 'Re · La · Re', level: 'easy', lim: 20, off: 40 });
  assert.deepStrictEqual(C.searchParams(), { q: '', tuning: null, level: null, lim: 30, off: 0 });
  assert.deepStrictEqual(C.searchParams({ level: 'nope', limit: 5000, offset: -3 }), { q: '', tuning: null, level: null, lim: 100, off: 0 });
});

/* ---------- favourites ---------- */
test('a favourite is a snapshot copy that outlives the original', async () => {
  const api = await signedIn({ storage: mem() });
  const [row] = api.fake.seed(OTHER, [song(C.uuid(), 'Kara Jorgo', [62, 64, 66])]);
  const [hit] = await api.search({ q: 'jorgo' });
  const fav = await api.favs.add(hit);
  assert.strictEqual(fav.fromId, row.id);
  assert.strictEqual(fav.fromName, 'Aibek Uulu');
  assert.notStrictEqual(fav.id, row.id);
  assert.strictEqual((await api.favs.add(hit)).id, fav.id, 'not added twice');
  api.fake.server.songs.length = 0; api.fake.server.favourites.forEach(f => { f.song_id = null; }); // the owner deletes it
  const [kept] = await api.favs.list();
  assert.strictEqual(kept.fromId, null);
  assert.deepStrictEqual(kept.mel, hit.song.mel);
  await api.favs.remove(fav.id);
  assert.deepStrictEqual(await api.favs.list(), []);
});

/* ---------- the Supabase adapter, with a stand-in client ---------- */
function stubClient(user) {
  const calls = [];
  const chain = (table, ops) => {
    const p = new Proxy(function () {}, {
      get(_, k) {
        if (k === 'then') return (res, rej) => { calls.push({ table, ops }); return Promise.resolve({ data: table === 'songs' && ops[0][0] === 'select' ? [] : null, error: null, status: 200 }).then(res, rej); };
        return (...args) => chain(table, [...ops, [k, ...args]]);
      },
    });
    return p;
  };
  return { calls,
    auth: { getSession: async () => ({ data: { session: user ? { user } : null } }), onAuthStateChange() { return { data: {} }; }, signOut: async () => ({}),
      signInWithOAuth: async a => { calls.push({ oauth: a }); return { error: null }; } },
    from: t => chain(t, []),
    rpc: async (name, args) => { calls.push({ rpc: name, args }); return { data: name === 'search_songs' ? [{ id: C.uuid(), title: 'Kara Jorgo', ease: 2, ease_level: 'easy', uploader_name: 'Aibek', data: { mel: [] } }] : null, error: null }; } };
}
test('create(): search calls search_songs, a save upserts the row, sign-in asks Google', async () => {
  const uid = C.uuid();
  const client = stubClient({ id: uid, email: 'a@example.com', user_metadata: { full_name: 'Aida Bek', avatar_url: 'https://lh3.example/a.png' } });
  const api = C.create({ client, storage: mem(), online: () => true, redirectTo: 'http://localhost:5174/' });
  const u = await api.ready;
  assert.deepStrictEqual([u.id, u.name, u.firstName, u.avatar], [uid, 'Aida Bek', 'Aida', 'https://lh3.example/a.png']);
  const res = await api.search({ q: 'jorgo', tuning: DAD, level: 'easy', limit: 10 });
  assert.deepStrictEqual(client.calls.find(c => c.rpc).args, { q: 'jorgo', tuning: 'Re · La · Re', level: 'easy', lim: 10, off: 0 });
  assert.strictEqual(res[0].title, 'Kara Jorgo');
  assert.strictEqual(res[0].uploaderName, 'Aibek');
  const id = C.uuid();
  await api.upsertSong({ ...song(id, 'Mine', [60]), ease: { score: 3.2, version: 1 } });
  const up = client.calls.find(c => c.table === 'songs' && c.ops[0][0] === 'upsert');
  const row = up.ops[0][1];
  assert.deepStrictEqual([row.id, row.title, row.tuning_name, row.ease, row.ease_version, row.visibility], [id, 'Mine', 'Re · La · Re', 3.2, 1, 'private']);
  assert.ok(!('owner' in row), 'the server sets the owner');
  await api.signInGoogle();
  const o = client.calls.find(c => c.oauth).oauth;
  assert.strictEqual(o.provider, 'google');
  assert.strictEqual(o.options.redirectTo, 'http://localhost:5174/');
  await api.review(id, 'approve');
  assert.deepStrictEqual(client.calls.filter(c => c.rpc).pop(), { rpc: 'review_song', args: { song: id, action: 'approve' } });
  await assert.rejects(api.review(id, 'nuke'), e => e.code === 'BAD_ACTION');
  assert.throws(() => C.create({}), /url and anonKey/);
});
test('create(): offline at start with a stored session keeps the cached account', async () => {
  const uid = C.uuid(), st = mem();
  st.setItem(C.AUTH_KEY, '{"x":1}');
  st.setItem(C.CACHE, JSON.stringify({ last: uid, users: { [uid]: { user: { id: uid, name: 'Aida Bek', firstName: 'Aida' }, songs: [song(C.uuid(), 'Cached', [60])], shelves: null, favs: [] } } }));
  const client = stubClient(null);
  client.auth.getSession = async () => { throw new Error('fetch failed'); };
  const api = C.create({ client, storage: st, online: () => false });
  assert.strictEqual((await api.ready).id, uid);
  assert.deepStrictEqual((await api.listMine()).map(s => s.title), ['Cached']);
});

/* ---------- review fixes ---------- */
test('limits count new rows only: shelves can be edited with 3, a song can be edited at the 500 limit', async () => {
  const api = await signedIn({ storage: mem() });
  const errs = []; api.onError(e => errs.push(e.message));
  const a = await api.upsertSong(song(C.uuid(), 'A', [60]));
  const three = await api.shelves.put([{ id: C.uuid(), name: 'One', order: 0, songIds: [] }, { id: C.uuid(), name: 'Two', order: 1, songIds: [] }, { id: C.uuid(), name: 'Three', order: 2, songIds: [] }]);
  const next = three.map((s, i) => i === 1 ? { ...s, name: 'Kuu', songIds: [a.id] } : s);
  await api.shelves.put(next);
  assert.deepStrictEqual((await api.shelves.get()).map(s => s.name + ':' + s.songIds.length), ['One:0', 'Kuu:1', 'Three:0']);
  // a fourth shelf made on another device is refused by the server
  await assert.rejects(api.fake.backend.shelvesPut([...next, { id: C.uuid(), name: 'Four', order: 2, songIds: [] }].map(s => ({ id: s.id, name: s.name, ord: s.order, song_ids: s.songIds }))), /MAX_SHELVES/);
  // 500 songs: saving one of them again works, a 501st does not
  const uid = api.user().id, srv = api.fake.server;
  while (srv.songs.filter(r => r.owner === uid).length < 500) srv.songs.push({ ...srv.songs[0], id: C.uuid(), title: 'Filler' });
  await api.upsertSong({ ...a, title: 'A, edited' });
  assert.strictEqual(srv.songs.find(r => r.id === a.id).title, 'A, edited');
  assert.deepStrictEqual(errs, []);
  await assert.rejects(api.upsertSong(song(C.uuid(), 'One too many', [61])), /MAX_SONGS/);
  assert.strictEqual(errs.length, 1);
});
test('sending the outbox twice is harmless', async () => {
  const st = mem();
  const api = await signedIn({ storage: st });
  const errs = []; api.onError(e => errs.push(e.message));
  const [row] = api.fake.seed(OTHER, [song(C.uuid(), 'Kara Jorgo', [62, 64, 66])]);
  const [hit] = await api.search({ q: 'jorgo' });
  const gone = await api.upsertSong(song(C.uuid(), 'Gone', [61]));
  api.fake.offline = true;
  const s = await api.upsertSong(song(C.uuid(), 'Mine', [60]));
  await api.deleteSong(gone.id);
  await api.shelves.put([{ id: C.uuid(), name: 'My songs', order: 0, songIds: [s.id] }]);
  const fav = await api.favs.add(hit);
  await api.report(row.id, 'spam');
  const box = get(st, C.OUTBOX);
  assert.deepStrictEqual(box.map(e => e.kind + ':' + e.op), ['song:put', 'song:del', 'shelves:put', 'fav:put', 'report:put']);
  api.fake.offline = false; await api.flush();
  const srv = api.fake.server, uid = api.user().id;
  const snap = () => JSON.stringify([srv.songs.filter(r => r.owner === uid).map(r => [r.id, r.title]), srv.shelves.map(r => [r.id, r.name, r.song_ids]),
    srv.favourites.map(f => f.id), srv.reports.map(r => [r.song_id, r.reason])]);
  const once = snap();
  assert.deepStrictEqual(JSON.parse(once)[0], [[s.id, 'Mine']]);
  // the answers to the first send were lost: everything is sent again, twice
  for (const round of ['again', 'third']) {
    st.setItem(C.OUTBOX, JSON.stringify(box.map((e, i) => ({ ...e, seq: round + i }))));
    const r = await api.flush();
    assert.strictEqual(r.pending, 0);
    assert.deepStrictEqual(r.failed, []);
  }
  assert.deepStrictEqual(errs, []);
  assert.strictEqual(snap(), once);
  assert.deepStrictEqual(srv.favourites.map(f => f.id), [fav.id]);
  assert.strictEqual(srv.reports.length, 1);
});
test('a sign-out that did not come from this page (expired session, another tab) wipes the account from the device', async () => {
  const st = mem({ 'komuz-songs': [song('s1', 'Guest song', [62])] });
  const before = st.getItem('komuz-songs');
  const api = await signedIn({ storage: st });
  const uid = api.user().id, seen = [];
  api.onAuth(u => seen.push(u ? u.id : null));
  await api.upsertSong(song(C.uuid(), 'Account song', [64]));
  api.fake.offline = true;
  await api.upsertSong(song(C.uuid(), 'Waiting', [65]));
  assert.strictEqual(api.pending(), 1);
  api.fake.expire();
  assert.strictEqual(api.user(), null);
  assert.strictEqual(seen[seen.length - 1], null);
  assert.ok(!get(st, C.CACHE).users[uid], 'account cache gone');
  assert.deepStrictEqual(get(st, C.OUTBOX).filter(e => e.uid === uid), []);
  assert.strictEqual(st.getItem('komuz-songs'), before);
});
test('guest songs added or changed after the first sign-in are merged on the next one', async () => {
  const st = mem();
  const api = await signedIn({ storage: st });
  const g1 = song('s1', 'Kara Jorgo', [62, 64, 66]);
  const r1 = await api.syncGuest({ songs: [g1], shelves: [{ id: 'sh1', name: 'My songs', order: 0, songIds: ['s1'] }] });
  assert.strictEqual(r1.summary.text, 'Added 1 song from this device');
  await api.signOut(); await api.signInGoogle();
  // nothing new: nothing to say
  const r2 = await api.syncGuest({ songs: [g1], shelves: [{ id: 'sh1', name: 'My songs', order: 0, songIds: ['s1'] }] });
  assert.strictEqual(r2.first, false);
  assert.strictEqual(r2.summary, null);
  assert.strictEqual(r2.songs.length, 1);
  // a new guest song, and the first one changed
  const g1b = { ...song('s1', 'Kara Jorgo', [62, 64, 66, 67]), updated: 5 }, g2 = song('s2', 'Mash Botoy', [57, 59, 61]);
  await api.signOut(); await api.signInGoogle();
  const r3 = await api.syncGuest({ songs: [g1b, g2], shelves: [{ id: 'sh1', name: 'My songs', order: 0, songIds: ['s1', 's2'] }] });
  assert.strictEqual(r3.summary.added, 1);
  assert.strictEqual(r3.summary.updated, 1);
  assert.strictEqual(r3.summary.text, 'Added 1 song from this device');
  const mine = await api.listMine();
  assert.deepStrictEqual(mine.map(s => s.title).sort(), ['Kara Jorgo', 'Mash Botoy']);
  assert.strictEqual(mine.find(s => s.title === 'Kara Jorgo').mel.length, 4, 'the changed guest song updated its account copy');
  assert.strictEqual(mine.find(s => s.title === 'Kara Jorgo').id, r1.songs[0].id, 'same account song');
  const sh = await api.shelves.get();
  assert.strictEqual(sh.length, 1);
  assert.deepStrictEqual(sh[0].songIds.slice().sort(), mine.map(s => s.id).sort());
  // only a change: "Updated"
  await api.signOut(); await api.signInGoogle();
  const r4 = await api.syncGuest({ songs: [g1b, { ...g2, mel: g1b.mel, updated: 9 }], shelves: [] });
  assert.strictEqual(r4.summary.text, 'Updated 1 song from this device');
});
test('a song merged from the device and then deleted from the account is not added again', async () => {
  const api = await signedIn({ storage: mem() });
  const guest = { songs: [song('s1', 'Kara Jorgo', [62, 64, 66]), song('s2', 'Mash Botoy', [57, 59])], shelves: [] };
  const r1 = await api.syncGuest(guest);
  await api.deleteSong(r1.songs.find(s => s.title === 'Kara Jorgo').id);
  await api.signOut(); await api.signInGoogle();
  const r2 = await api.syncGuest(guest);
  assert.strictEqual(r2.summary, null);
  assert.deepStrictEqual((await api.listMine()).map(s => s.title), ['Mash Botoy']);
  // not even when the guest copy changes later
  await api.signOut(); await api.signInGoogle();
  const r3 = await api.syncGuest({ songs: [{ ...guest.songs[0], updated: 50 }, guest.songs[1]], shelves: [] });
  assert.strictEqual(r3.summary, null);
  assert.deepStrictEqual((await api.listMine()).map(s => s.title), ['Mash Botoy']);
});
test('a merged guest copy that is newer keeps the account song shared', async () => {
  const api = await signedIn({ storage: mem() });
  const a = await api.upsertSong({ ...song(C.uuid(), 'Kara Jorgo', [62, 64, 66]), visibility: 'shared' });
  await api.syncGuest({ songs: [{ ...song('s1', 'Kara Jorgo', [62, 64, 66]), updated: 99, desc: 'newer' }], shelves: [] });
  const row = api.fake.server.songs.find(r => r.id === a.id);
  assert.strictEqual(row.data.desc, 'newer');
  assert.strictEqual(row.visibility, 'shared');
});
test('after a server error the outbox is tried again by itself', async () => {
  const api = await signedIn({ storage: mem(), retryDelays: [10, 10, 10] });
  api.fake.down = true; // online, but the server answers 5xx
  const r = await api.upsertSong(song(C.uuid(), 'Later', [60]));
  assert.strictEqual(api.pending(), 1);
  api.fake.down = false;
  await new Promise(res => setTimeout(res, 80));
  assert.strictEqual(api.pending(), 0);
  assert.deepStrictEqual(api.fake.server.songs.map(x => x.id), [r.id]);
});

/* ---------- shared library: favourites, reports, admin, paging (Task 5) ---------- */
const U = n => ({ id: '00000000-0000-4000-8000-0000000000b' + n, name: 'Reporter ' + n });
const sharedIds = async api => (await api.search({})).map(x => x.id);
test('Review Focus 4: the owner deletes a favourited song: the copy stays playable, the link is dropped', async () => {
  const api = await signedIn({ storage: mem() }), meU = api.user();
  const [row] = api.fake.seed(OTHER, [song(C.uuid(), 'Kara Jorgo', [62, 64, 66])]);
  const [hit] = await api.search({ q: 'jorgo' });
  const fav = await api.favs.add(hit);
  await api.shelves.put([{ id: 'sh1', name: 'Kuu', order: 0, songIds: [fav.id] }]);
  api.fake.as(OTHER); await api.deleteSong(row.id); // the owner, on their own device
  assert.strictEqual(api.fake.server.songs.length, 0);
  api.fake.as(meU);
  assert.deepStrictEqual(await api.favs.check(), { updates: [], dropped: [] }, 'nothing to say: the link went quietly');
  const [kept] = await api.favs.list();
  assert.strictEqual(kept.id, fav.id);
  assert.strictEqual(kept.fromId, null);
  assert.strictEqual(kept.fromName, 'Aibek Uulu', 'still "from Aibek Uulu"');
  assert.deepStrictEqual(kept.mel, hit.song.mel);
  assert.deepStrictEqual(kept.tuning, DAD);
  assert.deepStrictEqual((await api.shelves.get())[0].songIds, [fav.id], 'still on its shelf');
  assert.deepStrictEqual(await api.search({ q: 'jorgo' }), []);
});
test('a favourite whose original is unpublished keeps playing and loses its link', async () => {
  const api = await signedIn({ storage: mem() });
  const s = song(C.uuid(), 'Mash Botoy', [57, 59, 61]);
  api.fake.seed(OTHER, [s]);
  const fav = await api.favs.add((await api.search({ q: 'mash' }))[0]);
  api.fake.seed(OTHER, [s], { shared: false }); // the owner stops sharing
  assert.deepStrictEqual(await api.favs.check(), { updates: [], dropped: [fav.id] });
  const [kept] = await api.favs.list();
  assert.strictEqual(kept.fromId, null);
  assert.deepStrictEqual(kept.mel, s.mel);
  assert.strictEqual(api.fake.server.favourites[0].song_id, null);
  assert.deepStrictEqual(await api.favs.check(), { updates: [], dropped: [] });
});
test('update available: the original is newer than the copy; one refresh takes it', async () => {
  const api = await signedIn({ storage: mem() }), meU = api.user();
  const id = C.uuid();
  api.fake.seed(OTHER, [song(id, 'Kara Jorgo', [62, 64, 66])]);
  const fav = await api.favs.add((await api.search({ q: 'jorgo' }))[0]);
  assert.deepStrictEqual(await api.favs.check(), { updates: [], dropped: [] });
  // a new ease score alone is not an update
  api.fake.as(OTHER); await api.fake.backend.songEase(id, 2.5, 1); api.fake.as(meU);
  assert.deepStrictEqual((await api.favs.check()).updates, []);
  // the owner fixes a note
  api.fake.seed(OTHER, [song(id, 'Kara Jorgo', [62, 64, 67])]);
  assert.deepStrictEqual(await api.favs.check(), { updates: [fav.id], dropped: [] });
  assert.deepStrictEqual((await api.favs.list())[0].mel.map(n => n.p[0]), [62, 64, 66], 'the copy does not change by itself');
  const got = await api.favs.refresh(fav.id);
  assert.strictEqual(got.id, fav.id);
  assert.strictEqual(got.fromId, id);
  assert.deepStrictEqual(got.mel.map(n => n.p[0]), [62, 64, 67]);
  assert.ok(got.fromUpdated > fav.fromUpdated);
  assert.deepStrictEqual((await api.favs.list())[0].mel.map(n => n.p[0]), [62, 64, 67]);
  assert.deepStrictEqual(await api.favs.check(), { updates: [], dropped: [] });
  // offline there is nothing to compare with
  api.fake.offline = true;
  await assert.rejects(api.favs.check(), e => e.code === 'OFFLINE');
  await assert.rejects(api.favs.refresh(fav.id), e => e.code === 'OFFLINE');
});
test('a favourite made offline and refreshed later: the insert is sent before the change', async () => {
  const api = await signedIn({ storage: mem() });
  const id = C.uuid();
  api.fake.seed(OTHER, [song(id, 'Kara Jorgo', [62, 64, 66])]);
  const [hit] = await api.search({ q: 'jorgo' });
  api.fake.offline = true;
  const fav = await api.favs.add(hit);
  api.fake.offline = false; await api.flush();
  api.fake.seed(OTHER, [song(id, 'Kara Jorgo', [62, 64, 68])]);
  await api.favs.refresh(fav.id);
  assert.deepStrictEqual(api.fake.log.filter(x => /^fav/.test(x)), ['fav:put:' + fav.id, 'fav:upd:' + fav.id]);
  assert.deepStrictEqual(api.fake.server.favourites[0].snapshot.mel.map(n => n.p[0]), [62, 64, 68]);
});
test('reports: three people hide a song; the owner cannot report it; one report per person', async () => {
  const api = await signedIn({ storage: mem() });
  const [row] = api.fake.seed(OTHER, [song(C.uuid(), 'Kara Jorgo', [62, 64, 66])]);
  api.fake.as(U(1)); await api.report(row.id, 'Spam');
  await api.report(row.id, 'Spam again'); // sent twice: counts once, no error
  assert.strictEqual(api.fake.server.reports.length, 1);
  api.fake.as(U(2)); await api.report(row.id, 'Wrong notes: bar 3');
  assert.deepStrictEqual(await sharedIds(api), [row.id], 'two reports: still listed');
  api.fake.as(OTHER);
  await assert.rejects(api.report(row.id, 'Other'), e => e.code === '42501');
  api.fake.as(U(3)); await api.report(row.id, 'Not a komuz tune');
  assert.deepStrictEqual(await sharedIds(api), [], 'three open reports: hidden until the admin looks');
  assert.strictEqual(api.fake.server.songs[0].hidden, true);
  assert.deepStrictEqual(api.fake.server.reports.map(r => r.reason), ['Spam', 'Wrong notes: bar 3', 'Not a komuz tune']);
  // a report made offline is sent later
  const [two] = api.fake.seed(OTHER, [song(C.uuid(), 'Mash Botoy', [57, 59, 61])]);
  api.fake.offline = true; await api.report(two.id, 'Offensive');
  assert.strictEqual(api.pending(), 1);
  api.fake.offline = false; await api.flush();
  assert.strictEqual(api.fake.server.reports.filter(r => r.song_id === two.id).length, 1);
});
test('admin: only the admin sees the queue, reviews and pins', async () => {
  const api = await signedIn({ storage: mem() }), meU = api.user();
  const [bad, good] = api.fake.seed(OTHER, [{ ...song(C.uuid(), 'Kara Jorgo', [62, 64, 66]), ease: { score: 5, version: 1 } },
    { ...song(C.uuid(), 'Күү', [57, 59]), ease: { score: 7, version: 1 } }]);
  for (const n of [1, 2, 3]) { api.fake.as(U(n)); await api.report(bad.id, 'Spam'); }
  api.fake.as(meU);
  // not the admin
  assert.strictEqual(await api.isAdmin(), false);
  await assert.rejects(api.admin.list(), e => e.code === '42501');
  await assert.rejects(api.review(bad.id, 'approve'), e => e.code === '42501');
  await assert.rejects(api.pin(good.id, true), e => e.code === '42501');
  await assert.rejects(api.admin.recomputeEase(() => ({ score: 1, version: 1 })), e => e.code === '42501');
  assert.strictEqual(api.fake.server.songs.find(s => s.id === bad.id).hidden, true);
  assert.strictEqual(api.fake.server.songs.find(s => s.id === good.id).pinned, false);
  // the admin
  api.fake.setAdmin(meU.id, true);
  assert.strictEqual(await api.isAdmin(), true);
  let l = await api.admin.list();
  assert.deepStrictEqual(l.queue.map(x => x.id), [bad.id]);
  assert.strictEqual(l.queue[0].hidden, true);
  assert.strictEqual(l.queue[0].reports.length, 3);
  assert.strictEqual(l.queue[0].reports[0].reason, 'Spam');
  assert.strictEqual(l.queue[0].uploaderName, 'Aibek Uulu');
  assert.ok(Array.isArray(l.queue[0].song.mel), 'the admin can open it');
  assert.deepStrictEqual(l.pinned, []);
  await api.review(bad.id, 'approve');
  assert.deepStrictEqual((await sharedIds(api)).sort(), [bad.id, good.id].sort());
  assert.ok(api.fake.server.reports.every(r => r.status === 'done'));
  assert.deepStrictEqual((await api.admin.list()).queue, []);
  await api.pin(good.id, true);
  assert.deepStrictEqual(titles(await api.recommended(5)), ['Күү', 'Kara Jorgo'], 'pinned first, though it is harder');
  assert.deepStrictEqual((await api.admin.list()).pinned.map(x => x.id), [good.id]);
  await api.pin(good.id, false);
  assert.deepStrictEqual((await api.admin.list()).pinned, []);
  await api.review(bad.id, 'remove');
  assert.deepStrictEqual(await sharedIds(api), [good.id]);
  assert.strictEqual(api.fake.server.songs.find(s => s.id === bad.id).visibility, 'private');
  await assert.rejects(api.review(bad.id, 'burn'), e => e.code === 'BAD_ACTION');
  // a guest is nobody's admin
  await api.signOut();
  assert.strictEqual(await api.isAdmin(), false);
});
test('admin: recompute ease re-scores songs with an old version, everyone\'s, without touching their dates', async () => {
  const api = await signedIn({ storage: mem() }), meU = api.user();
  api.fake.setAdmin(meU.id, true);
  const mineOld = await api.upsertSong({ ...song(C.uuid(), 'Mine', [60, 62]), ease: { score: 9, version: 0 } });
  const rows = api.fake.seed(OTHER, [
    { ...song(C.uuid(), 'Old score', [62, 64, 66]), ease: { score: 9, version: 0 } },
    song(C.uuid(), 'No score', [57, 59]),
    { ...song(C.uuid(), 'Current', [57, 59, 61]), ease: { score: 4, version: 1 } },
    { ...song(C.uuid(), 'Cannot be scored', [57]), ease: { score: 9, version: 0 } }]);
  const before = new Map(api.fake.server.songs.map(s => [s.id, s.updated_at]));
  const seen = [];
  const res = await api.admin.recomputeEase(s => { seen.push(s.title); if (/Cannot/.test(s.title)) throw new Error('no fit'); return { score: s.mel.length, version: 1 }; }, 1);
  assert.deepStrictEqual(seen.slice().sort(), ['Cannot be scored', 'Mine', 'No score', 'Old score']);
  assert.deepStrictEqual(res, { checked: 4, updated: 3, failed: 1 });
  const by = t => api.fake.server.songs.find(s => s.title === t);
  assert.deepStrictEqual([by('Old score').ease, by('Old score').ease_version], [3, 1]);
  assert.deepStrictEqual([by('No score').ease, by('No score').ease_version], [2, 1]);
  assert.deepStrictEqual([by('Mine').ease, by('Mine').ease_version], [2, 1]);
  assert.strictEqual(by('Current').ease, 4);
  assert.strictEqual(by('Cannot be scored').ease_version, 0);
  assert.ok(api.fake.server.songs.every(s => s.updated_at === before.get(s.id)), 'nobody gets an "Update available" from a new score');
  assert.strictEqual((await api.listMine()).find(s => s.id === mineOld.id).ease.score, 2);
  assert.strictEqual(rows.length, 4);
});
test('search paging: 20 a page, asking for one more tells whether there is a next page', async () => {
  const api = C.fake({ storage: mem() }); await api.ready;
  api.fake.seed(OTHER, Array.from({ length: 45 }, (_, i) => ({ ...song(C.uuid(), 'Tune ' + String(i + 1).padStart(2, '0'), [60 + i % 5]), ease: { score: 1 + i / 10, version: 1 } })));
  const PAGE = 20, got = [];
  const sizes = [];
  for (let off = 0; ; off += PAGE) {
    const rows = await api.search({ limit: PAGE + 1, offset: off });
    sizes.push(rows.length);
    got.push(...rows.slice(0, PAGE));
    if (rows.length <= PAGE) break;
  }
  assert.deepStrictEqual(sizes, [21, 21, 5]);
  assert.strictEqual(got.length, 45);
  assert.strictEqual(new Set(got.map(x => x.id)).size, 45, 'no song twice');
  assert.deepStrictEqual(titles(got).slice(0, 3), ['Tune 01', 'Tune 02', 'Tune 03']);
  assert.strictEqual(titles(got)[44], 'Tune 45');
  assert.deepStrictEqual(await api.search({ limit: PAGE + 1, offset: 60 }), []);
  assert.strictEqual((await api.search({ q: 'tune', level: 'easy', limit: PAGE + 1 })).length, 20, 'filters page too');
});
test('create(): the admin and favourite checks ask Supabase the way the schema allows', async () => {
  const me = { id: C.uuid(), email: 'a@example.com', user_metadata: { full_name: 'Admin' } };
  const client = stubClient(me);
  const api = C.create({ client, storage: mem(), online: () => true, listenOnline: false });
  await api.ready;
  assert.strictEqual(await api.isAdmin(), false); // the stand-in answers null
  assert.ok(client.calls.some(c => c.rpc === 'is_admin'));
  // the stand-in returns no row for the update: nothing was pinned, and the caller hears about it
  await assert.rejects(api.pin('abc', true), e => e.code === 'NOT_CHANGED');
  const pin = client.calls.find(c => c.table === 'songs' && c.ops[0][0] === 'update');
  assert.deepStrictEqual(pin.ops, [['update', { pinned: true }], ['eq', 'id', 'abc'], ['select', 'id,pinned']]);
  assert.deepStrictEqual(await api.favs.check(), { updates: [], dropped: [] });
});
test('a favourite whose original is hidden by reports keeps its link, and is live again once the admin approves', async () => {
  const api = await signedIn({ storage: mem() }), meU = api.user();
  const id = C.uuid();
  api.fake.seed(OTHER, [song(id, 'Kara Jorgo', [62, 64, 66])]);
  const fav = await api.favs.add((await api.search({ q: 'jorgo' }))[0]);
  for (const n of [1, 2, 3]) { api.fake.as(U(n)); await api.report(id, 'Spam'); }
  api.fake.as(meU);
  assert.deepStrictEqual(await api.search({ q: 'jorgo' }), [], 'hidden from the library');
  assert.deepStrictEqual(await api.favs.check(), { updates: [], dropped: [] }, 'hidden: nothing said, nothing dropped');
  assert.strictEqual((await api.favs.list())[0].fromId, id);
  // the owner fixes a note while it is hidden: no update is offered yet, and a refresh leaves the copy alone
  api.fake.seed(OTHER, [song(id, 'Kara Jorgo', [62, 64, 67])]);
  assert.deepStrictEqual(await api.favs.check(), { updates: [], dropped: [] });
  const same = await api.favs.refresh(fav.id);
  assert.strictEqual(same.fromId, id);
  assert.deepStrictEqual(same.mel.map(n => n.p[0]), [62, 64, 66]);
  assert.strictEqual(api.fake.server.favourites[0].song_id, id);
  // the admin approves
  api.fake.setAdmin(meU.id, true); await api.review(id, 'approve'); api.fake.setAdmin(meU.id, false);
  assert.deepStrictEqual(await api.favs.check(), { updates: [fav.id], dropped: [] });
  assert.strictEqual((await api.favs.list())[0].fromId, id, 'link still there');
  assert.deepStrictEqual((await api.favs.refresh(fav.id)).mel.map(n => n.p[0]), [62, 64, 67]);
  // fav_links answers only for songs the caller has a copy of
  const [other] = api.fake.seed(OTHER, [song(C.uuid(), 'Mash Botoy', [57, 59, 61])], { shared: false });
  assert.deepStrictEqual((await api.fake.backend.songsStamp([id, other.id])).map(r => r.id), [id]);
});
test('admin queue: open reports on a song its owner has since unpublished are still listed and can be closed', async () => {
  const api = await signedIn({ storage: mem() }), meU = api.user();
  const s = song(C.uuid(), 'Kara Jorgo', [62, 64, 66]);
  api.fake.seed(OTHER, [s]);
  api.fake.as(U(1)); await api.report(s.id, 'Offensive');
  api.fake.seed(OTHER, [s], { shared: false }); // the owner stops sharing
  api.fake.as(meU); api.fake.setAdmin(meU.id, true);
  const l = await api.admin.list();
  assert.deepStrictEqual(l.queue.map(x => [x.id, x.shared, x.reports.length]), [[s.id, false, 1]]);
  await api.review(s.id, 'approve');
  assert.deepStrictEqual((await api.admin.list()).queue, []);
  assert.strictEqual(api.fake.server.songs[0].visibility, 'private', 'approving does not publish it again');
});
test('pin says so when nothing changed', async () => {
  const api = await signedIn({ storage: mem() }), meU = api.user();
  const [row] = api.fake.seed(OTHER, [song(C.uuid(), 'Kara Jorgo', [62, 64, 66])]);
  api.fake.setAdmin(meU.id, true);
  await api.pin(row.id, true);
  assert.strictEqual(api.fake.server.songs[0].pinned, true);
  await assert.rejects(api.pin(C.uuid(), true), e => e.code === 'NOT_CHANGED'); // no such song
});
test('shareable: no pictures, at most 200 kB', () => {
  const ok = song(C.uuid(), 'Kara Jorgo', [62, 64, 66]);
  assert.strictEqual(C.shareable(ok), null);
  assert.strictEqual(C.shareable({ ...ok, score: { page: 'data:image/png;base64,AAAA' } }), 'image');
  assert.strictEqual(C.shareable({ ...ok, desc: 'DATA:IMAGE/jpeg;base64,AA' }), 'image');
  assert.strictEqual(C.shareable({ ...ok, tab: 'x'.repeat(200001) }), 'size');
  assert.strictEqual(C.shareable({ ...ok, tab: 'x'.repeat(150000) }), null);
  assert.strictEqual(C.shareable(null), 'size');
});
test('plays: one per person per shared song per day; private songs and guests are not counted', async () => {
  const api = await signedIn({ storage: mem() });
  const [row] = api.fake.seed(OTHER, [song(C.uuid(), 'Kara Jorgo', [62, 64, 66])]);
  api.fake.as(U(1)); await api.played(row.id); await api.played(row.id);
  api.fake.as(U(2)); await api.played(row.id);
  assert.strictEqual(api.fake.server.plays.length, 2);
  await api.played('not-a-song'); // ignored, never throws
  assert.strictEqual(api.fake.server.plays.length, 2);
});
