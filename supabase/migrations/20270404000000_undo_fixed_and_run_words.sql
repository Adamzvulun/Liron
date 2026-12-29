-- Waymark: the keeper's room can take back "fixed" (#1415), and three contracts drop a word no
-- newcomer knows (#1416). Applies to dev on merge and to prod on release (ADR 0018). Backward
-- compatible: one new function and new words; the live app keeps working.

-- Takes the mark out, never an error row. A repeat finds nothing and logs nothing. An earlier mark
-- this one replaced is not brought back: the group had been seen since, so it was showing anyway.
create function public.admin_unmark_error_fixed(p_message text, p_version text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  delete from public.error_fixed where message = p_message and version = p_version;
  if found then
    perform public.admin_log('error_unfixed', null, left(p_version || ': ' || p_message, 200));
  end if;
end;
$$;
revoke execute on function public.admin_unmark_error_fixed(text, text) from public, anon;
grant execute on function public.admin_unmark_error_fixed(text, text) to authenticated;

-- Words only. daily_contracts holds the template's id, so picked and paid contracts stay as they are.
update public.contract_templates set text = 'Copy a run of letters at 90%'
  where id = 'morse-run-90';
update public.contract_templates set text = 'Finish 3 runs of letters'
  where id = 'morse-runs';
update public.contract_templates set text = 'Copy 3 runs of letters at 90%'
  where id = 'morse-master-runs';
