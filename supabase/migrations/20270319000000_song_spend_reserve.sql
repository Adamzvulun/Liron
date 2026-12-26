-- Waymark: Claude's song budget holds when calls overlap (#1091). The server reserves the most a
-- call can cost before making it, and settles to the real cost after. Backward-compatible: two new
-- functions; add_song_spend stays for the version that is live.

-- Reserves p_micro in this (UTC) month if its total is under p_line and stays within p_budget, and
-- answers the month reserved in, or null. The check and the add are one UPDATE, so calls at the
-- same moment queue on the row and each sees the ones before it.
create function public.reserve_song_spend(p_micro bigint, p_line bigint, p_budget bigint)
returns date
language plpgsql volatile security definer set search_path = '' as $$
declare
  m date := date_trunc('month', now() at time zone 'UTC')::date;
  got date;
begin
  if p_micro is null or p_micro < 0 then
    raise exception 'spend can’t be negative' using errcode = '22023';
  end if;
  insert into public.songs_budget (month, spent_micro) values (m, 0) on conflict (month) do nothing;
  update public.songs_budget set spent_micro = spent_micro + p_micro
    where month = m and spent_micro < p_line and spent_micro + p_micro <= p_budget
    returning month into got;
  return got;
end;
$$;

-- Replaces a reservation with what the call cost, in the month it was reserved in.
create function public.settle_song_spend(p_month date, p_reserved bigint, p_actual bigint)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_reserved is null or p_reserved < 0 or p_actual is null or p_actual < 0 then
    raise exception 'spend can’t be negative' using errcode = '22023';
  end if;
  update public.songs_budget set spent_micro = greatest(0, spent_micro - p_reserved + p_actual)
    where month = p_month;
end;
$$;

revoke execute on function public.reserve_song_spend(bigint, bigint, bigint)
  from public, anon, authenticated;
revoke execute on function public.settle_song_spend(date, bigint, bigint)
  from public, anon, authenticated;
grant execute on function public.reserve_song_spend(bigint, bigint, bigint),
  public.settle_song_spend(date, bigint, bigint) to service_role;
