-- #729: the together quest counts only friends made before the week began, so a friend made on
-- Sunday can't bring a whole week's play. The total, not the friend gate: a new friend still opens the quest.
create or replace function public.fellowship_quest() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  this_week date;
  q public.fellowship_quests;
  mine integer;
  total integer;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not exists (select 1 from public.friendships f
                 where uid in (f.low, f.high) and f.accepted_at is not null) then
    return null;
  end if;
  this_week := date_trunc('week', public.player_today())::date;
  q := public.fellowship_quest_of(this_week);
  mine := public.quest_part(uid, q, this_week);
  select mine + coalesce(sum(public.quest_part(
           case when f.low = uid then f.high else f.low end, q, this_week)), 0)
    into total
    from public.friendships f
    where uid in (f.low, f.high) and f.accepted_at < this_week;
  return jsonb_build_object(
    'id', q.id, 'metric', q.metric, 'subject', q.subject_id, 'target', q.target,
    'gold', q.gold, 'week', this_week, 'total', total, 'mine', mine,
    'collected', exists (select 1 from public.fellowship_quest_rewards r
                         where r.user_id = uid and r.week = this_week));
end;
$$;

revoke execute on function public.fellowship_quest() from public, anon;
grant execute on function public.fellowship_quest() to authenticated;
