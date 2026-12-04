-- KomuzLab shared library: Supabase schema.
-- Paste the whole file into Supabase -> SQL Editor -> Run. Safe to run again (it updates what is there).
-- Stores only the app's song JSON (notes, tab, tuning...), never scans or images.
--
-- Tables: profiles, songs, shelves, favourites, reports.
-- Functions the app calls: search_songs, recommended, fav_links, review_song (admin), delete_my_account.

set search_path = public, extensions;

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------------------------------
-- Text helpers
-- ---------------------------------------------------------------------------------------------

-- norm(t): one spelling for search. Kyrgyz/Russian Cyrillic is written in Latin letters first
-- ("Кара Жорго" -> "kara jorgo", "Күү" -> "kuu"), then accents go ("Küü" -> "kuu"), then lower case; null -> ''.
-- Must stay in step with fold() in core/library.js (checked by core/test/library.test.js).
-- Declared immutable so it can be indexed; unaccent is called with an explicit dictionary, which makes that safe.
-- Built dynamically so it works whichever schema the unaccent extension lives in.
do $do$
declare s text;
begin
  select n.nspname into s from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'unaccent';
  execute format($f$
    create or replace function public.norm(t text) returns text
    language sql immutable parallel safe
    as $b$ select lower(%1$I.unaccent(%2$L::regdictionary, translate(
      replace(replace(replace(replace(replace(replace(replace(
      replace(replace(replace(replace(replace(replace(replace(coalesce(t, ''),
        'ё', 'yo'), 'Ё', 'yo'), 'ч', 'ch'), 'Ч', 'ch'), 'ш', 'sh'), 'Ш', 'sh'), 'щ', 'sh'), 'Щ', 'sh'),
        'ю', 'yu'), 'Ю', 'yu'), 'я', 'ya'), 'Я', 'ya'), 'ц', 'ts'), 'Ц', 'ts'),
      'абвгдежзийклмнңоөпрстуүфхыэАБВГДЕЖЗИЙКЛМНҢОӨПРСТУҮФХЫЭъьЪЬ',
      'abvgdejziyklmnnooprstuufhyeabvgdejziyklmnnooprstuufhye'))) $b$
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
     and d::text !~* 'data:image'
$$;

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  avatar_url   text,
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now(),   -- reports count toward hiding once this is a day old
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
  level        text check (level is null or level in ('easy', 'medium', 'hard')),   -- always derived from ease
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

-- Checks kept here (dropped and added again) so a re-run brings older tables up to date.
alter table public.profiles drop constraint if exists profiles_avatar_https;
alter table public.profiles add constraint profiles_avatar_https
  check (avatar_url is null or (avatar_url ~ '^https://' and char_length(avatar_url) <= 1000));
alter table public.shelves drop constraint if exists shelves_song_ids_max;
alter table public.shelves add constraint shelves_song_ids_max check (cardinality(song_ids) <= 2000);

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
create index if not exists reports_reporter   on public.reports (reporter, created_at);

-- norm() may have changed since the indexes were built: rebuild them.
reindex index public.songs_title_trgm;
reindex index public.songs_artist_trgm;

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
    new.created_at := clock_timestamp();
  else
    new.created_at := old.created_at;
    if new.owner is distinct from old.owner then raise exception 'owner cannot change'; end if;
  end if;
  new.updated_at := clock_timestamp();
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

-- Per-person limits: 3 shelves, 500 songs, 1000 favourites (not for admins or the project owner).
-- BEFORE INSERT triggers also fire for an upsert (insert ... on conflict do update) of a row that is already there,
-- before the conflict is seen. Saving an existing row again must not count as a new one, so those pass straight through.
create or replace function public.owner_limit() returns trigger
language plpgsql set search_path = ''
as $$
declare lim int := tg_argv[0]::int; n int; found boolean;
begin
  execute format('select exists (select 1 from public.%I where id = $1)', tg_table_name) into found using new.id;
  if found then return new; end if;   -- an upsert of an existing row: not a new one
  if public.is_privileged() and tg_table_name <> 'shelves' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('komuz-' || tg_table_name || ':' || new.owner::text, 0));
  execute format('select count(*) from public.%I where owner = $1', tg_table_name) into n using new.owner;
  if n >= lim then
    raise exception '%: at most % %', upper('max_' || tg_table_name), lim, tg_table_name using errcode = 'P0001';
  end if;
  return new;
