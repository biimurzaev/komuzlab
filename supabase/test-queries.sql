-- KomuzLab: checks for schema.sql. Paste into Supabase -> SQL Editor -> Run (after schema.sql).
-- The result is one table: every row should say PASS.
--
-- It makes five test people (a.test ... e.test @example.invalid) and a few songs, checks search, the report rules
-- and who can read or change what, then deletes the test people again in the very last statement (their songs,
-- shelves, favourites and reports go with them). Your real songs are not touched. Safe to run again: it removes
-- any leftovers first. (The Supabase editor runs the script as one transaction, so if a step fails nothing stays.)
-- Why not BEGIN ... ROLLBACK: the editor shows only the last statement's result, and that would be the ROLLBACK.
--
-- A = uploader "Aibek Test", B/C/D = other people who report a song, E = an admin.

-- 0. Clean up leftovers from an earlier run; reset the results.
reset role;
delete from auth.users where id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1',
  '00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1');
select set_config('komuz.c' || n, '', false) from generate_series(1, 40) n;

-- 1. Test people (profiles are made by the sign-up trigger from the Google-style name).
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email,
       jsonb_build_object('full_name', name, 'avatar_url', 'https://example.invalid/a.png'),
       '{"provider":"google","providers":["google"]}'::jsonb, now(), now()
from (values ('00000000-0000-4000-8000-0000000000a1', 'a.test@example.invalid', 'Aibek Test'),
             ('00000000-0000-4000-8000-0000000000b1', 'b.test@example.invalid', 'Bolot Test'),
             ('00000000-0000-4000-8000-0000000000c1', 'c.test@example.invalid', 'Cholpon Test'),
             ('00000000-0000-4000-8000-0000000000d1', 'd.test@example.invalid', 'Dinara Test'),
             ('00000000-0000-4000-8000-0000000000e1', 'e.test@example.invalid', 'Emil Test')) v(id, email, name);

-- 2. A's songs (inserted here as the project owner, so "pinned" and an older upload date are allowed).
--    All but "Secret Draft" and "Күү" were "uploaded 4 days ago".
insert into public.songs (id, owner, title, artist, tuning_name, ease, ease_version, visibility, pinned, created_at, data)
select id::uuid, '00000000-0000-4000-8000-0000000000a1', title, artist, tuning, ease, 1, vis, pin,
       now() - make_interval(days => age),
       jsonb_build_object('title', title, 'tuning', jsonb_build_object('1', 'G3', '2', 'D4', '3', 'A3'),
                          'tab', '0 2 3 5', 'chords', '', 'updated', 0)
from (values
  ('10000000-0000-4000-8000-000000000001', 'Kara Jorgo',   'Traditional', 'Sol-Re-La', 2.0, 'shared',  false, 4),
  ('10000000-0000-4000-8000-000000000002', 'Küü Bashy',    'Toktogul',    'La-Re-La',  4.0, 'shared',  false, 4),
  ('10000000-0000-4000-8000-000000000003', 'Ode to Joy',   'Beethoven',   'Sol-Re-La', 1.5, 'shared',  false, 4),
  ('10000000-0000-4000-8000-000000000004', 'Secret Draft', null,          'Sol-Re-La', 1.0, 'private', false, 0),
  ('10000000-0000-4000-8000-000000000005', 'Pinned Tune',  'Traditional', 'Sol-Re-La', 5.0, 'shared',  true,  4),
  ('10000000-0000-4000-8000-000000000006', 'Кара Жорго',   'Эл обону',    'Sol-Re-La', 3.5, 'shared',  false, 4),
  ('10000000-0000-4000-8000-000000000007', 'Күү',          'Эл обону',    'La-Re-La',  0.5, 'shared',  false, 0)
) v(id, title, artist, tuning, ease, vis, pin, age);

