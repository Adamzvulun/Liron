-- Waymark: whether the caller is a listed admin, whatever the session's level (#841, ADR 0066).
-- The /admin page uses it to offer the two-factor screens only to a listed account. It tells the
-- caller about themself only; is_admin() still decides every admin action.
create function public.admin_listed() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;
revoke execute on function public.admin_listed() from public, anon;
grant execute on function public.admin_listed() to authenticated;
