-- KomuzLab shared library: Supabase schema.
-- Paste the whole file into Supabase -> SQL Editor -> Run. Safe to run again (it updates what is there).
-- Stores only the app's song JSON (notes, tab, tuning...), never scans or images.
--
-- Tables: profiles, songs, shelves, favourites, reports.
-- Functions the app calls: search_songs, recommended, review_song (admin), delete_my_account.

set search_path = public, extensions;

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------------------------------
-- Text helpers
-- ---------------------------------------------------------------------------------------------

-- norm(t): lower case, accents removed ("Küü" -> "kuu"), null -> ''. Declared immutable so it can be indexed;
-- it calls unaccent with an explicit dictionary, which is what makes that safe. Built dynamically so it works
-- whichever schema the unaccent extension lives in.
do $do$
declare s text;
begin
  select n.nspname into s from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'unaccent';
  execute format($f$
    create or replace function public.norm(t text) returns text
    language sql immutable parallel safe
    as $b$ select lower(%1$I.unaccent(%2$L::regdictionary, coalesce(t, ''))) $b$
  $f$, s, quote_ident(s) || '.unaccent');
end
$do$;

-- prefix_tsquery('kara jor') -> 'kara':* & 'jor':*  (null for an empty query). Only letters and digits survive,
-- so user input can never break the tsquery syntax.
create or replace function public.prefix_tsquery(q text) returns tsquery
language sql immutable parallel safe
as $$
  select case when w = '' then null else to_tsquery('simple', w) end
  from (
    select coalesce(string_agg(t || ':*', ' & '), '') as w
    from regexp_split_to_table(public.norm(q), '[^[:alnum:]]+') as t
    where t <> ''
  ) x
$$;

-- The search document: title (A), artist (B), uploader name (C), tuning name (C).
create or replace function public.song_search_vector(title text, artist text, uploader text, tuning text) returns tsvector
language sql immutable parallel safe
as $$
  select setweight(to_tsvector('simple', public.norm(title)), 'A')
      || setweight(to_tsvector('simple', public.norm(artist)), 'B')
      || setweight(to_tsvector('simple', public.norm(uploader)), 'C')
      || setweight(to_tsvector('simple', public.norm(tuning)), 'C')
$$;

-- Song JSON sanity: an object, under 200 kB, and no embedded images.
create or replace function public.song_json_ok(d jsonb) returns boolean
language sql immutable parallel safe
as $$
  select d is not null
     and jsonb_typeof(d) = 'object'
     and octet_length(d::text) < 200000
     and position('data:image' in d::text) = 0
$$;

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  avatar_url   text check (avatar_url is null or char_length(avatar_url) <= 1000),
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.songs (
  id           uuid primary key default gen_random_uuid(),
  owner        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  data         jsonb not null constraint songs_data_ok check (public.song_json_ok(data)),
  title        text not null check (char_length(title) between 1 and 200),
  artist       text check (artist is null or char_length(artist) <= 200),
  tuning_name  text check (tuning_name is null or char_length(tuning_name) <= 60),
  category     text check (category is null or char_length(category) <= 60),   -- reserved, null for now
  ease         real,
  ease_version int,
  level        text check (level is null or level in ('easy', 'medium', 'hard')),
  visibility   text not null default 'private' check (visibility in ('private', 'shared')),
  pinned       boolean not null default false,   -- admin: "Recommended"
  hidden       boolean not null default false,   -- set at 3 open reports, cleared by the admin
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(), -- moves only when the song itself changes (title, artist, tuning, data)
  search       tsvector                              -- kept by the songs_before trigger
);

create table if not exists public.shelves (
  id         uuid primary key default gen_random_uuid(),
  owner      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 60),
  ord        int not null default 0 check (ord between 0 and 2),
  song_ids   uuid[] not null default '{}',   -- ids of own songs and of favourites (favourites.id)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A favourite is a snapshot copy. song_id is the link to the original; it becomes null when the original is deleted
-- (the copy stays playable). Shelves refer to the copy by favourites.id.
create table if not exists public.favourites (
  id           uuid primary key default gen_random_uuid(),
  owner        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  song_id      uuid references public.songs (id) on delete set null,
  snapshot     jsonb not null constraint favourites_snapshot_ok check (public.song_json_ok(snapshot)),
  from_user    uuid references public.profiles (id) on delete set null,
  from_name    text check (from_name is null or char_length(from_name) <= 80),
  from_updated timestamptz,   -- songs.updated_at of the original when copied; newer original = "Update available"
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint favourites_owner_song unique (owner, song_id)
);

