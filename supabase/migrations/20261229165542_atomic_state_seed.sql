create or replace function public.seed_restaurant_state(p_restaurant_id uuid, p_values jsonb)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if jsonb_typeof(p_values) <> 'object' then
    raise exception 'STATE_SEED_REQUIRES_OBJECT';
  end if;
  if not exists (
    select 1 from public.memberships m
    where m.restaurant_id = p_restaurant_id and m.user_id = (select auth.uid())
  ) then
    raise exception 'NOT_A_TEAM_MEMBER' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_restaurant_id::text, 0));
  if exists (select 1 from public.restaurant_state s where s.restaurant_id = p_restaurant_id) then
    return false;
  end if;

  insert into public.restaurant_state (restaurant_id, state_key, state_value, updated_by)
    select p_restaurant_id, item.key, item.value, (select auth.uid())
    from jsonb_each(p_values) as item;
  return true;
end;
$$;

revoke all on function public.seed_restaurant_state(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.seed_restaurant_state(uuid, jsonb) to authenticated;
