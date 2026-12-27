-- Waymark: a saved state is written only if it was built on the one the database holds (#1698).
-- Additive: save_session and save_subject_state don't change, for pages still open. The column has
-- no default, so no player's row is rewritten; it locks the table only to note the column.

-- The mark of the save that wrote the state. Null: no state yet, or one from before this column.
alter table public.subject_progress add column save_id uuid;

-- A state written without a new mark gets one, so live pages and the keeper's tools are noticed.
-- A state emptied by a reset gets one too: '{}' with a mark is not the '{}' of a new player.
create function public.subject_progress_mark() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.state <> '{}'::jsonb and new.save_id is null then
      new.save_id := gen_random_uuid();
    end if;
  elsif new.state is distinct from old.state and new.save_id is not distinct from old.save_id then
    new.save_id := gen_random_uuid();
  end if;
  return new;
end;
$$;
revoke execute on function public.subject_progress_mark() from public, anon, authenticated;
create trigger subject_progress_mark before insert or update on public.subject_progress
  for each row execute function public.subject_progress_mark();

-- For the two functions below. Takes the wallet's lock, as save_session does, then the progress
-- row's, and says whether a state built on one of `p_on` may be written. A null in `p_on` stands
-- for a state without a mark.
create function public.lock_save(
  p_on uuid[], p_subject text, p_write boolean, out mark uuid, out takes boolean
)
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  perform public.require_subject(p_subject);
  if cardinality(p_on) > 1000 then
    raise exception 'p_on holds at most 1000 marks' using errcode = '22023';
  end if;
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  perform 1 from public.wallets where user_id = uid for update;
  -- A row to lock, also on a first save.
  if p_write then
    insert into public.subject_progress (user_id, subject_id) values (uid, p_subject)
      on conflict do nothing;
  end if;
  select sp.save_id,
      coalesce(sp.save_id = any (p_on), false)
      or (sp.save_id is null
        and (sp.state = '{}'::jsonb or array_position(p_on, null) is not null))
    into mark, takes
    from public.subject_progress sp
    where sp.user_id = uid and sp.subject_id = p_subject
    for update;
end;
$$;
revoke execute on function public.lock_save(uuid[], text, boolean)
  from public, anon, authenticated;

create function public.save_state_on(p_on uuid[], p_subject text, p_save uuid, p_state jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l record;
  kept boolean;
begin
  if p_save is null or p_state is null then
    raise exception 'a save id and a state are required' using errcode = '22023';
  end if;
  select * into l from public.lock_save(p_on, p_subject, true);
  -- The same save again, its answer lost.
  kept := coalesce(l.mark = p_save, false);
  if not kept and l.takes then
    perform public.save_subject_state(p_subject, p_state);
    update public.subject_progress set save_id = p_save
      where user_id = auth.uid() and subject_id = p_subject;
    kept := true;
  end if;
  return jsonb_build_object(
    'state_kept', kept, 'save_id', case when kept then p_save else l.mark end);
end;
$$;

create function public.save_session_on(
  p_on uuid[],
  p_subject text,
  p_session uuid,
  p_state jsonb,
  p_reviews jsonb,
  p_results jsonb,
  p_xp integer,
  p_minutes integer,
  p_events jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  l record;
  reviews jsonb := p_reviews;
  results jsonb := p_results;
  learners jsonb;
  answer jsonb;
  mark uuid;
begin
  select * into l from public.lock_save(p_on, p_subject, p_state is not null);

  -- An answer older than one stored for its item moves nothing. Compared before this session is
  -- applied, so several answers to one item within it all count. Anything that isn't a list of at
  -- most 200 goes on as it is, for save_session to refuse.
  -- A stored time still in the future (a fast clock) doesn't count as later.
  -- shortcut: "older" is by the devices' clocks, as the stored times are.
  if jsonb_typeof(reviews) = 'array' and jsonb_array_length(reviews) <= 200 then
    select coalesce(jsonb_agg(x.value order by x.i), '[]'::jsonb) into reviews
      from jsonb_array_elements(p_reviews) with ordinality as x (value, i)
      where not exists (
        select 1 from public.review_log g
        where g.user_id = uid and g.subject_id = p_subject and g.item_id = x.value->>'item'
          and g.reviewed_at > (x.value->>'reviewed_at')::timestamptz and g.reviewed_at <= now());
  end if;
  if jsonb_typeof(results) = 'array' and jsonb_array_length(results) <= 200 then
    select coalesce(jsonb_agg(x.value order by x.i), '[]'::jsonb) into results
      from jsonb_array_elements(p_results) with ordinality as x (value, i)
      where not exists (
        select 1 from public.item_ratings g
        where g.user_id = uid and g.subject_id = p_subject and g.skill = x.value->>'skill'
          and g.item_id = x.value->>'item'
          and g.rated_at > (x.value->>'rated_at')::timestamptz and g.rated_at <= now());
    -- The learner's rating is one per skill, so another item's late result would move it too. The
    -- late result still counts for its own item and the log; a learner rating made after all of
    -- this session's for that skill is put back below, because the late one was worked out without it.
    select jsonb_agg(to_jsonb(s)) into learners
      from public.skill_ratings s
      where s.user_id = uid and s.subject_id = p_subject and s.rated_at <= now()
        and s.rated_at > (
          select max((x.value->>'rated_at')::timestamptz)
          from jsonb_array_elements(results) as x (value)
          where x.value->>'skill' = s.skill);
  end if;

  answer := public.save_session(p_subject, p_session, case when l.takes then p_state end,
    reviews, results, p_xp, p_minutes, p_events);

  update public.skill_ratings s
    set rating = k.rating, rd = k.rd, volatility = k.volatility, games = k.games,
      rated_at = k.rated_at
    from jsonb_populate_recordset(null::public.skill_ratings, learners) k
    where s.user_id = uid and s.subject_id = p_subject and s.skill = k.skill;

  if p_state is not null and l.takes and not (answer->>'duplicate')::boolean then
    update public.subject_progress set save_id = p_session
      where user_id = uid and subject_id = p_subject;
  end if;
  select sp.save_id into mark from public.subject_progress sp
    where sp.user_id = uid and sp.subject_id = p_subject;
  -- For a session sent again too: kept if the stored state is still this session's.
  return answer || jsonb_build_object(
    'state_kept', case when p_state is not null then coalesce(mark = p_session, false) end,
    'save_id', mark);
end;
$$;

revoke execute on function public.save_state_on(uuid[], text, uuid, jsonb),
  public.save_session_on(uuid[], text, uuid, jsonb, jsonb, jsonb, integer, integer, jsonb)
  from public, anon;
grant execute on function public.save_state_on(uuid[], text, uuid, jsonb),
  public.save_session_on(uuid[], text, uuid, jsonb, jsonb, jsonb, integer, integer, jsonb)
  to authenticated;
