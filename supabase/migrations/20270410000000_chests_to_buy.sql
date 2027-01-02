-- Waymark: chests to buy (#1897, ADR 0079). Applies to dev on merge and to prod on release
-- (ADR 0018). The live app keeps working: new columns, a new function, and market_today() says
-- one thing more.

-- Prices are data (content/core/chests.json, copied here; a test keeps them equal). A kind with
-- no price isn't for sale.
alter table public.chest_drops
  add column price_gold integer check (price_gold > 0),
  add column price_gems integer check (price_gems > 0);
update public.chest_drops set price_gold = 60 where kind = 'wooden';
update public.chest_drops set price_gold = 180 where kind = 'brass';
update public.chest_drops set price_gems = 5 where kind = 'jeweled';

-- The player's day of the purchase; only a bought chest has one.
alter table public.chests add column bought_on date;
alter table public.chests drop constraint chests_source_check;
alter table public.chests add constraint chests_source_check
  check (source in ('contracts', 'trial', 'streak', 'milestone', 'market'));

-- How many chests the player can still buy on `today`.
create function public.chests_left(uid uuid, today date) returns integer
language sql stable set search_path = '' as $$
  select greatest(3 - count(*), 0)::integer from public.chests
    where user_id = uid and source = 'market' and bought_on = today
$$;
revoke execute on function public.chests_left(uuid, date) from public, anon, authenticated;

-- As before (20261113000000), with the chests for sale.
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
        from public.chest_drops d where coalesce(d.price_gold, d.price_gems) is not null)));
end;
$$;

-- Buys a chest and opens it in one call. p_key is the browser's for this try: the same key again
-- takes nothing. It answers nothing on purpose (ADR 0079, rule 4): PostgREST lets a caller filter
-- and cast an answer, and an error there rolls the purchase back. bought_chest() says what was in it.
create function public.buy_chest(p_kind text, p_key uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
  w public.wallets%rowtype;
  d public.chest_drops%rowtype;
  v_chest uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_key is null then
    raise exception 'not for sale' using errcode = '22023';
  end if;
  today := public.player_today();
  -- The wallet first (ADR 0079): the key, the day's count and the purse are read behind it.
  select * into w from public.wallets where user_id = uid for update;
  if exists (select 1 from public.chests
             where user_id = uid and source = 'market' and source_key = p_key::text) then
    return;
  end if;
  select * into d from public.chest_drops
    where kind = p_kind and coalesce(price_gold, price_gems) is not null;
  if not found then
    raise exception 'not for sale' using errcode = '22023';
  end if;
  if public.chests_left(uid, today) = 0 then
    raise exception 'enough for today' using errcode = '22023';
  end if;
  -- A new player may have no wallet row yet.
  if coalesce(w.gold, 0) < coalesce(d.price_gold, 0) then
    raise exception 'too little gold' using errcode = '22023';
  end if;
  if coalesce(w.gems, 0) < coalesce(d.price_gems, 0) then
    raise exception 'too few gems' using errcode = '22023';
  end if;
  update public.wallets set gold = gold - coalesce(d.price_gold, 0),
    gems = gems - coalesce(d.price_gems, 0)
    where user_id = uid;
  -- The id, which seeds the roll, is made here: after the price, and never sent before.
  insert into public.chests (user_id, kind, source, source_key, bought_on)
    values (uid, d.kind, 'market', p_key::text, today)
    returning id into v_chest;
  perform public.open_chest(v_chest);
end;
$$;
revoke execute on function public.buy_chest(text, uuid) from public, anon;
grant execute on function public.buy_chest(text, uuid) to authenticated;

-- What was in the caller's bought chest with that key, as open_chest answers for an opened one,
-- with the wallet now and how many are left today. Null for a key that bought nothing. It changes
-- nothing.
create function public.bought_chest(p_key uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return (
    select c.contents || jsonb_build_object(
        'already_open', true,
        'wallet', jsonb_build_object('gold', w.gold, 'gems', w.gems,
                                     'streak_shields', w.streak_shields),
        'left', public.chests_left(uid, public.player_today()))
      from public.chests c join public.wallets w on w.user_id = c.user_id
      where c.user_id = uid and c.source = 'market' and c.source_key = p_key::text);
end;
$$;
revoke execute on function public.bought_chest(uuid) from public, anon;
grant execute on function public.bought_chest(uuid) to authenticated;
