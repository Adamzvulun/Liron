import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, ButtonLink } from '../ui/Button.tsx';
import { Panel } from '../ui/Panel.tsx';
import { PlaceWait } from '../ui/PlaceWait.tsx';
import { FailedCard, RetryBoundary } from '../ui/FailedCard.tsx';
import { useRetry } from '../ui/retry.ts';
import { navigate } from '../router.ts';
import { STORIES_HREF } from '../player/path.ts';
import { dayLabel } from './fellowship.ts';
import {
  bestLine,
  ROUND_NAMES,
  ROUND_PATHS,
  takenOn,
  takeOn,
  type Challenge,
  type ChallengeSource,
  type RoundKind,
} from './challenges.ts';
import './arena.css';

interface Records {
  challenges: Challenge[];
  friends: number;
  rounds: Rounds;
}

/** A guild's answer for each kind of round: `locked` says what opens it, null when open. */
export type Rounds = Partial<Record<RoundKind, { locked: string | null; place: string }>>;

async function read(source: ChallengeSource, rounds: () => Promise<Rounds>): Promise<Records> {
  const [challenges, friends] = await Promise.all([source.list(), source.friends()]);
  // Asked only where it shows: the empty board, or a challenge waiting for this player.
  const asked = challenges.length
    ? challenges.some((c) => !c.mine && c.state === 'open')
    : friends.length > 0;
  return { challenges, friends: friends.length, rounds: asked ? await rounds() : {} };
}

/** A round's short name, for a line that already says "a". */
const SHORT: Record<Challenge['kind'], string> = { rush: 'rush', words: 'Codebook round' };

interface ArenaProps {
  source: ChallengeSource;
  today: string;
  rounds: () => Promise<Rounds>;
  /** The hall the rounds are played in, when its story is off (#1487). */
  off?: string;
}

/** What the app shows: the Arena, read again on “Try again” (#1311). */
export function ArenaHall(props: ArenaProps) {
  return (
    <RetryBoundary>
      <Told {...props} />
    </RetryBoundary>
  );
}

/** Tells the boundary when a load has worked: the next failure is a first one again. */
function Told(props: ArenaProps) {
  return <Arena {...props} worked={useRetry().worked} />;
}

const untold = () => {};

/**
 * The Arena (task 3.4, docs/game/challenges.md §4): challenges for you, the ones you sent, and
 * the finished ones, each as two scores beside their owners' bests. No winner is named.
 */
