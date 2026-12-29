alter table public.restaurants
  add column if not exists bootstrap_email text,
  add column if not exists owner_claimed_at timestamptz;

insert into public.restaurants (name)
select 'Prensa Americana'
where not exists (select 1 from public.restaurants where lower(name) = lower('Prensa Americana'));

create table if not exists public.team_invites (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  email text not null check (char_length(email) between 3 and 254),
  role text not null check (role in ('manager', 'operator')),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  accepted_at timestamptz
);

create unique index if not exists team_invites_one_pending_email
  on public.team_invites (restaurant_id, lower(email)) where accepted_at is null;
create index if not exists team_invites_created_by_idx on public.team_invites (created_by);

alter table public.team_invites enable row level security;
revoke all on table public.team_invites from anon, authenticated;
grant select on table public.team_invites to authenticated;
drop policy if exists team_invites_owner_select on public.team_invites;
create policy team_invites_owner_select on public.team_invites
  for select to authenticated
  using (exists (
    select 1 from public.memberships m
    where m.restaurant_id = team_invites.restaurant_id
      and m.user_id = (select auth.uid())
      and m.role = 'owner'
  ));

create or replace function public.claim_team_membership()
returns table (restaurant_id uuid, role text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_verified boolean;
  v_restaurant uuid;
  v_role text;
  v_invite uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select lower(u.email), u.email_confirmed_at is not null
    into v_email, v_verified from auth.users u where u.id = v_user;
  if not coalesce(v_verified, false) then raise exception 'EMAIL_NOT_VERIFIED' using errcode = '42501'; end if;

  select r.id into v_restaurant
    from public.restaurants r
    where r.bootstrap_email is not null
      and lower(r.bootstrap_email) = v_email
      and r.owner_claimed_at is null
    for update;
  if found then
    insert into public.memberships (restaurant_id, user_id, role)
      values (v_restaurant, v_user, 'owner')
      on conflict (restaurant_id, user_id) do nothing;
    update public.restaurants set owner_claimed_at = now() where id = v_restaurant and owner_claimed_at is null;
    return query select v_restaurant, 'owner'::text;
    return;
  end if;

  select i.id, i.restaurant_id, i.role into v_invite, v_restaurant, v_role
    from public.team_invites i
    where lower(i.email) = v_email and i.accepted_at is null
    order by i.created_at
    limit 1
    for update;
  if not found then raise exception 'NO_TEAM_ACCESS' using errcode = '42501'; end if;

  insert into public.memberships (restaurant_id, user_id, role)
    values (v_restaurant, v_user, v_role)
    on conflict (restaurant_id, user_id) do nothing;
  update public.team_invites set accepted_at = now() where id = v_invite and accepted_at is null;
  return query select v_restaurant, v_role;
end;
$$;

create or replace function public.create_team_invite(p_email text, p_role text)
returns table (invite_id uuid, invited_email text, invited_role text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_restaurant uuid;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_invite public.team_invites%rowtype;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_role not in ('manager', 'operator') then raise exception 'INVALID_ROLE'; end if;
  if length(v_email) < 3 or length(v_email) > 254 or position('@' in v_email) < 2 then raise exception 'INVALID_EMAIL'; end if;

  select m.restaurant_id into v_restaurant
    from public.memberships m
    where m.user_id = v_user and m.role = 'owner'
    limit 1;
  if v_restaurant is null then raise exception 'OWNER_REQUIRED' using errcode = '42501'; end if;

  delete from public.team_invites i
    where i.restaurant_id = v_restaurant and lower(i.email) = v_email and i.accepted_at is null;
  insert into public.team_invites (restaurant_id, email, role, created_by)
    values (v_restaurant, v_email, p_role, v_user)
    returning * into v_invite;
  return query select v_invite.id, v_invite.email, v_invite.role;
end;
$$;

revoke all on function public.claim_team_membership() from public, anon, authenticated;
grant execute on function public.claim_team_membership() to authenticated;
revoke all on function public.create_team_invite(text, text) from public, anon, authenticated;
grant execute on function public.create_team_invite(text, text) to authenticated;
