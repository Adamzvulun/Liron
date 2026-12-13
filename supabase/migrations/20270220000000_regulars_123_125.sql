-- The regulars for the Maknuune word chapters 122–124 (#817): road:123 to road:125. Each trial
-- sends trial-N, and a pass gives a brass chest through the existing chest rules (ADR 0033).
insert into public.subject_event_kinds (subject_id, kind, daily_cap)
  values ('arabic', 'trial-123', 1), ('arabic', 'trial-124', 1), ('arabic', 'trial-125', 1)
on conflict do nothing;
