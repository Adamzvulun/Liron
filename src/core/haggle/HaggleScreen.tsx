// Haggle's board (#1962), laid out as docs/design/haggle-v0. The price is in no word, label or
// attribute before its answer, unless the writing is asked for.
import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { StepBack } from '../city/PlaceScreen.tsx';
import { NumberTellers, type NumberCard, type NumberTeller } from '../numbers.ts';
import { CoinIcon } from '../player/icons.tsx';
import { guardTap } from '../player/useDialogFocus.ts';
import { WARE_GONE, type Haggle, type Ware } from '../progress/store.ts';
import { navigate } from '../router.ts';
import { wareName } from '../player/market.ts';
import { dropBackStep, useBackStep } from '../ui/backStep.ts';
import { Button, ButtonLink } from '../ui/Button.tsx';
import { LeaveRound } from '../ui/LeaveRound.tsx';
import { staysInRound, useRound } from '../ui/leaveRound.ts';
import { Panel } from '../ui/Panel.tsx';
import { PlaceWait } from '../ui/PlaceWait.tsx';
import '../player/settings.css';
import {
  answer,
  createVoice,
  dealRound,
  findSpeakers,
  finishRound,
  HAGGLED,
  isOver,
  keepChoices,
  nextPrice,
  OWNED,
  readChoices,
  underWay,
  UNSAID,
  type Ending,
  type HaggleCounter,
  type Round,
  type Speakers,
} from './haggle.ts';

/** How long “Next price” takes no press: it may stand where “Answer” was. */
const SETTLE_MS = 300;

const gp = (n: number) => n.toLocaleString('en-US');

type Hand = { teller: NumberTeller; round: Round; wake: () => void };
type Loaded =
  { kind: 'ready'; hands: Hand[] } | Exclude<Speakers, { kind: 'ready' }> | { kind: 'loading' };

const Tick = () => (
  <svg className="haggle__sign" viewBox="0 0 24 24" aria-hidden="true">
    <path d="m5 13 5 5 9-11" />
  </svg>
);

