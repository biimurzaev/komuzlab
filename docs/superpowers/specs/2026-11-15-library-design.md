# KomuzLab — library: personal shelves, shared library, first-visit picks — design

Date: 2026-11-15. Status: for the user's approval. Decisions not quoted are the designer's calls.

## Intent (user's words, condensed)
"When there will be hundreds of songs this carousel will get messy." The library becomes personal: a new visitor gets a couple of easy songs recommended; there is a global library where you search songs other people uploaded and add them to favourites and to your own library; your own library has up to three shelves you name yourself ("one is classic, kuu; one modern songs; one anime — it's up to the user; one, two or three, three is the max"). Global search mainly by title, artist, tuning and uploader; more categories later. Guests can use the site and keep their own library and view things; the goal is sign-in with the easiest option (Google), no own accounts/email codes. Backend: Supabase (user picked A).

## Three parts
1. **My library** (works for guests and signed-in users): up to 3 user-named shelves; each holds songs (own uploads/saves and favourites from the shared library). A song may sit on several shelves. "All my songs" list with search, filter and sort under the shelves.
2. **Shared library** (Supabase): signed-in users publish their songs; anyone (guests too) can search and open published songs; signed-in users favourite them (adds to My library; pick a shelf).
3. **First visit**: a few easy songs recommended, from the shared library (or the built-in melodies when offline/empty), ranked by an ease score.

Order: 1 and 3 first (no server needed), then 2.

## Goals
- Scales to hundreds/thousands of songs: list-first UI with search; the 3D book shelf becomes the visual of each personal shelf (a short row of covers), not the only way to browse.
- Guest mode is complete for personal use; signing in adds publish, favourites from others, and sync across devices.
- Sign in with Google only (Supabase Auth, Google provider). No passwords, no email codes.
- Search shared songs by title, artist, tuning and uploader, typo-tolerant (Postgres full-text + trigram), filters by tuning and ease; categories later (field reserved).

## Non-goals (this round)
- Comments, ratings, following people, playlists beyond the 3 shelves, categories UI, payments.
- Email/password accounts, other OAuth providers.
- Moderation tooling beyond "report" + owner delete + an admin flag (see Constraints).

## Anti-goals
- A guest losing their songs when they sign in (guest library must merge into the account).
- Anyone editing or deleting someone else's song.
- The library getting slow with thousands of songs (search runs server-side; client lists are virtualised/paginated).
- Uploaded copyrighted scans being redistributed: the shared library stores the **song data** (notes/tab/tuning, the same JSON the app saves), not the original scan/PDF images.

## Data
- **Song** (same document the app saves today: title, tuning, tabTuning, tab, chords, chordPins, mel, oct, chordMode, tempo, by, desc, score/scorePrint, updated) plus new fields: `artist` (string, optional), `category` (reserved, null for now), `ease` (number, computed), `visibility` (`private` | `shared`).
- **Shelf**: `{id, name, order (0–2), songIds[]}`; max 3 per user; default one shelf "My songs" for new users.
- **Favourite**: `{userId, songId}`.
- Guest storage: localStorage/IndexedDB (existing `komuz-songs` + new `komuz-shelves`, `komuz-favs`); on first sign-in, merge into the account (no duplicates by id/title+mel print).
- Supabase tables: `songs` (owner uuid, fields above, `search tsvector` generated from title+artist+uploader name+tuning name, trigram index on title/artist), `shelves`, `favourites`, `profiles` (display name from Google, avatar url), `reports`. Row-level security: songs readable by all when `visibility='shared'`, owner-only otherwise; insert/update/delete by owner; shelves/favourites/profiles owner-only (profiles readable for display name).
- The claude.ai artifact keeps working as today (its own db); Supabase is used on the standalone site.

## Ease score (designer's call)
From the fitted tab in the song's tuning: position changes per 16 notes, share of notes on string 3, highest window, note count, fastest note value. Lower = easier. First visit shows the 3–5 easiest shared songs (fallback: easiest built-in melodies). Also shown as a small "Easy / Medium / Hard" label in lists.

