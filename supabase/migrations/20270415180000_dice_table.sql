-- Waymark: the dice table (#1963, ADR 0079). Applies to dev on merge and to prod on release
-- (ADR 0018). The live app keeps working: a new table and new functions, nothing else changes.

-- One row a throw, written only by throw_dice. `day` is the player's day of the throw: the
-- rounds and the gold lost are counted over it.
create table public.dice_throws (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The browser's key for the try.
  key uuid not null,
  day date not null,
  bet text not null,
  stake integer not null,
  die1 integer not null check (die1 between 1 and 6),
  die2 integer not null check (die2 between 1 and 6),
  paid integer not null,
  primary key (user_id, key)
);
create index on public.dice_throws (user_id, day);
alter table public.dice_throws enable row level security;
create policy "own dice throws: read" on public.dice_throws for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.dice_throws from anon, authenticated;
grant select on public.dice_throws to authenticated;

-- The rules are data (content/core/dice.json, copied here; a test keeps them equal): the stakes,
-- how many times the stake each bet pays, the rounds a day and the most a day can cost.
create function public.dice_rules() returns jsonb
language sql immutable set search_path = '' as $$
  select '{"stakes": [5, 10, 20], "bets": {"under": 2, "seven": 5, "over": 2},
           "rounds": 10, "down": 60}'::jsonb
$$;
revoke execute on function public.dice_rules() from public, anon, authenticated;

-- What a throw pays back.
create function public.dice_pays(bet text, stake integer, die1 integer, die2 integer)
returns integer
language sql immutable set search_path = '' as $$
  select case when case bet when 'under' then die1 + die2 < 7
                           when 'seven' then die1 + die2 = 7
                           when 'over' then die1 + die2 > 7 end
    then stake * (public.dice_rules() -> 'bets' ->> bet)::integer else 0 end
$$;
revoke execute on function public.dice_pays(text, integer, integer, integer)
  from public, anon, authenticated;

-- The table as it stands for the player on `today`. The one rule for what is shown and what is
-- refused. A shield keeps a streak, not a goal: such a day has no goal_reached.
create function public.dice_table(uid uuid, today date) returns jsonb
language sql stable set search_path = '' as $$
  with r as (select public.dice_rules() as r),
  t as (select count(*)::integer as n, coalesce(sum(stake - paid), 0)::integer as down
        from public.dice_throws where user_id = uid and day = today),
  a as (select coalesce(max(minutes), 0) as minutes, coalesce(bool_or(goal_reached), false) as met
        from public.daily_activity where user_id = uid and day = today)
  select jsonb_build_object(
    'closed', case
      when not a.met then 'goal'
      when t.n >= (r.r ->> 'rounds')::integer then 'rounds'
      when t.down + (select min(s::integer) from jsonb_array_elements_text(r.r -> 'stakes') s)
        > (r.r ->> 'down')::integer then 'down' end,
    'minutes', a.minutes,
    'goal', (select daily_goal_minutes from public.profiles where id = uid),
    'rounds_left', greatest((r.r ->> 'rounds')::integer - t.n, 0),
    'down', t.down)
  from r, t, a
$$;
revoke execute on function public.dice_table(uuid, date) from public, anon, authenticated;

-- What the screen shows before a throw. It changes nothing.
create function public.my_dice() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return public.dice_table(uid, public.player_today());
end;
$$;
revoke execute on function public.my_dice() from public, anon;
grant execute on function public.my_dice() to authenticated;

-- Takes the stake, rolls and pays in one call. p_key is the browser's for this try: the same key
-- again changes nothing. It answers nothing on purpose (ADR 0079, rule 4), and never refuses for
-- a reason that depends on the roll. dice_thrown() says what came up.
create function public.throw_dice(p_key uuid, p_bet text, p_stake integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
  rules jsonb := public.dice_rules();
  t jsonb;
  w public.wallets%rowtype;
  roll integer;
  d1 integer;
  d2 integer;
  won integer;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- The wallet first (ADR 0079): the key, the day's count and the purse are read behind it.
  select * into w from public.wallets where user_id = uid for update;
  if exists (select 1 from public.dice_throws where user_id = uid and key = p_key) then
    return;
  end if;
  if p_key is null or p_bet is null or not (rules -> 'bets') ? p_bet
     or p_stake is null or not (rules -> 'stakes') @> to_jsonb(p_stake) then
    raise exception 'no such bet' using errcode = '22023';
  end if;
  today := public.player_today();
  t := public.dice_table(uid, today);
  if t ->> 'closed' = 'goal' then
    raise exception 'table closed' using errcode = '22023';
  end if;
  if t ->> 'closed' = 'rounds' then
    raise exception 'no rounds left' using errcode = '22023';
  end if;
  if (t ->> 'down')::integer + p_stake > (rules ->> 'down')::integer then
    raise exception 'too much for today' using errcode = '22023';
  end if;
  if coalesce(w.gold, 0) < p_stake then
    raise exception 'too little gold' using errcode = '22023';
  end if;
  update public.wallets set gold = gold - p_stake where user_id = uid;
  -- The roll, made after the stake is taken. A v4 uuid's first byte is wholly random (its fixed
  -- bits are in bytes 6 and 8); below 252 = 7 * 36, its rest by 36 is each of the 36 ways
  -- equally often.
  loop
    roll := get_byte(uuid_send(gen_random_uuid()), 0);
    exit when roll < 252;
  end loop;
  d1 := roll % 36 / 6 + 1;
  d2 := roll % 6 + 1;
  won := public.dice_pays(p_bet, p_stake, d1, d2);
  update public.wallets set gold = gold + won where user_id = uid;
  insert into public.dice_throws (user_id, key, day, bet, stake, die1, die2, paid)
    values (uid, p_key, today, p_bet, p_stake, d1, d2, won);
end;
$$;
revoke execute on function public.throw_dice(uuid, text, integer) from public, anon;
grant execute on function public.throw_dice(uuid, text, integer) to authenticated;

-- What the caller's throw with that key came to, with the wallet and the table now. Null for a
-- key that threw nothing. It changes nothing.
create function public.dice_thrown(p_key uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
        'dice', jsonb_build_array(d.die1, d.die2),
        'bet', d.bet, 'stake', d.stake, 'paid', d.paid,
        'wallet', jsonb_build_object('gold', w.gold, 'gems', w.gems,
                                     'streak_shields', w.streak_shields),
        'table', public.dice_table(uid, public.player_today()))
      from public.dice_throws d join public.wallets w on w.user_id = d.user_id
      where d.user_id = uid and d.key = p_key);
end;
$$;
revoke execute on function public.dice_thrown(uuid) from public, anon;
grant execute on function public.dice_thrown(uuid) to authenticated;
