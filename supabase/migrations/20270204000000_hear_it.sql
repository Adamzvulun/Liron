-- Waymark: Hear it at the echo well (#505, docs/game/arabic-listening.md). Applies to dev on
-- merge and to prod on release (ADR 0018). Only adds rows, so the old app keeps working.
--
-- A round sends `hear-round`, and `hear-90` when 90% of its parts were right. The daily contract
-- is offered only once you have finished a round on an earlier day, like Spell it's
-- (20270129000000): the database can't see how many sentences the deck has for you.
insert into public.subject_event_kinds (subject_id, kind) values
  ('arabic', 'hear-round'),
  ('arabic', 'hear-90');

insert into public.contract_templates (id, subject_id, metric, kind, target, gold, text, requires_kind) values
  ('arabic-hear', 'arabic', 'event', 'hear-round', 2, 15, 'Hear 2 rounds at the echo well', 'hear-round');
