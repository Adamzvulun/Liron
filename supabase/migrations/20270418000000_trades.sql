-- Waymark: trades between friends (#1947, ADR 0079). Applies to dev on merge and to prod on
-- release (ADR 0018). The live app keeps working: a new table, new functions, one more source
-- for owned_items, and coziness leaves out what came by trade.
--
-- One of your things for one of a friend's, no gold and no gems. Everything is checked when the
-- offer is made and again at the yes, which moves both things or neither.

alter table public.owned_items drop constraint owned_items_source_check;
alter table public.owned_items add constraint owned_items_source_check
  check (source in ('milestone', 'chest', 'market', 'gift', 'trade'));

-- An open offer older than seven days counts as taken back; its row isn't rewritten.
create table public.trades (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references auth.users (id) on delete cascade,
  to_id uuid not null references auth.users (id) on delete cascade,
  key uuid not null,
  give text not null references public.items (id),
  want text not null references public.items (id),
  at timestamptz not null default now(),
  state text not null default 'open' check (state in ('open', 'yes', 'no', 'back')),
  closed_at timestamptz,
  check (from_id <> to_id),
  unique (from_id, key)
);
create index trades_from on public.trades (from_id, at desc);
create index trades_to on public.trades (to_id, at desc);
alter table public.trades enable row level security;
-- Each of the two reads their own offers (the data download does); only the functions write.
create policy "own trades: read" on public.trades for select to authenticated
  using ((select auth.uid()) in (from_id, to_id));
revoke all on public.trades from anon, authenticated;
grant select on public.trades to authenticated;

-- Why `owner` can't let `item` go right now, or null. A shield is a count, not a thing. What has
-- a milestone is never let go, however it was come by: grant_milestones would give it again.
-- Worn is the saved look's gear, pet and dye; placed is either room, its walls and floor too.
create function public.trade_hold(owner uuid, item text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when i.kind = 'functional' then 'shield'
    when i.milestone is not null then 'earned'
    when not exists (select 1 from public.owned_items o
                     where o.user_id = owner and o.item_id = item) then 'gone'
    when exists (
      select 1 from public.profiles p
      where p.id = owner and (p.avatar ->> 'dye' = item or exists (
        select 1 from jsonb_each_text(
          case when jsonb_typeof(p.avatar -> 'gear') = 'object' then p.avatar -> 'gear'
               else '{}'::jsonb end) g
        where g.value = item))) then 'worn'
    when exists (
      select 1 from public.homes h
      where h.user_id = owner and (
        h.layout -> 'pieces' @> jsonb_build_array(jsonb_build_object('id', item))
        or item = 'wallpaper-' || (h.layout ->> 'wallpaper')
        or item = 'floor-' || (h.layout ->> 'floor'))) then 'placed'
  end
  from (select item as id) x left join public.items i using (id)
$$;

-- What stands in the way of `giver` handing `give` to `taker` for `want`, and whose thing it is.
create function public.trade_block(
  giver uuid, taker uuid, give text, want text, out why text, out who uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.are_friends(giver, taker), false) then
    why := 'not-friends';
    return;
  end if;
  who := giver;
  why := public.trade_hold(giver, give);
  if why is null and exists (select 1 from public.owned_items o
                             where o.user_id = taker and o.item_id = give) then
    why := 'owned';
  end if;
  if why is not null then
    return;
  end if;
  who := taker;
  why := public.trade_hold(taker, want);
  if why is null and exists (select 1 from public.owned_items o
                             where o.user_id = giver and o.item_id = want) then
    why := 'owned';
  end if;
end;
$$;

-- Whose thing a reason is about, as `uid` reads it; null for a reason that is about no thing.
create function public.trade_whose(why text, who uuid, uid uuid) returns text
language sql immutable as $$
  select case when why in ('worn', 'placed', 'gone', 'owned')
              then case when who = uid then 'yours' else 'theirs' end end
$$;

-- How many offers `uid` can still make now: three in 24 hours, counted as gifts are.
create function public.trade_left(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(3 - count(*), 0)::integer from public.trades
    where from_id = uid and at > now() - interval '1 day'
$$;

-- Raises a refusal: the hint says why, and for a reason about a thing the detail whose.
create function public.trade_refuse(why text, who uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'trade refused: %', why using errcode = 'P0001', hint = why,
    detail = coalesce(public.trade_whose(why, who, auth.uid()), '');
end;
$$;

-- An offer as one of its two reads it.
create function public.trade_json(t public.trades, uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'from', t.from_id, 'to', t.to_id,
    -- No name once you are friends no longer: asking again mustn't tell a new one.
    'name', (select public.shown_name(p.display_name) from public.profiles p
             where p.id = case when t.from_id = uid then t.to_id else t.from_id end
               and public.are_friends(t.from_id, t.to_id)),
    'give', t.give, 'want', t.want, 'at', t.at, 'until', t.at + interval '7 days',
    'state', s.state,
    'why', b.why, 'whose', public.trade_whose(b.why, b.who, uid))
  from (select case when t.state = 'open' and t.at <= now() - interval '7 days' then 'back'
                    else t.state end as state) s
  left join lateral public.trade_block(t.from_id, t.to_id, t.give, t.want) b on s.state = 'open'
$$;
revoke execute on function
  public.trade_hold(uuid, text), public.trade_block(uuid, uuid, text, text),
  public.trade_whose(text, uuid, uuid), public.trade_left(uuid),
  public.trade_refuse(text, uuid), public.trade_json(public.trades, uuid)
  from public, anon, authenticated;

-- What you could offer a friend (what they don't have, with why it can't go right now) and what
-- you could ask of them (only what they could let go now). Nothing else of theirs is told.
create function public.trade_things(p_friend uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not coalesce(public.are_friends(uid, p_friend), false) then
    perform public.trade_refuse('not-friends');
  end if;
  return jsonb_build_object(
    'mine', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.item_id, 'why', h.why) order by o.item_id)
      from public.owned_items o, public.trade_hold(uid, o.item_id) h(why)
      where o.user_id = uid and (h.why is null or h.why in ('worn', 'placed'))
        and not exists (select 1 from public.owned_items x
                        where x.user_id = p_friend and x.item_id = o.item_id)), '[]'::jsonb),
    'theirs', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.item_id) order by o.item_id)
      from public.owned_items o
      where o.user_id = p_friend and public.trade_hold(p_friend, o.item_id) is null
        and not exists (select 1 from public.owned_items x
                        where x.user_id = uid and x.item_id = o.item_id)), '[]'::jsonb),
    'left', public.trade_left(uid));
