-- Waymark: the admin dashboard's Log tab (#854, ADR 0066). Applies to dev on merge and to prod on
-- release (ADR 0018).
--
-- The newest admin_actions rows for an admin on a second-factor session, with the target's display
-- name (null when there is no target or the player is gone). Never returns admin_id or a target id.

create function public.admin_actions_list(p_limit int default 100)
returns table (at timestamptz, action text, note text, target_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'limit must be 1 to 500';
  end if;
  return query
    select a.at, a.action, a.note, nullif(public.shown_name(p.display_name), '')
    from public.admin_actions a
    left join public.profiles p on p.id = a.target_id
    order by a.at desc, a.id desc
    limit p_limit;
end;
$$;
revoke execute on function public.admin_actions_list(int) from public, anon;
grant execute on function public.admin_actions_list(int) to authenticated;
