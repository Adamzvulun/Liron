-- Waymark: the weekly league (#571; docs/game/weekly-league.md).
-- This week's XP for you and each accepted friend, from the daily XP the database already keeps
-- (save_session caps it). Week: Monday of your player_today() up to today. Insert-only.

-- Null for a player with no accepted friend. Rows: highest XP first, ties by name.
create function public.fellowship_league() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
  this_week date;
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
      where a.user_id = uid and a.day >= this_week - 7 and a.day < this_week));
end;
$$;

revoke execute on function public.fellowship_league() from public, anon;
grant execute on function public.fellowship_league() to authenticated;
