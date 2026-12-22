-- Waymark: calls that overlap (#1091, ADR 0075). supabase/races/ runs each with two connections.
-- Every function here is its newest definition plus a lock or a once-only key.

-- 1. The challenge caps (3 open a pair, 10 a day) held only for calls made one at a time.
create or replace function public.send_challenge(p_friend uuid, p_session uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s public.round_scores;
  made uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not public.are_friends(uid, p_friend) then
    raise exception 'only a friend can be challenged' using errcode = 'P0001', hint = 'not-friends';
  end if;
  -- Both caps count, then insert: overlapping calls wait here. Both players, the lower id first,
  -- so two friends challenging each other can't deadlock.
  perform pg_advisory_xact_lock(hashtextextended('challenge:' || least(uid, p_friend)::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('challenge:' || greatest(uid, p_friend)::text, 0));
  select * into s from public.round_scores where user_id = uid and session_id = p_session;
  if s.kind is null then
    raise exception 'no such round' using errcode = 'P0001', hint = 'no-round';
  end if;
  if (select count(*) from public.challenges
      where answered_at is null and declined_at is null and expires_at > now()
        and least(from_id, to_id) = least(uid, p_friend)
        and greatest(from_id, to_id) = greatest(uid, p_friend)) >= public.open_challenges_max() then
    raise exception 'too many open challenges' using errcode = 'P0001', hint = 'open';
  end if;
  if (select count(*) from public.challenges
      where from_id = uid and created_at > now() - interval '1 day') >= public.challenges_per_day() then
    raise exception 'that''s enough for today' using errcode = 'P0001', hint = 'daily-limit';
  end if;
  insert into public.challenges (kind, from_id, to_id, from_score)
    values (s.kind, uid, p_friend, s.score)
    returning id into made;
  return made;
end;
$$;

-- 2. A gift sent twice paid twice. The app now sends a key made with the form; the live app sends
--    none and works as before. Dropped first: two overloads would be ambiguous to PostgREST.
alter table public.admin_actions add column once_key uuid unique;

drop function public.admin_gift(uuid, integer, integer, text);
create function public.admin_gift(p_player uuid, p_gold integer, p_gems integer, p_note text, p_key uuid default null)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  n text := btrim(coalesce(p_note, ''));
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_player is null then
    raise exception 'player is required';
  end if;
  if p_player = auth.uid() or exists (select 1 from public.admins where user_id = p_player) then
    raise exception 'can''t target an admin';
  end if;
  if p_gold is null or p_gems is null or p_gold not between 0 and 1000 or p_gems not between 0 and 50
    or p_gold + p_gems = 0 then
    raise exception 'gold must be 0 to 1000 and gems 0 to 50, not both 0';
  end if;
  if char_length(n) not between 1 and 120 then
    raise exception 'note must be 1 to 120 characters';
  end if;
  -- The log row first: a second call with the same key waits for this one, then stops here.
  insert into public.admin_actions (admin_id, action, target_id, note, once_key)
    values (auth.uid(), 'gift', p_player, p_gold || ' gold, ' || p_gems || ' gems: ' || n, p_key)
    on conflict (once_key) do nothing;
  if not found then
    return;
  end if;
  update public.wallets set gold = gold + p_gold, gems = gems + p_gems where user_id = p_player;
  if not found then
    raise exception 'player not found';
  end if;
end;
$$;
revoke execute on function public.admin_gift(uuid, integer, integer, text, uuid) from public, anon;
grant execute on function public.admin_gift(uuid, integer, integer, text, uuid) to authenticated;

-- 3. Deadlocks: two calls took the same rows in opposite order, and one player saw an error.
--    Now the wallet is locked first.
create or replace function public.open_chest(p_chest uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  c public.chests%rowtype;
  d public.chest_drops%rowtype;
  v_gold integer;
  v_gems integer := 0;
  item text;
  item_gold integer := 0;
  shield boolean := false;
  shield_gold integer := 0;
  unowned integer;
  v_contents jsonb;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into c from public.chests where id = p_chest and user_id = uid for update;
  if not found then
    raise exception 'no such chest' using errcode = '22023';
  end if;
  if c.opened_at is not null then
    return c.contents || jsonb_build_object('already_open', true);
  end if;
  -- Wallet before owned_items, as buy_item takes them: the same item from both can't deadlock.
  perform 1 from public.wallets where user_id = uid for update;
  select * into d from public.chest_drops where kind = c.kind;

  v_gold := d.gold_min + floor(public.chest_roll(c.id, 1) * (d.gold_max - d.gold_min + 1))::integer;
  if public.chest_roll(c.id, 2) < d.gem_chance then
    v_gems := d.gems_min + floor(public.chest_roll(c.id, 3) * (d.gems_max - d.gems_min + 1))::integer;
  end if;
  if public.chest_roll(c.id, 4) < d.gear_chance then
    select count(*) into unowned from public.items i
      where public.chest_item(i.milestone, i.kind)
        and i.id not in (select item_id from public.owned_items where user_id = uid);
    if unowned > 0 then
      select i.id into item from public.items i
        where public.chest_item(i.milestone, i.kind)
          and i.id not in (select item_id from public.owned_items where user_id = uid)
        order by i.id
        offset floor(public.chest_roll(c.id, 5) * unowned)::integer limit 1;
      insert into public.owned_items (user_id, item_id, source) values (uid, item, 'chest');
    else
      select i.id, i.price into item, item_gold from public.items i
        where public.chest_item(i.milestone, i.kind) order by i.id
        offset floor(public.chest_roll(c.id, 5)
          * (select count(*) from public.items i2 where public.chest_item(i2.milestone, i2.kind)))::integer
        limit 1;
    end if;
  end if;
  if public.chest_roll(c.id, 6) < d.shield_chance then
    update public.wallets set streak_shields = streak_shields + 1
      where user_id = uid and streak_shields < 2
      returning true into shield;
    if not coalesce(shield, false) then
      shield := true;
      select price into shield_gold from public.items where id = 'streak-shield';
    end if;
  end if;

  update public.wallets w set gold = w.gold + v_gold + item_gold + shield_gold,
    gems = w.gems + v_gems
    where w.user_id = uid;
  v_contents := jsonb_build_object(
    'id', c.id, 'kind', c.kind, 'gold', v_gold, 'gems', v_gems,
    'item', item, 'item_gold', item_gold, 'shield', shield, 'shield_gold', shield_gold);
  update public.chests set opened_at = now(), contents = v_contents where id = c.id;
  return v_contents || jsonb_build_object(
    'already_open', false,
    'wallet', (select jsonb_build_object('gold', w.gold, 'gems', w.gems,
                                         'streak_shields', w.streak_shields)
               from public.wallets w where w.user_id = uid));
end;
$$;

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
  -- Wallet before any board row is written or paid, as save_session takes them: the board and a
  -- save can't deadlock. After the read above, so the delete below still needs its guard.
  perform 1 from public.wallets where user_id = uid for update;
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

create or replace function public.grant_achievements(uid uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  a record;
  hit boolean;
  given text[] := '{}';
begin
  -- Wallet first: my_achievements beside a save can't deadlock.
  perform 1 from public.wallets where user_id = uid for update;
  for a in select * from public.achievements
           where id not in (select achievement_id from public.player_achievements
                            where user_id = uid) loop
    if public.achievement_count(uid, a.condition) >= (a.condition ->> 'n')::integer then
      insert into public.player_achievements (user_id, achievement_id)
        values (uid, a.id) on conflict do nothing
        returning true into hit;
      if coalesce(hit, false) then
        update public.wallets set gems = gems + a.gems where user_id = uid;
        given := given || a.id;
      end if;
      hit := false;
    end if;
  end loop;
  return given;
end;
$$;
