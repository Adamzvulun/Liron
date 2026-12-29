-- Waymark: may a player’s recordings of words and phrases go to Groq, asked once (#1791, ADR
-- 0014). Null means not asked, the start for everyone. No default, so the live version, which
-- never names the column, goes on as it is.
alter table public.profiles add column send_recordings boolean;
-- The player’s own choice, like sharing (20261231000000). Row-level security already keeps a
-- profile to its player, for reading and for writing.
grant update (send_recordings) on public.profiles to authenticated;
