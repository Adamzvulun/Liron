-- Waymark: admin progress and drop-off on each road (#847). Applies to dev on merge and to prod on release.
--
-- One row per (player, subject): the saved state the road walks, and the player's last active day.
-- No user id and no name; rows are ordered by subject, then last day, so a row's place says nothing
-- about who it is. "Active" is the same source as admin_overview(): public.daily_activity.day (each
-- player's own local day; the page compares it with the UTC date).
--
-- Checked (parseProgress in src/subjects/arabic/progress.ts and src/subjects/morse/lesson/progress.ts):
-- two places hold text a player typed, so they are cut down to what the road's done() rules read.
--   arabic chat: name, told, tips   -> kept: chats, best, met (counts and chapter numbers)
--   morse radio: call, name, qth, log, notes, told -> kept: contacts, cleanFast, and call/name/qth as
--     the placeholder 'X' when set (stationOf only asks whether all three are set)
-- Everything else is counts, ids and dates. A subject this function doesn't know returns '{}'.

create function public.admin_progress()
returns table (subject_id text, state jsonb, last_day date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
  select p.subject_id,
    case p.subject_id
      when 'arabic' then (p.state - 'chat') || jsonb_build_object('chat', jsonb_build_object(
        'chats', p.state #> '{chat,chats}', 'best', p.state #> '{chat,best}', 'met', p.state #> '{chat,met}'))
      when 'morse' then (p.state - 'radio') || jsonb_build_object('radio', jsonb_build_object(
        'contacts', p.state #> '{radio,contacts}', 'cleanFast', p.state #> '{radio,cleanFast}',
        'call', case when p.state #>> '{radio,call}' is not null then to_jsonb('X'::text) end,
        'name', case when p.state #>> '{radio,name}' is not null then to_jsonb('X'::text) end,
        'qth', case when p.state #>> '{radio,qth}' is not null then to_jsonb('X'::text) end))
      else '{}'::jsonb
    end,
    (select max(a.day) from public.daily_activity a where a.user_id = p.user_id)
  from public.subject_progress p
  order by 1, 3 desc nulls last, 2::text;
end;
$$;
revoke execute on function public.admin_progress() from public, anon;
grant execute on function public.admin_progress() to authenticated;
