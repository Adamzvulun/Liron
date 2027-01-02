-- Waymark: the grand furniture is for sale (#1909, ADR 0079). Applies to dev on merge and to prod
-- on release (ADR 0018). The live app keeps working: market_today() says one thing more, and
-- buy_item() sells more. Both keep their grants.
--
-- A `treasure` is sold every day, to everyone, at its price. It can be owned once, so the same
-- call again is refused and takes nothing: no key is needed. `give_item` still refuses one.

-- As before (20270410000000), with the rare things: dearest first.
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
          'affordable', coalesce(w.gold, 0) >= i.price)
        order by s.n)
      from unnest(public.market_stock(today)) with ordinality as s(id, n)
      join public.items i on i.id = s.id), '[]'::jsonb),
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

-- As before (20261113000000), and a treasure on any day.
create or replace function public.buy_item(p_item text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  it public.items%rowtype;
  w public.wallets%rowtype;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into it from public.items where id = p_item;
  if it.kind is distinct from 'treasure'
     and (p_item = any (public.market_stock(public.player_today()))) is not true then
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
  if w.gold < it.price then
    raise exception 'too little gold' using errcode = '22023';
  end if;

  if it.kind = 'functional' then
    update public.wallets set gold = gold - it.price, streak_shields = streak_shields + 1
      where user_id = uid returning * into w;
  else
    insert into public.owned_items (user_id, item_id, source) values (uid, it.id, 'market');
    update public.wallets set gold = gold - it.price where user_id = uid returning * into w;
  end if;
  return jsonb_build_object('item', it.id, 'wallet',
    jsonb_build_object('gold', w.gold, 'gems', w.gems, 'streak_shields', w.streak_shields));
end;
$$;