end;
$$;

-- Offers one of your things for one of a friend's. p_key is the browser's for this try: the same
-- key again answers the same offer. Three a day, counted as gifts are.
create function public.offer_trade(p_friend uuid, p_give text, p_want text, p_key uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  t public.trades;
  b record;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_key is null then
    raise exception 'no key' using errcode = '22023';
  end if;
  -- Your wallet first (ADR 0079): the key and the day's count are read behind it.
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  perform 1 from public.wallets where user_id = uid for update;
  select * into t from public.trades where from_id = uid and key = p_key;
  if found then
    return public.trade_json(t, uid);
  end if;
  if not coalesce(public.are_friends(uid, p_friend), false) then
    perform public.trade_refuse('not-friends');
  end if;
  if public.trade_left(uid) = 0 then
    perform public.trade_refuse('daily-limit');
  end if;
  b := public.trade_block(uid, p_friend, p_give, p_want);
  if b.why is not null then
    perform public.trade_refuse(b.why, b.who);
  end if;
  insert into public.trades (from_id, to_id, key, give, want)
    values (uid, p_friend, p_key, p_give, p_want) returning * into t;
  return public.trade_json(t, uid);
end;
$$;

-- Your open offers, and those closed in the last seven days, with current friends, newest first.
create function public.my_trades() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(public.trade_json(t, uid) order by t.at desc, t.id desc)
    from public.trades t
    where uid in (t.from_id, t.to_id) and public.are_friends(t.from_id, t.to_id)
      -- An offer nobody answered closed seven days after it was made.
      and coalesce(t.closed_at, t.at + interval '7 days') > now() - interval '7 days'),
    '[]'::jsonb);
