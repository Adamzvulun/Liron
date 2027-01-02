-- Waymark: five rare things to wear (#1955). Applies to dev on merge and to prod on release
-- (ADR 0018). The live app keeps working: it widens one check and adds rows, and deletes nothing.
--
-- They are `treasure`s with a slot. `market_stock` and `chest_item` pick by kind and
-- `give_item` gives only what is on the day's stall, so none of the three hands one out
-- (ADR 0079). Nothing sells them yet.

-- Gear has a slot, a treasure may (a piece of furniture has none), nothing else does.
alter table public.items drop constraint items_check;
alter table public.items add constraint items_check
  check (case kind
    when 'gear' then slot is not null
    when 'treasure' then true
    else slot is null
  end);

insert into public.items (id, kind, slot, rarity, price, milestone) values
  ('thobe', 'treasure', 'torso', 'epic', 2500, null),
  ('star-coat', 'treasure', 'torso', 'epic', 1800, null),
  ('field-radio', 'treasure', 'back', 'epic', 1500, null),
  ('parasol', 'treasure', 'hand', 'epic', 1000, null),
  ('inlaid-drum', 'treasure', 'hand', 'epic', 1000, null);
