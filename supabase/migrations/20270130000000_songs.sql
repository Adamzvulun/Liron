-- Waymark: the songbook (task 15.3a, #525, docs/game/song-karaoke.md). Applies to dev on merge
-- and to prod on release (ADR 0018).
--
-- Songs are shared: any signed-in player reads them. Only the server (the secret key, after it
-- has checked the player's token and passed p_user) writes them, through the functions below,
-- which no player or visitor can call. The counters (claims, site seconds, spend) are read by no
-- client. A player's own songbook rows go with their account; their fixes and the songs they
-- started stay, anonymized (set null).

create table public.songs (
  video_id text primary key check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null check (char_length(title) <= 200),
  duration_s integer check (duration_s between 1 and 36000),
  state text not null default 'listening' check (state in ('listening', 'ready', 'failed')),
  failure text check (failure in ('no-singing', 'not-arabic', 'not-public', 'cant-embed', 'unheard')),
  source text check (source in ('lrclib', 'heard')),
  -- Each item: {start, end, ar, doubt?}.
  lines jsonb not null default '[]'
    check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) <= 400),
  explained jsonb not null default '[]' check (jsonb_typeof(explained) = 'array'),
  dialect text,
  lease_until timestamptz,
  -- Paid listens that answered but couldn't be used; at 4 the song fails ('unheard').
  paid_tries smallint not null default 0,
  -- The second listen and Claude's settling run once per song, ever.
  settled_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.songs enable row level security;
create policy "songs: read" on public.songs for select to authenticated
  using ((select auth.uid()) is not null);
revoke all on public.songs from anon, authenticated;
-- Every column but who started it and the lease.
grant select (video_id, title, duration_s, state, failure, source, lines, explained, dialect,
  created_at, updated_at) on public.songs to authenticated;
create index songs_lease on public.songs (lease_until) where lease_until is not null;

create table public.song_fixes (
  id uuid primary key default gen_random_uuid(),
  video_id text not null references public.songs (video_id) on delete cascade,
  line integer not null check (line >= 0),
  word integer not null check (word >= 0),
  before text not null,
  after text not null,
  user_id uuid references auth.users (id) on delete set null,
  at timestamptz not null default now(),
  undone_at timestamptz,
  undone_by uuid references auth.users (id) on delete set null
);
create index song_fixes_user on public.song_fixes (user_id, at);
alter table public.song_fixes enable row level security;
create policy "song fixes: read" on public.song_fixes for select to authenticated
  using ((select auth.uid()) is not null);
revoke all on public.song_fixes from anon, authenticated;
-- Every column but who fixed and who undid: a player reads their own through my_song_fixes().
grant select (id, video_id, line, word, before, after, at, undone_at)
  on public.song_fixes to authenticated;

-- A player's songbook. No foreign key to songs (its row may go; theirs stays).
create table public.songbook (
  user_id uuid not null references auth.users (id) on delete cascade,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  opened_at timestamptz not null default now(),
  nudge numeric(3, 1) not null default 0 check (nudge between -5 and 5),
  primary key (user_id, video_id)
);
alter table public.songbook enable row level security;
create policy "own songbook: read" on public.songbook for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.songbook from anon, authenticated;
grant select on public.songbook to authenticated;

create table public.songbook_lines (
  user_id uuid not null references auth.users (id) on delete cascade,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  line integer not null check (line >= 0),
  kept_at timestamptz not null default now(),
  primary key (user_id, video_id, line)
);
alter table public.songbook_lines enable row level security;
create policy "own songbook lines: read" on public.songbook_lines for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.songbook_lines from anon, authenticated;
grant select on public.songbook_lines to authenticated;

-- New songs a player started, a day. Read by no client.
create table public.song_claims (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  video_id text not null,
  primary key (user_id, day, video_id)
);
alter table public.song_claims enable row level security;
revoke all on public.song_claims from anon, authenticated;

-- Seconds of video the whole site has listened to, a (UTC) day.
create table public.song_site_days (
  day date primary key,
  video_seconds integer not null default 0
);
alter table public.song_site_days enable row level security;
revoke all on public.song_site_days from anon, authenticated;

-- Claude spend on songs, a month (its first day), in millionths of a dollar.
create table public.songs_budget (
  month date primary key,
  spent_micro bigint not null default 0
);
alter table public.songs_budget enable row level security;
revoke all on public.songs_budget from anon, authenticated;

---------------------------------------------------------------------------------------------
-- Functions: the server only (service_role).
---------------------------------------------------------------------------------------------
-- The player's own day (player_today() reads auth.uid(), which the server doesn't have).
create function public.song_day(p_user uuid, p_at timestamptz default now()) returns date
language plpgsql stable security definer set search_path = '' as $$
begin
  return (p_at at time zone coalesce(
    (select time_zone from public.profiles where id = p_user), 'UTC'))::date;
