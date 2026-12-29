import { LoadFailed } from './LoadFailed.tsx';
import { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BackLink } from '../ui/BackLink.tsx';
import { useHistoryState } from '../router.ts';
import { openPlayer, playerOf, RoomContext } from './room.ts';
import { subjects } from '../../subjects/index.ts';
import { supabase } from '../auth/supabase.ts';
import { dayText, initials, searchPlayers, type Player } from './players.ts';
import { PlayerRoads } from './Progress.tsx';
import { PlayerActions, type Unknown } from './PlayerActions.tsx';
import { PlayerHistory } from './PlayerHistory.tsx';
import { PlayerSettings } from './PlayerSettings.tsx';
import { playerRoads, type ProgressRow, type Roads } from './progress.ts';

/** The elements around `el`, one of which scrolls it. */
const above = (el: Element | null): Element[] =>
  el?.parentElement ? [el.parentElement, ...above(el.parentElement)] : [];

/** What stands where a row would say how a player is, after a call with no answer. */
const UNKNOWN: Record<Unknown, string> = { access: 'Access unknown', delete: 'May be deleted' };
type Marks = Partial<Record<string, Unknown>>;

/** “Try again” goes once the read answers: the keyboard stays on that player. Not inline, or each
 *  draw would run it. */
const keepRow = (el: HTMLButtonElement | null) => () => {
  if (el && el === document.activeElement)
    el.closest('li, tr')?.querySelector<HTMLElement>('[data-player]')?.focus();
};

