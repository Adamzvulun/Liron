// The Pairs screen (#1913, docs/design/pairs/): the start, the table and the result. It knows
// nothing of any subject.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { PAIRS_GOLD } from '../progress/economy.ts';
import { guardTap, holdTaps } from '../player/useDialogFocus.ts';
import { CoinIcon } from '../player/icons.tsx';
import { Button } from '../ui/Button.tsx';
import { isLost, moveFocus } from '../ui/screenFocus.ts';
import { cardName, cardState, type CardState, type Pair } from './rules.ts';
import { usePairs } from './usePairs.ts';
import { useWriting } from './writing.ts';
import '../player/settings.css';
import './pairs.css';

interface Props {
  /** What the start card says a game is. */
  intro: string;
  /** Why it can't be played yet, in place of the way to deal. */
  few: string | null;
  /** One pair of cards to show on the start card. */
  sample: Pair;
  pick: () => readonly Pair[];
  finish: (key: string) => Promise<{ paid: number }>;
}

export function Pairs({ intro, few, sample, pick, finish }: Props) {
  const [dealt, setDealt] = useState(false);
  const [writing, setWriting] = useWriting();
  const id = useId();
  return (
    <section className="lesson pairs" aria-label="Pairs">
      {dealt ? (
        <Play pick={pick} finish={finish} writing={writing} />
      ) : (
        <div className="lesson__card wood-board lesson__start">
          <div className="pairs__sample" aria-hidden="true">
            {[true, false].map((sound) => (
              <span key={String(sound)} className="is-open">
                <Face pair={sample} sound={sound} state="open" writing={writing} />
              </span>
            ))}
          </div>
          <h2 className="lesson__title">Pairs</h2>
          {few ? (
            <p>{few}</p>
          ) : (
            <>
              <p>{intro}</p>
              <div className="settings__row pairs__writing">
                <label className="settings__press" htmlFor={id}>
                  Show the sounds in writing
                </label>
                <input
                  id={id}
                  className="settings__switch"
                  type="checkbox"
                  role="switch"
                  checked={writing}
                  onChange={(e) => setWriting(e.target.checked)}
                />
              </div>
              <Button onClick={() => setDealt(true)}>Deal the cards</Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Play({ pick, finish, writing }: Pick<Props, 'pick' | 'finish'> & { writing: boolean }) {
  const { game, playing, mute, said, gold, done, press, askAgain, again } = usePairs(pick, finish);
  // A card that took its button away hands the focus on, and a double tap takes nothing there.
  useEffect(() => {
    guardTap();
    // The table and the result start at the top: on a short screen the start card left it scrolled.
    window.scrollTo(0, 0);
    if (isLost(document.activeElement)) moveFocus(document.querySelector('section.lesson h2'));
  }, [done]);
  return (
    <>
      {done ? (
        <Result turns={game.turns} gold={gold} askAgain={askAgain} again={again} />
      ) : (
        <div className="lesson__card wood-board">
          <h2 className="visually-hidden">Pairs</h2>
          <div
            className="pairs__table"
            role="group"
            aria-label="Cards"
            data-cards={game.cards.length}
          >
            {game.cards.map(({ pair, sound }, i) => {
              const state = cardState(game, i);
              const unheard = sound && mute.has(pair.id);
              const name = cardName(game, i, writing, unheard);
              return (
                <Button
                  key={i}
                  kind="quiet"
                  className={`pairs__card is-${state}`}
                  // Where a name has words in another language, it is text: a label can’t mark them.
                  aria-label={pair.say ? undefined : name}
                  // A found letter has nothing left to do; a found sound still plays.
                  aria-disabled={(state === 'found' && !sound) || undefined}
                  onClick={() => press(i)}
                >
                  <Face
                    pair={pair}
                    sound={sound}
                    state={state}
                    playing={playing === i}
                    writing={writing}
                    unheard={unheard}
                  />
                  {pair.say && <span className="visually-hidden">{pair.say(name)}</span>}
                </Button>
              );
            })}
          </div>
        </div>
      )}
      {/* There from the deal, so that what comes into it is read out. */}
      <p className="visually-hidden" role="status">
        {!done && said && (game.cards[0]?.pair.say?.(said) ?? said)}
      </p>
    </>
  );
}

interface FaceProps {
  pair: Pair;
  sound: boolean;
  state: CardState;
  playing?: boolean;
  writing: boolean;
  /** The sound couldn't play. */
  unheard?: boolean;
}

/** What a card shows. Every closed one is the same HTML. */
export function Face({ pair, sound, state, playing, writing, unheard }: FaceProps) {
  const face = useRef<HTMLSpanElement>(null);
  const up = state !== 'closed';
  const was = useRef(up);
  // A new face comes round from its edge. Only on a change: a class would turn every card at once,
  // or mark the ones that have been up.
  useLayoutEffect(() => {
    if (was.current === up) return;
    was.current = up;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    face.current?.animate(
      [{ transform: 'perspective(600px) rotateY(90deg)' }, { transform: 'none' }],
      { duration: 180, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
    );
  }, [up]);
  const found = state === 'found';
  const sign = (
    <span lang={pair.lang} dir={pair.dir}>
      {pair.sign}
    </span>
  );
  const under = pair.under ?? (found ? pair.meaning : undefined);
  return (
    <>
      <span ref={face} className="pairs__face" data-lang={pair.lang} aria-hidden="true">
        {!up ? (
          <svg className="pairs__diamond" viewBox="0 0 32 40">
            <path d="M16 3 29 20 16 37 3 20Z" />
          </svg>
        ) : sound ? (
          <>
            <Speaker playing={playing} unheard={unheard} />
            {(writing || unheard) && pair.written}
            {found &&
              (under ? (
                <span className="pairs__under">{under}</span>
              ) : (
                <span className="pairs__under pairs__under--letter">{sign}</span>
              ))}
          </>
        ) : (
          <>
            <span className="pairs__letter" lang={pair.lang} dir={pair.dir}>
              {pair.sign}
            </span>
            {under && <span className="pairs__under">{under}</span>}
          </>
        )}
      </span>
      {found && (
        <svg className="pairs__tick" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m5 13 5 5 9-11" />
        </svg>
      )}
    </>
  );
}

const Speaker = ({ playing, unheard }: { playing?: boolean; unheard?: boolean }) => (
  <svg className={`pairs__speaker${playing ? ' is-playing' : ''}`} viewBox="0 0 32 24">
    <path d="M3 9h5l7-6v18l-7-6H3z" />
    {unheard ? (
      <path d="m21 8 8 8M29 8l-8 8" />
    ) : (
      <>
        <path className="wave" d="M20 8.5a5 5 0 0 1 0 7" />
        <path className="wave" d="M24.5 5a10 10 0 0 1 0 14" />
      </>
    )}
  </svg>
);

function Result({
  turns,
  gold,
  askAgain,
  again,
}: {
  turns: number;
  gold: ReturnType<typeof usePairs>['gold'];
  askAgain: () => void;
  again: () => void;
}) {
  const told = useId();
  const title = useRef<HTMLHeadingElement>(null);
  // The lost answer’s box is taller: when it comes or goes, “Play again” moves, so a tap just
  // after presses nothing (a double tap on “Ask again” dealt a new game).
  const box = useRef<HTMLDivElement>(null);
  const wasLost = useRef(false);
  useLayoutEffect(() => {
    if (wasLost.current !== !!gold?.lost) holdTaps(box.current);
    wasLost.current = !!gold?.lost;
  }, [gold]);
  // “Ask again” goes with its answer.
  useEffect(() => {
    if (isLost(document.activeElement)) moveFocus(title.current);
  }, [gold]);
  return (
    <div ref={box} className="lesson__card wood-board lesson__start">
      {/* Described by the gold, so the focus coming here reads that out too. */}
      <h2 ref={title} className="lesson__title" aria-describedby={told}>
        All pairs found
      </h2>
      <p className="pairs__turns">{turns} turns</p>
      <div id={told} className="pairs__gold" role="status">
        {!gold ? null : gold.paid !== null ? (
          gold.paid > 0 ? (
            <p className="pairs__paid">
              <CoinIcon />+{gold.paid} gold for your first game today
            </p>
          ) : (
            <p className="lesson__note">
              No gold this time. The first game of each day pays {PAIRS_GOLD}.
            </p>
          )
        ) : gold.lost ? (
          <div className="lesson__warning not-saved">
            <p>We couldn’t check your gold.</p>
            <Button kind="plain" busy={gold.asking} onClick={askAgain}>
              Ask again
            </Button>
          </div>
        ) : (
          <p className="lesson__note">Checking your gold…</p>
        )}
      </div>
      <Button onClick={again}>Play again</Button>
    </div>
  );
}