exception when invalid_parameter_value then
  return (p_at at time zone 'UTC')::date;
end;
$$;

-- Opens a song for a player and answers what to do: 'ready', 'failed', 'daily-limit',
-- 'site-limit', 'busy' (another listen is running, or this one) or 'go' (listen now, lease taken).
-- The songbook row is made only when the song opens: never for the two limits.
create function public.claim_song(p_user uuid, p_video text, p_title text, p_duration integer)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  st text;
  today date := public.song_day(p_user);
  -- The site's seconds use the UTC day on purpose: the cost is bounded either way.
  site date := (now() at time zone 'UTC')::date;
  secs integer := least(p_duration, 600);
begin
  -- One claim at a time, so the lease and the limits can't be raced past.
  perform pg_advisory_xact_lock(15301);
  select state into st from public.songs where video_id = p_video;
  if st in ('ready', 'failed') then
    insert into public.songbook (user_id, video_id) values (p_user, p_video)
      on conflict (user_id, video_id) do update set opened_at = now();
    return st;
  end if;
  if st is null then
    if (select count(*) from public.song_claims where user_id = p_user and day = today) >= 5 then
      return 'daily-limit';
    end if;
    if coalesce((select video_seconds from public.song_site_days where day = site), 0) + secs
       > 25200 then
      return 'site-limit';
    end if;
    insert into public.songs (video_id, title, duration_s, created_by)
      values (p_video, p_title, p_duration, p_user);
    insert into public.song_claims (user_id, day, video_id) values (p_user, today, p_video);
    insert into public.song_site_days (day, video_seconds) values (site, secs)
      on conflict (day) do update set video_seconds = public.song_site_days.video_seconds + secs;
  end if;
  insert into public.songbook (user_id, video_id) values (p_user, p_video)
    on conflict (user_id, video_id) do update set opened_at = now();
  if exists (select 1 from public.songs where lease_until > now()) then
    return 'busy';
  end if;
  update public.songs set lease_until = now() + interval '90 seconds', updated_at = now()
    where video_id = p_video;
  return 'go';
end;
$$;

