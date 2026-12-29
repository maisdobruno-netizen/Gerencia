-- Base tables required by the team and shared-state migrations.
-- The bootstrap email is configured separately in the project database.

create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  bootstrap_email text,
  owner_claimed_at timestamptz
);

create table if not exists public.memberships (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'operator')),
  constraint memberships_pkey primary key (restaurant_id, user_id)
);

create index if not exists memberships_user_id_idx on public.memberships (user_id);

insert into public.restaurants (name)
select 'Prensa Americana'
where not exists (
  select 1 from public.restaurants
  where lower(name) = lower('Prensa Americana')
);

alter table public.restaurants enable row level security;
revoke all on table public.restaurants from anon, authenticated;
grant select on table public.restaurants to authenticated;
drop policy if exists restaurants_member_select on public.restaurants;
create policy restaurants_member_select on public.restaurants
  for select to authenticated
  using (exists (
    select 1 from public.memberships m
    where m.restaurant_id = restaurants.id
      and m.user_id = (select auth.uid())
  ));

alter table public.memberships enable row level security;
revoke all on table public.memberships from anon, authenticated;
grant select on table public.memberships to authenticated;
drop policy if exists memberships_self_select on public.memberships;
create policy memberships_self_select on public.memberships
  for select to authenticated
  using (user_id = (select auth.uid()));
