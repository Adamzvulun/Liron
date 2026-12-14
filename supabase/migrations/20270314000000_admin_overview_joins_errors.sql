-- Waymark: joins and errors a day in the admin overview (#915). Applies to dev on merge and to prod
-- on release. Each of the 30 UTC days gains `joined` (profiles created that day, as joined_7d) and `errors`
-- (error_log rows that day); every other field, the is_admin() check and the grants stay as they were.

create or replace function public.admin_overview() returns json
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
                                         'minutes', coalesce(a.minutes, 0),
                                         'joined', (select count(*) from public.profiles u
                                                    where (u.created_at at time zone 'UTC')::date = d.day),
                                         'errors', (select count(*) from public.error_log e
                                                    where (e.at at time zone 'UTC')::date = d.day)) order by d.day)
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
