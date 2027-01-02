// Dice with Abu Sami (#1964): the screen. It knows nothing of any subject.
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { NumberTellers, type NumberCard } from '../numbers.ts';
import { CoinIcon } from '../player/icons.tsx';
import { holdTaps } from '../player/useDialogFocus.ts';
import { cue } from '../sound/sound.ts';
import { Button } from '../ui/Button.tsx';
import { Panel } from '../ui/Panel.tsx';
import { isLost, moveFocus } from '../ui/screenFocus.ts';
import { DiceContext, type DiceApi } from './api.ts';
import { callDice, createTellers } from './call.ts';
import { DiceInfo } from './DiceInfo.tsx';
import { DiceScene } from './DiceScene.tsx';
import { Die } from './Die.tsx';
import { createRound, type DiceState } from './round.ts';
import {
  AVERAGE,
  BETS,
  diceWords,
  MOST_DOWN,
  paysWords,
  ROUNDS,
  STAKES,
  totalWords,
  WAYS,
} from './rules.ts';
import './dice.css';

interface Props {
  /** The subject whose hall this is: Abu Sami calls in its language until another is chosen. */
  home: string;
  onLesson: () => void;
  onBack: () => void;
}

/** A choice kept on this device. */
function useKept(key: string, first: string): [string, (next: string) => void] {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) ?? first;
    } catch (e) {
      console.warn('dice: couldn’t read a choice', e);
      return first;
    }
  });
  return [
    value,
    (next) => {
      setValue(next);
      try {
        localStorage.setItem(key, next);
      } catch (e) {
        // Private browsing: the choice holds while the screen is open.
        console.warn('dice: couldn’t keep a choice', e);
      }
    },
  ];
}

export function Dice(props: Props) {
  const api = useContext(DiceContext);
  return api ? <Table api={api} {...props} /> : null;
}

/** The call as it stands, for one result, language and press of “Hear again”. */
interface Call {
  of: unknown;
  lang: string;
  again: number;
  id: string;
  cards: readonly NumberCard[];
  /** It has been said, or couldn’t be. */
  done: boolean;
  unheard: boolean;
}

