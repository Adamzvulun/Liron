-- Waymark: the admin Stats panel (#846). Applies to dev on merge and to prod on release.
--
-- One json object of counts. "Today" is the UTC date: daily_activity.day is each player's own local
-- day (player_today), so no single day fits everyone; UTC is the zone it falls back to. A player
-- ahead of UTC can already be on today + 1, so every window ends at today + 1 and an N-day window is
-- that day and the N - 1 before it; "today" is day >= today. The tiles and the chart use the same rule.

create function public.admin_overview() returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'UTC')::date;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return json_build_object(
    'players', (select count(*) from public.profiles),
    'joined_7d', (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
    'active_today', (select count(distinct user_id) from public.daily_activity where day >= today),
    'active_7d', (select count(distinct user_id) from public.daily_activity where day between today - 5 and today + 1),
    'active_30d', (select count(distinct user_id) from public.daily_activity where day between today - 28 and today + 1),
    'minutes_7d', (select coalesce(sum(minutes), 0) from public.daily_activity where day between today - 5 and today + 1),
    'days', (
      select json_agg(json_build_object('day', d.day, 'active', coalesce(a.active, 0),
                                         'minutes', coalesce(a.minutes, 0)) order by d.day)
      from (select today + 1 - g as day from generate_series(0, 29) g) d
      left join (
        select day, count(distinct user_id) as active, sum(minutes) as minutes
        from public.daily_activity where day between today - 28 and today + 1 group by day
      ) a on a.day = d.day
    )
  );
end;
$$;
revoke execute on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;