-- 3. Search (A's songs only, so real songs in your library do not change the answers).
select set_config('komuz.c1', case when (array_agg(title order by ord))[1] in ('Kara Jorgo', 'Кара Жорго') then 'PASS' else 'FAIL' end
  || ' - got: ' || coalesce(string_agg(title, ', ' order by ord), 'nothing'), false)
from (select title, row_number() over () ord from public.search_songs('jorgo')
      where owner = '00000000-0000-4000-8000-0000000000a1') x;

select set_config('komuz.c2', case when bool_or(title = 'Kara Jorgo') then 'PASS' else 'FAIL' end
  || ' - got: ' || coalesce(string_agg(title, ', '), 'nothing'), false)
from public.search_songs('jorgp') where owner = '00000000-0000-4000-8000-0000000000a1';

select set_config('komuz.c3', case when bool_or(title = 'Küü Bashy') and bool_or(title = 'Күү') then 'PASS' else 'FAIL' end
  || ' - got: ' || coalesce(string_agg(title, ', '), 'nothing'), false)
from public.search_songs('kuu') where owner = '00000000-0000-4000-8000-0000000000a1';

select set_config('komuz.c4', case when bool_or(title = 'Küü Bashy') then 'PASS' else 'FAIL' end
  || ' - got: ' || coalesce(string_agg(title, ', '), 'nothing'), false)
from public.search_songs('küü') where owner = '00000000-0000-4000-8000-0000000000a1';

select set_config('komuz.c5', case when bool_or(title = 'Кара Жорго') and bool_or(title = 'Kara Jorgo') then 'PASS' else 'FAIL' end
  || ' - got: ' || coalesce(string_agg(title, ', '), 'nothing'), false)
from public.search_songs('жорго') where owner = '00000000-0000-4000-8000-0000000000a1';

select set_config('komuz.c6', case when bool_or(title = 'Кара Жорго') then 'PASS' else 'FAIL' end
  || ' - got: ' || coalesce(string_agg(title, ', '), 'nothing'), false)
from public.search_songs('jorgo') where owner = '00000000-0000-4000-8000-0000000000a1';

select set_config('komuz.c7', case when count(*) = 2 and bool_and(tuning_name = 'La-Re-La') then 'PASS' else 'FAIL' end
  || ' - got: ' || coalesce(string_agg(title, ', '), 'nothing'), false)
from public.search_songs('', 'la-re-la') where owner = '00000000-0000-4000-8000-0000000000a1';

select set_config('komuz.c8', case when count(*) = 3 and bool_and(ease_level = 'easy') then 'PASS' else 'FAIL' end
  || ' - got: ' || coalesce(string_agg(title || ' (' || ease_level || ')', ', '), 'nothing'), false)
from public.search_songs('', null, 'easy') where owner = '00000000-0000-4000-8000-0000000000a1';

select set_config('komuz.c9', case when count(*) = 6 then 'PASS' else 'FAIL' end
  || ' - found ' || count(*) || ' of 6 shared songs by uploader name', false)
from public.search_songs('aibek') where owner = '00000000-0000-4000-8000-0000000000a1';

select set_config('komuz.c10', case when count(*) = 0 then 'PASS' else 'FAIL' end
  || ' - private song found ' || count(*) || ' times', false)
from public.search_songs('secret') where owner = '00000000-0000-4000-8000-0000000000a1';

select set_config('komuz.c11', case when (array_agg(title order by ord))[1:2] = array['Pinned Tune', 'Ode to Joy']
                                     and not bool_or(title = 'Күү') then 'PASS' else 'FAIL' end
  || ' - got: ' || string_agg(title, ', ' order by ord), false)
from (select title, row_number() over () ord from public.recommended(50)
      where owner = '00000000-0000-4000-8000-0000000000a1') x;

-- 4. A guest (not signed in).
select set_config('request.jwt.claims', '{"role":"anon"}', false), set_config('request.jwt.claim.sub', '', false);
set role anon;

select set_config('komuz.c12', case when count(*) = 6 and not bool_or(visibility = 'private') then 'PASS' else 'FAIL' end
  || ' - guest sees ' || count(*) || ' of A''s 7 songs', false)
from public.songs where owner = '00000000-0000-4000-8000-0000000000a1';

select set_config('komuz.c13', case when bool_or(title = 'Kara Jorgo') then 'PASS' else 'FAIL' end
  || ' - guest search got: ' || coalesce(string_agg(title, ', '), 'nothing'), false)
from public.search_songs('jorgo') where owner = '00000000-0000-4000-8000-0000000000a1';

do $$ begin
  insert into public.songs (owner, title, data) values ('00000000-0000-4000-8000-0000000000a1', 'Guest song', '{}');
  perform set_config('komuz.c14', 'FAIL - a guest could add a song', false);
exception when others then
  perform set_config('komuz.c14', 'PASS - refused: ' || sqlerrm, false);
end $$;

do $$ begin
  perform count(*) from public.shelves;
  perform set_config('komuz.c15', 'FAIL - a guest could read shelves', false);
exception when others then
  perform set_config('komuz.c15', 'PASS - refused: ' || sqlerrm, false);
end $$;

-- 5. B, signed in.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}', false),
       set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b1', false);
