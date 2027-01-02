-- Waymark: Pairs' gold (#1913, ADR 0079). Applies to dev on merge and to prod on release
-- (ADR 0018). The live app keeps working: a new table, a new function, and the keeper's player
-- history lists one kind more.

-- One row per player and day that was paid, with the key of the try that was.
create table public.pairs_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  key uuid not null,
  paid_at timestamptz not null default now(),
  primary key (user_id, day),
  unique (user_id, key)
);
alter table public.pairs_days enable row level security;
create policy "own pairs days: read" on public.pairs_days for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.pairs_days from anon, authenticated;
grant select on public.pairs_days to authenticated;

-- A finished game of Pairs: 10 gold for the first of the player's day. p_key is the browser's for
-- this game: the key that was paid answers 10 again, also on a later day, and pays nothing more.
-- That a game was played is the browser's word, as it is for XP.
-- shortcut: a key answered 0 isn't kept, so the same one sent again on a later day is paid as that
-- day's game. It still pays once a day; keeping every game would be the way to tell them apart.
create function public.finish_pairs(p_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
  w public.wallets%rowtype;
  paid integer := 0;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_key is null then
    raise exception 'no such game' using errcode = '22023';
  end if;
  today := public.player_today();
  -- The wallet first (ADR 0079), made if there is none, so that there is always a row to lock.
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  select * into w from public.wallets where user_id = uid for update;
  if exists (select 1 from public.pairs_days where user_id = uid and key = p_key) then
    paid := 10;
  elsif not exists (select 1 from public.pairs_days where user_id = uid and day = today) then
    insert into public.pairs_days (user_id, day, key) values (uid, today, p_key);
    update public.wallets set gold = gold + 10 where user_id = uid returning * into w;
    paid := 10;
  end if;
  return jsonb_build_object('paid', paid, 'wallet', jsonb_build_object(
    'gold', w.gold, 'gems', w.gems, 'streak_shields', w.streak_shields));
end;
$$;
revoke execute on function public.finish_pairs(uuid) from public, anon;
grant execute on function public.finish_pairs(uuid) to authenticated;

-- As before (20270413000000), with the days Pairs paid.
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
      select g.paid_at, 'pairs', 'pairs', null
      from public.pairs_days g where g.user_id = p_id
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
