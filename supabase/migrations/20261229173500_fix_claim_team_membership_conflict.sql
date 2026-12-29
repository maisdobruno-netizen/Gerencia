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
      on conflict on constraint memberships_pkey do nothing;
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
    on conflict on constraint memberships_pkey do nothing;
  update public.team_invites set accepted_at = now() where id = v_invite and accepted_at is null;
  return query select v_restaurant, v_role;
end;
$$;
