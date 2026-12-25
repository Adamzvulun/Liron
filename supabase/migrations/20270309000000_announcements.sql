-- Waymark: a message from the admin to every player (#853, ADR 0066). Applies to dev on merge and to
-- prod on release (ADR 0018).
--
-- Plain text, 1 to 280 characters, shown on the square until `until`. Players read the current rows;
-- only the two admin functions write (admins at aal2), and each write is logged.

create table public.announcements (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  text text not null check (char_length(text) between 1 and 280),
  until timestamptz not null
);
alter table public.announcements enable row level security;
revoke all on public.announcements from anon, authenticated;
grant select on public.announcements to authenticated;
create policy announcements_current on public.announcements
  for select to authenticated using (until > now());

create function public.admin_post_announcement(p_text text, p_days int)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  t text := btrim(coalesce(p_text, ''));
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if char_length(t) not between 1 and 280 then
    raise exception 'text must be 1 to 280 characters';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'days must be 1 to 30';
  end if;
  insert into public.announcements (text, until) values (t, now() + make_interval(days => p_days));
  perform public.admin_log('announcement_post', null, p_days || ' days: ' || left(t, 150));
end;
$$;
revoke execute on function public.admin_post_announcement(text, int) from public, anon;
grant execute on function public.admin_post_announcement(text, int) to authenticated;

create function public.admin_clear_announcement()
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  update public.announcements set until = now() where until > now();
  perform public.admin_log('announcement_clear');
end;
$$;
revoke execute on function public.admin_clear_announcement() from public, anon;
grant execute on function public.admin_clear_announcement() to authenticated;
