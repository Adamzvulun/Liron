-- Waymark: the keeper sees and changes a player's shown name, daily goal and stories (#1553). Applies to
-- dev on merge and to prod on release. The live version works as before: it only adds, set_subject
-- answers as it did, and admin_player_history only says two more notes.

-- set_subject's body (20270324000000), for any player, so the keeper's switch is the player's own,
-- today's board included. Wallet first, then the profile. "Today" is that player's, as player_today().
create function public.switch_subject(uid uuid, p_subject text, p_on boolean) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  off text[];
  zone text;
  today date;
begin
  -- Wallet first, as every function that touches the board: two calls take turns, so they can't
  -- switch off one story each and leave none on.
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  perform 1 from public.wallets where user_id = uid for update;
  if p_on is null then
    raise exception 'on or off is required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.contract_templates where subject_id = p_subject) then
    raise exception 'unknown subject: %', p_subject using errcode = '22023';
  end if;
  select p.subjects_off, p.time_zone into off, zone from public.profiles p where p.id = uid;
  if not found then
    raise exception 'no profile' using errcode = 'P0001', hint = 'no-profile';
  end if;
  if p_on <> (p_subject = any (off)) then
    return off; -- already so
  end if;
  if p_on then
    off := array_remove(off, p_subject);
  else
    off := off || p_subject;
    if not exists (select 1 from public.contract_templates
                   where subject_id is not null and subject_id <> all (off)) then
      raise exception 'at least one story stays on' using errcode = 'P0001', hint = 'last-story';
    end if;
  end if;
  update public.profiles set subjects_off = off where id = uid;

  begin
    today := (now() at time zone coalesce(zone, 'UTC'))::date;
  exception when invalid_parameter_value then
    today := (now() at time zone 'UTC')::date;
  end;
  -- No board yet: the first one picked already leaves the story out.
  if not p_on and exists (select 1 from public.daily_contracts
                          where user_id = uid and day = today) then
    delete from public.daily_contracts c using public.contract_templates t
      where t.id = c.template_id and c.user_id = uid and c.day = today and c.paid_gold is null
        and (t.subject_id = p_subject
             -- "Practice two subjects" needs two started stories that are on.
             or (t.metric = 'subjects' and (
               select count(*) from public.subject_progress sp
               where sp.user_id = uid and sp.subject_id <> all (off)
                 and exists (select 1 from public.contract_templates x
                             where x.subject_id = sp.subject_id)) < 2));
    perform public.pick_contracts(uid, today);
  end if;
  return off;
end;
$$;
revoke execute on function public.switch_subject(uuid, text, boolean)
  from public, anon, authenticated, service_role;

create or replace function public.set_subject(p_subject text, p_on boolean) returns text[]
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return public.switch_subject(auth.uid(), p_subject, p_on);
end;
$$;

