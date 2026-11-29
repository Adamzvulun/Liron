-- Waymark: "Join the private testing" sign-ups (Phase 16.7, #582, ADR 0060). Applies to dev on merge
-- and to prod on release (ADR 0018).
--
-- Not a player's data: names and emails of people who asked for an invite. No policies and no
-- grants, so no player reads or writes it; Adam reads it in the Table Editor and deletes a row once
-- the person is invited, turned down or asks. Only api/testing.ts writes, through request_testing().

create table public.testing_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  email text not null unique check (char_length(email) <= 254 and email = lower(email)),
  learn text check (char_length(learn) <= 300),
  consented_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.testing_requests enable row level security;
revoke all on public.testing_requests from public, anon, authenticated;

-- 'ok', 'duplicate' (already on the list) or 'full' (50 new rows in the last 24 hours, table-wide;
-- checked first, so 'full' says nothing about who is on the list).
-- The caller asked with the consent box ticked, so consented_at is now.
create function public.request_testing(p_name text, p_email text, p_learn text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  added integer;
begin
  -- One request at a time, so the cap can't be passed by two at once.
  perform pg_advisory_xact_lock(hashtext('testing_requests'));
  if (select count(*) from public.testing_requests
       where created_at > now() - interval '24 hours') >= 50 then
    return 'full';
  end if;
  insert into public.testing_requests (name, email, learn, consented_at)
    values (btrim(p_name), lower(btrim(p_email)), nullif(btrim(p_learn), ''), now())
    on conflict (email) do nothing;
  get diagnostics added = row_count;
  return case when added = 1 then 'ok' else 'duplicate' end;
end;
$$;
revoke execute on function public.request_testing(text, text, text) from public, anon, authenticated;
grant execute on function public.request_testing(text, text, text) to service_role;
