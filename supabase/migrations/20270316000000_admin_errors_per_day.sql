-- Waymark: the keeper's room Health cards draw a 14-day line per error group (#919, ADR 0067).
--
-- admin_errors gains one column, per_day: the group's count for each of the last 14 UTC days,
-- oldest first, zeros filled, whatever p_days is. Every other column and the checks are as before.
-- A function's result columns can't change in place, so it is dropped and made again.

drop function public.admin_errors(int);

create function public.admin_errors(p_days int default 7)
returns table (
  message text, version text, n bigint, players bigint,
  last_seen timestamptz, route text, example_id bigint, per_day int[]
)
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_days is null or p_days not between 1 and 90 then
    raise exception 'days must be 1 to 90';
  end if;
  return query
    select g.message, g.version, g.n, g.players, g.last_seen, g.route, g.example_id,
           (select array_agg(s.c order by s.d)
            from (select d::date as d, count(x.id)::int as c
                  from generate_series(today - 13, today, interval '1 day') d
                  left join public.error_log x
                    on x.day = d::date and x.message = g.message and x.version = g.version
                  group by d) s)
    from (
      select e.message, e.version, count(*) as n, count(distinct e.player_id) as players,
             max(e.at) as last_seen,
             (array_agg(e.route order by e.at desc))[1] as route,
             (array_agg(e.id order by e.at desc))[1] as example_id
      from public.error_log e
      where e.at >= now() - make_interval(days => p_days)
      group by e.message, e.version
    ) g
    order by g.last_seen desc;
end;
$$;
revoke execute on function public.admin_errors(int) from public, anon;
grant execute on function public.admin_errors(int) to authenticated;
