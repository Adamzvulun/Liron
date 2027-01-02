import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Avatar } from '../avatar/Avatar.tsx';
import { DEFAULT_LOOK, type Look } from '../avatar/looks.ts';
import { Button, ButtonLink } from '../ui/Button.tsx';
import { Panel } from '../ui/Panel.tsx';
import { FlameIcon } from '../player/icons.tsx';
import { wareName } from '../player/market.ts';
import { guardButtons } from '../player/useDialogFocus.ts';
import { LetterNotes } from './Notes.tsx';
import { isSample } from './samples.ts';
import type { Gift } from './together.ts';
import { TradeFriend, TradeLists } from './Trades.tsx';
import type { Trades } from './trades.ts';
import { useTrades } from './useTrades.ts';
import {
  dayLabel,
  FellowshipError,
  rankName,
  showCode,
  visitPath,
  tidyCode,
  type FellowshipProblem,
  type FellowshipSource,
  type FriendCard,
  type FriendRequest,
  type LetterNote,
} from './fellowship.ts';
import './fellowship.css';
import './together.css';

type Loaded = { cards: FriendCard[]; requests: FriendRequest[]; code: string };

/** What to say when an action is refused, by why. */
const REFUSED: Record<FellowshipProblem, string> = {
  'daily-limit': 'That’s enough for today. Try again tomorrow.',
  waiting:
    'Five of your requests are still waiting. Wait for an answer, or ask again once one is two weeks old.',
  full: 'A Fellowship holds 20 friends at most.',
  failed: 'Couldn’t reach Waymark just now. Try again in a moment.',
};
const refused = (e: unknown) => REFUSED[e instanceof FellowshipError ? e.problem : 'failed'];

/**
 * Your House's Fellowship (task 3.1, #326; docs/game/fellowship.md): your friend code, requests
 * waiting for you, and your friends, each with what fellowship.md §3 lets them share.
 */
