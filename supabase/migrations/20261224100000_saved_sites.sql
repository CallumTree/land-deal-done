-- Saved sites, and who has paid to keep more than one.
--
-- A site is the same packed text as a share link (src/lib/siteState.ts), so
-- there is one format to keep reading. The other columns are only there so
-- the list of sites can be shown without opening each one.
--
-- Supabase gives signed-in and signed-out visitors every right on a new
-- table by default. Everything is taken away here first, then only what the
-- app needs is given back, and only on a person's own rows.

create table public.sites (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 80),
  state text not null check (char_length(state) between 1 and 60000),
  homes integer not null default 0 check (homes between 0 and 100000),
  area_m2 integer not null default 0 check (area_m2 >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sites_owner_idx on public.sites (owner, updated_at desc);

-- No row means free. Only the payment webhook writes here.
create table public.subscriptions (
  owner uuid primary key references auth.users (id) on delete cascade,
  paid_until timestamptz not null
);

alter table public.sites enable row level security;
alter table public.subscriptions enable row level security;

revoke all on public.sites from public, anon, authenticated;
revoke all on public.subscriptions from public, anon, authenticated;
grant select, delete on public.sites to authenticated;
grant insert (name, state, homes, area_m2), update (name, state, homes, area_m2) on public.sites to authenticated;
grant select on public.subscriptions to authenticated;

create policy "See your own sites" on public.sites for select to authenticated using (owner = (select auth.uid()));
create policy "Add your own sites" on public.sites for insert to authenticated with check (owner = (select auth.uid()));
create policy "Change your own sites" on public.sites for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "Delete your own sites" on public.sites for delete to authenticated using (owner = (select auth.uid()));
create policy "See your own subscription" on public.subscriptions for select to authenticated using (owner = (select auth.uid()));

-- One saved site is free. Checked here, not just on screen. The lock makes
-- two saves at the same moment queue up, or both would count none.
create function public.check_site_limit() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.owner::text, 0));
  if exists (select 1 from public.sites s where s.owner = new.owner)
     and not exists (select 1 from public.subscriptions p where p.owner = new.owner and p.paid_until > pg_catalog.now())
  then
    raise exception 'free_site_limit' using errcode = 'P0001';
  end if;
  if (select count(*) from public.sites s where s.owner = new.owner) >= 1000 then
    raise exception 'too_many_sites' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger check_site_limit before insert on public.sites for each row execute function public.check_site_limit();

-- The app sends back the time it last saw, so a change made on another
-- device is noticed instead of being written over.
create function public.touch_site() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.clock_timestamp();
  return new;
end $$;
create trigger touch_site before update on public.sites for each row execute function public.touch_site();

-- Deleting your account takes your sites with it. It can only ever delete
-- the person who is asking.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.check_site_limit() from public, anon, authenticated;
revoke all on function public.touch_site() from public, anon, authenticated;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
