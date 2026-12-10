-- #730: switching "Share milestones" off also deletes the player's own feed rows (ADR 0043 §4,
-- amended). Every row in fellowship_feed is a milestone; notes live in home_notes. Switching on
-- again doesn't bring them back: feed_milestone only writes new ones.
create function public.unshare_deletes_feed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.fellowship_feed where user_id = new.id;
  return new;
end;
$$;
revoke execute on function public.unshare_deletes_feed() from public, anon, authenticated;

create trigger profiles_unshare_deletes_feed after update of share_milestones on public.profiles
  for each row when (old.share_milestones and not new.share_milestones)
  execute function public.unshare_deletes_feed();
