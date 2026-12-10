-- Waymark: Tarab's lyrics correct songs heard by ear (ADR 0063, #652). Applies to dev on merge and
-- to prod on release (ADR 0018). Backward-compatible: a wider check, a new table, a new function,
-- a new bucket.
--
-- A song corrected from Tarab is saved with source 'tarab'. begin_settle and release_settle only
-- touch 'heard' songs, so the settle leaves it alone. record_song_paste checks no source: the
-- paste's source rule lives in api/song.ts.

alter table public.songs drop constraint songs_source_check;
alter table public.songs add constraint songs_source_check
  check (source in ('lrclib', 'heard', 'pasted', 'tarab'));

-- The one gzipped file of songs. Private, and with no policy on storage.objects: only the server
-- (the secret key) reads or writes it, never a player.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('tarab', 'tarab', false, 20971520, array['application/gzip'])
  on conflict (id) do update set public = false;

-- Downloads of that file, a (UTC) month. Read by no client.
create table public.songs_tarab_downloads (
  month date primary key,
  n integer not null default 0
);
alter table public.songs_tarab_downloads enable row level security;
revoke all on public.songs_tarab_downloads from anon, authenticated;

-- Counts one download and answers this month's total.
create function public.add_tarab_download() returns integer
language sql volatile security definer set search_path = '' as $$
  insert into public.songs_tarab_downloads (month, n)
    values (date_trunc('month', now() at time zone 'UTC')::date, 1)
    on conflict (month) do update set n = public.songs_tarab_downloads.n + 1
    returning n
$$;
revoke execute on function public.add_tarab_download() from public, anon, authenticated;
grant execute on function public.add_tarab_download() to service_role;
