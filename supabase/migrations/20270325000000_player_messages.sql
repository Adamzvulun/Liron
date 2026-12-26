-- Waymark: messages from players to the keeper (#1514). Applies to dev on merge and to prod on
-- release.
--
-- Only functions reach the table (RLS on, no policy, no grants): a player sends and reads their own,
-- the keeper (aal2) reads, answers and deletes. The words are never copied into the action log.
-- A message is 5 a player and 100 for the site in a rolling 24 hours, counted from the rows, so a
-- deleted one frees its place.

create table public.player_messages (
  id uuid primary key,
  player_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('bug', 'idea', 'other')),
  -- btrim alone takes off only spaces.
  body text not null check (char_length(btrim(body, E' \t\n\r\f')) between 1 and 1000),
  place text not null,
  version text not null,
  user_agent text not null,
  screen text not null,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  answer text check (char_length(answer) <= 500)
);
alter table public.player_messages enable row level security;
revoke all on public.player_messages from anon, authenticated;

create function public.send_message(
  p_id uuid, p_kind text, p_body text, p_place text, p_version text, p_user_agent text, p_screen text
) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  owner uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- One lock for all: the site's cap counts everyone's rows. A repeat waits for the first here.
  perform pg_advisory_xact_lock(hashtext('player_messages'));
  select player_id into owner from public.player_messages where id = p_id;
  if owner = uid then
    return 'ok';
  elsif owner is not null then
    raise exception 'id already used' using errcode = '23505';
  end if;
  if (select count(*) from public.player_messages
       where player_id = uid and created_at > now() - interval '24 hours') >= 5 then
    return 'limit';
  end if;
  if (select count(*) from public.player_messages
       where created_at > now() - interval '24 hours') >= 100 then
    return 'full';
  end if;
  insert into public.player_messages (id, player_id, kind, body, place, version, user_agent, screen)
  values (
    p_id,
    uid,
    p_kind,
    -- Stored trimmed, so blank padding can't make a huge row pass the length check.
    btrim(p_body, E' \t\n\r\f'),
    left(coalesce(p_place, ''), 60),
    left(coalesce(p_version, ''), 32),
    left(coalesce(p_user_agent, ''), 300),
    left(coalesce(p_screen, ''), 20)
  );
  return 'ok';
end;
$$;
revoke execute on function public.send_message(uuid, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.send_message(uuid, text, text, text, text, text, text)
  to authenticated;

-- shortcut: the API cuts a list at 1,000 rows, 200 days at a player's cap; page it if one gets there.
create function public.my_messages()
returns table (
  id uuid, kind text, body text, place text, version text, user_agent text, screen text,
  created_at timestamptz, closed_at timestamptz, answer text
)
language sql stable security definer set search_path = '' as $$
  select m.id, m.kind, m.body, m.place, m.version, m.user_agent, m.screen,
         m.created_at, m.closed_at, m.answer
    from public.player_messages m
   where m.player_id = auth.uid()
   order by m.created_at desc
$$;
revoke execute on function public.my_messages() from public, anon;
grant execute on function public.my_messages() to authenticated;

create function public.admin_messages()
returns table (
  id uuid, kind text, body text, place text, version text, user_agent text, screen text,
  created_at timestamptz, closed_at timestamptz, answer text, name text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
    select m.id, m.kind, m.body, m.place, m.version, m.user_agent, m.screen,
           m.created_at, m.closed_at, m.answer, p.display_name
      from public.player_messages m
      left join public.profiles p on p.id = m.player_id
     order by m.closed_at is not null, m.created_at desc;
end;
$$;
revoke execute on function public.admin_messages() from public, anon;
grant execute on function public.admin_messages() to authenticated;

create function public.admin_close_message(p_id uuid, p_answer text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  sender uuid;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  update public.player_messages
     set closed_at = coalesce(closed_at, now()),
         answer = nullif(btrim(p_answer, E' \t\n\r\f'), '')
   where id = p_id
   returning player_id into sender;
  if sender is null then
    raise exception 'no such message' using errcode = 'P0002';
  end if;
  perform public.admin_log('close_message', sender);
end;
$$;
revoke execute on function public.admin_close_message(uuid, text) from public, anon;
grant execute on function public.admin_close_message(uuid, text) to authenticated;

create function public.admin_delete_message(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  sender uuid;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  delete from public.player_messages where id = p_id returning player_id into sender;
  if sender is null then
    raise exception 'no such message' using errcode = 'P0002';
  end if;
  perform public.admin_log('delete_message', sender);
end;
$$;
revoke execute on function public.admin_delete_message(uuid) from public, anon;
grant execute on function public.admin_delete_message(uuid) to authenticated;