end;
$$;

-- Yes or no to an offer made to you. The same answer again changes nothing and says the same.
create function public.answer_trade(p_id uuid, p_yes boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  t public.trades;
  b record;
  low uuid;
  high uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_yes is null then
    raise exception 'yes or no' using errcode = '22023';
  end if;
  select * into t from public.trades where id = p_id and to_id = uid;
  if not found then
    perform public.trade_refuse('closed');
  end if;
  if p_yes then
    low := least(t.from_id, t.to_id);
    high := greatest(t.from_id, t.to_id);
    -- Both wallets first, in the order of the ids, so no two calls can hold one each. What buys,
    -- opens or trades takes the wallet too, and waits here.
    insert into public.wallets (user_id) values (low) on conflict do nothing;
    insert into public.wallets (user_id) values (high) on conflict do nothing;
    perform 1 from public.wallets where user_id in (low, high) order by user_id for update;
    -- A save of a room takes this one (save_home), not the wallet.
    perform pg_advisory_xact_lock(hashtext('home:' || low::text));
    perform pg_advisory_xact_lock(hashtext('home:' || high::text));
  end if;
  -- The offer itself: taking it back takes only this.
  select * into t from public.trades where id = p_id for update;
  if not found then
    perform public.trade_refuse('closed');
  end if;
  if t.state = (case when p_yes then 'yes' else 'no' end) then
    return public.trade_json(t, uid);
  end if;
  if t.state <> 'open' or t.at <= now() - interval '7 days' then
    perform public.trade_refuse('closed');
  end if;
  if p_yes then
    b := public.trade_block(t.from_id, t.to_id, t.give, t.want);
    if b.why is not null then
      perform public.trade_refuse(b.why, b.who);
    end if;
    delete from public.owned_items
      where (user_id, item_id) in ((t.from_id, t.give), (t.to_id, t.want));
    insert into public.owned_items (user_id, item_id, source)
      values (t.to_id, t.give, 'trade'), (t.from_id, t.want, 'trade');
  end if;
  update public.trades set state = case when p_yes then 'yes' else 'no' end, closed_at = now()
    where id = p_id returning * into t;
  return public.trade_json(t, uid);
exception when unique_violation then
  -- A gift of the same thing landed first (give_item takes only the giver's wallet). Asked
  -- again, now that it is here, to say whose thing.
  b := public.trade_block(t.from_id, t.to_id, t.give, t.want);
  perform public.trade_refuse(coalesce(b.why, 'owned'), b.who);
end;
$$;

-- Takes your offer back. It doesn't give the try back.
create function public.withdraw_trade(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  t public.trades;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into t from public.trades where id = p_id and from_id = uid for update;
  if not found or t.state not in ('open', 'back') then
    perform public.trade_refuse('closed');
  end if;
  -- One that ran out is back already.
  if t.state = 'open' and t.at > now() - interval '7 days' then
    update public.trades set state = 'back', closed_at = now() where id = p_id returning * into t;
  end if;
  return public.trade_json(t, uid);
end;
$$;

revoke execute on function
  public.trade_things(uuid), public.offer_trade(uuid, text, text, uuid), public.my_trades(),
  public.answer_trade(uuid, boolean), public.withdraw_trade(uuid)
  from public, anon;
grant execute on function
  public.trade_things(uuid), public.offer_trade(uuid, text, text, uuid), public.my_trades(),
  public.answer_trade(uuid, boolean), public.withdraw_trade(uuid)
  to authenticated;

-- As before (20270120000000), but a thing that came by trade adds nothing: passed round, it
-- would make several houses cozier. What was held stays held (cozy.ts counts the same way).
create or replace function public.home_hold() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.held := (
    select coalesce(array_agg(distinct x order by x), '{}')
    from (
      select unnest(new.held) as x
      union all
      select h from unnest(public.home_held_of(new.layout)) h
      where not exists (
        select 1 from public.owned_items o
        where o.user_id = new.user_id and o.item_id = replace(h, ':', '-')
          and o.source = 'trade')) s);
  return new;
end;
$$;
