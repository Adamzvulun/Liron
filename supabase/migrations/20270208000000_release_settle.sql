-- #668: a settle whose second listen was busy or timed out gives its one chance back, so the
-- song can be settled on a later open. A paid but unusable answer keeps it spent (no loop).
create function public.release_settle(p_video text) returns void
language sql volatile security definer set search_path = '' as $$
  update public.songs set settled_at = null, updated_at = now()
  where video_id = p_video and source = 'heard' and state = 'ready'
$$;

revoke execute on function public.release_settle(text) from public, anon, authenticated;
grant execute on function public.release_settle(text) to service_role;