function Table({ api, home, onLesson, onBack }: Props & { api: DiceApi }) {
  const [round] = useState(() => createRound(api));
  const state = useSyncExternalStore(round.subscribe, round.get, round.get);
  const { table, gold, stage, result, bet, stake } = state;
  useEffect(() => {
    const leave = round.enter();
    const back = () => document.visibilityState === 'visible' && round.back();
    document.addEventListener('visibilitychange', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      leave();
    };
  }, [round]);

  const subjects = useContext(NumberTellers);
  const [tellers] = useState(() => createTellers(subjects));
  useEffect(() => () => tellers.close(), [tellers]);
  const [lang, setLang] = useKept('waymark:dice-call', home);
  const [shown, setShown] = useKept('waymark:dice-words', 'off');
  const [again, setAgain] = useState(0);
  const [call, setCall] = useState<Call | null>(null);
  /** The result whose first call is over: the cup can be lifted. */
  const [called, setCalled] = useState<unknown>(null);
  useEffect(() => {
    if (!result) return;
    const stop = new AbortController();
    const order = [lang, ...subjects.map((s) => s.id).filter((id) => id !== lang)];
    let now: Call = { of: result, lang, again, id: '', cards: [], done: false, unheard: false };
    const tell = (next: Partial<Call>) => {
      if (stop.signal.aborted) return;
      now = { ...now, ...next };
      setCall(now);
    };
    void callDice(tellers, order, result.dice, stop, (id, cards) => tell({ id, cards })).then(
      (heard) => {
        tell({ done: true, unheard: !heard });
        if (!stop.signal.aborted) setCalled(result);
      },
    );
    return () => stop.abort();
  }, [result, lang, again, subjects, tellers]);

  const current = call && call.of === result && call.lang === lang ? call : null;
  const listening = !current || current.again !== again || !current.done;
  const words = shown === 'on' || !!current?.unheard;
  const other = subjects.find((s) => s.id !== (current?.id || lang));

  const closed = stage === 'bet' ? (table?.closed ?? null) : null;
  const lifted = stage === 'lifted';
  const over = lifted && !!table?.closed;
  const idle = stage === 'bet' || lifted;
  const broke = idle && !over && gold !== null && gold < Math.min(...STAKES);
  /** Why a stake can’t be chosen. */
  const whyNot = (s: number) =>
    !idle || gold === null || !table
      ? null
      : s > gold
        ? 'Too little gold'
        : table.down + s > MOST_DOWN
          ? 'Past today’s limit'
          : null;
  const label =
    stage === 'lost'
      ? 'Ask again'
      : stage === 'throwing' || stage === 'called'
        ? 'Lift the cup'
        : over
          ? 'Back to the common room'
          : broke
            ? 'Go to a lesson'
            : lifted
              ? 'Throw again'
              : 'Throw';
  const busy = stage === 'throwing' || (stage === 'called' && called !== result);
  const unready = idle && !over && !broke && !(bet && stake && !whyNot(stake));

  // The one button changes its words under the finger: the second of a double tap presses nothing.
  const main = useRef<HTMLButtonElement>(null);
  const was = useRef(label);
  useLayoutEffect(() => {
    if (was.current !== label) holdTaps(main.current);
    was.current = label;
  }, [label]);
  const title = useRef<HTMLHeadingElement>(null);
  const closedTitle = useRef<HTMLHeadingElement>(null);
  const ready = !!table;
  useEffect(() => {
    if (ready && isLost(document.activeElement)) moveFocus(closedTitle.current ?? title.current);
  }, [ready, closed]);
  const won = lifted && !!result && result.paid > result.stake;
  useEffect(() => {
    if (won) cue('reward');
  }, [won]);

  const [info, setInfo] = useState(false);
  const press = () => {
    if (over) return onBack();
    if (broke) return onLesson();
    // A stake chosen earlier that no longer goes.
    if (idle && stake && whyNot(stake)) return;
    // From this tap, so that what is tapped later can sound.
    if (stage !== 'called')
      void tellers.load(lang).then(
        (n) => n.wake?.(),
        (e: unknown) => console.warn('dice: numbers', e),
      );
    round.press();
  };

  const said =
    lifted && result ? (
      <>
        <Die face={result.dice[0]} />
        <Die face={result.dice[1]} />
        <span>
          <b>{totalWords(result.dice)}</b>{' '}
          {result.paid > 0 ? `You get ${result.paid} gold.` : `You lose ${result.stake} gold.`}
        </span>
      </>
    ) : stage === 'throwing' ? (
      'Abu Sami is calling the dice…'
    ) : stage === 'lost' ? (
      'No answer came. Check your connection, then ask again. It is still the same throw, and it takes your gold only once.'
    ) : stage === 'called' ? (
      current?.unheard ? (
        'The sound didn’t play, so here is the call in writing.'
      ) : words && current?.cards[0] ? (
        current.cards[0].name ? (
          'Abu Sami taps:'
        ) : (
          'Abu Sami calls:'
        )
      ) : called === result ? (
        'Abu Sami has called the dice.'
      ) : (
        'Abu Sami is calling the dice…'
      )
    ) : broke ? (
      `You need ${Math.min(...STAKES)} gold to play. You earn gold in your lessons.`
    ) : (
      (state.why ?? 'Choose a bet and a stake. Then Abu Sami throws, and calls the two dice.')
    );
  const how = (
    <Button kind="quiet" aria-haspopup="dialog" onClick={() => setInfo(true)}>
      How it works
    </Button>
  );
  const purse = (left?: number) => (
    <p className="dice__purse">
      <span className="dice__gold">
        <CoinIcon />
        <b>{gold}</b> gold
      </span>
      {left !== undefined && (
        <span>
          <b>{left}</b> of {ROUNDS} rounds left today
        </span>
      )}
    </p>
  );
  const show = !table
    ? null
    : closed
      ? closed === 'goal'
        ? 'closed'
        : 'today'
      : lifted
        ? 'lifted'
        : 'cup';

  return (
    <>
      <div className="dice">
        <div className="dice__screen">
          <div className="dice__table">
            <DiceScene
              show={show}
              dice={lifted && result ? result.dice : null}
              calm={lifted && !!result && !result.paid}
            />
            <p className="dice__sign">
              <span>Played with Waymark gold only.</span> <span>Never real money.</span>
            </p>
          </div>
          <Panel title="Dice with Abu Sami" titleRef={title} className="dice__panel">
            {state.failed ? (
              <>
                <div className="dice__closed">
                  <p role="alert">The table couldn’t be read. Check your connection.</p>
                </div>
                <Button kind="plain" onClick={() => void round.read()}>
                  Try again
                </Button>
              </>
            ) : !table || gold === null ? (
              <p className="dice__said" role="status">
                Setting the table…
              </p>
            ) : closed ? (
              <>
                <div className="dice__closed">
                  <h2 ref={closedTitle} tabIndex={-1}>
                    {closed === 'goal' ? 'The dice table is closed' : 'Closed for today'}
                  </h2>
                  {closed === 'goal' ? (
                    <>
                      <p>
                        It opens once you reach today’s goal. Abu Sami is keeping a place for you.
                      </p>
                      <div
                        className="dice__meter"
                        role="img"
                        aria-label={`${table.minutes} of ${table.goal} minutes today`}
                      >
                        <i
                          style={{
                            width: `${Math.min(100, (100 * table.minutes) / table.goal)}%`,
                          }}
                        />
                      </div>
                      <p className="panel__note">
                        <b>
                          {table.minutes} of {table.goal} minutes
                        </b>{' '}
                        today
                      </p>
                    </>
                  ) : closed === 'rounds' ? (
                    <p>
                      You played your {ROUNDS === 10 ? 'ten' : ROUNDS} rounds, and Abu Sami has gone
                      home. {TOMORROW}
                    </p>
                  ) : (
                    <p>
                      The table never costs you more than {MOST_DOWN} gold a day, and the next stake
                      could. So Abu Sami has gone home. {TOMORROW}
                    </p>
                  )}
                </div>
                {closed === 'goal' ? (
                  <Button onClick={onLesson}>Go to a lesson</Button>
                ) : (
                  <Button kind="plain" onClick={onBack}>
                    Back to the common room
                  </Button>
                )}
                <div className="dice__foot">
                  {purse()}
                  {how}
                </div>
              </>
            ) : (
              <>
                <div className="dice__call">
                  {/* There before a throw, so that what comes into it is read out. */}
                  <p className="dice__said" role="status">
                    {said}
                  </p>
                  {result && words && current && (
                    <Written call={current} meaning={lifted ? diceWords(result.dice) : null} />
                  )}
                  {stage !== 'bet' && stage !== 'lost' && (
                    <div className="dice__ways-to-hear">
                      <Button
                        kind="plain"
                        busy={!result || listening}
                        onClick={() => setAgain((n) => n + 1)}
                      >
                        <EarIcon />
                        Hear again
                      </Button>
                      <Button kind="quiet" onClick={() => setShown(shown === 'on' ? 'off' : 'on')}>
                        {shown === 'on' ? 'Hide words' : 'Show words'}
                      </Button>
                      {other && (
                        <Button kind="quiet" onClick={() => setLang(other.id)}>
                          In {other.name}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
                {over ? (
                  <div className="dice__closed">
                    <h2>That was today’s last round</h2>
                    <p>{TOMORROW}</p>
                  </div>
                ) : (
                  <Bets
                    state={state}
                    choose={round.choose}
                    stakeOf={round.stakeOf}
                    whyNot={whyNot}
                  />
                )}
                <Button
                  ref={main}
                  kind={over ? 'plain' : 'main'}
                  busy={busy}
                  {...(unready && { 'aria-disabled': true })}
                  // A held key presses once.
                  onKeyDown={(e) => e.repeat && e.preventDefault()}
                  onClick={press}
                >
                  {label}
                </Button>
                {over ? (
                  <div className="dice__foot">
                    {purse()}
                    {how}
                  </div>
                ) : (
                  <>
                    {purse(table.roundsLeft)}
                    <div className="dice__foot">
                      <p className="dice__average">{AVERAGE}</p>
                      {how}
                    </div>
                  </>
                )}
              </>
            )}
          </Panel>
        </div>
      </div>
      {info && <DiceInfo onClose={() => setInfo(false)} />}
    </>
  );
}

const TOMORROW = 'The table opens again tomorrow, once you’ve reached your daily goal.';

const EarIcon = () => (
  <svg aria-hidden="true" width="1.1em" height="1.1em" viewBox="0 0 20 20" fill="currentColor">
    <path d="M2 7h4l5-4v14l-5-4H2z" />
    <path
      d="M14 6.5q2.5 3.5 0 7M16.5 4q4 6 0 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

/** Exactly what is heard: two numbers; and, once lifted, what they are in English. */
function Written({ call, meaning }: { call: Call; meaning: string | null }) {
  const [first] = call.cards;
  return (
    <p className="dice__words">
      {first && (
        <span className="dice__numbers" lang={first.lang} dir={first.dir}>
          {call.cards.map((card, i) => (
            <bdi key={i} aria-hidden={card.name ? true : undefined}>
              {card.written}
            </bdi>
          ))}
        </span>
      )}
      {first?.name && (
        <span className="visually-hidden">{call.cards.map((c) => c.name).join('; ')}</span>
      )}
      {meaning && <span className="dice__meaning">{meaning}</span>}
    </p>
  );
}

function Bets({
  state: { bet, stake, stage },
  choose,
  stakeOf,
  whyNot,
}: {
  state: DiceState;
  choose: ReturnType<typeof createRound>['choose'];
  stakeOf: (stake: number) => void;
  whyNot: (stake: number) => string | null;
}) {
  const locked = stage !== 'bet' && stage !== 'lifted';
  const off = (mine: boolean) => locked && !mine && { 'aria-disabled': true };
  return (
    <>
      <h3 className="dice__label">Your bet</h3>
      <div className="dice__row dice__bets" role="group" aria-label="Your bet">
        {BETS.map((b) => (
          <Button
            key={b.id}
            kind="plain"
            className={bet === b.id ? 'is-mine' : undefined}
            aria-pressed={bet === b.id}
            {...off(bet === b.id)}
            onClick={() => choose(b.id)}
          >
            <b>{b.name}</b> <span>{paysWords(b.pays)}</span>{' '}
            <span>
              {b.ways} in {WAYS}
            </span>
            {bet === b.id && (
              <>
                {' '}
                <span className="dice__mine">Your bet</span>
              </>
            )}
          </Button>
        ))}
      </div>
      <div className="dice__row dice__stakes" role="group" aria-label="Your stake, in gold">
        {STAKES.map((s) => {
          const why = whyNot(s);
          return (
            <Button
              key={s}
              kind="plain"
              className={stake === s ? 'is-mine' : undefined}
              aria-pressed={stake === s}
              aria-label={`${s} gold${why ? `. ${why}` : ''}`}
              {...off(stake === s)}
              {...(why && { 'aria-disabled': true })}
              onClick={() => !why && stakeOf(s)}
            >
              <span className="dice__coins">
                <CoinIcon />
                <b>{s}</b>
              </span>
              {why && <span className="dice__why">{why}</span>}
            </Button>
          );
        })}
      </div>
    </>
  );
}