## Screens (designer's calls)
- **Songs** screen: header with search; tabs "My library" | "Shared library".
  - My library: the shelves (1–3) as rows, each a short horizontal row of covers (the existing 3D book look, scaled down) with its name and an edit menu (rename, reorder, delete; "+ New shelf" while < 3); below, "All my songs" list (search, filter by shelf/tuning/ease, sort recent/A–Z/ease). Row = title, artist/source, tuning, ease, mini neck strip (light columns at 2,4,5,7,9,13 and the song's range) — the signature from the unslop direction; click opens; ⋯ = add to shelf, publish/unpublish, details, delete.
  - Shared library: search box (title, artist, tuning, uploader), filters (tuning, ease), results list (same row style + uploader name), ♡ favourite (signed in) → choose shelf; open works for guests.
  - First visit (no songs yet): "Start with these" — 3–5 easy songs, then the search.
- Sign-in: a "Sign in with Google" button in the nav menu; signed-in state shows avatar/name; sign out in its menu.
- Publish: from a song's ⋯ menu or after saving ("Share to the library" toggle), with artist field.

## Cookies / privacy (designer's call)
Supabase keeps the session token in localStorage; it's strictly necessary, so no consent banner now. A short privacy note page (what is stored, how to delete your account and songs). A banner only if analytics are added later.

## Constraints
- Single-file app + static site on GitHub Pages; Supabase JS client from a CDN at an exact version, loaded only when the shared library or sign-in is used.
- The user must create the Supabase project and the Google OAuth client (account creation is theirs); I provide step-by-step instructions and the SQL (tables, indexes, RLS policies) to paste; the anon key is public by design, the service key is never in the client.
- Tests: pure logic (ease score, merge, shelf rules, search query building) in core/ with node tests; Supabase access behind a small adapter so it can be faked in tests.
- Visual system per the landing-page-design skill and the unslop direction (quiet chrome, one accent, the cover and the neck strip as moments).

## Decisions from the builder check (designer's calls)
1. **Source of truth.** Signed in: the account (Supabase) holds everything of yours — private and shared songs (the song JSON, never scans), shelves and favourites; the device keeps a cache for offline use. Guest: the device only. First sign-in: guest songs/shelves are merged into the account (dedupe by id or by title + note print); max 3 shelves after the merge (extra shelves' songs go to the first shelf, with a note). Sign-out: the account's songs are removed from this device (shared devices stay private); the guest library on that device is untouched. Signing in on a second device that has guest songs: the same merge, with a one-line summary "Added 4 songs from this device".
2. **Publish = song data only.** Others see the tab, sheet and playback the app builds from the data; no scan is ever uploaded.
3. **Favourite = a snapshot copy** in your library (works offline, survives the owner's changes or deletion), marked "from <uploader>". If the original is updated, the row shows "Update available" (one tap to refresh); if it's unpublished or deleted, your copy stays and the link is dropped.
4. **Moderation.** The site owner (the user) is the admin (an `is_admin` flag on their profile). Any signed-in user can report a shared song; a song with 3 open reports is hidden automatically until the admin reviews it in a small admin view (approve / remove). Owners can always unpublish or delete their own songs.
5. **Ease score** is computed in the app when publishing (and on save), stored with `ease_version`; the admin view can recompute all songs when the formula changes. It only ranks suggestions, so a tampered value does little harm.
6. **First visit:** the admin can pin songs as "Recommended"; the first-visit list shows pinned easy songs first, then the easiest shared songs, then built-in melodies as the offline fallback. The old single carousel is replaced by the shelf rows.
7. Search vector includes the uploader's display name; a profile name change re-indexes via a trigger. Tuning names come from the app's fixed Do-Re-Mi naming.

## Left to the builder
Exact SQL, pagination size, debounce, how covers scale in shelf rows, mobile layout details.
