-- Waymark: the last answer about recordings wins (#1861, ADR 0014). A save counts this up and
-- writes only over the count it read, so a write that reaches the server late changes nothing
-- once a later answer is saved.
-- It has a default, so the live version, which names neither column, goes on as it is.
alter table public.profiles add column send_recordings_turn integer not null default 0;
grant update (send_recordings_turn) on public.profiles to authenticated;
