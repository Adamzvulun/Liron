-- Waymark: a player switches a story off and on again (#1486, plan in #1482). Applies to dev on
-- merge and to prod on release (ADR 0018). The live app, which never calls set_subject, works as
-- before.
--
-- A story is a subject with contract templates. The account keeps what is off, so a new subject
-- is on by itself. An off story never counts as started when the day's contracts are picked.
-- Nothing else refuses or changes: its sessions, state and reviews save and pay as before.

alter table public.profiles add column subjects_off text[] not null default '{}';

-- As before (20270320000000), but an off story is never started, and a board that isn't full is
-- filled into its free slots: nothing on it is deleted or moved. A full board stays as it is.
create or replace function public.pick_contracts(uid uuid, today date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  seed text := uid::text || ':' || today::text;
  off text[];
  started text[];
  per integer;
  s text;
  picks text[] := '{}';
  special text;
  have integer;
begin
  -- Wallet first, before anything is read: a call that waited would fill from old reads.
  perform 1 from public.wallets where user_id = uid for update;
  select count(*) into have from public.daily_contracts where user_id = uid and day = today;
  if have >= 3 then
    return;
  end if;
  off := coalesce((select p.subjects_off from public.profiles p where p.id = uid), '{}');
  started := array(
    select sp.subject_id from public.subject_progress sp
    where sp.user_id = uid and sp.subject_id <> all (off)
      and exists (select 1 from public.contract_templates t where t.subject_id = sp.subject_id)
    order by md5(seed || sp.subject_id)
    limit 2);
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
  -- The picks that aren't on the board (one habit contract at most) go into its free slots, in
  -- order; on a board being filled, the event's contract goes first so it isn't left out.
  insert into public.daily_contracts (user_id, day, template_id, slot)
    select uid, today, missing.id, free.slot
    from (
      select p.id, row_number() over (
          order by (have > 0 and p.id is not distinct from special) desc, p.n) as r
      from unnest(picks) with ordinality as p(id, n)
      join public.contract_templates t on t.id = p.id
      where not exists (
        select 1 from public.daily_contracts c
        join public.contract_templates ct on ct.id = c.template_id
        where c.user_id = uid and c.day = today
          and (c.template_id = p.id or (t.subject_id is null and ct.subject_id is null)))
    ) missing
    join (
      select g as slot, row_number() over (order by g) as r from generate_series(1, 3) g
      where g not in (select c.slot from public.daily_contracts c
                      where c.user_id = uid and c.day = today)
    ) free using (r)
    on conflict do nothing;
end;
$$;

-- Switches one of the signed-in player's stories off or on, and answers with what is off now.
-- Switching off changes today's board at once; a paid contract is never touched.
create function public.set_subject(p_subject text, p_on boolean) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  off text[];
  today date;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- Wallet first, as every function that touches the board: two calls take turns, so they can't
  -- switch off one story each and leave none on.
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  perform 1 from public.wallets where user_id = uid for update;
  if p_on is null then
    raise exception 'on or off is required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.contract_templates where subject_id = p_subject) then
    raise exception 'unknown subject: %', p_subject using errcode = '22023';
  end if;
  select p.subjects_off into off from public.profiles p where p.id = uid;
  if not found then
    raise exception 'no profile' using errcode = 'P0001', hint = 'no-profile';
  end if;
  if p_on <> (p_subject = any (off)) then
    return off; -- already so
  end if;
  if p_on then
    off := array_remove(off, p_subject);
  else
    off := off || p_subject;
    if not exists (select 1 from public.contract_templates
                   where subject_id is not null and subject_id <> all (off)) then
      raise exception 'at least one story stays on' using errcode = 'P0001', hint = 'last-story';
    end if;
  end if;
  update public.profiles set subjects_off = off where id = uid;

  today := public.player_today();
  -- No board yet: the first one picked already leaves the story out.
  if not p_on and exists (select 1 from public.daily_contracts
                          where user_id = uid and day = today) then
    delete from public.daily_contracts c using public.contract_templates t
      where t.id = c.template_id and c.user_id = uid and c.day = today and c.paid_gold is null
        and (t.subject_id = p_subject
             -- "Practice two subjects" needs two started stories that are on.
             or (t.metric = 'subjects' and (
               select count(*) from public.subject_progress sp
               where sp.user_id = uid and sp.subject_id <> all (off)
                 and exists (select 1 from public.contract_templates x
                             where x.subject_id = sp.subject_id)) < 2));
    perform public.pick_contracts(uid, today);
  end if;
  return off;
end;
$$;
revoke execute on function public.set_subject(text, boolean) from public, anon;
grant execute on function public.set_subject(text, boolean) to authenticated;

-- As before (20261104120000), but the wallet first: it locked the profile row and then the wallet,
-- which beside set_subject (wallet, then profile) is a deadlock.
create or replace function public.set_daily_goal(p_minutes integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  day_status jsonb;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  perform 1 from public.wallets where user_id = auth.uid() for update;
  update public.profiles set daily_goal_minutes = p_minutes where id = auth.uid();
  day_status := public.check_daily_goal();
  return day_status || jsonb_build_object('wallet', (
    select jsonb_build_object('xp', w.xp, 'gold', w.gold, 'gems', w.gems)
    from public.wallets w where w.user_id = auth.uid()
  ));
end;
$$;
