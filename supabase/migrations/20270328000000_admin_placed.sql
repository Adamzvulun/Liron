-- The keeper's room reads `placed` (#1548), or a placed player would show at chapter 1. For both
-- subjects: Arabic saves the same name (#1550). Otherwise as in 20270308000000_admin_players.sql.
create or replace function public.admin_road_state(p_subject text, p_state jsonb)
returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  arabic text[] := array['lesson','streak','passDay','met','done','sessions','guest','phraseSet',
    'phrasesMet','knownChoices','written','ranks','finale','only','words','echo','spelled','placed'];
  morse text[] := array['unlocked','effWpm','charWpm','override','rungs','ladderDays','recent','met',
    'accuracy','lastRunAt','runs','trials','ranks','rankTrials','prosigns','recognition','sending',
    'words','rush','placed'];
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