function Marks({ of, now }: { of: readonly boolean[]; now?: number }) {
  return (
    <ol className="haggle__marks" aria-label="The five prices">
      {Array.from({ length: 5 }, (_, i) => {
        const caught = of[i];
        const mark =
          caught === undefined ? (i === now ? 'now' : 'next') : caught ? 'caught' : 'missed';
        return (
          <li key={i} className={`haggle__mark is-${mark}`}>
            {mark === 'caught' ? (
              <Tick />
            ) : mark === 'missed' ? (
              <svg className="haggle__sign" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14" />
              </svg>
            ) : null}
            <span className="visually-hidden">
              {{ caught: 'caught', missed: 'not caught', now: 'now', next: 'to come' }[mark]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const Writing = ({ price }: { price: NumberCard }) =>
  price.name ? (
    <div className="haggle__writing" role="img" aria-label={price.name}>
      {price.written}
    </div>
  ) : (
    <div className="haggle__writing">
      <span lang={price.lang} dir={price.dir}>
        {price.written}
      </span>
      {price.latin && <small>{price.latin}</small>}
    </div>
  );

function WritingSwitch({ on, set }: { on: boolean; set: (on: boolean) => void }) {
  return (
    <div className="settings__row haggle__row">
      <label className="settings__press" htmlFor="haggle-writing">
        Show it in writing
      </label>
      <input
        id="haggle-writing"
        className="settings__switch"
        type="checkbox"
        role="switch"
        checked={on}
        onChange={(e) => set(e.target.checked)}
      />
    </div>
  );
}

/** Why nothing was recorded, about this ware. */
const refused = (why: string, full: number) =>
  why === HAGGLED
    ? `You already haggled today, on another tab or device, so the price stays at ${gp(full)} gold.`
    : why === WARE_GONE
      ? 'It’s a new day, and this is no longer on the stall. This haggle didn’t count: you can haggle over one of today’s wares.'
      : why === OWNED
        ? 'This is already yours. This haggle didn’t count: you can haggle over another ware.'
        : why;

export function HaggleScreen({
  ware,
  rules,
  counter,
  art,
  onClose,
}: {
  ware: Ware;
  rules: Haggle;
  counter: HaggleCounter;
  art: ReactNode;
  onClose: () => void;
}) {
  const tellers = useContext(NumberTellers);
  const [voice] = useState(createVoice);
  // The stall and the subjects as they were when Haggle was pressed.
  const [asked] = useState(() => ({ ware, rules, tellers }));
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' });
  const [tries, setTries] = useState(0);
  const [speaker, setSpeaker] = useState(() => readChoices().teller);
  const [writing, setWriting] = useState(() => readChoices().writing);
  const [round, setRound] = useState<Round | null>(null);
  const [marks, setMarks] = useState<boolean[]>([]);
  const [typed, setTyped] = useState('');
  const [empty, setEmpty] = useState(false);
  const [sound, setSound] = useState<'wait' | 'sounds' | 'over'>('over');
  const [mute, setMute] = useState(false);
  const [ending, setEnding] = useState<Ending | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const toldAt = useRef(0);
  const sending = useRef(false);

  useEffect(() => {
    let live = true;
    let opened: Array<() => void> = [];
    void (async () => {
      try {
        const found = await findSpeakers(asked.tellers, asked.rules.prices);
        if (found.kind !== 'ready') return live && setLoaded(found);
        opened = found.able.map((s) => () => s.numbers.close?.());
        if (!live) return opened.forEach((close) => close());
        const hands = await Promise.all(
          found.able.map(async (s) => ({
            teller: s.teller,
            round: await dealRound(s, asked.ware, asked.rules),
            wake: () => s.numbers.wake?.(),
          })),
        );
        if (live) setLoaded({ kind: 'ready', hands });
      } catch (e) {
        console.warn('haggle: prices not dealt', e);
        if (live) setLoaded({ kind: 'failed' });
      }
    })();
    return () => {
      live = false;
      voice.stop();
      opened.forEach((close) => close());
    };
  }, [asked, voice, tries]);

  const leave = useCallback(
    (then: () => void) => {
      if (staysInRound()) return;
      voice.stop();
      dropBackStep(() => {
        guardTap();
        then();
      });
    },
    [voice],
  );
  const toStall = useCallback(() => leave(onClose), [leave, onClose]);
  useBackStep(() => {
    voice.stop();
    onClose();
    return false;
  });
  useRound(!!round && underWay(round));

  const over = !!round && isOver(round);
  // A new board, or its end: the keyboard and a screen reader start at its title.
  useEffect(() => {
    if (!round || over) title.current?.focus({ preventScroll: true });
  }, [round, over, loaded, ending]);

  const hands = loaded.kind === 'ready' ? loaded.hands : [];
  const hand = hands.find((h) => h.teller.id === speaker) ?? hands[0];
  const price = round && round.prices[round.at];

  const say = (card: NumberCard) => {
    setSound('wait');
    void voice.say(card, setSound).then((played) => {
      if (!played) setMute(true);
    });
  };
  /** Shows the next price's field and says it, all within the tap: a phone opens its keys only then. */
  const ask = (to: Round) => {
    const card = to.prices[to.at];
    flushSync(() => {
      setRound(to);
      setTyped('');
      setEmpty(false);
      setMute(false);
    });
    hand?.wake();
    field.current?.focus();
    if (card) say(card);
  };
  const send = async (done: Round) => {
    if (sending.current) return;
    sending.current = true;
    setEnding(null);
    const got = await finishRound(counter, done);
    sending.current = false;
    setEnding(got);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!round) return;
    const got = answer(round, typed);
    if (got === round) return setEmpty(true);
    toldAt.current = performance.now();
    flushSync(() => {
      setRound(got);
      setMarks((m) => [...m, got.right === true]);
    });
    next.current?.focus();
  };
  const onward = (at: number) => {
    if (!round || at - toldAt.current < SETTLE_MS) return;
    voice.stop();
    const to = nextPrice(round);
    if (!isOver(to)) return ask(to);
    setRound(to);
    void send(to);
  };

  const full = asked.ware.price;
  const won = ending?.kind === 'done' && ending.won;
  const back = <Button onClick={toStall}>Back to the stall</Button>;
  const thing = <div className="haggle__thing">{art}</div>;

  let head = 'Haggle';
  let body: ReactNode;
  let card = true;
  if (over) {
    head = ending?.kind === 'refused' ? 'No new price' : `${round.caught} of 5 caught`;
    body = (
      <>
        {ending?.kind !== 'refused' && <Marks of={marks} />}
        {thing}
        {!ending ? (
          <PlaceWait of="answer" className="haggle__wait">
            Settling the price…
          </PlaceWait>
        ) : ending.kind === 'again' ? (
          <>
            <p role="alert">{ending.text}</p>
            <Button onClick={() => void send(round)}>Ask again</Button>
          </>
        ) : ending.kind === 'refused' ? (
          <>
            <p role="alert">{refused(ending.text, full)}</p>
            {back}
          </>
        ) : (
          <>
            {ending.won && ending.now !== null && (
              <>
                <p className="haggle__price">
                  <span>
                    <span className="visually-hidden">Was </span>
                    <s>{gp(full)}</s>
                  </span>
                  <strong>
                    <span className="visually-hidden">Now </span>
                    <CoinIcon /> {gp(ending.now)}
                  </strong>
                </p>
                <p>
                  That’s {gp(full - ending.now)} gold less. The price holds today, for one purchase.
                </p>
              </>
            )}
            {ending.won && ending.now === null && (
              <p>You caught enough. The stall shows what it costs now.</p>
            )}
            {!ending.won && (
              <p>
                It takes {round.need} to bring a price down, so this one stays at {gp(full)} gold.
                You can haggle again tomorrow.
              </p>
            )}
            {back}
          </>
        )}
      </>
    );
  } else if (round && price) {
    card = false;
    const told = round.right !== null;
    body = (
      <>
        <div className="haggle__top">
          <p>Price {round.at + 1} of 5</p>
          <Marks of={marks} now={round.at} />
        </div>
        <p role="status">{mute && 'The recording couldn’t play, so here it is in writing.'}</p>
        {!mute && (
          <>
            <Button
              kind="plain"
              className="haggle__hear"
              busy={sound === 'wait'}
              onClick={() => say(price)}
            >
              <svg
                className={`haggle__speaker${sound === 'sounds' ? ' is-playing' : ''}`}
                viewBox="0 0 32 24"
                aria-hidden="true"
              >
                <path d="M3 9h5l7-6v18l-7-6H3z" />
                <path className="wave" d="M20 8.5a5 5 0 0 1 0 7" />
                <path className="wave" d="M24.5 5a10 10 0 0 1 0 14" />
              </svg>
              {sound === 'wait' ? 'One moment…' : 'Hear again'}
            </Button>
            {!told && (
              <WritingSwitch
                on={writing}
                set={(on) => {
                  setWriting(on);
                  keepChoices({ writing: on });
                }}
              />
            )}
          </>
        )}
        {!told && (writing || mute) && <Writing price={price} />}
        {/* In the page before the verdict, so it is said as it comes. */}
        <div role="status">
          {told && (
            <div className={`haggle__told${round.right ? ' is-right' : ''}`}>
              <p className="haggle__verdict">
                {round.right && <Tick />}
                <span>
                  {round.right ? `Right: ${price.n}` : `Not ${Number(typed)}. He said ${price.n}.`}
                </span>
              </p>
              <Writing price={price} />
            </div>
          )}
        </div>
        {told ? (
          <Button ref={next} onClick={(e) => onward(e.timeStamp)}>
            {round.at === round.prices.length - 1 ? 'See your price' : 'Next price'}
          </Button>
        ) : (
          <form className="haggle__answer" onSubmit={submit} noValidate>
            <label htmlFor="haggle-price">Which price did he say?</label>
            <input
              ref={field}
              id="haggle-price"
              className="panel__input haggle__field"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={3}
              autoComplete="off"
              enterKeyHint="done"
              aria-describedby="haggle-empty"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                setEmpty(false);
              }}
            />
            <Button type="submit">Answer</Button>
            <p id="haggle-empty" className="haggle__empty" role="status">
              {empty && 'Type the price as a number first.'}
            </p>
          </form>
        )}
      </>
    );
  } else if (hand) {
    body = (
      <>
        {thing}
        <p>
          The merchant says five prices, one at a time. Type each one as a number. Catch{' '}
          {rules.need}, and you pay {gp((full * (100 - rules.off)) / 100)} gold for it today, not{' '}
          {gp(full)}.
        </p>
        <p className="panel__note">One haggle a day. Leaving before the end doesn’t use it up.</p>
        {hands.length > 1 && (
          <fieldset className="haggle__speaks">
            <legend>He says them in</legend>
            {hands.map((h) => (
              <label key={h.teller.id}>
                <input
                  type="radio"
                  name="haggle-speaks"
                  checked={h === hand}
                  onChange={() => {
                    setSpeaker(h.teller.id);
                    keepChoices({ teller: h.teller.id });
                  }}
                />
                {h.teller.id === 'morse' ? 'Morse code' : h.teller.name}
              </label>
            ))}
          </fieldset>
        )}
        <WritingSwitch
          on={writing}
          set={(on) => {
            setWriting(on);
            keepChoices({ writing: on });
          }}
        />
        <Button onClick={() => ask(hand.round)}>Start</Button>
      </>
    );
  } else if (loaded.kind === 'short') {
    body = (
      <>
        {thing}
        <p>The merchant says prices, and you type the number. First you need a few numbers:</p>
        {loaded.learn.map((l) => (
          <p key={l.href}>
            <strong>{l.need}</strong> {l.have}
          </p>
        ))}
        <div className="haggle__ways">
          {loaded.learn.map((l, i) => (
            <ButtonLink
              key={l.href}
              href={l.href}
              kind={i ? 'plain' : 'main'}
              onClick={(e) => {
                e.preventDefault();
                leave(() => navigate(l.href));
              }}
            >
              {l.go}
            </ButtonLink>
          ))}
        </div>
      </>
    );
  } else {
    body = (
      <>
        {thing}
        {loaded.kind === 'loading' ? (
          <PlaceWait of="answer" className="haggle__wait">
            Reading the merchant’s prices…
          </PlaceWait>
        ) : (
          <>
            <p role="alert">{UNSAID}</p>
            <Button
              onClick={() => {
                setLoaded({ kind: 'loading' });
                setTries((n) => n + 1);
              }}
            >
              Try again
            </Button>
          </>
        )}
      </>
    );
  }
  return (
    <>
      <StepBack to="Market" onBack={toStall} />
      <LeaveRound />
      <Panel
        title={head}
        className="haggle"
        titleRef={title}
        aside={
          <span className="haggle__ware">
            {wareName(asked.ware)}{' '}
            {!won && (
              <span>
                <CoinIcon /> {gp(full)}
              </span>
            )}
          </span>
        }
      >
        <div className={`haggle__body${card ? ' haggle__body--card' : ''}`}>{body}</div>
      </Panel>
    </>
  );
}
