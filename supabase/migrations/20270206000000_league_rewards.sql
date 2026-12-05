-- Waymark: the weekly league's rewards by bracket (#571; docs/game/weekly-league.md).
-- Last week's place among you and your accepted friends pays gold by bracket: places 1–3,
-- 4–8, 9–13. Ties share the better place; a week with no XP places nowhere. Collected once,
-- during the next week. Insert-only.

create table public.league_rewards (
  user_id uuid not null references auth.users (id) on delete cascade,
  week date not null,
  place integer not null check (place >= 1),
  gold integer not null check (gold between 1 and 100),
  paid_at timestamptz not null default now(),
  primary key (user_id, week)
);
alter table public.league_rewards enable row level security;
revoke all on public.league_rewards from anon, authenticated;

-- Gold for a place: the top 3, the next 5, the next 5; nothing past 13.
create function public.league_bracket_gold(p_place integer) returns integer
language sql immutable as $$
  select case when p_place <= 3 then 30 when p_place <= 8 then 20 when p_place <= 13 then 10
              else 0 end
$$;
revoke execute on function public.league_bracket_gold(integer) from public, anon, authenticated;

-- A player's place in the week starting `p_week`, among them and the friends they had by that
-- week's end: 1 + how many had more XP. Null when they had no XP that week or no such friend
-- (a friend made later can't turn a week alone into a prize).
create function public.league_place(uid uuid, p_week date) returns integer
language sql stable security definer set search_path = '' as $$
  with m as (
    select p.id, (select coalesce(sum(a.xp), 0) from public.daily_activity a
                  where a.user_id = p.id and a.day >= p_week and a.day < p_week + 7) as xp
    from public.profiles p
    where p.id = uid or p.id in (
      select case when f.low = uid then f.high else f.low end from public.friendships f
      where uid in (f.low, f.high) and f.accepted_at < p_week + 7)
  )
  select case when me.xp > 0 and (select count(*) from m) > 1
              then 1 + (select count(*) from m where m.xp > me.xp)::integer end
  from m me where me.id = uid
$$;
revoke execute on function public.league_place(uuid, date) from public, anon, authenticated;

-- The league, as before, plus last week's standing: {place, gold, collected}, or null when
-- last week placed nowhere.
create or replace function public.fellowship_league() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
  this_week date;
  last_place integer;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not exists (select 1 from public.friendships f
                 where uid in (f.low, f.high) and f.accepted_at is not null) then
    return null;
  end if;
  today := public.player_today();
  this_week := date_trunc('week', today)::date;
  last_place := public.league_place(uid, this_week - 7);
  return jsonb_build_object(
    'week', this_week,
    'rows', (
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'xp', m.xp, 'me', m.id = uid)
                       order by m.xp desc, m.name, m.id)
      from (
        select p.id, public.shown_name(p.display_name) as name,
               (select coalesce(sum(a.xp), 0)::integer from public.daily_activity a
                where a.user_id = p.id and a.day >= this_week and a.day <= today) as xp
        from public.profiles p
        where p.id = uid or p.id in (
          select case when f.low = uid then f.high else f.low end from public.friendships f
          where uid in (f.low, f.high) and f.accepted_at is not null)
      ) m),
    'last_week_mine', (
      select coalesce(sum(a.xp), 0)::integer from public.daily_activity a
      where a.user_id = uid and a.day >= this_week - 7 and a.day < this_week),
    'last_week', case when last_place is not null and public.league_bracket_gold(last_place) > 0
      then jsonb_build_object(
        'place', last_place, 'gold', public.league_bracket_gold(last_place),
        'collected', exists (select 1 from public.league_rewards r
                             where r.user_id = uid and r.week = this_week - 7))
      end);
end;
$$;

-- Pays last week's bracket gold once. Returns your gold after.
create function public.collect_league_reward() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  last_week date;
  won_place integer;
  won_gold integer;
  left_gold integer;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  last_week := date_trunc('week', public.player_today())::date - 7;
  won_place := public.league_place(uid, last_week);
  won_gold := coalesce(public.league_bracket_gold(won_place), 0);
  if won_gold < 1 then
    raise exception 'no reward' using errcode = 'P0001', hint = 'none';
  end if;
  insert into public.league_rewards (user_id, week, place, gold)
    values (uid, last_week, won_place, won_gold);
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  update public.wallets w set gold = w.gold + won_gold, updated_at = now()
    where w.user_id = uid returning w.gold into left_gold;
  return left_gold;
exception when unique_violation then
  raise exception 'already collected' using errcode = 'P0001', hint = 'collected';
end;
$$;

revoke execute on function public.collect_league_reward() from public, anon;
grant execute on function public.collect_league_reward() to authenticated;