export function Fellowship({
  source,
  gifts,
  today,
  named = true,
  trades,
  look = DEFAULT_LOOK,
  onTraded,
}: {
  source: FellowshipSource;
  /** Has the player given themselves a name? Friends see "A traveler" until they do. */
  named?: boolean;
  /** Gifts friends sent you (task 3.5); absent without a database. */
  gifts?: () => Promise<Gift[]>;
  today?: string;
  /** Trading with friends (#1948); absent without a database. */
  trades?: Trades | undefined;
  /** Your look, for the drawings of what is worn. */
  look?: Look | undefined;
  /** You answered or took back an offer. */
  onTraded?: () => void;
}) {
  const trading = useTrades(trades, onTraded);
  const [received, setReceived] = useState<Gift[]>([]);
  useEffect(() => {
    if (!gifts) return;
    let live = true;
    gifts().then(
      (g) => live && setReceived(g),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [gifts]);
  // Notes friends left at your letterbox (task 8.1); none shown if they can't be read.
  const [notes, setNotes] = useState<LetterNote[]>([]);
  useEffect(() => {
    let live = true;
    source.notes().then(
      (n) => live && setNotes(n),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [source]);
  const [state, setState] = useState<Loaded | 'loading' | 'failed'>('loading');
  const [said, setSaid] = useState('');

  const load = useCallback(
    () =>
      Promise.all([source.cards(), source.requests(), source.code()]).then(
        ([cards, requests, code]) => setState({ cards, requests, code }),
        () => setState('failed'),
      ),
    [source],
  );

  useEffect(() => {
    // The load's promise mustn't become this effect's cleanup.
    void load();
  }, [load]);

  /** One action at a time: a double click mustn't spend two of the day's new codes. */
  const running = useRef(false);
  // The answer to a request is said at the panel’s foot, which can be below the screen: it is
  // brought into sight (#1411). The other answers’ buttons are far above it, and stay put.
  const line = useRef<HTMLParagraphElement>(null);
  const [answered, setAnswered] = useState(0);
  // Braces: Chromium’s scrollIntoView returns a promise, which is no cleanup.
  useLayoutEffect(() => {
    if (answered) void line.current?.scrollIntoView({ block: 'nearest' });
  }, [answered]);

  /** Runs an action, then reads the list again. */
  const act = async (what: () => Promise<unknown>, done: string, show = false) => {
    if (running.current) return false;
    running.current = true;
    try {
      await what();
      setSaid(done);
    } catch (e) {
      setSaid(refused(e));
      return false;
    } finally {
      running.current = false;
      if (show) setAnswered((n) => n + 1);
    }
    await load();
    return true;
  };

  return (
    // Its buttons swap in place (Remove, “Make a new code”): a double tap presses once (#1456).
    <div
      style={{ display: 'contents' }}
      onKeyDownCapture={trading.guard.list.onKeyDownCapture}
      onClickCapture={(e) => {
        trading.guard.list.onClickCapture(e);
        if (!e.defaultPrevented) guardButtons(e);
      }}
    >
      <Panel title="Fellowship" className="fellowship">
        {state === 'loading' && (
          <p className="fellowship__note fellowship__loading">Reading the guest book…</p>
        )}
        {state === 'failed' && (
          <p className="fellowship__note" role="status">
            Your Fellowship couldn’t be read.{' '}
            <Button
              kind="plain"
              onClick={() => {
                setState('loading');
                void load();
              }}
            >
              Try again
            </Button>
          </p>
        )}
        {typeof state === 'object' && (
          <>
            <TradeLists trading={trading} look={look} />
            <Requests
              requests={state.requests}
              onAnswer={(r, yes) =>
                act(
                  () => source.answer(r.id, yes),
                  yes ? `${r.name} joined your Fellowship.` : `You declined ${r.name}.`,
                )
              }
            />
            <LetterNotes notes={notes} today={today} />
            {received.length > 0 && (
              <>
                <h3 className="fellowship__subheading">Gifts for you</h3>
                <ul className="fellowship__gifts">
                  {received.map((g) => (
                    <li key={g.id}>
                      {g.name} sent you the {wareName({ id: g.item })}
                      {today && g.day ? ` · ${dayLabel(g.day, today)}` : ''}.{' '}
                      {isSample(g.from)
                        ? 'It’s only a sample, so it isn’t in your wardrobe.'
                        : 'It’s in your wardrobe.'}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <Friends
              friends={state.cards.filter((c) => !c.me)}
              // Nothing is sent to a sample (#1216), so nothing is traded with one.
              trade={(f) =>
                !isSample(f.id) && <TradeFriend friend={f} trading={trading} look={look} />
              }
              onRemove={(f) =>
                act(() => source.remove(f.id), `${f.name} has left your Fellowship.`)
              }
            />
            {!named && (
              <p className="fellowship__note">
                Friends see you as “A traveler” until you give yourself a name: Settings, the gear
                at the top, then Your name.
              </p>
            )}
            <Codes
              code={state.code}
              onAsk={(code) =>
                act(
                  () => source.ask(code),
                  'Sent. If that code is right, they’ll see your request, and you’ll be friends when they accept.',
                  true,
                )
              }
              onNewCode={() =>
                act(() => source.newCode(), 'You have a new code. The old one no longer works.')
              }
            />
            <p ref={line} className="fellowship__said" role="status">
              {said}
            </p>
          </>
        )}
      </Panel>
    </div>
  );
}

function Requests({
  requests,
  onAnswer,
}: {
  requests: FriendRequest[];
  onAnswer: (r: FriendRequest, yes: boolean) => Promise<boolean>;
}) {
  if (requests.length === 0) return null;
  return (
    <ul className="panel__rows" aria-label="Requests for you">
      {requests.map((r, i) => (
        <li key={r.id} className="fellowship__request">
          <Avatar
            look={r.look}
            view="portrait"
            className="fellowship__face"
            width={56}
            height={56}
          />
          <p className="fellowship__ask">{r.name} would like to join your Fellowship.</p>
          <div className="fellowship__buttons">
            <Button kind={i === 0 ? 'main' : 'plain'} onClick={() => void onAnswer(r, true)}>
              Accept
            </Button>
            <Button kind="quiet" onClick={() => void onAnswer(r, false)}>
              Decline
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Friends({
  friends,
  onRemove,
  trade,
}: {
  friends: FriendCard[];
  trade: (f: FriendCard) => ReactNode;
  onRemove: (f: FriendCard) => Promise<boolean>;
}) {
  const [removing, setRemoving] = useState<string | null>(null);
  if (friends.length === 0) {
    return (
      <p className="fellowship__note">
        No friends here yet. Give a friend your code below, or type theirs. Once they accept, they
        appear here, and you can visit each other’s houses.
      </p>
    );
  }
  return (
    <ul className="panel__rows" aria-label="Your friends">
      {friends.map((f) => (
        <li key={f.id} className="fellowship__friend">
          <Avatar
            look={f.look}
            view="portrait"
            className="fellowship__face"
            width={72}
            height={72}
          />
          <div className="fellowship__who">
            <h3 className="fellowship__name">{f.name}</h3>
            <p className="panel__note">
              Level {f.level}
              {f.title && <> · {f.title}</>}
            </p>
            <p className="panel__note">
              <span className="fellowship__flame">
                <FlameIcon />
              </span>{' '}
              {f.streak === 1 ? '1 day' : `${f.streak} days`} in a row
              {f.achievements.length > 0 && (
                <>
                  {' · '}
                  {f.achievements.length === 1
                    ? '1 achievement'
                    : `${f.achievements.length} achievements`}
                </>
              )}
            </p>
            {f.ranks.length > 0 && (
              <ul className="fellowship__ranks" aria-label={`${f.name}’s ranks`}>
                {f.ranks.map((r) => (
                  <li key={r}>{rankName(r)}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="fellowship__buttons">
            <ButtonLink kind="plain" href={visitPath(f.id)}>
              Visit {f.name}’s house
            </ButtonLink>
            {removing === f.id ? (
              <>
                <Button
                  kind="danger"
                  onClick={() => void onRemove(f).then(() => setRemoving(null))}
                >
                  Yes, remove {f.name}
                </Button>
                <Button kind="quiet" onClick={() => setRemoving(null)}>
                  Cancel
                </Button>
              </>
            ) : (
              <Button kind="quiet" onClick={() => setRemoving(f.id)}>
                Remove
              </Button>
            )}
          </div>
          {trade(f)}
        </li>
      ))}
    </ul>
  );
}

function Codes({
  code,
  onAsk,
  onNewCode,
}: {
  code: string;
  onAsk: (code: string) => Promise<boolean>;
  onNewCode: () => Promise<boolean>;
}) {
  const hintId = useId();
  const [typed, setTyped] = useState('');
  const [renewing, setRenewing] = useState(false);
  const ready = tidyCode(typed).length === 8;
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    if (await onAsk(typed)) setTyped('');
  };
  return (
    <div className="fellowship__codes">
      <div className="fellowship__mine">
        <p className="fellowship__label">Your friend code</p>
        <p
          className="fellowship__plate"
          aria-label={`Your friend code: ${code.split('').join(' ')}`}
        >
          {/* On a line too narrow for it, a code breaks at its hyphen and nowhere else. */}
          {showCode(code)
            .split('-')
            .map((half, i) => (
              <Fragment key={i}>
                {i > 0 && <wbr />}
                <span>{i > 0 ? half : `${half}-`}</span>
              </Fragment>
            ))}
        </p>
        <p className="panel__note">Give it only to people you want in your Fellowship.</p>
        {renewing ? (
          <div className="fellowship__buttons">
            <Button kind="plain" onClick={() => void onNewCode().then(() => setRenewing(false))}>
              Yes, make a new code
            </Button>
            <Button kind="quiet" onClick={() => setRenewing(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button kind="quiet" onClick={() => setRenewing(true)}>
            Make a new code
          </Button>
        )}
      </div>
      <form className="fellowship__add" onSubmit={(e) => void send(e)}>
        <label className="fellowship__label" htmlFor={`${hintId}-code`}>
          Add a friend
        </label>
        <input
          id={`${hintId}-code`}
          className="panel__input fellowship__input"
          value={typed}
          maxLength={12}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="ABCD-EFGH"
          aria-describedby={hintId}
          onChange={(e) => setTyped(e.target.value)}
        />
        <p id={hintId} className="panel__note">
          Type the 8-letter code a friend gave you.
        </p>
        <Button kind="plain" type="submit" disabled={!ready}>
          Send a request
        </Button>
      </form>
    </div>
  );
}
