-- The regulars for the Maknuune word chapters 114–117 (#814, #815): road:115 to road:118. Each trial
-- sends trial-N, and a pass gives a brass chest through the existing chest rules (ADR 0033).
insert into public.subject_event_kinds (subject_id, kind, daily_cap)
  values ('arabic', 'trial-115', 1), ('arabic', 'trial-116', 1), ('arabic', 'trial-117', 1), ('arabic', 'trial-118', 1)
on conflict do nothing;
