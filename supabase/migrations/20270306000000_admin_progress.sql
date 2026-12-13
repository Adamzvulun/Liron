-- Waymark: admin progress and drop-off on each road (#847). Applies to dev on merge and to prod on release.
--
-- One row per (player, subject): the saved state the road walks, and the day that road was last saved
-- (subject_progress.updated_at, UTC), so "stalled" is per road. No user id and no name; rows are
-- ordered by subject, then last day, so a row's place says nothing about who it is.
--
-- Checked (parseProgress in src/subjects/arabic/progress.ts and src/subjects/morse/lesson/progress.ts):
-- the state is a WHITELIST of each schema's top-level keys, so a key added to a saved state later
-- is not passed on: add it to the arrays below (admin-progress.test.ts fails until you do). Two places hold text a player typed and are rebuilt:
--   arabic chat: name, told, tips -> kept: chats, best, met (counts and chapter numbers)
--   morse radio: call, name, qth, log, notes, told -> kept: contacts, cleanFast, and set (are all
--     three station fields valid, by the regexes of radioSchema; the page maps it back)
-- Everything else in the whitelisted keys is counts, ids and dates. Another subject returns '{}'.

create function public.admin_progress()
returns table (subject_id text, state jsonb, last_day date)
language plpgsql stable security definer set search_path = '' as $$
declare
  arabic text[] := array['lesson','streak','passDay','met','done','sessions','guest','phraseSet',
    'phrasesMet','knownChoices','written','ranks','finale','only','words','echo','spelled'];
  morse text[] := array['unlocked','effWpm','charWpm','override','rungs','ladderDays','recent','met',
    'accuracy','lastRunAt','runs','trials','ranks','rankTrials','prosigns','recognition','sending',
    'words','rush'];
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
  select p.subject_id,
    case p.subject_id
      when 'arabic' then coalesce((select jsonb_object_agg(k, v) from jsonb_each(p.state) e(k, v)
          where k = any(arabic)), '{}') || jsonb_build_object('chat', jsonb_build_object(
        'chats', p.state #> '{chat,chats}', 'best', p.state #> '{chat,best}', 'met', p.state #> '{chat,met}'))
      when 'morse' then coalesce((select jsonb_object_agg(k, v) from jsonb_each(p.state) e(k, v)
          where k = any(morse)), '{}') || jsonb_build_object('radio', jsonb_build_object(
        'contacts', p.state #> '{radio,contacts}', 'cleanFast', p.state #> '{radio,cleanFast}',
        'set', coalesce(jsonb_typeof(p.state #> '{radio,call}') = 'string'
            and jsonb_typeof(p.state #> '{radio,name}') = 'string'
            and jsonb_typeof(p.state #> '{radio,qth}') = 'string'
            and p.state #>> '{radio,call}' ~ '^[A-Z0-9]+$'
            and p.state #>> '{radio,name}' ~ '^[A-Z]{1,8}$'
            and p.state #>> '{radio,qth}' ~ '^[A-Z]{1,10}$', false)))
      else '{}'::jsonb
    end,
    (p.updated_at at time zone 'UTC')::date
  from public.subject_progress p
  order by 1, 3 desc nulls last, 2::text;
end;
$$;
revoke execute on function public.admin_progress() from public, anon;
grant execute on function public.admin_progress() to authenticated;