create function public.admin_player_settings(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  settings jsonb;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select jsonb_build_object('name', p.display_name, 'goal', p.daily_goal_minutes, 'off', p.subjects_off)
    into settings from public.profiles p where p.id = p_id;
  if settings is null then
    raise exception 'player not found';
  end if;
  return settings;
end;
$$;
revoke execute on function public.admin_player_settings(uuid) from public, anon;
grant execute on function public.admin_player_settings(uuid) to authenticated;

-- p_setting is 'name', 'goal' or a story's id (p_value 'on' or 'off'). The same limits the player has.
create function public.admin_set_player(p_player uuid, p_setting text, p_value text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  was public.profiles;
  minutes integer;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_player is null or p_setting is null or p_value is null then
    raise exception 'player, setting and value are required' using errcode = '22023';
  end if;
  if p_player = auth.uid() or exists (select 1 from public.admins where user_id = p_player) then
    raise exception 'can''t target an admin';
  end if;
  if not exists (select 1 from public.profiles where id = p_player) then
    raise exception 'player not found';
  end if;
  -- Wallet, then profile, as the player's own switches; what it was is read under the lock.
  insert into public.wallets (user_id) values (p_player) on conflict do nothing;
  perform 1 from public.wallets where user_id = p_player for update;
  select * into was from public.profiles where id = p_player for update;
  if not found then
    raise exception 'player not found';
  end if;

  if p_setting = 'name' then
    if char_length(p_value) > 40 then
      raise exception 'a name is at most 40 characters' using errcode = '22023';
    end if;
    if p_value = was.display_name then
      return;
    end if;
    update public.profiles set display_name = p_value where id = p_player;
    perform public.admin_log('set_name', p_player, coalesce(nullif(was.display_name, ''), '(no name)')
      || ' → ' || coalesce(nullif(p_value, ''), '(no name)'));
  elsif p_setting = 'goal' then
    minutes := case when p_value ~ '^[0-9]{1,3}$' then p_value::integer end;
    if minutes is null or minutes not between 5 and 240 then
      raise exception 'a daily goal is 5 to 240 minutes' using errcode = '22023';
    end if;
    if minutes = was.daily_goal_minutes then
      return;
    end if;
    -- The setting only: today's chest comes with the player's own next practice.
    update public.profiles set daily_goal_minutes = minutes where id = p_player;
    perform public.admin_log('set_goal', p_player, was.daily_goal_minutes || ' → ' || minutes);
  elsif exists (select 1 from public.contract_templates where subject_id = p_setting) then
    if p_value not in ('on', 'off') then
      raise exception 'a story is on or off' using errcode = '22023';
    end if;
    if (p_value = 'off') = (p_setting = any (was.subjects_off)) then
      return;
    end if;
    perform public.switch_subject(p_player, p_setting, p_value = 'on');
    perform public.admin_log('set_stories', p_player, p_setting || ': '
      || case p_value when 'on' then 'off → on' else 'on → off' end);
  else
    raise exception 'unknown setting' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function public.admin_set_player(uuid, text, text) from public, anon;
grant execute on function public.admin_set_player(uuid, text, text) to authenticated;

-- A deleted account leaves no name behind, however it was deleted. The rows stay.
create function public.forget_logged_names() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.admin_actions set note = null where target_id = old.id and action = 'set_name';
  return old;
end;
$$;
revoke execute on function public.forget_logged_names() from public, anon, authenticated;

create trigger on_auth_user_deleted_names after delete on auth.users
  for each row execute function public.forget_logged_names();

-- As before (20270327000000), with the goal's and the story's notes. A name's stays out.
create or replace function public.admin_player_history(p_id uuid, p_limit integer default 20)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  lim bigint := greatest(coalesce(p_limit, 20), 1);
  tz text;
  today date;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  -- The player's zone, as streak_of() reads it. It is used for the days and not returned.
  tz := coalesce((select p.time_zone from public.profiles p
    where p.id = p_id and p.time_zone in (select name from pg_catalog.pg_timezone_names)), 'UTC');
  today := (now() at time zone tz)::date;
  return jsonb_build_object(
    'days', (
      select jsonb_agg(jsonb_build_object('day', today - 29 + i,
          'minutes', coalesce(d.minutes, 0), 'xp', coalesce(d.xp, 0)) order by i)
      from generate_series(0, 29) i
      left join public.daily_activity d on d.user_id = p_id and d.day = today - 29 + i),
    'streak', public.streak_of(p_id),
    'days_played', (select count(*) from public.daily_activity d
      where d.user_id = p_id and (d.minutes > 0 or d.xp > 0)),
    'minutes', (select coalesce(sum(d.minutes), 0) from public.daily_activity d where d.user_id = p_id),
    'achievements', (select count(*) from public.player_achievements a where a.user_id = p_id),
    'goal_days', (select count(*) from public.daily_activity d
      where d.user_id = p_id and d.goal_reached and d.day between today - 29 and today),
    -- A keeper's reset saves the road too (subject_progress_touch), in the same moment as its log row:
    -- that save isn't the player playing, so such a road has no day until they play it again.
    'played', (select coalesce(jsonb_object_agg(s.subject_id, (s.updated_at at time zone tz)::date), '{}')
      from public.subject_progress s
      where s.user_id = p_id and not exists (select 1 from public.admin_actions x
        where x.target_id = p_id and x.action = 'reset_progress' and x.note = s.subject_id
          and x.at = s.updated_at))
  ) || (
    with e as (
      select c.granted_at as at, 'chest' as kind, c.source as what, c.source_key as key
      from public.chests c where c.user_id = p_id
      union all
      select a.earned_at, 'achievement', a.achievement_id, null
      from public.player_achievements a where a.user_id = p_id
      union all
      select x.at, 'keeper', x.action,
        case when x.action in ('gift', 'reset_progress', 'set_goal', 'set_stories') then x.note end
      from public.admin_actions x where x.target_id = p_id
    ),
    -- One more than asked for, to know whether older ones exist.
    newest as (
      select e.*, row_number() over (order by e.at desc, e.kind, e.what, e.key) as n
      from e order by n limit lim + 1
    )
    select jsonb_build_object(
      'events', coalesce(jsonb_agg(jsonb_build_object('day', (at at time zone tz)::date,
          'kind', kind, 'what', what, 'key', key) order by n) filter (where n <= lim), '[]'),
      'more', count(*) > lim)
    from newest
  );
end;
$$;