export function Arena({
  source,
  today,
  rounds,
  off,
  worked = untold,
}: ArenaProps & { worked?: () => void }) {
  const [data, setData] = useState<Records | 'failed' | null>(null);
  const [taken, setTaken] = useState(takenOn);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState(false);

  const load = useCallback(() => read(source, rounds), [source, rounds]);
  useEffect(() => {
    let live = true;
    load().then(
      (d) => {
        if (!live) return;
        setData(d);
        worked();
      },
      () => live && setData('failed'),
    );
    return () => {
      live = false;
    };
  }, [load, worked]);

  if (data === null) {
    return (
      <PlaceWait of="answer" className="arena__note">
        Opening the gates…
      </PlaceWait>
    );
  }
  if (data === 'failed') {
    return <FailedCard className="arena__note">The Arena’s records couldn’t be read.</FailedCard>;
  }

  const forYou = data.challenges.filter((c) => !c.mine && c.state === 'open');
  const yours = data.challenges.filter((c) => c.mine && c.state === 'open');
  const done = data.challenges.filter((c) => c.state !== 'open');
  const firstOpen = forYou.find((c) => !data.rounds[c.kind]?.locked)?.id;
  const anyOpen = Object.values(data.rounds).some((r) => r.locked === null);

  const takeItOn = (c: Challenge) => {
    takeOn({ id: c.id, kind: c.kind, name: c.from.name, theirs: c.from.score ?? 0 });
    navigate(ROUND_PATHS[c.kind]);
  };
  const letGo = (c: Challenge) => {
    setBusy(c.id);
    setProblem(false);
    source.decline(c.id).then(
      () => {
        if (taken?.id === c.id) {
          takeOn(null);
          setTaken(null);
        }
        return load().then(
          (d) => {
            setData(d);
            setBusy(null);
          },
          () => setData('failed'),
        );
      },
      () => {
        setBusy(null);
        setProblem(true);
      },
    );
  };

  return (
    <OrNothingYet
      challenges={data.challenges.length}
      friends={data.friends}
      canPlay={anyOpen}
      off={off}
    >
      {problem && (
        <p className="arena__note" role="alert">
          That couldn’t be done. Try again in a moment.
        </p>
      )}
      {forYou.length > 0 && (
        <Panel title="For you">
          <ul className="panel__rows">
            {forYou.map((c) => {
              const round = data.rounds[c.kind];
              // What opens a round is said once, on the first challenge that waits for it.
              const saysWhy =
                forYou.find((o) => data.rounds[o.kind]?.locked === round?.locked) === c;
              return (
                <li key={c.id}>
                  <p className="arena__line">
                    {c.from.name} challenges you to {ROUND_NAMES[c.kind]}:{' '}
                    <strong className="arena__number">{c.from.score}</strong>
                  </p>
                  <p className="panel__note">
                    {dayLabel(c.sent, today)}
                    {!round?.locked &&
                      taken?.id === c.id &&
                      ` · taken on: your next ${SHORT[c.kind]} answers it`}
                  </p>
                  {round?.locked && saysWhy && <p className="panel__note">{round.locked}</p>}
                  <div className="arena__actions">
                    {round?.locked ? (
                      <ButtonLink kind="plain" href={ROUND_PATHS[c.kind].replace(/\?.*/, '')}>
                        Go to the {round.place}
                      </ButtonLink>
                    ) : (
                      <Button
                        kind={c.id === firstOpen ? 'main' : 'plain'}
                        busy={busy !== null}
                        onClick={() => takeItOn(c)}
                      >
                        Take it on
                      </Button>
                    )}
                    <Button kind="quiet" busy={busy !== null} onClick={() => letGo(c)}>
                      {busy === c.id ? 'Letting go…' : 'Let it go'}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
      {yours.length > 0 && (
        <Panel title="Yours">
          <ul className="panel__rows">
            {yours.map((c) => (
              <li key={c.id}>
                <p className="arena__line">
                  You challenged {c.to.name} to {ROUND_NAMES[c.kind]}:{' '}
                  <strong className="arena__number">{c.from.score}</strong>
                </p>
                <p className="panel__note">{dayLabel(c.sent, today)} · waiting for an answer</p>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {done.length > 0 && (
        <Panel title="Done">
          <ul className="panel__rows">
            {done.map((c) => (
              <Done key={c.id} c={c} today={today} />
            ))}
          </ul>
        </Panel>
      )}
    </OrNothingYet>
  );
}

/** The Arena's boards, or, before the first challenge, what the place is and the way to one. */
export function OrNothingYet({
  challenges,
  friends,
  canPlay,
  off,
  children,
}: {
  challenges: number;
  friends: number;
  canPlay: boolean;
  off?: string;
  children?: ReactNode;
}) {
  if (challenges > 0) return <div className="arena">{children}</div>;
  return (
    <div className="arena">
      <div className="arena__empty wood-board">
        {friends > 0 && off ? (
          <>
            <p>Friends challenge each other here: both scores stand side by side.</p>
            <p>
              Challenges are played in the {off}, and its story is off. Switch it on in Your
              stories.
            </p>
            <ButtonLink href={STORIES_HREF}>Go to Your stories</ButtonLink>
          </>
        ) : friends > 0 && !canPlay ? (
          <>
            <p>Friends challenge each other here: both scores stand side by side.</p>
            <p>
              Challenges open with the Codebook: pass the Gatekeeper, chapter I’s trial, in the
              Signal Tower.
            </p>
            <ButtonLink href="/signal-tower">Go to the Signal Tower</ButtonLink>
          </>
        ) : friends > 0 ? (
          <>
            <p>Finish a callsign rush or a Codebook round, then send a friend your score.</p>
            <p>Both scores stand side by side.</p>
            <ButtonLink href="/signal-tower?open=words">Start a challenge</ButtonLink>
          </>
        ) : (
          <>
            <p>Friends challenge each other here.</p>
            <p>Add a friend first: send them your friend code, or type in theirs.</p>
            <ButtonLink href="/house#fellowship">Go to your Fellowship</ButtonLink>
          </>
        )}
      </div>
    </div>
  );
}

function Done({ c, today }: { c: Challenge; today: string }) {
  const sender = c.mine ? 'You' : c.from.name;
  const other = c.mine ? c.to.name : 'you';
  if (c.state !== 'answered') {
    return (
      <li>
        <p className="arena__line">
          {c.mine ? 'Your' : `${sender}’s`} {SHORT[c.kind]} challenge to {other}:{' '}
          {c.state === 'declined'
            ? c.mine
              ? `${c.to.name} let it go.`
              : 'you let it go.'
            : 'no answer in time.'}
        </p>
        <p className="panel__note">{dayLabel(c.sent, today)}</p>
      </li>
    );
  }
  const best = bestLine(c);
  // Two scores side by side, the sender's first, each over its owner's best: no crown.
  const sides = [
    { who: c.mine ? 'You' : c.from.name, ...c.from },
    { who: c.mine ? c.to.name : 'You', ...c.to },
  ];
  return (
    <li>
      <p className="panel__note">
        {ROUND_NAMES[c.kind].replace(/^a /, '').replace(/^./, (l) => l.toUpperCase())} ·{' '}
        {dayLabel(c.sent, today)}
      </p>
      <div className="arena__slate">
        {sides.map((s) => (
          <div key={s.id} className="arena__side">
            <span className="arena__who">{s.who}</span>
            <span className="arena__score">{s.score}</span>
            {s.best !== null && <span className="arena__best">best {s.best}</span>}
          </div>
        ))}
      </div>
      {best && <p className="panel__note">{best}</p>}
    </li>
  );
}