set role authenticated;

with u as (update public.songs set title = 'Changed by B' where id = '10000000-0000-4000-8000-000000000001' returning 1)
select set_config('komuz.c16', case when count(*) = 0 then 'PASS' else 'FAIL' end
  || ' - B changed ' || count(*) || ' of A''s songs', false) from u;

with d as (delete from public.songs where id = '10000000-0000-4000-8000-000000000003' returning 1)
select set_config('komuz.c17', case when count(*) = 0 then 'PASS' else 'FAIL' end
  || ' - B deleted ' || count(*) || ' of A''s songs', false) from d;

select set_config('komuz.c18', case when count(*) = 0 then 'PASS' else 'FAIL' end
  || ' - B sees A''s private song ' || count(*) || ' times', false)
from public.songs where id = '10000000-0000-4000-8000-000000000004';

do $$ begin
  update public.profiles set is_admin = true where id = '00000000-0000-4000-8000-0000000000b1';
  perform set_config('komuz.c19', 'FAIL - B made themselves admin', false);
exception when others then
  perform set_config('komuz.c19', 'PASS - refused: ' || sqlerrm, false);
end $$;

insert into public.songs (id, title, data, visibility, pinned, hidden)
values ('10000000-0000-4000-8000-0000000000b2', 'Bolot Song', '{"title":"Bolot Song"}', 'private', true, true);
select set_config('komuz.c20', case when not pinned and not hidden then 'PASS' else 'FAIL' end
  || ' - pinned=' || pinned || ', hidden=' || hidden, false)
from public.songs where id = '10000000-0000-4000-8000-0000000000b2';

insert into public.shelves (name, ord) values ('Classic', 0), ('Modern', 1), ('Anime', 2);
do $$ begin
  insert into public.shelves (name, ord) values ('Fourth', 2);
  perform set_config('komuz.c21', 'FAIL - a 4th shelf was saved', false);
exception when others then
  perform set_config('komuz.c21', 'PASS - refused: ' || sqlerrm, false);
end $$;

insert into public.favourites (song_id, snapshot, from_user, from_name, from_updated)
select id, data, owner, 'Aibek Test', updated_at from public.songs where id = '10000000-0000-4000-8000-000000000003';

-- 6. Reports. B and C have had their accounts for 2 days; D signed up today.
reset role;
update public.profiles set created_at = now() - interval '2 days'
where id in ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1');
set role authenticated;

insert into public.reports (song_id, reason) values ('10000000-0000-4000-8000-000000000001', 'test report 1');
do $$ begin
  insert into public.reports (song_id, reason) values ('10000000-0000-4000-8000-000000000001', 'again');
  perform set_config('komuz.c22', 'FAIL - B reported the same song twice', false);
