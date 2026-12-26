-- Waymark: a player's history on their page in the keeper's room (#1552). Applies to dev on merge and
-- to prod on release. Only adds: the live version doesn't call it.
--
-- admin_player_history(p_id, p_limit): 30 days of minutes and XP ending on the player's own today, a few
-- totals, the day each road was last saved (never its state), and the newest p_limit dated things. Days
-- are the player's own. Nothing a player typed, recorded or pasted: of the log's
-- notes only the keeper's own, for a gift, and the road's id, for a reset.

create index admin_actions_target on public.admin_actions (target_id, at desc);

create function public.admin_player_history(p_id uuid, p_limit integer default 20)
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
        case when x.action in ('gift', 'reset_progress') then x.note end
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
revoke execute on function public.admin_player_history(uuid, integer) from public, anon;
grant execute on function public.admin_player_history(uuid, integer) to authenticated;
