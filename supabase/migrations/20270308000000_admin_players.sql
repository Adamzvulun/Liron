-- Waymark: admin Players tab (#850). Applies to dev on merge and to prod on release.
--
-- admin_players(): one row per player, the facts a list needs. Nothing a player typed beyond the shown
-- name: no notes, recordings, lyrics or chat. Banned is Supabase's own ban (auth.users.banned_until, ADR 0066).
-- admin_player_progress(p_id): that one player's road states, cut by the SAME whitelist as admin_progress().
-- The whitelist now lives once, in admin_road_state(); admin_progress() calls it (output unchanged).

create function public.admin_road_state(p_subject text, p_state jsonb)
returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  arabic text[] := array['lesson','streak','passDay','met','done','sessions','guest','phraseSet',
    'phrasesMet','knownChoices','written','ranks','finale','only','words','echo','spelled'];
  morse text[] := array['unlocked','effWpm','charWpm','override','rungs','ladderDays','recent','met',
    'accuracy','lastRunAt','runs','trials','ranks','rankTrials','prosigns','recognition','sending',
    'words','rush'];
begin
  return case p_subject
    when 'arabic' then coalesce((select jsonb_object_agg(k, v) from jsonb_each(p_state) e(k, v)
        where k = any(arabic)), '{}') || jsonb_build_object('chat', jsonb_build_object(
      'chats', p_state #> '{chat,chats}', 'best', p_state #> '{chat,best}', 'met', p_state #> '{chat,met}'))
    when 'morse' then coalesce((select jsonb_object_agg(k, v) from jsonb_each(p_state) e(k, v)
        where k = any(morse)), '{}') || jsonb_build_object('radio', jsonb_build_object(
      'contacts', p_state #> '{radio,contacts}', 'cleanFast', p_state #> '{radio,cleanFast}',
      'set', coalesce(jsonb_typeof(p_state #> '{radio,call}') = 'string'
          and jsonb_typeof(p_state #> '{radio,name}') = 'string'
          and jsonb_typeof(p_state #> '{radio,qth}') = 'string'
          and p_state #>> '{radio,call}' ~ '^[A-Z0-9]+$'
          and p_state #>> '{radio,name}' ~ '^[A-Z]{1,8}$'
          and p_state #>> '{radio,qth}' ~ '^[A-Z]{1,10}$', false)))
    else '{}'::jsonb
  end;
end;
$$;
revoke execute on function public.admin_road_state(text, jsonb) from public, anon, authenticated;

create or replace function public.admin_progress()
returns table (subject_id text, state jsonb, last_day date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
  select p.subject_id, public.admin_road_state(p.subject_id, p.state),
    (p.updated_at at time zone 'UTC')::date
  from public.subject_progress p
  order by 1, 3 desc nulls last, 2::text;
end;
$$;

create function public.admin_player_progress(p_id uuid)
returns table (subject_id text, state jsonb, last_day date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
  select p.subject_id, public.admin_road_state(p.subject_id, p.state),
    (p.updated_at at time zone 'UTC')::date
  from public.subject_progress p
  where p.user_id = p_id
  order by 1;
end;
$$;
revoke execute on function public.admin_player_progress(uuid) from public, anon;
grant execute on function public.admin_player_progress(uuid) to authenticated;

create function public.admin_players()
returns table (id uuid, name text, email text, created_at timestamptz, last_day date,
  level integer, gold integer, gems integer, banned boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
  select u.id, public.shown_name(p.display_name), u.email::text, u.created_at,
    (select max(d.day) from public.daily_activity d where d.user_id = u.id),
    public.level_for_xp(coalesce(w.xp, 0)), coalesce(w.gold, 0), coalesce(w.gems, 0),
    coalesce(u.banned_until > now(), false)
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.wallets w on w.user_id = u.id
  order by u.created_at desc, u.id;
end;
$$;
revoke execute on function public.admin_players() from public, anon;
grant execute on function public.admin_players() to authenticated;
