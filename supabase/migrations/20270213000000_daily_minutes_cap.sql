-- #731: practice minutes count up to 300 a day, like XP's 3,000 (docs/game/economy.md).
create or replace function public.record_progress(p_subject text, p_xp integer, p_minutes integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  daily_xp_cap constant integer := 3000;
  daily_minutes_cap constant integer := 300;
  minutes_today integer;
  minutes_given integer;
  today date;
  xp_today integer;
  xp_given integer;
  xp_before bigint;
  xp_after bigint;
  lvl_before integer;
  lvl_after integer;
  gold_earned integer;
  gems_earned integer;
  w record;
  day_status jsonb;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_xp is null or p_minutes is null or p_xp < 0 or p_minutes < 0
     or p_xp > 10000 or p_minutes > 240 or (p_xp = 0 and p_minutes = 0) then
    raise exception 'invalid amounts: xp %, minutes %', p_xp, p_minutes using errcode = '22023';
  end if;
  perform public.require_subject(p_subject);
  today := public.player_today();

  -- Lock the wallet row first, so two awards at once can't both pay the same level-up or
  -- both fit under the daily cap.
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  select xp into xp_before from public.wallets where user_id = uid for update;
  select coalesce(sum(xp), 0), coalesce(sum(minutes), 0) into xp_today, minutes_today
    from public.daily_activity where user_id = uid and day = today;
  xp_given := greatest(0, least(p_xp, daily_xp_cap - xp_today));
  minutes_given := greatest(0, least(p_minutes, daily_minutes_cap - minutes_today));

  insert into public.subject_progress as sp (user_id, subject_id, xp, minutes)
    values (uid, p_subject, xp_given, minutes_given)
    on conflict (user_id, subject_id) do update
      set xp = sp.xp + excluded.xp, minutes = sp.minutes + excluded.minutes;

  insert into public.daily_activity as da (user_id, day, xp, minutes)
    values (uid, today, xp_given, minutes_given)
    on conflict (user_id, day) do update
      set xp = da.xp + excluded.xp, minutes = least(1440, da.minutes + excluded.minutes);

  xp_after := xp_before + xp_given;
  lvl_before := public.level_for_xp(xp_before);
  lvl_after := public.level_for_xp(xp_after);
  gold_earned := (xp_after / 5 - xp_before / 5)
    + 5 * ((lvl_after * (lvl_after + 1)) / 2 - (lvl_before * (lvl_before + 1)) / 2);
  gems_earned := lvl_after / 5 - lvl_before / 5;
  update public.wallets
    set xp = xp_after, gold = gold + gold_earned, gems = gems + gems_earned
    where user_id = uid;

  day_status := public.check_daily_goal();
  select xp, gold, gems into w from public.wallets where user_id = uid;

  return jsonb_build_object(
    'xp', w.xp, 'gold', w.gold, 'gems', w.gems,
    'xp_earned', xp_given, 'gold_earned', gold_earned, 'gems_earned', gems_earned,
    'level_before', lvl_before, 'level', lvl_after
  ) || jsonb_build_object('today', day_status);
end;
$$;

revoke execute on function public.record_progress(text, integer, integer) from public, anon;
grant execute on function public.record_progress(text, integer, integer) to authenticated;
