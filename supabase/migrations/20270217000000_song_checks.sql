-- Singing a kept line back (#785): the same Groq check as "Say it" (api/understood.ts), with its
-- own daily allowance so singing never uses up Say it's. Same shape as speech_checks, but any
-- signed-in player may use it, as with the songs themselves (no licence needed).
create table public.song_checks (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  checks integer not null default 0,
  primary key (user_id, day)
);
alter table public.song_checks enable row level security;
revoke all on public.song_checks from anon, authenticated;

create function public.song_checks_per_day() returns integer
language sql immutable set search_path = '' as $$ select 30 $$;
revoke execute on function public.song_checks_per_day() from public, anon;
grant execute on function public.song_checks_per_day() to authenticated;

create function public.claim_song_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cap integer := public.song_checks_per_day();
  today date := (now() at time zone 'utc')::date;
  used integer;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  insert into public.song_checks as s (user_id, day, checks)
    values (uid, today, 1)
    on conflict (user_id, day) do update set checks = s.checks + 1
    where s.checks < cap
    returning checks into used;
  if used is null then
    return -1;
  end if;
  -- The same Groq key as Say it, so the same site-wide ceiling.
  if not public.take_site_share('speech') then
    update public.song_checks set checks = checks - 1 where user_id = uid and day = today;
    return -2;
  end if;
  return cap - used;
end;
$$;
revoke execute on function public.claim_song_check() from public, anon;
grant execute on function public.claim_song_check() to authenticated;
