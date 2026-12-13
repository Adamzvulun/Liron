-- Waymark: the admin Stats panel's money and limits (#848). Applies to dev on merge and to prod on
-- release.
--
-- admin_usage() answers how close each free-tier or paid limit is. "Today" is the UTC date, as in
-- claim_speech_check and claim_song_check; this month is the UTC month, as in add_song_spend. The
-- testing sign-ups cap is a rolling 24 hours, so that is what is counted. The caps that live in SQL
-- are returned from their own functions; the songs budget cap lives in api/song.ts (claudeAllowed),
-- so the panel carries that one.

-- The one place the sign-up cap lives; request_testing used a literal 50.
create function public.testing_requests_per_day() returns integer
language sql immutable set search_path = '' as $$ select 50 $$;
revoke execute on function public.testing_requests_per_day() from public, anon, authenticated;

create or replace function public.request_testing(p_name text, p_email text, p_learn text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  added integer;
begin
  perform pg_advisory_xact_lock(hashtext('testing_requests'));
  if (select count(*) from public.testing_requests
       where created_at > now() - interval '24 hours') >= public.testing_requests_per_day() then
    return 'full';
  end if;
  insert into public.testing_requests (name, email, learn, consented_at)
    values (btrim(p_name), lower(btrim(p_email)), nullif(btrim(p_learn), ''), now())
    on conflict (email) do nothing;
  get diagnostics added = row_count;
  return case when added = 1 then 'ok' else 'duplicate' end;
end;
$$;

create function public.admin_usage() returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'UTC')::date;
  speech_cap integer := public.speech_checks_per_day();
  song_cap integer := public.song_checks_per_day();
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return json_build_object(
    'songs_spent_micro', (select coalesce(sum(spent_micro), 0) from public.songs_budget
                           where month = date_trunc('month', now() at time zone 'UTC')::date),
    -- Say it and Sing it share one Groq pool (take_site_share('speech')).
    'groq_used', (select coalesce(sum(used), 0) from public.site_usage where kind = 'speech' and day = today),
    'groq_cap', public.site_ceiling('speech'),
    'speech_at_cap', (select count(*) from public.speech_checks where day = today and checks >= speech_cap),
    'speech_cap', speech_cap,
    'song_at_cap', (select count(*) from public.song_checks where day = today and checks >= song_cap),
    'song_cap', song_cap,
    'testing_requests', (select count(*) from public.testing_requests
                          where created_at > now() - interval '24 hours'),
    'testing_cap', public.testing_requests_per_day(),
    'db_bytes', pg_database_size(current_database()),
    -- Supabase's free tier.
    'db_cap_bytes', 500 * 1024 * 1024
  );
end;
$$;
revoke execute on function public.admin_usage() from public, anon;
grant execute on function public.admin_usage() to authenticated;