exception when others then
  perform set_config('komuz.c22', 'PASS - refused: ' || sqlerrm, false);
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}', false),
       set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000c1', false);
insert into public.reports (song_id, reason) values ('10000000-0000-4000-8000-000000000001', 'test report 2');
select set_config('komuz.c23', case when count(*) = 1 then 'PASS' else 'FAIL' end
  || ' - C sees ' || count(*) || ' reports (only their own)', false) from public.reports
where song_id = '10000000-0000-4000-8000-000000000001';

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d1","role":"authenticated"}', false),
       set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000d1', false);
insert into public.reports (song_id, reason) values ('10000000-0000-4000-8000-000000000001', 'test report 3');
select set_config('komuz.c24', case when bool_or(title = 'Kara Jorgo') then 'PASS' else 'FAIL' end
  || ' - with 2 old + 1 brand-new reporter the song is still listed', false)
from public.search_songs('jorgo') where owner = '00000000-0000-4000-8000-0000000000a1';

-- A day later D's report counts too (simulated: D's account is made older and the report re-checked).
reset role;
update public.profiles set created_at = now() - interval '2 days' where id = '00000000-0000-4000-8000-0000000000d1';
update public.reports set status = 'open' where reporter = '00000000-0000-4000-8000-0000000000d1';
select set_config('request.jwt.claims', '{"role":"anon"}', false), set_config('request.jwt.claim.sub', '', false);
set role anon;
select set_config('komuz.c25', case when not coalesce(bool_or(title = 'Kara Jorgo'), false) then 'PASS' else 'FAIL' end
  || ' - after 3 counted reports search got: ' || coalesce(string_agg(title, ', '), 'nothing'), false)
from public.search_songs('jorgo') where owner = '00000000-0000-4000-8000-0000000000a1';

-- 7. A (owner) still sees the hidden song and cannot unhide or pin it.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', false),
       set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', false);
set role authenticated;
update public.songs set hidden = false, pinned = true where id = '10000000-0000-4000-8000-000000000001';
select set_config('komuz.c26', case when hidden and not pinned then 'PASS' else 'FAIL' end
  || ' - owner sees it; hidden=' || hidden || ', pinned=' || pinned, false)
from public.songs where id = '10000000-0000-4000-8000-000000000001';

-- 8. E becomes admin (as the project owner would, in the SQL Editor), then reviews.
reset role;
update public.profiles set is_admin = true where id = '00000000-0000-4000-8000-0000000000e1';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e1","role":"authenticated"}', false),
       set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000e1', false);
set role authenticated;

select set_config('komuz.c27', case when count(*) = 3 and bool_and(s.hidden) then 'PASS' else 'FAIL' end
  || ' - admin sees ' || count(*) || ' open reports on the hidden song', false)
from public.reports r join public.songs s on s.id = r.song_id
where r.song_id = '10000000-0000-4000-8000-000000000001' and r.status = 'open';

select public.review_song('10000000-0000-4000-8000-000000000001', 'approve');
select set_config('komuz.c28', case when bool_or(title = 'Kara Jorgo') then 'PASS' else 'FAIL' end
  || ' - after approve search got: ' || coalesce(string_agg(title, ', '), 'nothing'), false)
from public.search_songs('jorgo') where owner = '00000000-0000-4000-8000-0000000000a1';

with u as (update public.songs set pinned = true where id = '10000000-0000-4000-8000-000000000002' returning 1)
select set_config('komuz.c29', case when count(*) = 1 then 'PASS' else 'FAIL' end
  || ' - admin pinned ' || count(*) || ' song', false) from u;

