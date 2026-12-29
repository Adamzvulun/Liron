-- Waymark: the keeper's room says who met an error and can take back "fixed" (#1415), and three
-- contracts drop a word no newcomer knows (#1416). Applies to dev on merge and to prod on release
-- (ADR 0018). The live app keeps working: it ignores the new column.

-- admin_errors gains `names`: up to 5 of the players in the window, newest error first, those with
-- no name left out. A new column means dropping and creating again; the old ones are unchanged.
drop function public.admin_errors(int);

create function public.admin_errors(p_days int default 7)
returns table (
  message text, version text, n bigint, players bigint,
  last_seen timestamptz, route text, example_id bigint, per_day int[], names text[]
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
                  group by d) s),
           array(
             select public.shown_name(p.display_name)
             from public.error_log x
             join public.profiles p on p.id = x.player_id
             where x.message = g.message and x.version = g.version
               and x.at >= now() - make_interval(days => p_days)
               and public.shown_name(p.display_name) <> ''
             group by p.id
             order by max(x.at) desc, p.id
             limit 5
           )
    from (
      select e.message, e.version, count(*) as n, count(distinct e.player_id) as players,
             max(e.at) as last_seen,
             (array_agg(e.route order by e.at desc))[1] as route,
             (array_agg(e.id order by e.at desc))[1] as example_id
      from public.error_log e
      where e.at >= now() - make_interval(days => p_days)
      group by e.message, e.version
    ) g
    where not exists (
      select 1 from public.error_fixed f
      where f.message = g.message and f.version = g.version and g.last_seen <= f.fixed_at
    )
    order by g.last_seen desc;
end;
$$;
revoke execute on function public.admin_errors(int) from public, anon;
grant execute on function public.admin_errors(int) to authenticated;

-- Takes the mark out, never an error row. A repeat finds nothing and logs nothing. An earlier mark
-- this one replaced is not brought back: the group had been seen since, so it was showing anyway.
create function public.admin_unmark_error_fixed(p_message text, p_version text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  delete from public.error_fixed where message = p_message and version = p_version;
  if found then
    perform public.admin_log('error_unfixed', null, left(p_version || ': ' || p_message, 200));
  end if;
end;
$$;
revoke execute on function public.admin_unmark_error_fixed(text, text) from public, anon;
grant execute on function public.admin_unmark_error_fixed(text, text) to authenticated;

-- Words only. daily_contracts holds the template's id, so picked and paid contracts stay as they are.
update public.contract_templates set text = 'Copy a run of letters at 90%'
  where id = 'morse-run-90';
update public.contract_templates set text = 'Finish 3 runs of letters'
  where id = 'morse-runs';
update public.contract_templates set text = 'Copy 3 runs of letters at 90%'
  where id = 'morse-master-runs';
