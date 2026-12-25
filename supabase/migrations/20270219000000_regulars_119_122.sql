-- The regulars for the Maknuune word chapters 118–121 (#816): road:119 to road:122. Each trial
-- sends trial-N, and a pass gives a brass chest through the existing chest rules (ADR 0033).
insert into public.subject_event_kinds (subject_id, kind, daily_cap)
  values ('arabic', 'trial-119', 1), ('arabic', 'trial-120', 1), ('arabic', 'trial-121', 1), ('arabic', 'trial-122', 1)
on conflict do nothing;
