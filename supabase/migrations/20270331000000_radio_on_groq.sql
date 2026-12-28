-- Waymark: the Radio Room runs on Groq alone (ADR 0077, #1771). Only the partner's ceiling
-- changes. Applies to dev on merge and to prod on release (ADR 0018). The version that is live
-- keeps working: it only meets "site-limit" sooner.

-- As in 20270216000000, with the partner's ceiling lowered. search_path and the revoke stay
-- (20270108000000).
create or replace function public.site_ceiling(what text) returns integer
language sql immutable set search_path = '' as $$
  select case what
    -- Groq whisper-large-v3: 2,000 requests a day.
    when 'speech' then 1500
    -- Groq qwen/qwen3.8-27b: 100 requests a day (its headers, 2026-12-26), a second ask at most.
    when 'partner' then 80
    -- Groq openai/gpt-oss-120b: 200,000 tokens a day, about 800 tokens a call, a retry at most.
    when 'chat' then 150
    -- Gemini 3.8 Flash TTS on the free tier answered 11 calls on 2026-12-10 (Lite wasn't
    -- measured, so it is only a fallback, not counted): the ceiling is what was measured.
    when 'voice' then 11
  end
$$;
revoke execute on function public.site_ceiling(text) from public, anon, authenticated;
