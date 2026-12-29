-- Waymark: how many times the answer about recordings was saved (#1861, ADR 0014). An answer is
-- written only over the one its page had seen: a yes that finds a newer one is not saved, and a
-- no tries again.
-- It has a default, so the live version, which names neither column, goes on as it is.
alter table public.profiles add column send_recordings_turn integer not null default 0;
grant update (send_recordings_turn) on public.profiles to authenticated;
