import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BET_DAYS } from '../progress/economy.ts';
import type { MyBet } from '../progress/store.ts';
import { Button } from '../ui/Button.tsx';
import { Panel } from '../ui/Panel.tsx';
import { CoinIcon } from './icons.tsx';
import { BET_PLACED, BET_UNANSWERED, betSays } from './player.ts';
import { useTapGuard } from './tapGuard.ts';
import './bet.css';

const inWords = (n: number) => (n === 7 ? 'seven' : String(n));
const minutes = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;

/** The Notice Board’s card for a bet on yourself (#1912). */
export function BetCard({
  data: { price, pays, starts, goal, bet },
  gold,
  pending,
  busy,
  waiting,
  onPlace,
}: {
  data: MyBet;
  gold: number | null;
  /** A try has no answer yet: pressing only asks for it. */
  pending: boolean;
  /** The press is still waited for. */
  busy: boolean;
  /** A round waits on this device to be saved. */
  waiting: boolean;
  onPlace: () => Promise<string | null>;
}) {
  const [said, setSaid] = useState('');
  const guard = useTapGuard(true);
  // It pushes the chests down as it arrives, and a button may come with a newer read than the one
  // shown: taps wait a moment.
  useLayoutEffect(() => guard.move(), [guard.move, bet?.state]);
  const heading = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  const on = bet?.state === 'on';
  const days = bet?.days.length ?? BET_DAYS;
  const short = gold === null ? 0 : Math.max(0, price - gold);
  // The button went, or was turned off, under the keyboard: focus goes to the card’s heading.
  useEffect(() => {
    if (!pressed.current || busy) return;
    const at = document.activeElement;
    if (at === document.body || (card.current?.contains(at) && at?.matches(':disabled'))) {
      pressed.current = false;
      heading.current?.focus();
    }
  }, [on, busy, said, short]);
  const place = async () => {
    pressed.current = true;
    setSaid('');
    const why = await onPlace();
    // No answer is said for as long as its try is kept.
    // No reason given: the bet is on.
    if (why !== BET_UNANSWERED) setSaid(why ?? BET_PLACED);
  };
  return (
    <div ref={card} {...guard.list}>
      <Panel title="A bet on yourself" titleRef={heading} className="bet">
        {on ? (
          <>
            <ol className="bet__marks" aria-label={`Your ${inWords(days)} days`}>
              {bet.days.map((done, i) => (
                <li key={i} className={done ? 'bet__mark is-done' : 'bet__mark'}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="11" />
                  </svg>
                  <span className="visually-hidden">
                    Day {i + 1} of {days}, {done ? 'done' : 'not done yet'}
                  </span>
                </li>
              ))}
            </ol>
            <p className="panel__note">
              Reach {minutes(bet.goal)} a day, {inWords(days)} days running, and get {pays} gold
              back.
              {bet.firstDay > bet.today && ` The ${inWords(days)} days start tomorrow.`}
            </p>
            {goal !== bet.goal && (
              <p className="panel__note">
                Your goal is now {minutes(goal)}. This bet keeps {minutes(bet.goal)}.
              </p>
            )}
          </>
        ) : (
          <>
            {bet?.state === 'lost' && (
              <p className="panel__note">
                The {inWords(days)} days weren’t full this time. The {price} gold is spent.
              </p>
            )}
            {bet?.state === 'won' && <p className="panel__note">You won your last bet.</p>}
            <p className="panel__note">
              Reach your daily goal {inWords(days)} days running. Put down {price} gold, and get{' '}
              {pays} back.
            </p>
            <p className="panel__note">
              Your goal now is {minutes(goal)}. The {inWords(days)} days start {starts}. A day saved
              by a shield doesn’t count.
            </p>
            <div className="bet__act">
              <Button
                className="bet__put"
                busy={busy}
                disabled={!pending && (gold === null || short > 0)}
                onClick={() => void place()}
              >
                <CoinIcon />
                {busy ? 'Putting it down…' : `Put down ${price} gold`}
              </Button>
              {!pending && short > 0 && <span className="panel__note">{short} more gold</span>}
            </div>
          </>
        )}
        {waiting && (
          <p className="panel__note">A round still to be saved counts on the day it’s saved.</p>
        )}
        <p className="panel__note bet__said" role="status">
          {betSays(said, on, pending, busy)}
        </p>
      </Panel>
    </div>
  );
}
