create table if not exists public.restaurant_state (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  state_key text not null check (char_length(state_key) between 1 and 120),
  state_value jsonb not null,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid not null default auth.uid() references auth.users(id),
  primary key (restaurant_id, state_key)
);

alter table public.restaurant_state enable row level security;
revoke all on table public.restaurant_state from anon, authenticated;
grant select, insert, update, delete on table public.restaurant_state to authenticated;

drop policy if exists restaurant_state_member_select on public.restaurant_state;
create policy restaurant_state_member_select on public.restaurant_state
  for select to authenticated
  using (exists (select 1 from public.memberships m where m.restaurant_id = restaurant_state.restaurant_id and m.user_id = (select auth.uid())));

drop policy if exists restaurant_state_member_insert on public.restaurant_state;
create policy restaurant_state_member_insert on public.restaurant_state
  for insert to authenticated
  with check (exists (select 1 from public.memberships m where m.restaurant_id = restaurant_state.restaurant_id and m.user_id = (select auth.uid())));

drop policy if exists restaurant_state_member_update on public.restaurant_state;
create policy restaurant_state_member_update on public.restaurant_state
  for update to authenticated
  using (exists (select 1 from public.memberships m where m.restaurant_id = restaurant_state.restaurant_id and m.user_id = (select auth.uid())))
  with check (exists (select 1 from public.memberships m where m.restaurant_id = restaurant_state.restaurant_id and m.user_id = (select auth.uid())));

drop policy if exists restaurant_state_member_delete on public.restaurant_state;
create policy restaurant_state_member_delete on public.restaurant_state
  for delete to authenticated
  using (exists (select 1 from public.memberships m where m.restaurant_id = restaurant_state.restaurant_id and m.user_id = (select auth.uid())));

create or replace function public.save_restaurant_state(
  p_restaurant_id uuid,
  p_state_key text,
  p_state_value jsonb,
  p_expected_revision bigint
)
returns table (revision bigint, updated_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved public.restaurant_state%rowtype;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if p_expected_revision = 0 then
    insert into public.restaurant_state (restaurant_id, state_key, state_value, updated_by)
    values (p_restaurant_id, p_state_key, p_state_value, auth.uid())
    on conflict (restaurant_id, state_key) do nothing
    returning * into saved;
  else
    update public.restaurant_state
      set state_value = p_state_value,
          revision = public.restaurant_state.revision + 1,
          updated_at = now(),
          updated_by = auth.uid()
      where restaurant_id = p_restaurant_id
        and state_key = p_state_key
        and revision = p_expected_revision
      returning * into saved;
  end if;

  if saved.restaurant_id is null then
    raise exception 'STATE_CONFLICT' using errcode = '40001';
  end if;
  return query select saved.revision, saved.updated_at;
end;
$$;

revoke all on function public.save_restaurant_state(uuid, text, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.save_restaurant_state(uuid, text, jsonb, bigint) to authenticated;
