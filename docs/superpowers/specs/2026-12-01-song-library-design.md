# Song library: the songbook now, room for modern songs later

**Why.** KomuzLab needs songs to learn. Start with what is free to publish (traditional küüs), and get the app ready for licensed modern songs later.

**Approaches.**
- Songbook read with the existing sheet reader and shipped next to the page as `songbook.json`, loaded when Books first shows (picked: no hand work, the page stays small).
- Hand-checking each piece before shipping it (too slow for ~285 pieces. Pieces ship marked "not checked by ear" instead).
- Putting the songbook in the cloud shared library (needs an account and a server. The file works offline and in the artifact).

**What was built.**
- `core/build-songbook.js` reads every piece listed in `komuz-book-contents.md` from the PDF page images. Pieces that share a page with another piece, are too short, or fit no tuning (no string above Si, B3) are skipped.
- Books: a "Komuz songbook" row on phones, and the songbook listed after the built-in melodies in the Shared list, filtered by search. Each piece says it comes from the songbook page N and is not yet checked.
- Sharing asks "Whose song is it?": traditional / I wrote it / its author let me share it / someone else's. Someone else's song cannot be shared; it stays private. The answer is saved on the song (`rights`).
- Reporting has a "Copyright: I own this song" reason (reports, auto-hide at 3 and admin review already existed).
- Plays: `plays` table (one row per person, shared song and day), admin-only, and a `song_plays` view with title, artist, rights and counts. These are the numbers a licensing deal pays on. Run the new part of `supabase/schema.sql` in Supabase to turn it on.

**Left open.**
- Who holds rights to the songbook edition itself (the transcriptions). Check before promoting it widely.
- Checking pieces by ear, marking them `checked: true`.
