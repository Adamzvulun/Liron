-- Waymark: eight grand pieces of furniture (#1908). Applies to dev on merge and to prod on release
-- (ADR 0018). The live app keeps working: it adds rows and widens two checks, and deletes nothing.
--
-- Their item kind is new, `treasure`: `market_stock` and `chest_item` pick by kind, and
-- `give_item` gives only what is on the day's stall, so none of the three hands one out
-- (ADR 0079). Nothing sells them yet.

alter table public.items drop constraint items_kind_check;
alter table public.items add constraint items_kind_check
  check (kind in ('gear', 'color', 'functional', 'furniture', 'style', 'treasure'));

insert into public.items (id, kind, slot, rarity, price, milestone) values
  ('home-fountain', 'treasure', null, 'epic', 3000, null),
  ('home-canopy-bed', 'treasure', null, 'epic', 2500, null),
  ('home-divan', 'treasure', null, 'epic', 2000, null),
  ('home-pearl-cabinet', 'treasure', null, 'epic', 1800, null),
  ('home-lamp-tree', 'treasure', null, 'epic', 1500, null),
  ('home-screen', 'treasure', null, 'epic', 1200, null),
  ('home-lemon-tree', 'treasure', null, 'epic', 1000, null),
  ('home-loom', 'treasure', null, 'epic', 1000, null);

-- A floor piece may now cover 5 × 4 (the divan is 5 wide, the canopy bed 4).
alter table public.home_pieces drop constraint home_pieces_check1;
alter table public.home_pieces add constraint home_pieces_check1
  check (place <> 'floor' or (w <= 5 and d <= 4));

insert into public.home_pieces (id, place, w, d, does, starter) values
  ('home-fountain', 'floor', 3, 3, 'look', false),
  ('home-canopy-bed', 'floor', 4, 4, 'sit', false),
  ('home-divan', 'floor', 5, 3, 'sit', false),
  ('home-pearl-cabinet', 'floor', 3, 1, 'look', false),
  ('home-lamp-tree', 'floor', 1, 1, 'light', false),
  ('home-screen', 'floor', 3, 1, 'look', false),
  ('home-lemon-tree', 'floor', 2, 2, 'look', false),
  ('home-loom', 'floor', 3, 1, 'look', false);
