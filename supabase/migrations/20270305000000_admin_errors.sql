-- Waymark: the admin dashboard's Errors tab (#849, ADR 0066). Applies to dev on merge and to prod on
-- release (ADR 0018).
--
-- Two reads of error_log for an admin on a second-factor session: the last p_days days grouped by
-- message and version (counts only, never a player id or email), and one row's stack.

create function public.admin_errors(p_days int default 7)
returns table (
  message text, version text, n bigint, players bigint,
  last_seen timestamptz, route text, example_id bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_days is null or p_days not between 1 and 90 then
    raise exception 'days must be 1 to 90';
  end if;
  return query
    select e.message, e.version, count(*), count(distinct e.player_id), max(e.at),
           (array_agg(e.route order by e.at desc))[1],
           (array_agg(e.id order by e.at desc))[1]
    from public.error_log e
    where e.at >= now() - make_interval(days => p_days)
    group by e.message, e.version
    order by max(e.at) desc;
end;
$$;
revoke execute on function public.admin_errors(int) from public, anon;
grant execute on function public.admin_errors(int) to authenticated;

create function public.admin_error_stack(p_id bigint)
returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return (select stack from public.error_log where id = p_id);
end;
$$;
revoke execute on function public.admin_error_stack(bigint) from public, anon;
grant execute on function public.admin_error_stack(bigint) to authenticated;
