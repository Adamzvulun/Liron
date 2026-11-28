-- Waymark: a player's timing nudge for a song (task 15.4, #526). Applies to dev on merge and to
-- prod on release (ADR 0018). The songbook table has no write grant, so this is its one writer:
-- it changes only the caller's own row, in half-second steps from -5 to 5.

create function public.set_song_nudge(p_video text, p_nudge numeric) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_nudge is null or p_nudge < -5 or p_nudge > 5 or p_nudge * 2 <> round(p_nudge * 2) then
    raise exception 'the nudge is -5 to 5 in steps of 0.5' using errcode = '22023';
  end if;
  update public.songbook set nudge = p_nudge where user_id = uid and video_id = p_video;
end;
$$;
revoke execute on function public.set_song_nudge(text, numeric) from public, anon;
grant execute on function public.set_song_nudge(text, numeric) to authenticated;
