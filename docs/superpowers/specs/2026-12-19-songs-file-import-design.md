# Import a songs file (approved 2026-12-19)

**Why:** the owner's 20 songs lived in the claude.ai artifact's database. KomuzLab now runs on its own site, where songs are
kept in each browser, so they need a way in.

**What:** Import > Choose sheet music also takes a KomuzLab songs file (`.json`: `{docs:[{id,data}]}`, one doc per song and
an optional `shelves` doc `{list}`).
- `KLib.importFile(text, {songs, shelves})` (DOM-free) reads, checks and merges with the existing `KLib.merge`; the page saves.
- Every known song field is kept; unknown fields and broken entries are dropped. A file with no usable song changes nothing.
- The same song again makes no copy, the newer content wins. A different song with a taken title gets " (2)".
- Shelves merge by name, at most 3; the songs of extra shelves go onto the first.
- If the browser has no room, nothing is changed and the page says so.
- Only for songs kept in this browser: not in the claude.ai artifact, not while signed in.

**Approaches:** (picked) a file on the existing Import page; building the songs into the app would give every visitor the
owner's library; sign-in (Supabase) syncs devices but is a much bigger setup.

**Not included:** exporting a backup from the site.