create table if not exists public.reports (
  id         uuid primary key default gen_random_uuid(),
  song_id    uuid not null references public.songs (id) on delete cascade,
  reporter   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reason     text not null check (char_length(reason) between 1 and 500),
  status     text not null default 'open' check (status in ('open', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reports_one_per_reporter unique (song_id, reporter)
);

-- ---------------------------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------------------------

create index if not exists songs_search_gin   on public.songs using gin (search);
create index if not exists songs_title_trgm   on public.songs using gin (public.norm(title) gin_trgm_ops);
create index if not exists songs_artist_trgm  on public.songs using gin (public.norm(artist) gin_trgm_ops);
create index if not exists songs_owner        on public.songs (owner);
create index if not exists songs_shared_rank  on public.songs (pinned desc, ease) where visibility = 'shared' and not hidden;
create index if not exists shelves_owner      on public.shelves (owner);
create index if not exists favourites_song    on public.favourites (song_id);
create index if not exists reports_song_open  on public.reports (song_id) where status = 'open';
create index if not exists reports_reporter   on public.reports (reporter);

-- ---------------------------------------------------------------------------------------------
-- Who is asking
-- ---------------------------------------------------------------------------------------------

-- true when the signed-in user is an admin.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false)
$$;

-- true for the project owner's own tools (SQL Editor, service role, triggers running as owner) and for admins;
-- false for an ordinary signed-in user or a guest calling through the API.
create or replace function public.is_privileged() returns boolean
language sql stable set search_path = ''
as $$
  select current_user not in ('anon', 'authenticated') or public.is_admin()
$$;

-- ---------------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------------

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
    if new.owner is distinct from old.owner then raise exception 'owner cannot change'; end if;
  end if;
  new.updated_at := now();
  return new;
end
$$;

-- shelves, favourites: owner fixed, timestamps kept by the server.
drop trigger if exists shelves_touch on public.shelves;
create trigger shelves_touch before insert or update on public.shelves
  for each row execute function public.touch_updated_at();
drop trigger if exists favourites_touch on public.favourites;
create trigger favourites_touch before insert or update on public.favourites
  for each row execute function public.touch_updated_at();

-- reports: reporter fixed, a new report is always open.
create or replace function public.reports_before() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    if not public.is_privileged() then new.status := 'open'; end if;
  else
    new.created_at := old.created_at;
    new.reporter := old.reporter;
    new.song_id := old.song_id;
  end if;
  new.updated_at := now();
  return new;
end
$$;
drop trigger if exists reports_before on public.reports;
create trigger reports_before before insert or update on public.reports
  for each row execute function public.reports_before();

-- profiles: nobody makes themselves admin through the app. is_admin changes only from the SQL Editor.
create or replace function public.profiles_before() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    if current_user in ('anon', 'authenticated') then new.is_admin := false; end if;
  else
    new.created_at := old.created_at;
    if new.id is distinct from old.id then raise exception 'profile id cannot change'; end if;
    if new.is_admin is distinct from old.is_admin and current_user in ('anon', 'authenticated') then
      raise exception 'is_admin can only be changed from the Supabase SQL Editor' using errcode = '42501';
    end if;
  end if;
  new.display_name := left(btrim(coalesce(new.display_name, '')), 80);
  new.updated_at := now();
  return new;
end
$$;
drop trigger if exists profiles_before on public.profiles;
create trigger profiles_before before insert or update on public.profiles
  for each row execute function public.profiles_before();

-- A new Google sign-in gets a profile: name and picture from the Google account (never the e-mail address).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
                  nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
                  'Komuz player'), 80),
    left(coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'), 1000)
  )
  on conflict (id) do nothing;
  return new;
