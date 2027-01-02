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
import { FailedCard } from '../ui/FailedCard.tsx';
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
  const label =
    stage === 'lost'
      ? 'Ask again'
      : stage === 'throwing' || stage === 'called'
        ? 'Lift the cup'
        : over
          ? 'Back to the common room'
          : lifted
            ? 'Throw again'
            : 'Throw';
  const busy = stage === 'throwing' || (stage === 'called' && called !== result);

  // The one button changes its words under the finger: the second of a double tap presses nothing.
  const main = useRef<HTMLButtonElement>(null);
  const was = useRef(label);
  useLayoutEffect(() => {
    if (was.current !== label) holdTaps(main.current);
    was.current = label;
  }, [label]);
  const title = useRef<HTMLHeadingElement>(null);
  const ready = !!table;
  useEffect(() => {
    if (ready && isLost(document.activeElement)) moveFocus(title.current);
  }, [ready, closed]);
  const won = lifted && !!result && result.paid > result.stake;
  useEffect(() => {
    if (won) cue('reward');
  }, [won]);

  const [info, setInfo] = useState(false);
  const press = () => {
    if (over) return onBack();
    // From this tap, so that what is tapped later can sound.
    if (stage !== 'called')
      void tellers.load(lang).then(
        (n) => n.wake?.(),
        (e: unknown) => console.warn('dice: numbers', e),
      );
    round.press();
  };

  return (
    <section className="lesson dice" aria-label="Dice with Abu Sami">
      <DiceScene dice={lifted && result ? result.dice : null} closed={closed} />
      <p className="dice__line">
        Played with Waymark gold only. <span>Never real money.</span>
      </p>
      {state.failed ? (
        <FailedCard retry={{ tries: 0, again: () => void round.read() }}>
          The dice table couldn’t be read.
        </FailedCard>
      ) : !table || gold === null ? (
        <p className="lesson__loading">Setting the table…</p>
      ) : closed ? (
        <Panel
          title={closed === 'goal' ? 'The dice table is closed' : 'Closed for today'}
          titleRef={title}
          className="dice__panel"
        >
          {state.why && <p role="alert">{state.why}</p>}
          {closed === 'goal' ? (
            <>
              <p>It opens once you reach today’s goal. Abu Sami is keeping a place for you.</p>
              <progress
                aria-label="Minutes today"
                max={table.goal}
                value={Math.min(table.minutes, table.goal)}
              />
              <p>
                <b>
                  {table.minutes} of {table.goal} minutes
                </b>{' '}
                today
              </p>
              <Button onClick={onLesson}>Go to a lesson</Button>
            </>
          ) : (
            <>
              {closed === 'rounds' ? (
                <>
                  <p>
                    You played your {ROUNDS === 10 ? 'ten' : ROUNDS} rounds, and Abu Sami has gone
                    home. The table opens again tomorrow, once you’ve reached your daily goal.
                  </p>
                  <p className="dice__note">
                    It also closes before you can be down more than {MOST_DOWN} gold in a day.
                  </p>
                </>
              ) : (
                <p>
                  The table closes before you can be down more than {MOST_DOWN} gold in a day. It
                  opens again tomorrow, once you’ve reached your daily goal.
                </p>
              )}
              <Button kind="plain" onClick={onBack}>
                Back to the common room
              </Button>
            </>
          )}
          <Purse gold={gold} />
        </Panel>
      ) : (
        <Panel
          title="Dice with Abu Sami"
          titleRef={title}
          className="dice__panel"
          aside={
            <Button kind="quiet" onClick={() => setInfo(true)}>
              How it works
            </Button>
          }
        >
          {/* There before a throw, so that what comes into it is read out. */}
          <p className="dice__said" role="status">
            {lifted && result ? (
              <>
                <Die face={result.dice[0]} />
                <Die face={result.dice[1]} />
                <span>
                  <b>{totalWords(result.dice)}</b>{' '}
                  {result.paid > 0
                    ? `You get ${result.paid} gold.`
                    : `You lose ${result.stake} gold.`}
                </span>
              </>
            ) : stage === 'throwing' ? (
              'Abu Sami is throwing…'
            ) : stage === 'called' ? (
              called === result ? (
                'Abu Sami has called the dice.'
              ) : (
                'Abu Sami is calling the dice…'
              )
            ) : null}
          </p>
          {result && (
            <>
              {current?.unheard && (
                <p className="dice__note" role="status">
                  The call couldn’t be played, so here it is in writing.
                </p>
              )}
              {words && current && <Written call={current} />}
              {lifted && <p className="dice__note">{diceWords(result.dice)}</p>}
            </>
          )}
          {stage !== 'bet' && stage !== 'lost' && (
            <div className="dice__tools">
              <Button
                kind="plain"
                busy={!result || listening}
                onClick={() => setAgain((n) => n + 1)}
              >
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
          <Bets state={state} choose={round.choose} stakeOf={round.stakeOf} />
          {stage === 'lost' && (
            <p className="dice__warning" role="alert">
              The answer to your throw didn’t arrive. Ask again: your stake is never taken twice.
            </p>
          )}
          {state.why && (
            <p className="dice__warning" role="alert">
              {state.why}
            </p>
          )}
          {over && <p className="dice__note">That was your last round today.</p>}
          <Button
            ref={main}
            className="dice__main"
            busy={busy}
            {...(stage === 'bet' && !(bet && stake) && { 'aria-disabled': true })}
            // A held key presses once.
            onKeyDown={(e) => e.repeat && e.preventDefault()}
            onClick={press}
          >
            {label}
          </Button>
          <div className="dice__foot">
            <Purse gold={gold} />
            <p>
              <b>{table.roundsLeft}</b> of {ROUNDS} rounds left today
            </p>
          </div>
          <p className="dice__note">{AVERAGE}</p>
        </Panel>
      )}
      {info && <DiceInfo onClose={() => setInfo(false)} />}
    </section>
  );
}

const Purse = ({ gold }: { gold: number }) => (
  <p className="dice__purse">
    <CoinIcon />
    <b>{gold}</b> gold
  </p>
);

/** Exactly what is heard: two numbers. */
function Written({ call }: { call: Call }) {
  const [first] = call.cards;
  if (!first) return null;
  return (
    <p className="dice__call">
      <span>{first.name ? 'Abu Sami taps:' : 'Abu Sami calls:'}</span>
      <span className="dice__words" lang={first.lang} dir={first.dir}>
        {call.cards.map((card, i) => (
          <bdi key={i} aria-hidden={card.name ? true : undefined}>
            {card.written}
          </bdi>
        ))}
      </span>
      {first.name && (
        <span className="visually-hidden">{call.cards.map((c) => c.name).join('; ')}</span>
      )}
    </p>
  );
}

function Bets({
  state: { bet, stake, stage },
  choose,
  stakeOf,
}: {
  state: DiceState;
  choose: ReturnType<typeof createRound>['choose'];
  stakeOf: (stake: number) => void;
}) {
  const locked = stage !== 'bet' && stage !== 'lifted';
  return (
    <>
      <div className="dice__bets" role="group" aria-label="Your bet">
        {BETS.map((b) => (
          <Button
            key={b.id}
            kind="plain"
            className="dice__bet"
            aria-pressed={bet === b.id}
            {...(locked && { 'aria-disabled': true })}
            onClick={() => choose(b.id)}
          >
            <span className="dice__name">{b.name}</span> <span>{paysWords(b.pays)}</span>{' '}
            <span>
              {b.ways} in {WAYS}
            </span>
            {bet === b.id && (
              <>
                {' '}
                <span className="dice__chosen">Your bet</span>
              </>
            )}
          </Button>
        ))}
      </div>
      <div className="dice__stakes" role="group" aria-label="Your stake">
        {STAKES.map((s) => (
          <Button
            key={s}
            kind="plain"
            aria-pressed={stake === s}
            {...(locked && { 'aria-disabled': true })}
            onClick={() => stakeOf(s)}
          >
            <CoinIcon />
            <span>
              {s}
              <span className="visually-hidden"> gold</span>
            </span>
          </Button>
        ))}
      </div>
    </>
  );
}
