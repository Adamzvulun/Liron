-- Two races found by the economy audit (#704). Both need two connections at once, which the
-- PGlite tests can't open (one connection), so they are fixed by reading, not by a test:
-- 1. use_streak_shields: one missed day could take two shields when two calls overlapped.
-- 2. pick_contracts: a board re-pick could delete a contract a save had just paid, so it could
--    be earned again.

create or replace function public.use_streak_shields(uid uuid, today date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  last_kept date;
  missed integer;
  held integer;
begin
  -- The wallet first: two calls at once (today_status beside record_progress) both read the
  -- same missed day before either wrote, and each took a shield for it.
  perform 1 from public.wallets where user_id = uid for update;
  select max(day) into last_kept from public.daily_activity
    where user_id = uid and day < today and (goal_reached or shielded);
  if last_kept is null then
    return 0;
  end if;
  missed := (today - 1) - last_kept;
  if missed <= 0 then
    return 0;
  end if;
  update public.wallets set streak_shields = streak_shields - missed
    where user_id = uid and streak_shields >= missed
    returning streak_shields into held;
  if held is null then
    return 0;
  end if;
  insert into public.daily_activity (user_id, day, shielded)
    select uid, d::date, true
    from generate_series(last_kept + 1, today - 1, interval '1 day') d
    on conflict (user_id, day) do update set shielded = true;
  return missed;
end;
$$;
revoke execute on function public.use_streak_shields(uuid, date) from public, anon, authenticated;

create or replace function public.pick_contracts(uid uuid, today date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  seed text := uid::text || ':' || today::text;
  started text[];
  per integer;
  s text;
  picks text[] := '{}';
  special text;
  have integer;
  kept boolean;
begin
  started := array(
    select sp.subject_id from public.subject_progress sp
    where sp.user_id = uid
      and exists (select 1 from public.contract_templates t where t.subject_id = sp.subject_id)
    order by md5(seed || sp.subject_id)
    limit 2);
  -- A board stays as it was picked, unless it was picked before any subject was started: that
  -- one holds a single habit contract, so the day's contracts chest (all 3 paid) couldn't be
  -- earned. While it is unpaid and a subject has been started since, it is picked again in full.
  select count(*), coalesce(bool_or(c.paid_gold is not null or t.subject_id is not null), false)
    into have, kept
    from public.daily_contracts c join public.contract_templates t on t.id = c.template_id
    where c.user_id = uid and c.day = today;
  if have > 0 and (have > 1 or kept or cardinality(started) = 0) then
    return;
  end if;
  -- Never a paid row: a save may have paid it since the board was read above.
  delete from public.daily_contracts where user_id = uid and day = today and paid_gold is null;
  picks := picks || array(
    select t.id from public.contract_templates t
    where t.subject_id is null and t.event_id is null
      and (t.metric <> 'subjects' or cardinality(started) >= 2)
    order by md5(seed || t.id)
    limit 1);
  per := case when cardinality(started) = 1 then 2 else 1 end;
  foreach s in array started loop
    picks := picks || array(
      select t.id from public.contract_templates t
      where t.subject_id = s and t.event_id is null
        and (t.requires_kind is null or exists (
          select 1 from public.subject_events e
          where e.user_id = uid and e.subject_id = s and e.kind = t.requires_kind
            and e.day < today and e.count > 0))
      order by t.tier desc, md5(seed || t.id)
      limit per);
  end loop;
  select t.id into special from public.contract_templates t
  where t.event_id = public.event_on(today) and t.subject_id = any (started)
  order by md5(seed || t.id)
  limit 1;
  if special is not null and cardinality(picks) > 0 then
    picks[cardinality(picks)] := special;
  end if;
  insert into public.daily_contracts (user_id, day, template_id, slot)
    select uid, today, p.id, p.n from unnest(picks) with ordinality as p(id, n)
    on conflict do nothing;
end;
$$;
revoke execute on function public.pick_contracts(uuid, date) from public, anon, authenticated;
