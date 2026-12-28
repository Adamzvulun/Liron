-- Waymark: speech checks by priority (ADR 0078, #1778). Applies to dev on merge and to prod on
-- release (ADR 0018). The version that is live keeps working: the same functions and the same keys
-- of admin_usage(). A claim answers:
--   n >= 0  the checks the site has left after this one;
--   -2      used up;
--   -3      the check rests (#862);
--   -4      others first: what is left goes to those who used fewer.
-- speech_checks, song_checks and site_usage's 'speech' stay as they are, no longer written.

-- What the site has left, and when it last gave a check. One row.
create table public.speech_pool (
  only_row boolean primary key default true check (only_row),
  checks integer not null check (checks >= 0),
  given_at timestamptz not null
);
alter table public.speech_pool enable row level security;
revoke all on public.speech_pool from anon, authenticated;

-- The players' asks, each kept until the first ask after 24 hours: every check given, and one refused ask a player, which
-- only says they are there.
create table public.speech_asks (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  asked_at timestamptz not null,
  given boolean not null
);
create unique index speech_asks_refused on public.speech_asks (user_id) where not given;
create index speech_asks_by_time on public.speech_asks (asked_at);
alter table public.speech_asks enable row level security;
revoke all on public.speech_asks from anon, authenticated;

-- As in 20270331000000, with speech and the inn lowered. search_path and the revoke stay.
create or replace function public.site_ceiling(what text) returns integer
language sql immutable set search_path = '' as $$
  select case what
    -- Groq whisper-large-v3: 100 checks held, one back per 864 s without a call; 10 kept back.
    when 'speech' then 90
    -- Groq qwen/qwen3.8-27b: 100 requests a day (its headers, 2026-12-26), a second ask at most.
    when 'partner' then 80
    -- Groq openai/gpt-oss-120b: 100 requests a day (70 x 1.25 is 88 if one line in four is asked
    -- twice), and songs use the model as a fallback. Tokens: 70 x 800, well under 200,000.
    when 'chat' then 70
    -- Gemini 3.8 Flash TTS on the free tier answered 11 calls on 2026-12-10 (Lite wasn't
    -- measured, so it is only a fallback, not counted): the ceiling is what was measured.
    when 'voice' then 11
  end
$$;
revoke execute on function public.site_ceiling(text) from public, anon, authenticated;

insert into public.speech_pool (checks, given_at) values (public.site_ceiling('speech'), now());

-- Groq's way of giving checks back: one for each full 864 s since the last check given.
create function public.speech_left(stored integer, given_at timestamptz, t timestamptz)
returns integer language sql immutable set search_path = '' as $$
  select least(
    public.site_ceiling('speech'),
    stored + floor(greatest(extract(epoch from t - given_at), 0) / 864)::integer
  )
$$;
revoke execute on function public.speech_left(integer, timestamptz, timestamptz)
  from public, anon, authenticated;

-- Who gets a check, for Say it, the inn's spoken line and song lines alike. p_at is for tests.
create function public.take_speech_check(uid uuid, p_at timestamptz default null) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  pool public.speech_pool;
  t timestamptz;
  have integer;
  there integer;
  mine integer;
  total integer;
begin
  -- The lock comes before anything is read, so two asks can't both take the last check.
  select * into strict pool from public.speech_pool for update;
  -- Not now(): that is when a waiting transaction began. And never back in time.
  t := greatest(coalesce(p_at, clock_timestamp()), pool.given_at);
  delete from public.speech_asks where asked_at <= t - interval '24 hours';
  have := public.speech_left(pool.checks, pool.given_at, t);

  -- There: the caller, and whoever asked in the last 30 minutes, given or not.
  with present as (
    select user_id from public.speech_asks where asked_at > t - interval '30 minutes'
    union select uid
  )
  select (select count(*) from present), count(*) filter (where a.user_id = uid), count(*)
    into there, mine, total
    from public.speech_asks a
    where a.given and a.user_id in (select user_id from present);

  -- The last 30 go to those who used less than an even share of 90, or of what those there used
  -- and one more. So the one who used fewest, and anyone alone, always gets one.
  if have > 0 and (have > 30 or mine * there < greatest(90, total + 1)) then
    update public.speech_pool set checks = have - 1, given_at = t;
    insert into public.speech_asks (user_id, asked_at, given) values (uid, t, true);
    return have - 1;
  end if;
  insert into public.speech_asks (user_id, asked_at, given) values (uid, t, false)
    on conflict (user_id) where not given do update set asked_at = excluded.asked_at;
  return case when have = 0 then -2 else -4 end;
end;
$$;
revoke execute on function public.take_speech_check(uuid, timestamptz)
  from public, anon, authenticated;

-- The guards as in 20270326000000; the counting is take_speech_check's.
create or replace function public.claim_speech_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not public.is_content_licensee() then
    raise exception 'only the licensed learner can check speech' using errcode = '42501';
  end if;
  if (select resting from public.service_switches where service = 'say') then
    return -3;
  end if;
  return public.take_speech_check(uid);
end;
$$;

create or replace function public.claim_song_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if (select resting from public.service_switches where service = 'sing') then
    return -3;
  end if;
  return public.take_speech_check(uid);
end;
$$;

-- As in 20270304000000, but speech is the site's count now. The live screen reads the four
-- per-player keys too: nobody is at a cap, and the most one player can use is the site's 90.
create or replace function public.admin_usage() returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  speech_cap integer := public.site_ceiling('speech');
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return json_build_object(
    'songs_spent_micro', (select coalesce(sum(spent_micro), 0) from public.songs_budget
                           where month = date_trunc('month', now() at time zone 'UTC')::date),
    -- In use now, counting what has come back. Say it and Sing it share it.
    'groq_used', (select speech_cap - public.speech_left(checks, given_at, now())
                    from public.speech_pool),
    'groq_cap', speech_cap,
    'speech_at_cap', 0,
    'speech_cap', speech_cap,
    'song_at_cap', 0,
    'song_cap', speech_cap,
    'testing_requests', (select count(*) from public.testing_requests
                          where created_at > now() - interval '24 hours'),
    'testing_cap', public.testing_requests_per_day(),
    'db_bytes', pg_database_size(current_database()),
    -- Supabase's free tier.
    'db_cap_bytes', 500 * 1024 * 1024
  );
end;
$$;