create function public.save_song_lines(p_video text, p_lines jsonb, p_source text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 400 then
    raise exception 'lines must be an array of at most 400' using errcode = '22023';
  end if;
  update public.songs set state = 'ready', lines = p_lines, source = p_source,
    lease_until = null, updated_at = now() where video_id = p_video;
  if not found then
    raise exception 'no such song' using errcode = 'P0002';
  end if;
end;
$$;

-- Gemini was busy: give the lease back and leave the state alone.
create function public.release_song(p_video text) returns void
language sql volatile security definer set search_path = '' as $$
  update public.songs set lease_until = null, updated_at = now() where video_id = p_video
$$;

-- Counts one paid listen that came back unusable and returns the new count.
create function public.add_listen_try(p_video text) returns integer
language sql volatile security definer set search_path = '' as $$
  update public.songs set paid_tries = paid_tries + 1, updated_at = now() where video_id = p_video
  returning paid_tries
$$;

-- True once per song: a ready song heard by ear may be settled, and only the first caller does it.
create function public.begin_settle(p_video text) returns boolean
language sql volatile security definer set search_path = '' as $$
  with s as (
    update public.songs set settled_at = now(), updated_at = now()
    where video_id = p_video and source = 'heard' and state = 'ready' and settled_at is null
    returning true
  )
  select coalesce((select true from s), false)
$$;

create function public.fail_song(p_video text, p_failure text) returns void
language sql volatile security definer set search_path = '' as $$
  update public.songs set state = 'failed', failure = p_failure, lease_until = null,
    updated_at = now() where video_id = p_video
$$;

create function public.save_song_explained(p_video text, p_explained jsonb, p_dialect text)
returns void
language sql volatile security definer set search_path = '' as $$
  update public.songs set explained = p_explained, dialect = p_dialect, updated_at = now()
    where video_id = p_video
$$;

-- Corrects one word of a ready song's line. Answers the fix's id.
create function public.fix_song_word(
  p_user uuid, p_video text, p_line integer, p_word integer, p_after text
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  today date := public.song_day(p_user);
  words text[];
  fix uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('song-fix:' || p_user::text, 0));
  -- Letters and marks only: no digits, no punctuation, no tatweel.
  if p_after is null or p_after !~
     '^[\u0621-\u063F\u0641-\u064A\u064B-\u0655\u0670\u0671-\u06D3\u0750-\u077F]{1,30}$' then
    raise exception 'the word must be 1 to 30 Arabic letters' using errcode = '22023';
  end if;
  if (select count(*) from public.song_fixes where user_id = p_user and at > now() - interval '2 days'
        and public.song_day(p_user, at) = today) >= 20 then
    raise exception 'too many fixes today' using errcode = 'P0429';
  end if;
  select regexp_split_to_array(btrim(l.value ->> 'ar'), '\s+') into words
    from public.songs s, jsonb_array_elements(s.lines) with ordinality l(value, n)
    where s.video_id = p_video and s.state = 'ready' and l.n = p_line + 1
    for update of s;
  if words is null or p_line < 0 or p_word < 0 or p_word >= cardinality(words) then
    raise exception 'no such word' using errcode = 'P0002';
  end if;
  insert into public.song_fixes (video_id, line, word, before, after, user_id)
    values (p_video, p_line, p_word, words[p_word + 1], p_after, p_user) returning id into fix;
  words[p_word + 1] := p_after;
  update public.songs set updated_at = now(),
    lines = jsonb_set(lines, array[p_line::text, 'ar'], to_jsonb(array_to_string(words, ' ')))
    where video_id = p_video;
  return fix;
end;
$$;

-- Any player may undo a fix, once, while the word is still what the fix made it.
create function public.undo_song_fix(p_user uuid, p_fix uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  f public.song_fixes;
  words text[];
begin
  select * into f from public.song_fixes where id = p_fix and undone_at is null for update;
  if not found then
    raise exception 'no such fix, or already undone' using errcode = 'P0002';
  end if;
  select regexp_split_to_array(btrim(l.value ->> 'ar'), '\s+') into words
    from public.songs s, jsonb_array_elements(s.lines) with ordinality l(value, n)
    where s.video_id = f.video_id and l.n = f.line + 1
    for update of s;
  if words is null or f.word >= cardinality(words) or words[f.word + 1] <> f.after then
    raise exception 'the word has changed since' using errcode = 'P0001';
  end if;
  words[f.word + 1] := f.before;
  update public.songs set updated_at = now(),
    lines = jsonb_set(lines, array[f.line::text, 'ar'], to_jsonb(array_to_string(words, ' ')))
    where video_id = f.video_id;
  update public.song_fixes set undone_at = now(), undone_by = p_user where id = p_fix;
end;
$$;

-- Adds to this (UTC) month's Claude spend and answers the month's total.
create function public.add_song_spend(p_micro bigint) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare
  total bigint;
begin
  if p_micro is null or p_micro < 0 then
    raise exception 'spend can’t be negative' using errcode = '22023';
  end if;
  insert into public.songs_budget (month, spent_micro)
    values (date_trunc('month', now() at time zone 'UTC')::date, p_micro)
    on conflict (month) do update set spent_micro = public.songs_budget.spent_micro + p_micro
    returning spent_micro into total;
  return total;
end;
$$;

-- The caller's own fixes, for "take your data" (the table's user columns are hidden).
create function public.my_song_fixes() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(f) - 'user_id' - 'undone_by' order by f.at, f.id)
    from public.song_fixes f where f.user_id = uid or f.undone_by = uid), '[]'::jsonb);
end;
$$;
revoke execute on function public.my_song_fixes() from public, anon;
grant execute on function public.my_song_fixes() to authenticated;

revoke execute on function public.song_day(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.claim_song(uuid, text, text, integer)
  from public, anon, authenticated;
revoke execute on function public.save_song_lines(text, jsonb, text) from public, anon, authenticated;
revoke execute on function public.release_song(text) from public, anon, authenticated;
revoke execute on function public.add_listen_try(text) from public, anon, authenticated;
revoke execute on function public.begin_settle(text) from public, anon, authenticated;
revoke execute on function public.fail_song(text, text) from public, anon, authenticated;
revoke execute on function public.save_song_explained(text, jsonb, text)
  from public, anon, authenticated;
revoke execute on function public.fix_song_word(uuid, text, integer, integer, text)
  from public, anon, authenticated;
revoke execute on function public.undo_song_fix(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.add_song_spend(bigint) from public, anon, authenticated;
grant execute on function public.song_day(uuid, timestamptz),
  public.claim_song(uuid, text, text, integer),
  public.save_song_lines(text, jsonb, text), public.release_song(text),
  public.add_listen_try(text), public.begin_settle(text),
  public.fail_song(text, text), public.save_song_explained(text, jsonb, text),
  public.fix_song_word(uuid, text, integer, integer, text), public.undo_song_fix(uuid, uuid),
  public.add_song_spend(bigint) to service_role;
