-- Waymark: one set of room rules for the app and the database (#1029, ADR 0069). Applies to dev on
-- merge and to prod on release (ADR 0018).
--
-- The room and the roof say 18 × 13 as home_refusal already allowed, each wall place says which
-- wall it is on and its square along it, and what hangs there is used from the first free square
-- straight out, as the app has it (layout.ts, standCells). The starter cupboard moves to column
-- 14. Nothing saved is rewritten, and reading a saved room checks nothing. Replacing a function
-- keeps who may run it (none of these: only the functions players call use them).

create or replace function public.home_room() returns jsonb language sql immutable as $$
  select '{"cols":18,"rows":13,"door":[0,4],"caps":{"floor":20,"wall":6},"slots":[{"slot":0,"wall":"left","square":2},{"slot":1,"wall":"left","square":1},{"slot":2,"wall":"left","square":0},{"slot":3,"wall":"right","square":9},{"slot":4,"wall":"right","square":10},{"slot":5,"wall":"right","square":11}],"wallpapers":["plaster"],"floors":["planks"]}'::jsonb
$$;

create or replace function public.home_roof() returns jsonb language sql immutable as $$
  select '{"cols":18,"rows":13,"door":[0,4],"caps":{"floor":20,"wall":6},"slots":[{"slot":0,"wall":"left","square":2},{"slot":1,"wall":"left","square":1},{"slot":2,"wall":"left","square":0},{"slot":3,"wall":"right","square":9},{"slot":4,"wall":"right","square":10},{"slot":5,"wall":"right","square":11}],"wallpapers":["lime"],"floors":["slabs"]}'::jsonb
$$;

create or replace function public.home_starter() returns jsonb language sql immutable as $$
  select '{"v":1,"wallpaper":"plaster","floor":"planks","pieces":[{"id":"home:bed","at":[0,0],"facing":"right"},{"id":"home:rug","at":[4,2],"facing":"right"},{"id":"home:desk","at":[8,0],"facing":"right"},{"id":"home:cupboard","at":[13,0],"facing":"left"},{"id":"home:chest","at":[9,3],"facing":"left"},{"id":"home:picture","slot":0},{"id":"home:lantern","slot":1},{"id":"home:letterbox","slot":2},{"id":"home:shelf","slot":3}]}'::jsonb
$$;

-- As before (20270114000000), but a piece stays on one wall rather than in one zone.
create or replace function public.home_slots_of(room jsonb, s integer, w integer) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  first jsonb;
  this jsonb;
  out jsonb := '[]'::jsonb;
begin
  select e into first from jsonb_array_elements(room -> 'slots') e where (e ->> 'slot')::int = s;
  if first is null then
    return null;
  end if;
  for i in 0 .. w - 1 loop
    this := null;
    select e into this from jsonb_array_elements(room -> 'slots') e
    where (e ->> 'slot')::int = s + i;
    if this is null or this ->> 'wall' <> first ->> 'wall' then
      return null;
    end if;
    out := out || jsonb_build_array(this);
  end loop;
  return out;
end;
$$;

-- As before (20270322000000), but for the size, read from the room again, and the wall rule.
create or replace function public.home_refusal(uid uuid, l jsonb, p_room text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  room constant jsonb := case p_room when 'roof' then public.home_roof() else public.home_room() end;
  cols constant int := (room ->> 'cols')::int;
  nrows constant int := (room ->> 'rows')::int;
  door constant text := (room -> 'door' ->> 0) || ',' || (room -> 'door' ->> 1);
  p jsonb;
  def public.home_pieces;
  seen text[] := '{}';
  covered jsonb := '{}'::jsonb;
  rugs jsonb := '{}'::jsonb;
  slots jsonb := '{}'::jsonb;
  hung jsonb;
  sl jsonb;
  n_floor int := 0;
  n_wall int := 0;
  x int;
  y int;
  k text;
  other text;
  panel text;
  reach jsonb;
  todo text[];
  cell text;
  cx int;
  cy int;
  ok boolean;
  c jsonb;
begin
  if not public.home_shape_ok(l) then
    raise exception 'bad layout' using errcode = '22023';
  end if;
  if not ((room -> 'wallpapers') ? (l ->> 'wallpaper') or (p_room = 'home' and exists (
      select 1 from public.owned_items o
      where o.user_id = uid and o.item_id = 'wallpaper-' || (l ->> 'wallpaper'))))
    or not ((room -> 'floors') ? (l ->> 'floor') or (p_room = 'home' and exists (
      select 1 from public.owned_items o
      where o.user_id = uid and o.item_id = 'floor-' || (l ->> 'floor')))) then
    return jsonb_build_object('why', 'style');
  end if;
  for p in select * from jsonb_array_elements(l -> 'pieces') loop
    def := null;
    select * into def from public.home_pieces h
    where h.id = p ->> 'id'
      and ((h.starter and p_room = 'home') or exists (
        select 1 from public.owned_items o where o.user_id = uid and o.item_id = h.id));
    if def.id is null then
      return jsonb_build_object('why', 'unknown', 'id', p ->> 'id');
    end if;
    if def.id = any (seen) then
      return jsonb_build_object('why', 'twice', 'id', def.id);
    end if;
    seen := seen || def.id;
    if exists (
      select 1 from public.homes o, jsonb_array_elements(o.layout -> 'pieces') e
      where o.user_id = uid and o.room <> p_room and e ->> 'id' = def.id) then
      return jsonb_build_object('why', 'elsewhere', 'id', def.id);
    end if;
    if (p ? 'at') <> (def.place <> 'wall') then
      return jsonb_build_object('why', 'wrong-place', 'id', def.id);
    end if;
    if not p ? 'at' then
      n_wall := n_wall + 1;
      hung := public.home_slots_of(room, (p ->> 'slot')::int, def.w);
      if hung is null then
        return jsonb_build_object('why', 'slot', 'id', def.id);
      end if;
      for sl in select * from jsonb_array_elements(hung) loop
        other := slots ->> (sl ->> 'slot');
        if other is not null then
          return jsonb_build_object('why', 'slot-taken', 'id', def.id, 'with', other);
        end if;
        slots := slots || jsonb_build_object(sl ->> 'slot', def.id);
      end loop;
      continue;
    end if;
    n_floor := n_floor + 1;
    x := (p -> 'at' ->> 0)::int;
    y := (p -> 'at' ->> 1)::int;
    if x + def.w > cols or y + def.d > nrows then
      return jsonb_build_object('why', 'off-floor', 'id', def.id);
    end if;
    for dy in 0 .. def.d - 1 loop
      for dx in 0 .. def.w - 1 loop
        k := (x + dx) || ',' || (y + dy);
        other := case when def.place = 'rug' then rugs ->> k else covered ->> k end;
        if other is not null then
          return jsonb_build_object('why', 'overlap', 'id', def.id, 'with', other);
        end if;
        if def.place = 'floor' and k = door then
          return jsonb_build_object('why', 'on-door', 'id', def.id);
        end if;
        if def.place = 'rug' then
          rugs := rugs || jsonb_build_object(k, def.id);
        else
          covered := covered || jsonb_build_object(k, def.id);
        end if;
      end loop;
    end loop;
  end loop;
  if n_floor > (room -> 'caps' ->> 'floor')::int then
    return jsonb_build_object('why', 'too-many', 'place', 'floor');
  end if;
  if n_wall > (room -> 'caps' ->> 'wall')::int then
    return jsonb_build_object('why', 'too-many', 'place', 'wall');
  end if;
  if p_room = 'home' then
    foreach panel in array array['wardrobe', 'trophies', 'ledger', 'fellowship'] loop
      if not exists (
        select 1 from public.home_pieces h
        where h.id = any (seen) and h.does = panel) then
        return jsonb_build_object('why', 'panel-missing', 'does', panel);
      end if;
    end loop;
  end if;

  -- The way from the door must reach every piece that does something (§6).
  reach := jsonb_build_object(door, true);
  todo := array[door];
  while cardinality(todo) > 0 loop
    cell := todo[cardinality(todo)];
    todo := todo[1 : cardinality(todo) - 1];
    cx := split_part(cell, ',', 1)::int;
    cy := split_part(cell, ',', 2)::int;
    for c in select * from jsonb_array_elements('[[0,-1],[1,0],[0,1],[-1,0]]'::jsonb) loop
      x := cx + (c ->> 0)::int;
      y := cy + (c ->> 1)::int;
      k := x || ',' || y;
      if x < 0 or y < 0 or x >= cols or y >= nrows or covered ? k or reach ? k then
        continue;
      end if;
      reach := reach || jsonb_build_object(k, true);
      todo := todo || k;
    end loop;
  end loop;

  for p in select * from jsonb_array_elements(l -> 'pieces') loop
    select * into def from public.home_pieces h where h.id = p ->> 'id';
    if def.does = 'look' or def.place = 'rug' then
      continue;
    end if;
    ok := false;
    if p ? 'at' then
      x := (p -> 'at' ->> 0)::int;
      y := (p -> 'at' ->> 1)::int;
      for cy in y - 1 .. y + def.d loop
        for cx in x - 1 .. x + def.w loop
          if (cx between x and x + def.w - 1) = (cy between y and y + def.d - 1) then
            continue;
          end if;
          if reach ? (cx || ',' || cy) then
            ok := true;
          end if;
        end loop;
      end loop;
    else
      -- The first free square straight out from each wall place it covers: along its row from
      -- the left wall, down its column from the right.
      for sl in select * from jsonb_array_elements(
        public.home_slots_of(room, (p ->> 'slot')::int, def.w)) loop
        for far in 0 .. (case sl ->> 'wall' when 'left' then cols else nrows end) - 1 loop
          k := case sl ->> 'wall'
            when 'left' then far || ',' || (sl ->> 'square')
            else (sl ->> 'square') || ',' || far
          end;
          if not covered ? k then
            if reach ? k then
              ok := true;
            end if;
            exit;
          end if;
        end loop;
      end loop;
    end if;
    if not ok then
      return jsonb_build_object('why', 'cut-off', 'id', def.id);
    end if;
  end loop;
  return null;
end;
$$;
