-- Waymark: a bet on yourself (#1911, ADR 0079). Applies to dev on merge and to prod on release
-- (ADR 0018). The live app keeps working: a new table and new functions, check_daily_goal()
-- answers one key more, and the keeper's history lists one kind more.

-- Written only by the functions. A bet is won when paid_at is set; whether one is lost is worked
-- out when it is read, as nothing runs at midnight.
create table public.bets (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The browser's key for the try.
  key uuid not null,
  -- The daily goal as it was at the bet.
  goal_minutes integer not null,
  first_day date not null,
  -- Not now(): it orders the bets, and two in one transaction must differ.
  placed_at timestamptz not null default clock_timestamp(),
  paid_at timestamptz,
  primary key (user_id, key)
);
alter table public.bets enable row level security;
create policy "own bets: read" on public.bets for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.bets from anon, authenticated;
grant select on public.bets to authenticated;

-- The price, what a won bet pays, and how many days it takes.
create function public.bet_rules(out price integer, out pays integer, out days integer)
language sql immutable set search_path = '' as $$ select 50, 75, 7 $$;
revoke execute on function public.bet_rules() from public, anon, authenticated;

-- Which of a bet’s days reached its goal. The one rule for what is shown and what is paid.
create function public.bet_days(uid uuid, first_day date, goal integer) returns boolean[]
language sql stable set search_path = '' as $$
  select array_agg(coalesce(da.minutes >= goal, false) order by n)
  from public.bet_rules() r
  cross join generate_series(0, r.days - 1) n
  left join public.daily_activity da on da.user_id = uid and da.day = first_day + n
$$;
revoke execute on function public.bet_days(uuid, date, integer) from public, anon, authenticated;

-- The first day of a bet placed on `today`: after every day from today on that is already done.
-- That is today or tomorrow, and later only after the player’s time zone moved their day back.
create function public.bet_first_day(uid uuid, today date, goal integer) returns date
language sql stable set search_path = '' as $$
  select coalesce(max(day) + 1, today) from public.daily_activity
    where user_id = uid and day >= today and (goal_reached or minutes >= goal)
$$;
revoke execute on function public.bet_first_day(uuid, date, integer) from public, anon, authenticated;

-- What the screen shows: the rules, and the newest bet. It changes nothing.
create function public.my_bet() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
  goal integer;
  r record;
  b public.bets%rowtype;
  met boolean[];
  bet jsonb;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  today := public.player_today();
  select * into r from public.bet_rules();
  select daily_goal_minutes into goal from public.profiles where id = uid;
  select * into b from public.bets where user_id = uid order by placed_at desc limit 1;
  if found then
    met := public.bet_days(uid, b.first_day, b.goal_minutes);
    bet := jsonb_build_object(
      'state', case
        when b.paid_at is not null then 'won'
        -- Lost as soon as one of its days is over without its minutes.
        when exists (select 1 from unnest(met) with ordinality as d(ok, n)
                     where not d.ok and b.first_day + d.n::integer - 1 < today) then 'lost'
        else 'on' end,
      'goal', b.goal_minutes, 'first_day', b.first_day, 'today', today, 'days', to_jsonb(met));
  end if;
  return jsonb_build_object(
    'price', r.price, 'pays', r.pays,
    'starts', case when public.bet_first_day(uid, today, goal) = today
                   then 'today' else 'tomorrow' end,
    'goal', goal, 'bet', bet);
end;
$$;
revoke execute on function public.my_bet() from public, anon;
grant execute on function public.my_bet() to authenticated;

-- Takes the price and places the bet. The same key again takes nothing. Nothing is rolled, so
-- the call may answer (ADR 0079).
create function public.place_bet(p_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
  goal integer;
  r record;
  w public.wallets%rowtype;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_key is null then
    raise exception 'no key' using errcode = '22023';
  end if;
  -- The wallet first (ADR 0079): the key, the newest bet and the purse are read behind it.
  select * into w from public.wallets where user_id = uid for update;
  if not exists (select 1 from public.bets where user_id = uid and key = p_key) then
    if public.my_bet() -> 'bet' ->> 'state' = 'on' then
      raise exception 'a bet is on' using errcode = '22023';
    end if;
    select * into r from public.bet_rules();
    if coalesce(w.gold, 0) < r.price then
      raise exception 'too little gold' using errcode = '22023';
    end if;
    today := public.player_today();
    select daily_goal_minutes into goal from public.profiles where id = uid;
    update public.wallets set gold = gold - r.price where user_id = uid;
    insert into public.bets (user_id, key, goal_minutes, first_day)
      values (uid, p_key, goal, public.bet_first_day(uid, today, goal));
  end if;
  return public.my_bet() || jsonb_build_object('wallet', (
    select jsonb_build_object('gold', x.gold, 'gems', x.gems, 'streak_shields', x.streak_shields)
    from public.wallets x where x.user_id = uid));
end;
$$;
revoke execute on function public.place_bet(uuid) from public, anon;
grant execute on function public.place_bet(uuid) to authenticated;

-- As before (20261110000000), then pays a bet whose days are all done.
create or replace function public.check_daily_goal() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date := public.player_today();
  streak integer;
  paid boolean;
  chest_gold integer := 0;
  chest_gems integer := 0;
  b public.bets%rowtype;
  bet_paid integer := 0;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  perform public.use_streak_shields(uid, today);
  update public.daily_activity da set goal_reached = true
    from public.profiles p
    where da.user_id = uid and da.day = today and p.id = uid
      and not da.goal_reached and da.minutes >= p.daily_goal_minutes;
  if exists (select 1 from public.daily_activity
             where user_id = uid and day = today and goal_reached) then
    streak := public.current_streak();
    chest_gold := 20;
    chest_gems := case when streak % 7 = 0 then 1 else 0 end;
    insert into public.daily_chests (user_id, day, gold, gems)
      values (uid, today, chest_gold, chest_gems)
      on conflict do nothing
      returning true into paid;
    if coalesce(paid, false) then
      update public.wallets set gold = gold + chest_gold, gems = gems + chest_gems
        where user_id = uid;
    else
      chest_gold := 0;
      chest_gems := 0;
    end if;
  end if;
  -- The bet, whatever today’s own goal says: it has its own. Only the newest can still be won.
  -- use_streak_shields above holds the wallet row, so two saves take turns here.
  select * into b from public.bets where user_id = uid order by placed_at desc limit 1;
  if found and b.paid_at is null
     and false <> all (public.bet_days(uid, b.first_day, b.goal_minutes)) then
    update public.bets set paid_at = clock_timestamp()
      where user_id = uid and key = b.key and paid_at is null;
    if found then
      select pays into bet_paid from public.bet_rules();
      update public.wallets set gold = gold + bet_paid where user_id = uid;
    end if;
  end if;
  return jsonb_build_object(
    'bet_paid', bet_paid,
    'goal_reached_now', coalesce(paid, false),
    'chest_gold', chest_gold, 'chest_gems', chest_gems
  ) || public.today_status();
end;
$$;

-- As before (20270329000000), with bets placed and paid.
create or replace function public.admin_player_history(p_id uuid, p_limit integer default 20)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  lim bigint := greatest(coalesce(p_limit, 20), 1);
  tz text;
  today date;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  -- The player's zone, as streak_of() reads it. It is used for the days and not returned.
  tz := coalesce((select p.time_zone from public.profiles p
    where p.id = p_id and p.time_zone in (select name from pg_catalog.pg_timezone_names)), 'UTC');
  today := (now() at time zone tz)::date;
  return jsonb_build_object(
    'days', (
      select jsonb_agg(jsonb_build_object('day', today - 29 + i,
          'minutes', coalesce(d.minutes, 0), 'xp', coalesce(d.xp, 0)) order by i)
      from generate_series(0, 29) i
      left join public.daily_activity d on d.user_id = p_id and d.day = today - 29 + i),
    'streak', public.streak_of(p_id),
    'days_played', (select count(*) from public.daily_activity d
      where d.user_id = p_id and (d.minutes > 0 or d.xp > 0)),
    'minutes', (select coalesce(sum(d.minutes), 0) from public.daily_activity d where d.user_id = p_id),
    'achievements', (select count(*) from public.player_achievements a where a.user_id = p_id),
    'goal_days', (select count(*) from public.daily_activity d
      where d.user_id = p_id and d.goal_reached and d.day between today - 29 and today),
    -- A keeper's reset saves the road too (subject_progress_touch), in the same moment as its log row:
    -- that save isn't the player playing, so such a road has no day until they play it again.
    'played', (select coalesce(jsonb_object_agg(s.subject_id, (s.updated_at at time zone tz)::date), '{}')
      from public.subject_progress s
      where s.user_id = p_id and not exists (select 1 from public.admin_actions x
        where x.target_id = p_id and x.action = 'reset_progress' and x.note = s.subject_id
          and x.at = s.updated_at))
  ) || (
    with e as (
      select c.granted_at as at, 'chest' as kind, c.source as what, c.source_key as key
      from public.chests c where c.user_id = p_id
      union all
      select a.earned_at, 'achievement', a.achievement_id, null
      from public.player_achievements a where a.user_id = p_id
      union all
      select t.placed_at, 'bet', 'placed', r.price::text
      from public.bets t, public.bet_rules() r where t.user_id = p_id
      union all
      select t.paid_at, 'bet', 'paid', r.pays::text
      from public.bets t, public.bet_rules() r where t.user_id = p_id and t.paid_at is not null
      union all
      select x.at, 'keeper', x.action,
        case when x.action in ('gift', 'reset_progress', 'set_goal', 'set_stories') then x.note end
      from public.admin_actions x where x.target_id = p_id
    ),
    -- One more than asked for, to know whether older ones exist.
    newest as (
      select e.*, row_number() over (order by e.at desc, e.kind, e.what, e.key) as n
      from e order by n limit lim + 1
    )
    select jsonb_build_object(
      'events', coalesce(jsonb_agg(jsonb_build_object('day', (at at time zone tz)::date,
          'kind', kind, 'what', what, 'key', key) order by n) filter (where n <= lim), '[]'),
      'more', count(*) > lim)
    from newest
  );
end;
$$;