end
$$;
drop trigger if exists shelves_limit on public.shelves;
create trigger shelves_limit before insert on public.shelves
  for each row execute function public.owner_limit('3');
drop trigger if exists songs_limit on public.songs;
create trigger songs_limit before insert on public.songs
  for each row execute function public.owner_limit('500');
drop trigger if exists favourites_limit on public.favourites;
create trigger favourites_limit before insert on public.favourites
  for each row execute function public.owner_limit('1000');

-- reports: reporter fixed, a new report is always open, at most 10 reports per person per 24 hours.
create or replace function public.reports_before() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := clock_timestamp();
    if not public.is_privileged() then
      new.status := 'open';
      if (select count(*) from public.reports r
          where r.reporter = new.reporter and r.created_at > now() - interval '24 hours') >= 10 then
        raise exception 'REPORT_LIMIT: at most 10 reports a day' using errcode = 'P0001';
      end if;
    end if;
  else
    new.created_at := old.created_at;
    new.reporter := old.reporter;
    new.song_id := old.song_id;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end
$$;
drop trigger if exists reports_before on public.reports;
create trigger reports_before before insert or update on public.reports
  for each row execute function public.reports_before();

-- profiles: nobody makes themselves admin through the app (is_admin changes only from the SQL Editor);
-- created_at (used for the report rule) cannot be moved by the user.
create or replace function public.profiles_before() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if current_user in ('anon', 'authenticated') then
      new.is_admin := false;
      new.created_at := clock_timestamp();
    end if;
  else
    if new.id is distinct from old.id then raise exception 'profile id cannot change'; end if;
    if current_user in ('anon', 'authenticated') then
      new.created_at := old.created_at;
      if new.is_admin is distinct from old.is_admin then
        raise exception 'is_admin can only be changed from the Supabase SQL Editor' using errcode = '42501';
      end if;
    end if;
  end if;
  new.display_name := left(btrim(coalesce(new.display_name, '')), 80);
  new.updated_at := clock_timestamp();
  return new;
end
$$;
drop trigger if exists profiles_before on public.profiles;
create trigger profiles_before before insert or update on public.profiles
  for each row execute function public.profiles_before();

-- Name and picture from the Google account (never the e-mail address). Picture only if it is an https address.
create or replace function public.profile_name(meta jsonb) returns text
language sql immutable set search_path = ''
as $$
  select left(coalesce(nullif(btrim(meta ->> 'full_name'), ''), nullif(btrim(meta ->> 'name'), ''), 'Komuz player'), 80)
$$;
create or replace function public.profile_avatar(meta jsonb) returns text
language sql immutable set search_path = ''
as $$
  select case when a ~ '^https://' and char_length(a) <= 1000 then a end
  from (select coalesce(meta ->> 'avatar_url', meta ->> 'picture') as a) x
$$;

-- A new Google sign-in gets a profile.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, public.profile_name(new.raw_user_meta_data), public.profile_avatar(new.raw_user_meta_data))
  on conflict (id) do nothing;
  return new;
end
$$;
-- auth.users belongs to Supabase, so the trigger is only created when missing (dropping it would not be allowed).
do $$
begin
  if not exists (select 1 from pg_trigger
                 where tgname = 'on_auth_user_created' and tgrelid = 'auth.users'::regclass) then
    create trigger on_auth_user_created after insert on auth.users
      for each row execute function public.handle_new_user();
  end if;
end
$$;

-- People who signed in before this file was run get their profile now.
insert into public.profiles (id, display_name, avatar_url)
select u.id, public.profile_name(u.raw_user_meta_data), public.profile_avatar(u.raw_user_meta_data)
from auth.users u
on conflict (id) do nothing;

-- songs: owner fixed; pinned/hidden only by admins; updated_at moves only when the song changes;
-- level derived from ease; search document rebuilt on every write.
create or replace function public.songs_before() returns trigger
language plpgsql set search_path = public, extensions, pg_temp
as $$
declare ts timestamptz := clock_timestamp();
begin
  if tg_op = 'INSERT' then
    if not public.is_privileged() or new.created_at is null then new.created_at := ts; end if;
    new.updated_at := new.created_at;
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
      new.updated_at := ts;
    else
      new.updated_at := old.updated_at;
    end if;
  end if;
  new.level := case when new.ease is null then null
                    when new.ease < 3 then 'easy' when new.ease < 6 then 'medium' else 'hard' end;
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