/** The searchable list; `state` null is loading. */
export function PlayerList({
  state,
  query,
  onQuery,
  onOpen,
  onRetry,
  onCheck,
  said = '',
  unknown = {},
}: {
  onRetry?: () => void;
  /** Reads the list again, under what is shown, for those not known. */
  onCheck?: (p: Player) => void;
  /** Who a “Try again” found gone. */
  said?: string;
  /** Players whose access or account isn’t known, by id. */
  unknown?: Marks;
  state: Player[] | null | 'error';
  query: string;
  onQuery: (q: string) => void;
  onOpen: (p: Player) => void;
}) {
  if (state === null)
    return (
      <p className="admin__loading" role="status">
        Loading players…
      </p>
    );
  if (state === 'error')
    return <LoadFailed onRetry={onRetry}>Couldn’t load the players.</LoadFailed>;
  const shown = searchPlayers(state, query);
  const notKnown = (id: string) => {
    const what = unknown[id];
    return what && UNKNOWN[what];
  };
  const check = (p: Player) =>
    unknown[p.id] && (
      <button
        ref={keepRow}
        type="button"
        className="admin__tab"
        aria-label={`Try again for ${p.name || p.email}`}
        onClick={() => onCheck?.(p)}
      >
        Try again
      </button>
    );
  return (
    <div className="admin-players">
      <label className="admin-players__search">
        <span className="visually-hidden">Search by name or email</span>
        <input
          type="search"
          placeholder="Search by name or email"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </label>
      {/* Always there, so a screen reader hears it fill. */}
      <p role="status" className="admin-players__said">
        {said}
      </p>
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
                <button
                  type="button"
                  className="admin-card__open"
                  data-player={p.id}
                  onClick={() => onOpen(p)}
                >
                  <b>{p.name || '(no name)'}</b>
                  <small>{p.email}</small>
                  <small>
                    Level {p.level} · {notKnown(p.id) ?? (p.banned ? 'Access off' : 'Access on')} ·{' '}
                    {p.last_day ? dayText(p.last_day) : 'never'}
                  </small>
                </button>
                {check(p)}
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
                    <button
                      type="button"
                      className="admin__link"
                      data-player={p.id}
                      onClick={() => onOpen(p)}
                    >
                      {p.name || '(no name)'}
                    </button>
                  </th>
                  <td>{p.email}</td>
                  <td>{p.level}</td>
                  <td>
                    {notKnown(p.id) ?? (p.banned ? 'Access off' : 'On')} {check(p)}
                  </td>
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
  staleRoads = false,
  onRetryRoads,
  onBack,
  unknown,
  deleted,
  onLost,
  onManaged,
  onGifted,
  changes = 0,
  onChanged,
  active = true,
}: {
  player: Player;
  roads: Roads;
  /** Asking for the roads again failed: those shown are from before. */
  staleRoads?: boolean;
  onRetryRoads?: () => void;
  onBack: () => void;
  /** Whether People is the section shown: only then is the way back in the room's head. */
  active?: boolean;
  unknown?: Unknown;
  /** They left the list: nothing more can be done for them. */
  deleted?: boolean;
  onLost?: (what: Unknown) => void;
  onManaged?: (action: 'ban' | 'unban' | 'delete') => void;
  onGifted?: () => void;
  changes?: number;
  /** An action on this page was answered: what is shown about them may be old. */
  onChanged?: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // A deleted account: nothing of theirs stays on the screen but the answer.
  const [gone, setGone] = useState(false);
  useEffect(() => {
    for (const el of above(heading.current)) el.scrollTop = 0;
    heading.current?.focus();
  }, []);
  const back = (
    <BackLink className="admin-players__back" onClick={onBack}>
      <span className="admin-players__chevron">‹</span> People
    </BackLink>
  );
  const head = typeof document === 'undefined' ? null : document.getElementById('keeper-back');
  return (
    <div className="admin-players">
      {head && active ? createPortal(back, head) : back}
      {!gone && !deleted && (
        <>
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
                {unknown ? ` · ${UNKNOWN[unknown]}` : player.banned && ' · Access off'}
              </p>
            </div>
            <p className="admin-head__stats">
              Level {player.level} · {player.gold.toLocaleString('en-US')} gold · Gems:{' '}
              {player.gems}
            </p>
          </section>
          <PlayerHistory
            player={player.id}
            roads={roads}
            staleRoads={staleRoads}
            changes={changes}
          />
          <h3 className="admin-keeper__h">Roads</h3>
          {staleRoads && (
            <LoadFailed onRetry={onRetryRoads}>
              Couldn’t load the roads again. These may be out of date.
            </LoadFailed>
          )}
          {roads === 'loading' ? (
            <p className="admin__loading" role="status">
              Loading the roads…
            </p>
          ) : roads === 'error' ? (
            <LoadFailed onRetry={onRetryRoads}>Couldn’t load this player’s roads.</LoadFailed>
          ) : (
            <PlayerRoads roads={roads} />
          )}
          <PlayerSettings
            player={player.id}
            changes={changes}
            onChanged={() => {
              onChanged?.();
              // Asks for the list again: the name in it and in the title may be another.
              onGifted?.();
            }}
          />
        </>
      )}
      <PlayerActions
        player={player.id}
        name={player.name}
        banned={player.banned}
        unknown={unknown}
        deleted={deleted}
        onLost={onLost}
        roads={subjects.map((s) => ({ subject: s.id }))}
        onManaged={(action) => {
          if (action === 'delete') setGone(true);
          onManaged?.(action);
        }}
        onGifted={onGifted}
        onChanged={onChanged}
      />
    </div>
  );
}

export function Players({ active = true }: { active?: boolean }) {
  const [list, setList] = useState<Player[] | null | 'error'>(supabase ? null : 'error');
  const [query, setQuery] = useState('');
  // Who is open is the history entry's (room.ts); `open` is them as last seen, for a deleted one.
  const id = playerOf(useHistoryState());
  const [open, setOpen] = useState<Player | null>(null);
  const [roads, setRoads] = useState<{ id: string; roads: Roads; stale?: boolean } | null>(null);
  const [gifts, setGifts] = useState(0);
  const [changes, setChanges] = useState(0);
  const [roadTries, setRoadTries] = useState(0);
  const [listTries, setListTries] = useState(0);
  const room = useContext(RoomContext);
  const [unknown, setUnknown] = useState<Marks>({});
  /** Whose “Try again” is waiting on the list. */
  const checked = useRef<Player | null>(null);
  const [said, setSaid] = useState('');
  const root = useRef<HTMLDivElement>(null);
  // Leaving their page forgets them: Forward must not bring a deleted player back.
  const [opened, setOpened] = useState(id);
  if (opened !== id) {
    setOpened(id);
    if (!id) setOpen(null);
  }
  const shown =
    (Array.isArray(list) ? list.find((p) => p.id === id) : undefined) ??
    (open?.id === id ? open : null);
  // Asked again after each gift. A list already shown outlives a failed ask.
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    const failed = () => live && setList((l) => (Array.isArray(l) ? l : 'error'));
    void Promise.resolve(supabase.rpc('admin_players')).then(({ data, error }) => {
      if (error || !data) failed();
      else if (live) {
        setList(data as Player[]);
        setUnknown({});
      }
    }, failed);
    return () => {
      live = false;
    };
  }, [gifts, listTries]);
  // Their row went, and the button and name the keyboard was on with it (keepRow).
  useEffect(() => {
    const p = checked.current;
    if (!p || !Array.isArray(list)) return;
    checked.current = null;
    if (list.some((x) => x.id === p.id)) return;
    setSaid(`${p.name || p.email} was deleted.`);
    if (document.activeElement === document.body) root.current?.querySelector('input')?.focus();
  }, [list]);
  useEffect(() => {
    if (!supabase || !id) return;
    let live = true;
    // A failed ask again leaves the roads already shown, marked as maybe old.
    const got = (r: Roads) =>
      live &&
      setRoads((old) =>
        r === 'error' && old?.id === id && old.roads !== 'error'
          ? { ...old, stale: true }
          : { id, roads: r },
      );
    void Promise.resolve(supabase.rpc('admin_player_progress', { p_id: id }))
      .then(({ data, error }) => {
        if (error || !data) throw new Error('no roads');
        return playerRoads(data as ProgressRow[], subjects);
      })
      .then(got, (e: unknown) => {
        console.warn('player: roads', e);
        got('error');
      });
    return () => {
      live = false;
    };
  }, [id, changes, roadTries]);
  // An entry for someone who isn't there (gone since, or the list didn't load): step off it.
  const nobody = !!id && !shown && list !== null;
  useEffect(() => {
    if (nobody) window.history.back();
  }, [nobody]);
  // Back to the same place in the list, on the player who was open.
  const last = useRef<string | undefined>(undefined);
  const was = useRef<{ el: Element; top: number } | null>(null);
  useEffect(() => {
    if (id) {
      last.current = id;
      return;
    }
    if (!last.current || !active || !Array.isArray(list)) return;
    if (was.current) was.current.el.scrollTop = was.current.top;
    // A card and a table row each have a button; one of the two is shown.
    const row = [...(root.current?.querySelectorAll<HTMLElement>('[data-player]') ?? [])].find(
      (b) => b.dataset.player === last.current && b.getClientRects().length > 0,
    );
    (row ?? root.current?.querySelector('input'))?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
    last.current = undefined;
    was.current = null;
  }, [id, active, list]);
  return (
    <div ref={root}>
      {id && shown ? (
        <PlayerPage
          key={id}
          player={shown}
          active={active}
          roads={roads?.id === id ? roads.roads : 'loading'}
          staleRoads={roads?.id === id && roads.stale}
          onRetryRoads={() => {
            setRoads(null);
            setRoadTries((n) => n + 1);
          }}
          onGifted={() => setGifts((n) => n + 1)}
          changes={changes}
          onChanged={() => setChanges((n) => n + 1)}
          onBack={() => (room ? room.ask(1) : window.history.back())}
          unknown={unknown[id]}
          deleted={Array.isArray(list) && !list.some((p) => p.id === id)}
          onLost={(what) => {
            // Kept for the page too: a read without them must not close it and its answer.
            setOpen(shown);
            setUnknown((m) => ({ ...m, [id]: what }));
          }}
          onManaged={(action) => {
            setUnknown((m) => ({ ...m, [id]: undefined }));
            // Keep the list true without a reload: a deleted player leaves it, a switch flips its flag.
            const banned = action === 'ban';
            setOpen(action === 'delete' ? shown : { ...shown, banned });
            setList((l) =>
              Array.isArray(l)
                ? action === 'delete'
                  ? l.filter((p) => p.id !== id)
                  : l.map((p) => (p.id === id ? { ...p, banned } : p))
                : l,
            );
          }}
        />
      ) : (
        <PlayerList
          state={list}
          said={said}
          onCheck={(p) => {
            checked.current = p;
            setSaid('');
            setListTries((n) => n + 1);
          }}
          unknown={unknown}
          onRetry={
            supabase
              ? () => {
                  setList(null);
                  setListTries((n) => n + 1);
                }
              : undefined
          }
          query={query}
          onQuery={setQuery}
          onOpen={(p) => {
            setSaid('');
            // The panel scrolls on a computer, the sheet on a phone.
            const el = above(root.current).find((a) => a.scrollTop > 0);
            was.current = el ? { el, top: el.scrollTop } : null;
            setOpen(p);
            openPlayer(p.id);
          }}
        />
      )}
    </div>
  );
}
