alter function public.save_restaurant_state(uuid, text, jsonb, bigint) set search_path = '';
alter function public.seed_restaurant_state(uuid, jsonb) set search_path = '';
alter function public.claim_team_membership() set search_path = '';
alter function public.create_team_invite(text, text) set search_path = '';

create index if not exists team_invites_created_by_idx on public.team_invites (created_by);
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
