-- Who can see and change what. Run by scripts/database-test.sh, and safe to
-- run on the real database too: everything is rolled back at the end.
begin;

create function pg_temp.act_as(who uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub', who, 'role', 'authenticated')::text end, true);
end $$;
create function pg_temp.must_fail(what text, sql text, wanted text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if sqlerrm not like '%' || wanted || '%' then raise exception 'FAIL %: refused for the wrong reason: %', what, sqlerrm; end if;
    return;
  end;
  raise exception 'FAIL %: it was allowed', what;
end $$;
create function pg_temp.must_be(what text, got bigint, wanted bigint) returns void language plpgsql as $$
begin
  if got is distinct from wanted then raise exception 'FAIL %: got %, wanted %', what, got, wanted; end if;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@example.com'),
  ('00000000-0000-4000-8000-00000000000b', 'b@example.com');

-- Signed out: nothing at all.
set local role anon;
select pg_temp.must_fail('signed out can read sites', 'select id from public.sites', 'permission denied');
select pg_temp.must_fail('signed out can add a site', $$insert into public.sites (name, state) values ('x', 'x')$$, 'permission denied');
select pg_temp.must_fail('signed out can read subscriptions', 'select owner from public.subscriptions', 'permission denied');
select pg_temp.must_fail('signed out can delete an account', 'select public.delete_my_account()', 'permission denied');

-- A signs in and saves one site, free. A second is refused.
reset role; set local role authenticated;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
insert into public.sites (name, state, homes, area_m2) values ('A1', 'one', 12, 6500);
select pg_temp.must_be('A sees one site', (select count(*) from public.sites), 1);
select pg_temp.must_fail('a second free site', $$insert into public.sites (name, state) values ('A2', 'two')$$, 'free_site_limit');
select pg_temp.must_fail('two at once', $$insert into public.sites (name, state) values ('A2', 'two'), ('A3', 'three')$$, 'free_site_limit');

-- A can change their site, and the time moves on.
update public.sites set name = 'A1 again', state = 'one changed';
select pg_temp.must_be('the time moves when a site changes', (select count(*) from public.sites where updated_at > created_at and name = 'A1 again'), 1);

-- A can't hand it to someone else, fake the time, or make themselves paid.
select pg_temp.must_fail('changing the owner', $$update public.sites set owner = '00000000-0000-4000-8000-00000000000b'$$, 'permission denied');
select pg_temp.must_fail('adding for someone else', $$insert into public.sites (owner, state) values ('00000000-0000-4000-8000-00000000000b', 'x')$$, 'permission denied');
select pg_temp.must_fail('setting the time', $$update public.sites set updated_at = now()$$, 'permission denied');
select pg_temp.must_fail('making yourself paid', $$insert into public.subscriptions values ('00000000-0000-4000-8000-00000000000a', now() + interval '1 year')$$, 'permission denied');
select pg_temp.must_fail('emptying the table', 'truncate public.sites', 'permission denied');
select pg_temp.must_fail('a name that is too long', $$update public.sites set name = repeat('x', 81)$$, 'sites_name_check');
select pg_temp.must_fail('a site that is too big', $$update public.sites set state = repeat('x', 60001)$$, 'sites_state_check');

-- B sees none of it and can't touch it, even knowing it's there.
select pg_temp.act_as('00000000-0000-4000-8000-00000000000b');
select pg_temp.must_be('B sees nothing of A''s', (select count(*) from public.sites), 0);
with t as (update public.sites set name = 'stolen' returning 1) select pg_temp.must_be('B changes nothing of A''s', (select count(*) from t), 0);
with t as (delete from public.sites returning 1) select pg_temp.must_be('B deletes nothing of A''s', (select count(*) from t), 0);
insert into public.sites (name, state) values ('B1', 'b');

-- B pays, and can keep more. When it runs out they keep what they have.
reset role;
insert into public.subscriptions values ('00000000-0000-4000-8000-00000000000b', now() + interval '1 month');
set local role authenticated;
insert into public.sites (name, state) values ('B2', 'b'), ('B3', 'b');
select pg_temp.must_be('B keeps three while paid', (select count(*) from public.sites), 3);
select pg_temp.must_be('B sees their own subscription', (select count(*) from public.subscriptions), 1);
reset role;
update public.subscriptions set paid_until = now() - interval '1 day';
set local role authenticated;
select pg_temp.must_fail('adding after it runs out', $$insert into public.sites (name, state) values ('B4', 'b')$$, 'free_site_limit');
select pg_temp.must_be('B still has all three', (select count(*) from public.sites), 3);
with t as (update public.sites set name = 'still mine' where name = 'B2' returning 1) select pg_temp.must_be('B can still change them', (select count(*) from t), 1);

-- A sees nothing of B's subscription.
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
select pg_temp.must_be('A can''t see who else pays', (select count(*) from public.subscriptions), 0);

-- B deletes their account: their sites and subscription go, A's stay.
select pg_temp.act_as('00000000-0000-4000-8000-00000000000b');
select public.delete_my_account();
reset role;
select pg_temp.must_be('B is gone', (select count(*) from auth.users where id = '00000000-0000-4000-8000-00000000000b'), 0);
select pg_temp.must_be('B''s sites are gone', (select count(*) from public.sites where owner = '00000000-0000-4000-8000-00000000000b'), 0);
select pg_temp.must_be('B''s subscription is gone', (select count(*) from public.subscriptions where owner = '00000000-0000-4000-8000-00000000000b'), 0);
select pg_temp.must_be('A''s site is still there', (select count(*) from public.sites where owner = '00000000-0000-4000-8000-00000000000a'), 1);

rollback;
