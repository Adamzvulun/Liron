-- "Download my data" (#738): the player's own rows from the tables no one can read directly.
-- One function, so the tables stay closed to the Data API. Only the caller's own rows; in the
-- feed, only their own lines (friends' lines are theirs).
create function public.my_records() returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return json_build_object(
    'saved_sessions', coalesce((select json_agg(t order by t.saved_at, t.session_id)
      from public.saved_sessions t where t.user_id = uid), '[]'::json),
    'round_scores', coalesce((select json_agg(t order by t.at, t.session_id)
      from public.round_scores t where t.user_id = uid), '[]'::json),
    'fellowship_quest_rewards', coalesce((select json_agg(t order by t.week)
      from public.fellowship_quest_rewards t where t.user_id = uid), '[]'::json),
    'league_rewards', coalesce((select json_agg(t order by t.week)
      from public.league_rewards t where t.user_id = uid), '[]'::json),
    'fellowship_feed', coalesce((select json_agg(t order by t.at, t.id)
      from public.fellowship_feed t where t.user_id = uid), '[]'::json));
end;
$$;

revoke execute on function public.my_records() from public, anon;
grant execute on function public.my_records() to authenticated;
