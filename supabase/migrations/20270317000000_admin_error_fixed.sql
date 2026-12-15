-- Waymark: the keeper's room can mark an error group fixed (#937, ADR 0067). Applies to dev on merge
-- and to prod on release (ADR 0018).
--
-- A group is a message and a version. Marking it notes the time; the group leaves admin_errors until
-- it is seen again after that time. shortcut: error_log keeps one row per player, day and message, so a
-- repeat from the same player on the same day isn't seen; it shows from the next day or another player. Only the keeper's rpc reads or writes the table.

create table public.error_fixed (
  message text not null,
  version text not null,
  fixed_at timestamptz not null default now(),
  fixed_by uuid not null,
  primary key (message, version)
);
alter table public.error_fixed enable row level security;
revoke all on public.error_fixed from anon, authenticated;

create function public.admin_mark_error_fixed(p_message text, p_version text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_message is null or p_version is null
    or not exists (select 1 from public.error_log where message = p_message and version = p_version) then
    raise exception 'no such error group';
  end if;
  insert into public.error_fixed (message, version, fixed_by)
    values (p_message, p_version, auth.uid())
    on conflict (message, version) do update set fixed_at = now(), fixed_by = auth.uid();
  perform public.admin_log('error_fixed', null, left(p_version || ': ' || p_message, 200));
end;
$$;
revoke execute on function public.admin_mark_error_fixed(text, text) from public, anon;
grant execute on function public.admin_mark_error_fixed(text, text) to authenticated;

-- Same columns as before, so the function is replaced in place; only fixed groups are left out.
create or replace function public.admin_errors(p_days int default 7)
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
    where not exists (
      select 1 from public.error_fixed f
      where f.message = g.message and f.version = g.version and g.last_seen <= f.fixed_at
    )
    order by g.last_seen desc;
end;
$$;