-- 9. Back to the project owner: name change re-indexes, updated time, size and image limits.
reset role;
update public.profiles set display_name = 'Bakyt Test' where id = '00000000-0000-4000-8000-0000000000a1';
select set_config('komuz.c30', case when (select count(*) from public.search_songs('bakyt') where owner = '00000000-0000-4000-8000-0000000000a1') = 6
                                     and (select count(*) from public.search_songs('aibek') where owner = '00000000-0000-4000-8000-0000000000a1') = 0
                                    then 'PASS' else 'FAIL' end || ' - search follows the new uploader name', false);

select set_config('komuz.c31', case when count(*) = 7 then 'PASS' else 'FAIL' end
  || ' - ' || count(*) || ' of 7 songs kept their updated time through reports, review, pin and rename', false)
from public.songs where owner = '00000000-0000-4000-8000-0000000000a1' and updated_at = created_at;

update public.songs set data = data || '{"tab":"0 2 3 5 7"}' where id = '10000000-0000-4000-8000-000000000003';
select set_config('komuz.c32', case when updated_at > created_at then 'PASS' else 'FAIL' end
  || ' - editing the notes moved updated time', false)
from public.songs where id = '10000000-0000-4000-8000-000000000003';

do $$ begin
  insert into public.songs (owner, title, data)
  values ('00000000-0000-4000-8000-0000000000a1', 'Too big', jsonb_build_object('tab', repeat('0 ', 120000)));
  perform set_config('komuz.c33', 'FAIL - a 240 kB song was saved', false);
exception when others then
  perform set_config('komuz.c33', 'PASS - refused: ' || sqlerrm, false);
end $$;

do $$ begin
  insert into public.songs (owner, title, data)
  values ('00000000-0000-4000-8000-0000000000a1', 'With scan', '{"scan":"DATA:Image/png;base64,iVBORw0KGgo="}');
  perform set_config('komuz.c34', 'FAIL - a song with an embedded image was saved', false);
exception when others then
  perform set_config('komuz.c34', 'PASS - refused: ' || sqlerrm, false);
end $$;

-- 10. Results, and the test people are deleted in the same statement.
with cleanup as (
  delete from auth.users where id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1',
    '00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1')
  returning id
)
select v.n as "#", v.what as "check",
       coalesce(nullif(current_setting('komuz.c' || v.n, true), ''), 'FAIL - did not run') as result
from (values
  (1,  'search "jorgo" puts Kara Jorgo first'),
  (2,  'typo "jorgp" still finds Kara Jorgo'),
  (3,  '"kuu" finds Küü Bashy and Күү'),
  (4,  '"küü" finds Küü Bashy'),
  (5,  '"жорго" finds Кара Жорго and Kara Jorgo'),
  (6,  '"jorgo" finds Кара Жорго'),
  (7,  'tuning filter La-Re-La'),
  (8,  'level filter easy'),
  (9,  'search by uploader name'),
  (10, 'private songs never in search'),
  (11, 'recommended: pinned first, then easiest, not brand-new'),
  (12, 'guest reads shared songs only'),
  (13, 'guest can search'),
  (14, 'guest cannot add songs'),
  (15, 'guest cannot read shelves'),
  (16, 'nobody changes someone else''s song'),
  (17, 'nobody deletes someone else''s song'),
  (18, 'private songs stay private'),
  (19, 'nobody makes themselves admin'),
  (20, 'users cannot pin or hide their own songs'),
  (21, 'at most 3 shelves'),
  (22, 'one report per person per song'),
  (23, 'people see only their own reports'),
  (24, 'reports from accounts under a day old do not count yet'),
  (25, '3 counted open reports hide the song'),
  (26, 'owner cannot unhide a reported song'),
  (27, 'admin sees hidden song and its reports'),
  (28, 'admin approve brings it back'),
  (29, 'admin can pin a song'),
  (30, 'name change updates search'),
  (31, 'updated time stays when only flags change'),
  (32, 'updated time moves when the song changes'),
  (33, 'songs over 200 kB refused'),
  (34, 'songs with embedded images refused')
) v(n, what)
cross join (select count(*) from cleanup) c
order by v.n;
