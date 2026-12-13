-- Waymark: the admin dashboard's Requests tab (#842, ADR 0066). Applies to dev on merge and to prod on release.
--
-- An admin (aal2) reads the testing sign-ups and declines one. Declining deletes the row and logs
-- the email's domain only, never the address.

create function public.admin_requests()
returns table (id uuid, name text, email text, learn text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
    select r.id, r.name, r.email, r.learn, r.created_at
      from public.testing_requests r order by r.created_at desc;
end;
$$;
revoke execute on function public.admin_requests() from public, anon;
grant execute on function public.admin_requests() to authenticated;

create function public.admin_decline_request(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  gone text;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  delete from public.testing_requests where id = p_id returning email into gone;
  if gone is null then
    raise exception 'no such request' using errcode = 'P0002';
  end if;
  perform public.admin_log('decline', null, split_part(gone, '@', 2));
end;
$$;
revoke execute on function public.admin_decline_request(uuid) from public, anon;
grant execute on function public.admin_decline_request(uuid) to authenticated;