end
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- People who signed in before this file was run get their profile now.
insert into public.profiles (id, display_name, avatar_url)
select u.id,
       left(coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
                     nullif(btrim(u.raw_user_meta_data ->> 'name'), ''), 'Komuz player'), 80),
       left(coalesce(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture'), 1000)
from auth.users u
on conflict (id) do nothing;

-- songs: owner fixed; pinned/hidden only by admins; updated_at moves only when the song changes;
-- level filled from ease when the app did not send it; search document rebuilt every write.
create or replace function public.songs_before() returns trigger
language plpgsql set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    if not public.is_privileged() then
      new.pinned := false;
      new.hidden := false;
    end if;
  else
    if new.owner is distinct from old.owner then raise exception 'owner cannot change'; end if;
    new.created_at := old.created_at;
    if not public.is_privileged() then
      new.pinned := old.pinned;
      new.hidden := old.hidden;
    end if;
    if (new.data, new.title, new.artist, new.tuning_name)
       is distinct from (old.data, old.title, old.artist, old.tuning_name) then
      new.updated_at := now();
    else
      new.updated_at := old.updated_at;
    end if;
  end if;
  if new.level is null and new.ease is not null then
    new.level := case when new.ease < 3 then 'easy' when new.ease < 6 then 'medium' else 'hard' end;
  end if;
  new.search := public.song_search_vector(
    new.title, new.artist,
    (select p.display_name from public.profiles p where p.id = new.owner),
    new.tuning_name);
  return new;
end
$$;
drop trigger if exists songs_before on public.songs;
create trigger songs_before before insert or update on public.songs
  for each row execute function public.songs_before();

-- Max 3 shelves per person.
create or replace function public.shelves_limit() returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('komuz-shelves:' || new.owner::text, 0));
  if (select count(*) from public.shelves s where s.owner = new.owner) >= 3 then
    raise exception 'MAX_SHELVES: at most 3 shelves' using errcode = 'P0001';
  end if;
  return new;
end
$$;
drop trigger if exists shelves_limit on public.shelves;
create trigger shelves_limit before insert on public.shelves
  for each row execute function public.shelves_limit();

-- 3 open reports hide the song until the admin reviews it.
create or replace function public.reports_after() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'open' then
    update public.songs s set hidden = true
    where s.id = new.song_id and not s.hidden
      and (select count(*) from public.reports r where r.song_id = new.song_id and r.status = 'open') >= 3;
  end if;
  return null;
end
$$;
drop trigger if exists reports_after on public.reports;
create trigger reports_after after insert or update of status on public.reports
  for each row execute function public.reports_after();

-- A new display name re-indexes that person's songs (the uploader name is part of the search document).
create or replace function public.profiles_after_name() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.songs set search = null where owner = new.id;   -- songs_before rebuilds it
  return null;
end
$$;
drop trigger if exists profiles_after_name on public.profiles;
create trigger profiles_after_name after update of display_name on public.profiles
  for each row when (old.display_name is distinct from new.display_name)
  execute function public.profiles_after_name();

-- Fill search for rows written before this version of the file.
update public.songs set search = null where search is null;

-- ---------------------------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------------------------

alter table public.profiles   enable row level security;
alter table public.songs      enable row level security;
alter table public.shelves    enable row level security;
alter table public.favourites enable row level security;
alter table public.reports    enable row level security;

-- profiles: names and pictures are public (shown as "uploaded by"); you edit only your own.
drop policy if exists profiles_read       on public.profiles;
drop policy if exists profiles_insert_own on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_read on public.profiles for select to anon, authenticated using (true);
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (id = (select auth.uid()) and is_admin = false);
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- songs: shared and not hidden = everyone (guests too); your own = everything; admins read and update all.
drop policy if exists songs_read_shared on public.songs;
drop policy if exists songs_read_own    on public.songs;
drop policy if exists songs_read_admin  on public.songs;
drop policy if exists songs_insert_own  on public.songs;
drop policy if exists songs_update_own  on public.songs;
drop policy if exists songs_update_admin on public.songs;
drop policy if exists songs_delete_own  on public.songs;
create policy songs_read_shared on public.songs for select to anon, authenticated
  using (visibility = 'shared' and not hidden);
create policy songs_read_own on public.songs for select to authenticated
  using (owner = (select auth.uid()));
create policy songs_read_admin on public.songs for select to authenticated
  using ((select public.is_admin()));
create policy songs_insert_own on public.songs for insert to authenticated
  with check (owner = (select auth.uid()));
create policy songs_update_own on public.songs for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy songs_update_admin on public.songs for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy songs_delete_own on public.songs for delete to authenticated
  using (owner = (select auth.uid()));

-- shelves, favourites: owner only.
drop policy if exists shelves_own on public.shelves;
create policy shelves_own on public.shelves for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
drop policy if exists favourites_own on public.favourites;
create policy favourites_own on public.favourites for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- reports: a signed-in user reports someone else's shared song once and sees their own reports;
-- admins see and close all.
drop policy if exists reports_insert     on public.reports;
drop policy if exists reports_read       on public.reports;
drop policy if exists reports_update_admin on public.reports;
drop policy if exists reports_delete_admin on public.reports;
create policy reports_insert on public.reports for insert to authenticated
  with check (
    reporter = (select auth.uid()) and status = 'open'
    and exists (select 1 from public.songs s
                where s.id = song_id and s.visibility = 'shared' and s.owner <> (select auth.uid())));
create policy reports_read on public.reports for select to authenticated
  using (reporter = (select auth.uid()) or (select public.is_admin()));
create policy reports_update_admin on public.reports for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy reports_delete_admin on public.reports for delete to authenticated
  using ((select public.is_admin()));

-- Table rights (RLS above narrows them to rows). Guests only ever read.
grant usage on schema public, extensions to anon, authenticated;
revoke all on public.profiles, public.songs, public.shelves, public.favourites, public.reports from anon;
grant select (id, display_name, avatar_url) on public.profiles to anon;   -- not is_admin
grant select on public.songs to anon;
grant select, insert, update, delete on public.profiles, public.songs, public.shelves, public.favourites, public.reports
  to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Functions the app calls (supabase.rpc)
-- ---------------------------------------------------------------------------------------------

-- Load pg_trgm now so the threshold setting on search_songs is checked against the real parameter.
do $$ begin perform word_similarity('a', 'a'); end $$;

-- search_songs: shared songs matching q by words (prefixes: "jorg" finds "Kara Jorgo") or by similarity
-- (typos: "jorgp" finds "Kara Jorgo"), accents ignored ("kuu" = "küü"); title/artist/uploader/tuning name.
-- Optional exact tuning name and level filters. The row's level comes back as ease_level
-- (a function cannot use "level" for both an argument and a result column). Pinned songs first, then best match, then easiest.
-- Empty q lists all shared songs. Runs with the caller's rights (RLS applies).
drop function if exists public.search_songs(text, text, text, int, int);
create function public.search_songs(q text default '', tuning text default null, level text default null,
                                    lim int default 30, off int default 0)
returns table (id uuid, owner uuid, title text, artist text, tuning_name text, category text,
               ease real, ease_version int, ease_level text, pinned boolean, updated_at timestamptz,
               uploader_name text, uploader_avatar text, data jsonb, rank real)
language sql stable security invoker
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.5
as $$
  with p as (
    select public.norm(search_songs.q) as nq, public.prefix_tsquery(search_songs.q) as tq
  )
  select s.id, s.owner, s.title, s.artist, s.tuning_name, s.category,
         s.ease, s.ease_version, s.level, s.pinned, s.updated_at,
         pr.display_name, pr.avatar_url, s.data,
         (case when p.nq = '' then 0
               else coalesce(ts_rank(s.search, p.tq), 0)
                  + word_similarity(p.nq, public.norm(s.title))
                  + 0.6 * word_similarity(p.nq, public.norm(s.artist))
                  + case when public.norm(s.title) = p.nq then 1 else 0 end
          end)::real as rank
  from public.songs s
  join public.profiles pr on pr.id = s.owner
  cross join p
  where s.visibility = 'shared' and not s.hidden
    and (p.nq = ''
         or (p.tq is not null and s.search @@ p.tq)
         or p.nq <% public.norm(s.title)
         or p.nq <% public.norm(s.artist))
    and (coalesce(search_songs.tuning, '') = '' or lower(s.tuning_name) = lower(search_songs.tuning))
    and (coalesce(search_songs.level, '') = '' or s.level = search_songs.level)
  order by s.pinned desc, rank desc, s.ease asc nulls last, s.updated_at desc, s.id
  limit least(greatest(coalesce(search_songs.lim, 30), 1), 100)
  offset greatest(coalesce(search_songs.off, 0), 0)
$$;

-- recommended: first-visit picks. Pinned first, then the easiest shared songs.
drop function if exists public.recommended(int);
create function public.recommended(lim int default 5)
returns table (id uuid, owner uuid, title text, artist text, tuning_name text, category text,
               ease real, ease_version int, ease_level text, pinned boolean, updated_at timestamptz,
               uploader_name text, uploader_avatar text, data jsonb)
language sql stable security invoker
set search_path = public, extensions, pg_temp
as $$
  select s.id, s.owner, s.title, s.artist, s.tuning_name, s.category,
         s.ease, s.ease_version, s.level, s.pinned, s.updated_at,
         pr.display_name, pr.avatar_url, s.data
  from public.songs s
  join public.profiles pr on pr.id = s.owner
  where s.visibility = 'shared' and not s.hidden
  order by s.pinned desc, s.ease asc nulls last, s.updated_at desc, s.id
  limit least(greatest(coalesce(recommended.lim, 5), 1), 50)
$$;

-- review_song (admins): 'approve' = back in the library, reports closed;
-- 'remove' = out of the shared library (made private and kept hidden; the owner still has it), reports closed.
create or replace function public.review_song(song uuid, action text) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  if action = 'approve' then
    update public.songs set hidden = false where id = song;
  elsif action = 'remove' then
    update public.songs set hidden = true, visibility = 'private' where id = song;
  else
    raise exception 'action must be approve or remove';
  end if;
  update public.reports set status = 'done' where song_id = song and status = 'open';
end
$$;

-- delete_my_account: removes the signed-in person's account with their profile, songs, shelves, favourites
-- and reports (copies others made of their songs stay with those people).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from auth.users where id = auth.uid();
end
$$;

revoke all on function public.search_songs(text, text, text, int, int) from public;
revoke all on function public.recommended(int) from public;
revoke all on function public.review_song(uuid, text) from public;
revoke all on function public.delete_my_account() from public;
grant execute on function public.search_songs(text, text, text, int, int) to anon, authenticated;
grant execute on function public.recommended(int) to anon, authenticated;
grant execute on function public.review_song(uuid, text) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.is_admin() to anon, authenticated;
