-- Waymark: deleting an account also deletes its request to join the testing (#1166). Applies to dev
-- on merge and to prod on release.
--
-- A trigger on the login, so one rule covers delete_my_account(), the keeper's delete (api/admin.ts)
-- and the Supabase dashboard. Security definer: the role that deletes logins has no rights on
-- testing_requests. Its emails are stored lowercase; a null email matches nothing.

create function public.delete_testing_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.testing_requests where email = lower(old.email);
  return old;
end;
$$;
revoke execute on function public.delete_testing_request() from public, anon, authenticated;

create trigger on_auth_user_deleted_request after delete on auth.users
  for each row execute function public.delete_testing_request();
