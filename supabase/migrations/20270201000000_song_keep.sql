-- Waymark: Keep this line (task 15.5, #527, docs/game/song-karaoke.md). Applies to dev on merge
-- and to prod on release (ADR 0018).
--
-- songbook_lines has no write grant, so this is its one writer: it adds a line to the caller's own
-- songbook (true if it was new), for a song they opened and that is ready, at most 10 a song. Events: opening a song,
-- keeping a line and reviewing them. The daily contract is offered once a song was opened on an
-- earlier day, like the Long Copy's (20270127000000).

create function public.keep_song_line(p_video text, p_line integer) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n integer;
  added integer;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- One keep at a time per player and song, so the limit can't be passed by two at once.
  perform 1 from public.songbook where user_id = uid and video_id = p_video for update;
  if not found then
    raise exception 'open the song first' using errcode = '22023';
  end if;
  if p_line is null or p_line < 0 or not exists (
    select 1 from public.songs
     where video_id = p_video and state = 'ready' and p_line < jsonb_array_length(lines)
  ) then
    raise exception 'that line is not in a ready song' using errcode = '22023';
  end if;
  select count(*) into n from public.songbook_lines where user_id = uid and video_id = p_video;
  if n >= 10 and not exists (
    select 1 from public.songbook_lines
     where user_id = uid and video_id = p_video and line = p_line
  ) then
    raise exception 'at most 10 lines a song' using errcode = '54000';
  end if;
  insert into public.songbook_lines (user_id, video_id, line) values (uid, p_video, p_line)
    on conflict do nothing;
  get diagnostics added = row_count;
  -- True only when the line is new, so a double tap pays the contract once.
  return added = 1;
end;
$$;
revoke execute on function public.keep_song_line(text, integer) from public, anon;
grant execute on function public.keep_song_line(text, integer) to authenticated;

insert into public.subject_event_kinds (subject_id, kind, daily_cap) values
  ('arabic', 'song-open', 20),
  ('arabic', 'song-line-kept', 20),
  ('arabic', 'song-review', 5);

insert into public.contract_templates (id, subject_id, metric, kind, target, gold, text, requires_kind) values
  ('arabic-song', 'arabic', 'event', 'song-line-kept', 2, 15, 'Sing along: keep 2 lines', 'song-open');
