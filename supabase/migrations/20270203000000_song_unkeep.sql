-- Waymark: remove a kept line (#562). Applies to dev on merge and to prod on release (ADR 0018).
--
-- songbook_lines has no write grant, so this is its one deleter, like keep_song_line is its one
-- writer: it removes a line from the caller's own songbook (true if it was there). It touches no
-- event, gold or review row: what a kept line earned stays earned. Keeping it again pays only
-- through `song-line-kept`'s daily cap (20) and the contract's one-a-day credit.

create function public.unkeep_song_line(p_video text, p_line integer) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  gone integer;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- The same lock as keep_song_line, so a keep and a removal of one song line up.
  perform 1 from public.songbook where user_id = uid and video_id = p_video for update;
  delete from public.songbook_lines where user_id = uid and video_id = p_video and line = p_line;
  get diagnostics gone = row_count;
  return gone = 1;
end;
$$;
revoke execute on function public.unkeep_song_line(text, integer) from public, anon;
grant execute on function public.unkeep_song_line(text, integer) to authenticated;
