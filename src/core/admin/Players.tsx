import { useEffect, useRef, useState } from 'react';
import { subjects } from '../../subjects/index.ts';
import { supabase } from '../auth/supabase.ts';
import { dayText, initials, searchPlayers, type Player } from './players.ts';
import { PlayerRoads } from './Progress.tsx';
import { PlayerActions } from './PlayerActions.tsx';
import { playerRoads, type ProgressRow } from './progress.ts';

type Roads = Awaited<ReturnType<typeof playerRoads>> | 'loading' | 'error';

/** The searchable list; `state` null is loading. */
export function PlayerList({
  state,
  query,
  onQuery,
  onOpen,
  focusSearch = false,
}: {
  state: Player[] | null | 'error';
  query: string;
  onQuery: (q: string) => void;
  onOpen: (p: Player) => void;
  /** Hand focus to the search box on arrival (coming back from a player's page). */
  focusSearch?: boolean;
}) {
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusSearch) search.current?.focus();
  }, [focusSearch, state]);
  if (state === null) return <p role="status">Loading players…</p>;
  if (state === 'error') return <p role="alert">Couldn’t load the players. Try again later.</p>;
  const shown = searchPlayers(state, query);
  return (
    <div className="admin-players">
      <label className="admin-players__search">
        <span className="visually-hidden">Search by name or email</span>
        <input
          ref={search}
          type="search"
          placeholder="Search by name or email"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </label>
      {shown.length === 0 ? (
        <p>{state.length === 0 ? 'No players yet.' : 'No player matches that.'}</p>
      ) : (
        <>
          <p className="admin-players__count" aria-live="polite">
            {shown.length} {shown.length === 1 ? 'player' : 'players'}
          </p>
          <ul className="admin-cards admin-players__cards">
            {shown.map((p) => (
              <li key={p.id} className="admin-card admin-card--row">
                <span className="admin-card__av" aria-hidden="true">
                  {initials(p.name)}
                </span>
                <button type="button" className="admin-card__open" onClick={() => onOpen(p)}>
                  <b>{p.name || '(no name)'}</b>
                  <small>{p.email}</small>
                  <small>
                    Level {p.level} · {p.banned ? 'Access off' : 'Access on'} ·{' '}
                    {p.last_day ? dayText(p.last_day) : 'never'}
                  </small>
                </button>
              </li>
            ))}
          </ul>
          <table className="admin-progress__table admin-players__table">
            <caption aria-live="polite">
              {shown.length} {shown.length === 1 ? 'player' : 'players'}
            </caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Level</th>
                <th scope="col">Access</th>
                <th scope="col">Last active</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  <th scope="row">
                    <button type="button" className="admin__link" onClick={() => onOpen(p)}>
                      {p.name || '(no name)'}
                    </button>
                  </th>
                  <td>{p.email}</td>
                  <td>{p.level}</td>
                  <td>{p.banned ? 'Access off' : 'On'}</td>
                  <td>{p.last_day ? dayText(p.last_day) : 'never'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

/** One player: the facts of the list and where each road stands. */
export function PlayerPage({
  player,
  roads,
  onBack,
  onManaged,
  onGifted,
}: {
  player: Player;
  roads: Roads;
  onBack: () => void;
  onManaged?: (action: 'ban' | 'unban' | 'delete') => void;
  onGifted?: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="admin-players">
      <button type="button" className="admin__link" onClick={onBack}>
        Back to players
      </button>
      <section className="admin-card admin-head" aria-labelledby="player-name">
        <span className="admin-card__av" aria-hidden="true">
          {initials(player.name)}
        </span>
        <div>
          <h2 id="player-name" ref={heading} tabIndex={-1}>
            {player.name || '(no name)'}
          </h2>
          <p>
            {player.email} · joined {dayText(player.created_at)} · last active{' '}
            {player.last_day ? dayText(player.last_day) : 'never'}
            {player.banned && ' · Access off'}
          </p>
        </div>
        <p className="admin-head__stats">
          Level {player.level} · {player.gold.toLocaleString('en-US')} gold · Gems: {player.gems}
        </p>
      </section>
      <h3 className="admin-keeper__h">Roads</h3>
      {roads === 'loading' ? (
        <p role="status">Loading the roads…</p>
      ) : roads === 'error' ? (
        <p role="alert">Couldn’t load this player’s roads.</p>
      ) : (
        <PlayerRoads roads={roads} />
      )}
      <PlayerActions
        player={player.id}
        name={player.name}
        roads={subjects.map((s) => ({ subject: s.id }))}
        onManaged={onManaged}
        onGifted={onGifted}
      />
    </div>
  );
}

export function Players() {
  const [list, setList] = useState<Player[] | null | 'error'>(supabase ? null : 'error');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Player | null>(null);
  const [back, setBack] = useState(false);
  const [roads, setRoads] = useState<Roads>('loading');
  const [gifts, setGifts] = useState(0);
  // Asked again after each gift. A list already shown outlives a failed ask.
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    const failed = () => live && setList((l) => (Array.isArray(l) ? l : 'error'));
    void Promise.resolve(supabase.rpc('admin_players')).then(({ data, error }) => {
      if (error || !data) failed();
      else if (live) setList(data as Player[]);
    }, failed);
    return () => {
      live = false;
    };
  }, [gifts]);
  const id = open?.id;
  useEffect(() => {
    if (!supabase || !id) return;
    let live = true;
    void Promise.resolve(supabase.rpc('admin_player_progress', { p_id: id }))
      .then(({ data, error }) => {
        if (error || !data) throw new Error('no roads');
        return playerRoads(data as ProgressRow[], subjects);
      })
      .then(
        (r) => live && setRoads(r),
        () => live && setRoads('error'),
      );
    return () => {
      live = false;
    };
  }, [id]);
  return open ? (
    <PlayerPage
      player={(Array.isArray(list) && list.find((p) => p.id === open.id)) || open}
      roads={roads}
      onGifted={() => setGifts((n) => n + 1)}
      onBack={() => {
        setBack(true);
        setOpen(null);
      }}
      onManaged={(action) => {
        // Keep the list true without a reload: a deleted player leaves it, a switch flips its flag.
        const id = open.id;
        if (action !== 'delete') setOpen({ ...open, banned: action === 'ban' });
        setList((l) =>
          Array.isArray(l)
            ? action === 'delete'
              ? l.filter((p) => p.id !== id)
              : l.map((p) => (p.id === id ? { ...p, banned: action === 'ban' } : p))
            : l,
        );
      }}
    />
  ) : (
    <PlayerList
      state={list}
      focusSearch={back}
      query={query}
      onQuery={setQuery}
      onOpen={(p) => {
        setRoads('loading');
        setBack(false);
        setOpen(p);
      }}
    />
  );
}
