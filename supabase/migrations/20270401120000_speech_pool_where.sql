-- Waymark: take_speech_check's update of the pool gets a WHERE (#1820). Supabase loads safeupdate
-- for the role its web API signs in with, which refuses an UPDATE without one, inside functions
-- too. Otherwise as in 20270401000000. Applies to dev on merge and to prod on release (ADR 0018);
-- the version that is live keeps working: same function, same answers.
-- Who gets a check, for Say it, the inn's spoken line and song lines alike. p_at is for tests.
create or replace function public.take_speech_check(uid uuid, p_at timestamptz default null) returns integer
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
    update public.speech_pool set checks = have - 1, given_at = t where only_row;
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
