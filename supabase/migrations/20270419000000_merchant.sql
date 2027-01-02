-- Waymark: the merchant at the Market (#1949, ADR 0079). Applies to dev on merge and to prod on
-- release (ADR 0018). The live app keeps working: a new table and new functions.
--
-- One of your things for one of his of the same price, and a small fee in gold. One swap a day,
-- by your own day. What is free to go is trade_hold's rule (20270418000000). What comes from him
-- has the source 'trade', so it adds nothing to coziness either.

create table public.merchant_swaps (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  gave text not null references public.items (id),
  got text not null references public.items (id),
  fee integer not null check (fee > 0),
  at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.merchant_swaps enable row level security;
-- Each player reads their own swaps (the data download does); only swap_item writes.
create policy "own swaps: read" on public.merchant_swaps for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.merchant_swaps from anon, authenticated;
grant select on public.merchant_swaps to authenticated;

-- The fee for a thing of this price; null for a price he doesn't deal in. Data: the same in
-- content/core/merchant.json, and a test compares them.
create function public.merchant_fee(price integer) returns integer
language sql immutable set search_path = '' as $$
  select case price when 60 then 10 when 180 then 30 when 450 then 75 end
$$;

-- The kinds he deals in, named one by one: a new kind (the rare things) is not his by default.
create function public.merchant_kind(kind text) returns boolean
language sql immutable set search_path = '' as $$
  select kind in ('gear', 'color', 'furniture', 'style')
$$;

-- His three things of the day, dearest first: one of each price, picked by the date as the
-- Market's wares are, never one of those, never anything with a milestone.
create function public.merchant_stock(p_day date) returns text[]
language sql stable set search_path = '' as $$
  select array(
    select distinct on (i.price) i.id from public.items i
    where public.merchant_kind(i.kind) and i.milestone is null
      and public.merchant_fee(i.price) is not null
      -- A subquery, so the day's wares are worked out once and not for every item.
      and i.id not in (select unnest(public.market_stock(p_day)))
    order by i.price desc, md5(p_day::text || ':merchant:' || i.id))
$$;
revoke execute on function
  public.merchant_fee(integer), public.merchant_kind(text), public.merchant_stock(date)
  from public, anon, authenticated;

-- His stall today: what he brings, what of yours he could take (with why not right now), and
-- today's swap if there was one.
create function public.merchant_today() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  today := public.player_today();
  return jsonb_build_object(
    'day', today,
    'swapped', (
      select jsonb_build_object('gave', s.gave, 'got', s.got, 'fee', s.fee)
      from public.merchant_swaps s where s.user_id = uid and s.day = today),
    'things', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', i.id, 'price', i.price, 'fee', public.merchant_fee(i.price),
          'owned', exists (select 1 from public.owned_items o
                           where o.user_id = uid and o.item_id = i.id))
        order by s.n)
      from unnest(public.merchant_stock(today)) with ordinality as s(id, n)
      join public.items i on i.id = s.id), '[]'::jsonb),
    'mine', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'price', i.price, 'why', h.why)
        order by i.price desc, i.id)
      from public.owned_items o
      join public.items i on i.id = o.item_id,
      public.trade_hold(uid, o.item_id) h(why)
      where o.user_id = uid and (h.why is null or h.why in ('worn', 'placed'))
        and public.merchant_kind(i.kind) and public.merchant_fee(i.price) is not null),
      '[]'::jsonb));
end;
$$;

-- Gives him p_give for p_get and the fee. The same pair again on the same day answers the same
-- and takes nothing.
create function public.swap_item(p_give text, p_get text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
  w public.wallets%rowtype;
  s public.merchant_swaps%rowtype;
  mine public.items%rowtype;
  cost integer;
  why text;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- The wallet first (ADR 0079), then the room's lock (save_home), as answer_trade takes them.
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  select * into w from public.wallets where user_id = uid for update;
  perform pg_advisory_xact_lock(hashtext('home:' || uid::text));
  today := public.player_today();
  select * into s from public.merchant_swaps where user_id = uid and day = today;
  if found then
    if s.gave = p_give and s.got = p_get then
      return jsonb_build_object('gave', s.gave, 'got', s.got, 'fee', s.fee, 'gold', w.gold);
    end if;
    why := 'one-a-day';
  elsif not public.merchant_stock(today) @> array[p_get] then
    why := 'not-here';
  else
    select public.merchant_fee(i.price) into cost from public.items i where i.id = p_get;
    select * into mine from public.items where id = p_give;
    -- A shield and a rare thing are no price of his, whatever they cost.
    if mine.id is not null and (not public.merchant_kind(mine.kind)
        or public.merchant_fee(mine.price) is distinct from cost) then
      why := 'other-price';
    else
      why := coalesce(public.trade_hold(uid, p_give), case
        when exists (select 1 from public.owned_items
                     where user_id = uid and item_id = p_get) then 'owned'
        when w.gold < cost then 'gold'
      end);
    end if;
  end if;
  if why is null then
    delete from public.owned_items where user_id = uid and item_id = p_give;
    begin
      insert into public.owned_items (user_id, item_id, source) values (uid, p_get, 'trade');
    exception when unique_violation then
      -- A gift of it landed first (give_item takes only the giver's wallet).
      raise exception 'swap refused: owned' using errcode = 'P0001', hint = 'owned';
    end;
    update public.wallets set gold = gold - cost where user_id = uid returning * into w;
    insert into public.merchant_swaps (user_id, day, gave, got, fee)
      values (uid, today, p_give, p_get, cost);
    return jsonb_build_object('gave', p_give, 'got', p_get, 'fee', cost, 'gold', w.gold);
  end if;
  raise exception 'swap refused: %', why using errcode = 'P0001', hint = why;
end;
$$;

revoke execute on function public.merchant_today(), public.swap_item(text, text)
  from public, anon;
grant execute on function public.merchant_today(), public.swap_item(text, text) to authenticated;
