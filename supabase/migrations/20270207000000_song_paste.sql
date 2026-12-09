-- Waymark: pasting a song's lyrics (#643, docs/game/song-karaoke.md). Applies to dev on merge and
-- to prod on release (ADR 0018). Backward-compatible: a new source value, a new table, a new function.
--
-- A player may paste the lyrics of a song that was heard by ear; the server lays them along the
-- heard lines for everyone and saves them with source 'pasted'. This table only counts pastes (3 a
-- player in 2 days): no client reads or writes it, and a player's rows go with their account.

alter table public.songs drop constraint songs_source_check;
alter table public.songs add constraint songs_source_check
  check (source in ('lrclib', 'heard', 'pasted'));

create table public.song_pastes (
  id uuid primary key default gen_random_uuid(),
  video_id text not null references public.songs (video_id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create index song_pastes_user on public.song_pastes (user_id, at);
alter table public.song_pastes enable row level security;
revoke all on public.song_pastes from anon, authenticated;

-- Counts one paste. At 3 in the last 2 days the player is refused.
create function public.record_song_paste(p_user uuid, p_video text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('song-paste:' || p_user::text, 0));
  if (select count(*) from public.song_pastes where user_id = p_user
        and at > now() - interval '2 days') >= 3 then
    raise exception 'too many pastes' using errcode = 'P0429';
  end if;
  insert into public.song_pastes (video_id, user_id) values (p_video, p_user);
end;
$$;
revoke execute on function public.record_song_paste(uuid, text) from public, anon, authenticated;
grant execute on function public.record_song_paste(uuid, text) to service_role;
