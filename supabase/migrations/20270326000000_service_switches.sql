-- Waymark: the keeper can rest a paid service for everyone, without a deploy (#862, ADR 0066).
-- Applies to dev on merge and to prod on release (ADR 0018), in either order with the new code:
-- api/song.ts counts songs as on until this table exists. The live version is unharmed by it, as
-- it reads a claim's -3 as a daily limit.

create table public.service_switches (
  service text primary key check (service in ('songs', 'say', 'sing')),
  resting boolean not null default false,
  changed_at timestamptz not null default now()
);
alter table public.service_switches enable row level security;
revoke all on public.service_switches from anon, authenticated;
-- api/song.ts reads it with the secret key.
grant select on public.service_switches to service_role;
insert into public.service_switches (service) values ('songs'), ('say'), ('sing');

create function public.admin_service_switches()
returns table (service text, resting boolean, changed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query select s.service, s.resting, s.changed_at from public.service_switches s;
end;
$$;
revoke execute on function public.admin_service_switches() from public, anon;
grant execute on function public.admin_service_switches() to authenticated;

create function public.admin_set_service(p_service text, p_resting boolean)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_resting is null
    or not exists (select 1 from public.service_switches where service = p_service) then
    raise exception 'no such switch';
  end if;
  update public.service_switches set resting = p_resting, changed_at = now()
    where service = p_service and resting <> p_resting;
  if found then
    perform public.admin_log(
      case when p_resting then 'service_rest' else 'service_wake' end,
      null,
      case p_service when 'songs' then 'Songs' when 'say' then 'Say it' else 'Sing it back' end);
  end if;
end;
$$;
revoke execute on function public.admin_set_service(text, boolean) from public, anon;
grant execute on function public.admin_set_service(text, boolean) to authenticated;

-- As before (20261229000000), and nothing is counted while Say it rests (-3).
create or replace function public.claim_speech_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cap integer := public.speech_checks_per_day();
  today date := (now() at time zone 'utc')::date;
  used integer;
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
  insert into public.speech_checks as s (user_id, day, checks)
    values (uid, today, 1)
    on conflict (user_id, day) do update set checks = s.checks + 1
    where s.checks < cap
    returning checks into used;
  if used is null then
    return -1;
  end if;
  if not public.take_site_share('speech') then
    update public.speech_checks set checks = checks - 1 where user_id = uid and day = today;
    return -2;
  end if;
  return cap - used;
end;
$$;

-- As before (20270217000000), and nothing is counted while Sing it back rests (-3).
create or replace function public.claim_song_check() returns integer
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
  if (select resting from public.service_switches where service = 'sing') then
    return -3;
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
