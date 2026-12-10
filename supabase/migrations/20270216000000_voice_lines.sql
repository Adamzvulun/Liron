-- Waymark: the regulars speak aloud (ADR 0064, #765). Applies to dev on merge and to prod on
-- release (ADR 0018).
--
-- Each regular's line is voiced on press by Gemini's free TTS, through api/voice.ts. Before it
-- asks, the function calls claim_voice_line with the player's own token, so this one call proves
-- the player is signed in, has voiced lines left today, and that the site's day isn't spent.
-- It's a counter of its own, apart from the inn's chat lines and the radio's replies.
-- A claim returns, as the other claims do (ADR 0041):
--   n >= 0  the player's own allowance left after this one;
--   -1      the player's own allowance is used up;
--   -2      the site's day is spent: nothing is taken from the player.

create table public.voice_lines (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  lines integer not null check (lines between 0 and 1000),
  primary key (user_id, day)
);
-- Written only by claim_voice_line; nobody reads it through the Data API.
alter table public.voice_lines enable row level security;
revoke all on public.voice_lines from anon, authenticated;

-- Voiced lines per player per UTC day (ADR 0064).
create function public.voice_lines_per_day() returns integer
language sql immutable set search_path = '' as $$ select 20 $$;
revoke execute on function public.voice_lines_per_day() from public, anon;
grant execute on function public.voice_lines_per_day() to authenticated;

-- The site's day gains a kind for the voice.
alter table public.site_usage drop constraint site_usage_kind_check;
alter table public.site_usage
  add constraint site_usage_kind_check check (kind in ('speech', 'partner', 'chat', 'voice'));

-- As in 20261229000000, plus the voice.
create or replace function public.site_ceiling(what text) returns integer
language sql immutable set search_path = '' as $$
  select case what
    -- Groq whisper-large-v3: 2,000 requests a day.
    when 'speech' then 1500
    -- Gemini flash-lite first, then Groq's backup model at 1,000 requests a day.
    when 'partner' then 500
    -- Groq openai/gpt-oss-120b: 200,000 tokens a day, about 800 tokens a call, a retry at most.
    when 'chat' then 150
    -- Gemini's two 3.8 TTS models on the free tier: at least 11 calls a day each was seen
    -- (2026-12-10); kept a little above, since a refused call costs nothing but a kind message.
    when 'voice' then 30
  end
$$;
revoke execute on function public.site_ceiling(text) from public, anon, authenticated;

-- Takes one voiced line from today's allowance, then the site's share, as claim_chat_line does
-- (20261229000000): an anonymous session is refused, and a spent site gives the line back.
create function public.claim_voice_line() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cap integer := public.voice_lines_per_day();
  today date := (now() at time zone 'utc')::date;
  used integer;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  insert into public.voice_lines as v (user_id, day, lines)
    values (uid, today, 1)
    on conflict (user_id, day) do update set lines = v.lines + 1
    where v.lines < cap
    returning lines into used;
  if used is null then
    return -1;
  end if;
  if not public.take_site_share('voice') then
    update public.voice_lines set lines = lines - 1 where user_id = uid and day = today;
    return -2;
  end if;
  return cap - used;
end;
$$;
revoke execute on function public.claim_voice_line() from public, anon;
grant execute on function public.claim_voice_line() to authenticated;