-- 3 open reports from accounts older than a day hide the song until the admin reviews it.
create or replace function public.reports_after() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.songs where id = new.song_id for update;   -- one report at a time per song
  if new.status = 'open' then
    update public.songs s set hidden = true
    where s.id = new.song_id and not s.hidden
      and (select count(*) from public.reports r join public.profiles p on p.id = r.reporter
           where r.song_id = new.song_id and r.status = 'open'
             and p.created_at < now() - interval '1 day') >= 3;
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

-- Rebuild every search document and level (norm() or the rules may have changed since the last run).
update public.songs set search = null;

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
-- (typos: "jorgp" finds "Kara Jorgo"); accents ignored and Cyrillic folded to Latin ("kuu" = "küü" = "күү",
-- "жорго" = "jorgo"); over title, artist, uploader and tuning name. Optional exact tuning name and level filters.
-- The row's level comes back as ease_level (a function cannot use "level" for both an argument and a result column).
-- Best match first (pinned songs get a bonus), then easiest. Empty q lists all shared songs, pinned first.
-- Runs with the caller's rights (RLS applies).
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
         (case when s.pinned then 0.5 else 0 end
          + case when p.nq = '' then 0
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
  order by rank desc, s.ease asc nulls last, s.updated_at desc, s.id
  limit least(greatest(coalesce(search_songs.lim, 30), 1), 100)
  offset greatest(coalesce(search_songs.off, 0), 0)
$$;

-- recommended: first-visit picks. Pinned songs first, then the easiest shared songs that have been
-- up for at least 3 days (so a brand-new upload with a tampered ease cannot jump straight to the front).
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
    and (s.pinned or s.created_at < now() - interval '3 days')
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

-- fav_links: the state of the originals of the caller's own favourites, so the app can tell "newer" (Update
-- available) from "no longer shared" (the link is dropped) from "hidden until the admin has looked" (the link is
-- kept). Row-level security hides private and hidden songs from other people, so this runs as the definer; it
-- answers only for ids the caller has a favourite copy of, and gives no song content.
create or replace function public.fav_links(ids uuid[])
returns table (id uuid, visibility text, hidden boolean, updated_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select s.id, s.visibility, s.hidden, s.updated_at
  from public.songs s
  where s.id = any (fav_links.ids)
    and exists (select 1 from public.favourites f
                where f.owner = (select auth.uid()) and f.song_id = s.id)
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

-- Function rights.
revoke all on function public.search_songs(text, text, text, int, int) from public;
revoke all on function public.recommended(int) from public;
revoke all on function public.review_song(uuid, text) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
revoke all on function public.fav_links(uuid[]) from public, anon;
grant execute on function public.search_songs(text, text, text, int, int) to anon, authenticated;
grant execute on function public.recommended(int) to anon, authenticated;
grant execute on function public.review_song(uuid, text) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.fav_links(uuid[]) to authenticated;
grant execute on function public.norm(text), public.prefix_tsquery(text),
  public.song_search_vector(text, text, text, text), public.song_json_ok(jsonb),
  public.is_admin(), public.is_privileged() to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Plays: one row per person per shared song per day (what licensing deals pay on). Only the admin reads them.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.plays (
  song_id uuid not null references public.songs (id) on delete cascade,
  player  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  day     date not null default current_date,
  primary key (song_id, player, day)
);
alter table public.plays enable row level security;
revoke all on public.plays from anon;
grant insert, select on public.plays to authenticated;
drop policy if exists plays_insert on public.plays;
create policy plays_insert on public.plays for insert to authenticated
  with check (player = (select auth.uid()) and day = current_date
              and exists (select 1 from public.songs s where s.id = song_id and s.visibility = 'shared'));
drop policy if exists plays_admin on public.plays;
create policy plays_admin on public.plays for select to authenticated using (public.is_admin());
create or replace view public.song_plays with (security_invoker = true) as
  select p.song_id, s.title, s.artist, s.data->'rights'->>'kind' as rights, count(*) as plays, count(distinct p.player) as players,
         min(p.day) as first_day, max(p.day) as last_day
  from public.plays p join public.songs s on s.id = p.song_id group by p.song_id, s.title, s.artist, s.data->'rights'->>'kind';
