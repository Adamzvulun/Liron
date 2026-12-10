-- A request nobody answers for 14 days stops counting toward the 5 waiting (#702).
-- The asker never learns whom an unanswered code belonged to (trap 5), so they can't cancel
-- one; without this, five unanswered asks shut them out of asking for good. The old request
-- itself stays open: the other player can still accept it.
create or replace function public.ask_friend(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  other uuid;
  pair public.friendships;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  perform public.take_fellowship_turn(uid, 'ask', public.friend_asks_per_day());
  if (select count(*) from public.friendships
      where asked_by = uid and accepted_at is null
        and created_at > now() - interval '14 days') >= public.waiting_asks_max() then
    raise exception 'too many requests waiting' using errcode = 'P0001', hint = 'waiting';
  end if;
  if public.friend_count(uid) >= public.friends_max() then
    raise exception 'too many friends' using errcode = 'P0001', hint = 'full';
  end if;
  select user_id into other from public.friend_codes
    where code = upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  if other is null or other = uid then
    return;
  end if;
  select * into pair from public.friendships
    where low = least(uid, other) and high = greatest(uid, other);
  if pair.low is null then
    insert into public.friendships (low, high, asked_by)
      values (least(uid, other), greatest(uid, other), uid);
  elsif pair.accepted_at is null and pair.asked_by = other
        and public.friend_count(other) < public.friends_max() then
    update public.friendships set accepted_at = now()
      where low = pair.low and high = pair.high;
  end if;
end;
$$;
