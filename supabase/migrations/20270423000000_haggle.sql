-- Waymark: Haggle (#1961, ADR 0079). Applies to dev on merge and to prod on release (ADR 0018).
-- The live app keeps working: a new table and new functions, market_today() says a little more,
-- and buy_item() called with the ware alone answers and refuses as before.

-- One row per player and day. Written only by the functions.
create table public.haggles (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  -- The browser's key for the try.
  key uuid not null,
  item_id text not null references public.items (id),
  won boolean not null,
  -- The lower price bought its one thing.
  used boolean not null default false,
  primary key (user_id, day),
  unique (user_id, key)
);
alter table public.haggles enable row level security;
create policy "own haggles: read" on public.haggles for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.haggles from anon, authenticated;
grant select on public.haggles to authenticated;

-- How many prices he says, how many of them win, and the percent off
-- (content/core/haggle.json).
create function public.haggle_rules(out prices integer, out need integer, out off integer)
language sql immutable set search_path = '' as $$ select 5, 3, 20 $$;
revoke execute on function public.haggle_rules() from public, anon, authenticated;

create function public.haggled_price(price integer) returns integer
language sql immutable set search_path = '' as $$
  select price * (100 - r.off) / 100 from public.haggle_rules() r
$$;
revoke execute on function public.haggled_price(integer) from public, anon, authenticated;

-- What a ware costs this player on `today`. The one rule for what is shown and what is taken.
create function public.ware_price(uid uuid, today date, item text) returns integer
language sql stable set search_path = '' as $$
  select case when exists (select 1 from public.haggles h
                           where h.user_id = uid and h.day = today and h.item_id = i.id
                             and h.won and not h.used)
              then public.haggled_price(i.price) else i.price end
  from public.items i where i.id = item
$$;
revoke execute on function public.ware_price(uuid, date, text) from public, anon, authenticated;

-- One haggle a day over one of today’s wares. The browser says how many prices were caught.
-- The same key again answers the same and changes nothing. Nothing is rolled, so the call may
-- answer (ADR 0079).
create function public.finish_haggle(p_key uuid, p_item text, p_caught integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
  r record;
  h public.haggles%rowtype;
  it public.items%rowtype;
  w public.wallets%rowtype;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into r from public.haggle_rules();
  if p_key is null or (p_caught between 0 and r.prices) is not true then
    raise exception 'no such haggle' using errcode = '22023';
  end if;
  -- The wallet first (ADR 0079). A new player has none yet, and two tabs need a row to queue on.
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  select * into w from public.wallets where user_id = uid for update;
  select * into h from public.haggles where user_id = uid and key = p_key;
  if not found then
    today := public.player_today();
    if exists (select 1 from public.haggles where user_id = uid and day = today) then
      raise exception 'haggled today' using errcode = '22023';
    end if;
    if (p_item = any (public.market_stock(today))) is not true then
      raise exception 'not for sale today' using errcode = '22023';
    end if;
    select * into it from public.items where id = p_item;
    if (case when it.kind = 'functional' then w.streak_shields >= 2
             else exists (select 1 from public.owned_items
                          where user_id = uid and item_id = it.id) end) then
      raise exception 'already owned' using errcode = '22023';
    end if;
    insert into public.haggles (user_id, day, key, item_id, won)
      values (uid, today, p_key, it.id, p_caught >= r.need)
      returning * into h;
  end if;
  return jsonb_build_object('item', h.item_id, 'won', h.won,
    'now', case when h.won then
      (select public.haggled_price(price) from public.items where id = h.item_id) end);
end;
$$;
revoke execute on function public.finish_haggle(uuid, text, integer) from public, anon;
grant execute on function public.finish_haggle(uuid, text, integer) to authenticated;

-- As before (20270412000000), with the haggle: its rules and today’s, and `now` beside the price
-- of the ware that was won.
create or replace function public.market_today() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
  w public.wallets%rowtype;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  today := public.player_today();
  select * into w from public.wallets where user_id = uid;
  return jsonb_build_object(
    'day', today,
    'wares', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', i.id, 'kind', i.kind, 'slot', i.slot, 'rarity', i.rarity, 'price', i.price,
          'owned', case when i.kind = 'functional' then coalesce(w.streak_shields, 0) >= 2
                        else exists (select 1 from public.owned_items o
                                     where o.user_id = uid and o.item_id = i.id) end,
          'affordable', coalesce(w.gold, 0) >= c.cost)
          || case when c.cost < i.price then jsonb_build_object('now', c.cost) else '{}' end
        order by s.n)
      from unnest(public.market_stock(today)) with ordinality as s(id, n)
      join public.items i on i.id = s.id
      cross join lateral (select public.ware_price(uid, today, i.id) as cost) c), '[]'::jsonb),
    'haggle', (
      select jsonb_build_object('prices', r.prices, 'need', r.need, 'off', r.off, 'done', (
        select jsonb_build_object('item', h.item_id, 'won', h.won)
        from public.haggles h where h.user_id = uid and h.day = today))
      from public.haggle_rules() r),
    'chests', jsonb_build_object(
      'left', public.chests_left(uid, today),
      'kinds', (
        select jsonb_agg(jsonb_build_object(
            'kind', d.kind, 'gold', coalesce(d.price_gold, 0), 'gems', coalesce(d.price_gems, 0))
          order by coalesce(d.price_gems, 0), d.price_gold)
        from public.chest_drops d where coalesce(d.price_gold, d.price_gems) is not null)),
    'rare', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', i.id, 'kind', i.kind, 'slot', i.slot, 'rarity', i.rarity, 'price', i.price,
          'owned', exists (select 1 from public.owned_items o
                           where o.user_id = uid and o.item_id = i.id),
          'affordable', coalesce(w.gold, 0) >= i.price)
        order by i.price desc, i.id)
      from public.items i where i.kind = 'treasure'), '[]'::jsonb));
