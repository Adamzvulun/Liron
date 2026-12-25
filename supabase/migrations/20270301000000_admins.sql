-- Waymark: the admin dashboard's gate (#839, ADR 0066). Applies to dev on merge and to prod on release.
--
-- Who is an admin is written only with the secret key (dashboard or scripts), like content_licensees.
-- An admin acts only on a second-factor session (aal2); every admin action is logged, append-only.

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

-- True only for a listed account whose session passed the second factor.
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- What an admin did. No foreign keys: deleting a player keeps the record. Never an email or token.
create table public.admin_actions (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  admin_id uuid not null,
  action text not null,
  target_id uuid,
  note text
);
alter table public.admin_actions enable row level security;
revoke all on public.admin_actions from anon, authenticated;

create function public.admin_log(p_action text, p_target uuid default null, p_note text default null)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_action is null or char_length(p_action) not between 1 and 40 then
    raise exception 'action must be 1 to 40 characters';
  end if;
  if char_length(p_note) > 200 then
    raise exception 'note must be at most 200 characters';
  end if;
  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), p_action, p_target, p_note);
end;
$$;
revoke execute on function public.admin_log(text, uuid, text) from public, anon;
grant execute on function public.admin_log(text, uuid, text) to authenticated;
