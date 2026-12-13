-- Waymark: an admin resets a player's road or gives gold or gems (#852, ADR 0066). Applies to dev on merge
-- and to prod on release (ADR 0018).
--
-- Both write another player's rows, so both refuse the caller and every listed admin, and both are logged.
-- The gift is a logged exception to ADR 0029; a reset clears the road's state and keeps its XP.

create function public.admin_reset_progress(p_player uuid, p_subject text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_player is null or p_subject is null then
    raise exception 'player and subject are required';
  end if;
  if p_player = auth.uid() or exists (select 1 from public.admins where user_id = p_player) then
    raise exception 'can''t target an admin';
  end if;
  update public.subject_progress set state = '{}'::jsonb
    where user_id = p_player and subject_id = p_subject;
  if not found then
    raise exception 'no progress for that player and subject';
  end if;
  perform public.admin_log('reset_progress', p_player, p_subject);
end;
$$;
revoke execute on function public.admin_reset_progress(uuid, text) from public, anon;
grant execute on function public.admin_reset_progress(uuid, text) to authenticated;

create function public.admin_gift(p_player uuid, p_gold integer, p_gems integer, p_note text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  n text := btrim(coalesce(p_note, ''));
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_player is null then
    raise exception 'player is required';
  end if;
  if p_player = auth.uid() or exists (select 1 from public.admins where user_id = p_player) then
    raise exception 'can''t target an admin';
  end if;
  if p_gold is null or p_gems is null or p_gold not between 0 and 1000 or p_gems not between 0 and 50
    or p_gold + p_gems = 0 then
    raise exception 'gold must be 0 to 1000 and gems 0 to 50, not both 0';
  end if;
  if char_length(n) not between 1 and 120 then
    raise exception 'note must be 1 to 120 characters';
  end if;
  update public.wallets set gold = gold + p_gold, gems = gems + p_gems where user_id = p_player;
  if not found then
    raise exception 'player not found';
  end if;
  perform public.admin_log('gift', p_player, p_gold || ' gold, ' || p_gems || ' gems: ' || n);
end;
$$;
revoke execute on function public.admin_gift(uuid, integer, integer, text) from public, anon;
grant execute on function public.admin_gift(uuid, integer, integer, text) to authenticated;