end;
$$;

-- As before (20270412000000), at the price market_today() shows; a lower price buys once.
-- `p_price` is the price the player was shown: a ware that costs more by now (the lower price
-- was used elsewhere, or the day is over) is refused. Dropped first: with both signatures a call
-- with the ware alone would have two to choose from.
drop function public.buy_item(text);
create function public.buy_item(p_item text, p_price integer default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
  cost integer;
  it public.items%rowtype;
  w public.wallets%rowtype;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  today := public.player_today();
  select * into it from public.items where id = p_item;
  if it.kind is distinct from 'treasure'
     and (p_item = any (public.market_stock(today))) is not true then
    raise exception 'not for sale today' using errcode = '22023';
  end if;
  select * into w from public.wallets where user_id = uid for update;
  if not found then
    raise exception 'too little gold' using errcode = '22023';
  end if;
  if it.kind = 'functional' then
    if w.streak_shields >= 2 then
      raise exception 'already owned' using errcode = '22023';
    end if;
  elsif exists (select 1 from public.owned_items where user_id = uid and item_id = it.id) then
    raise exception 'already owned' using errcode = '22023';
  end if;
  -- Read behind the lock: of two buys at once, only the first finds the lower price unused.
  cost := public.ware_price(uid, today, it.id);
  if cost > p_price then
    raise exception 'price changed' using errcode = '22023';
  end if;
  if w.gold < cost then
    raise exception 'too little gold' using errcode = '22023';
  end if;

  if it.kind = 'functional' then
    update public.wallets set gold = gold - cost, streak_shields = streak_shields + 1
      where user_id = uid returning * into w;
  else
    insert into public.owned_items (user_id, item_id, source) values (uid, it.id, 'market');
    update public.wallets set gold = gold - cost where user_id = uid returning * into w;
  end if;
  update public.haggles set used = true
    where user_id = uid and day = today and item_id = it.id and won and not used;
  return jsonb_build_object('item', it.id, 'wallet',
    jsonb_build_object('gold', w.gold, 'gems', w.gems, 'streak_shields', w.streak_shields));
end;
$$;
revoke execute on function public.buy_item(text, integer) from public, anon;
grant execute on function public.buy_item(text, integer) to authenticated;
