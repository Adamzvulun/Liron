// Trading with a friend (#1948): the offers at the top of the Fellowship, and "Offer a trade"
// under each friend.
import { useEffect, useRef, useState } from 'react';
import type { Look } from '../avatar/looks.ts';
import { WarePicture } from '../home/corner/WarePicture.tsx';
import { STARTER } from '../home/layout.ts';
import { isFurniture } from '../player/market.ts';
import { DyeCloth, WareThing } from '../player/WareThing.tsx';
import { Button } from '../ui/Button.tsx';
import {
  answeredWords,
  NO_MORE_TODAY,
  RELOAD,
  thingWords,
  tradeProblem,
  tradeWords,
  untilWords,
} from './tradeWords.ts';
import { isNamed, type Offer, type TradeThings } from './trades.ts';
import type { Press, Said, Trading } from './useTrades.ts';
import './trades.css';

const lost = () =>
  document.activeElement === document.body || !!document.activeElement?.matches(':disabled');

/** Where what happened is said. It takes the focus when the button pressed has gone. */
export function TradeSaid({
  said,
  at,
  watch,
}: {
  said: Said;
  at: string;
  /** What else may take that button away, after the line is said. */
  watch?: unknown;
}) {
  const line = useRef<HTMLParagraphElement>(null);
  const words = said?.at === at ? said.words : '';
  useEffect(() => {
    if (!words) return;
    if (lost()) line.current?.focus({ preventScroll: true });
    // Braces: Chromium’s scrollIntoView returns a promise, which is no cleanup.
    void line.current?.scrollIntoView({ block: 'nearest' });
  }, [words]);
  useEffect(() => {
    if (words && lost()) line.current?.focus({ preventScroll: true });
  }, [words, watch]);
  return (
    <p ref={line} className="trades__said" role="status" tabIndex={-1}>
      {words}
    </p>
  );
}

/** The thing itself, as the Market draws it. */
function Drawing({ id, look }: { id: string; look: Look }) {
  return (
    <span className="trades__picture">
      {isFurniture(id) ? (
        // shortcut: on the starting walls, not yours; pass the player's room if that reads wrong.
        <WarePicture id={id} home={STARTER} className="market__room" onLost={() => {}} />
      ) : id.endsWith('-dye') ? (
        <DyeCloth id={id} />
      ) : (
        <WareThing id={id} look={look} />
      )}
    </span>
  );
}

function Sides({
  give,
  get,
  look,
  grouped,
}: {
  give: string;
  get: string;
  look: Look;
  /** Named groups, for the one being looked over. */
  grouped?: boolean;
}) {
  return (
    <div className="trades__sides">
      {(
        [
          ['You give', give],
          ['You get', get],
        ] as const
      ).map(([label, id]) => (
        <div
          key={label}
          className="trades__side"
          {...(grouped && { role: 'group', 'aria-label': label })}
        >
          <span className="trades__label">{label}</span>
          {isNamed(id) && <Drawing id={id} look={look} />}
          <span className="trades__name">{thingWords(id)}</span>
        </div>
      ))}
    </div>
  );
}

/** Offers waiting for you, then your own. */
export function TradeLists({ trading, look }: { trading: Trading; look: Look }) {
  const { offers, said, busy } = trading;
  if (!offers) return null;
  const waiting = offers.filter((o) => !o.mine && o.state === 'open');
  // One taken back, by you or by time, has nothing more to say.
  const yours = offers.filter((o) => o.mine && o.state !== 'back');
  return (
    <div className="trades">
      <TradeSaid said={said} at="top" watch={offers} />
      {waiting.length > 0 && (
        <>
          <h3 className="fellowship__subheading">Offers waiting for you</h3>
          <ul className="panel__rows" aria-label="Offers waiting for you">
            {waiting.map((o) => (
              <li key={o.id} className="trades__card">
                <TradeCard
                  offer={o}
                  look={look}
                  busy={busy}
                  onAnswer={trading.answer}
                  onWithdraw={trading.withdraw}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      {yours.length > 0 && (
        <>
          <h3 className="fellowship__subheading">Your offers</h3>
          <ul className="panel__rows" aria-label="Your offers">
            {yours.map((o) => (
              <li key={o.id} className="trades__card">
                <TradeCard
                  offer={o}
                  look={look}
                  busy={busy}
                  onAnswer={trading.answer}
                  onWithdraw={trading.withdraw}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function TradeCard({
  offer: o,
  look,
  busy,
  onAnswer,
  onWithdraw,
}: {
  offer: Offer;
  look: Look;
  busy: boolean;
  onAnswer: (o: Offer, yes: boolean) => void;
  onWithdraw: (o: Offer) => void;
}) {
  if (o.state !== 'open') return <p className="trades__line">{answeredWords(o)}</p>;
  // No yes to what can’t be shown; it can still be turned down or taken back.
  const unseen = !isNamed(o.give) || !isNamed(o.want);
  return (
    <>
      <p className="trades__who">{o.name}</p>
      <Sides give={o.mine ? o.give : o.want} get={o.mine ? o.want : o.give} look={look} />
      <p className="panel__note">{untilWords(o.until)}</p>
      {o.why && <p className="trades__why">{tradeWords(o.why, o.whose, o.name)}</p>}
      {unseen && <p className="trades__why">{RELOAD}</p>}
      <div className="fellowship__buttons">
        {o.mine ? (
          <Button kind="quiet" busy={busy} onClick={() => onWithdraw(o)}>
            Take it back
          </Button>
        ) : (
          <>
            <Button
              kind="plain"
              busy={busy}
              disabled={!!o.why || unseen}
              onClick={() => onAnswer(o, true)}
            >
              Yes, trade
            </Button>
            <Button kind="quiet" busy={busy} onClick={() => onAnswer(o, false)}>
              No, thanks
            </Button>
          </>
        )}
      </div>
    </>
  );
}

/** Under one friend: "Offer a trade", and the picker it opens. */
export function TradeFriend({
  friend,
  trading,
  look,
}: {
  friend: { id: string; name: string };
  trading: Trading;
  look: Look;
}) {
  const { source, offers, refusals, busy } = trading;
  const open = trading.open === friend.id;
  const opener = useRef<HTMLButtonElement>(null);
  const was = useRef(open);
  useEffect(() => {
    if (was.current && !open && lost()) opener.current?.focus({ preventScroll: true });
    was.current = open;
  }, [open]);
  const [things, setThings] = useState<TradeThings | 'loading' | { problem: string }>('loading');
  useEffect(() => {
    if (!open || !source) return;
    let live = true;
    source.things(friend.id).then(
      (t) => live && setThings(t),
      (error: unknown) => {
        console.warn('trades: things not read', error);
        // Lists already shown stay; the refusal that asked for them is said.
        if (live)
          setThings((now) =>
            typeof now === 'object' && 'mine' in now
              ? now
              : { problem: tradeProblem(error, friend.name) },
          );
      },
    );
    return () => {
      live = false;
    };
  }, [open, source, friend.id, friend.name, refusals]);

  if (!offers) return null;
  return (
    <div className="trades__friend">
      {open ? (
        <TradePicker
          name={friend.name}
          things={things}
          look={look}
          busy={busy}
          onPicked={trading.guard.move}
          onSend={(give, want) => trading.send(friend, give, want)}
          onCancel={(e) => trading.toggle(null, e)}
        />
      ) : (
        <Button
          ref={opener}
          kind="quiet"
          aria-label={`Offer a trade with ${friend.name}`}
          onClick={(e) => {
            setThings('loading');
            trading.toggle(friend.id, e);
          }}
        >
          Offer a trade
        </Button>
      )}
      <TradeSaid said={trading.said} at={friend.id} watch={things} />
    </div>
  );
}

export function TradePicker({
  name,
  things,
  look,
  busy,
  onPicked,
  onSend,
  onCancel,
}: {
  name: string;
  things: TradeThings | 'loading' | { problem: string };
  look: Look;
  busy: boolean;
  onPicked: () => void;
  onSend: (give: string, want: string) => void;
  onCancel: (e: Press) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<{ give?: string; want?: string }>({});
  // The opener has gone, and a list read again may take the button pressed.
  useEffect(() => {
    if (lost()) box.current?.focus({ preventScroll: true });
  }, [things]);
  const read = typeof things === 'object' && 'mine' in things ? things : null;
  // A pick that is no longer on offer is dropped.
  const give = read?.mine.find((t) => t.id === picked.give && !t.why)?.id;
  const want = read?.theirs.find((id) => id === picked.want);
  const both = !!(give && want);
  useEffect(() => {
    if (both) void preview.current?.scrollIntoView({ block: 'nearest' });
  }, [both]);

  const list = (
    heading: string,
    side: 'give' | 'want',
    items: readonly { id: string; why: string | null }[],
  ) => (
    <div role="group" aria-label={heading}>
      <h4 className="trades__heading">{heading}</h4>
      <ul className="trades__things">
        {items.map(({ id, why }) => (
          <li key={id}>
            <button
              type="button"
              className="trades__thing"
              aria-pressed={picked[side] === id}
              disabled={!!why}
              onClick={() => {
                onPicked();
                setPicked((p) => ({ ...p, [side]: id }));
              }}
            >
              <Drawing id={id} look={look} />
              <span className="trades__name">{thingWords(id)}</span>
            </button>
            {why && <span className="trades__why">{tradeWords(why, 'yours', name)}</span>}
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div
      ref={box}
      className="trades__picker"
      role="group"
      aria-label={`Offer ${name} a trade`}
      tabIndex={-1}
    >
      {/* First, where the opener stood. Waits while an offer is on its way: closing must not
          look like calling it back. */}
      <Button kind="quiet" busy={busy} onClick={onCancel}>
        Cancel
      </Button>
      {things === 'loading' && <p className="trades__line">Reading what you could trade…</p>}
      {typeof things === 'object' && 'problem' in things && (
        <p className="trades__line">{things.problem}</p>
      )}
      {read &&
        (read.left === 0 ? (
          <p className="trades__line">{NO_MORE_TODAY}</p>
        ) : !read.mine.length || !read.theirs.length ? (
          <>
            {!read.mine.length && (
              <p className="trades__line">You have nothing {name} doesn’t already have.</p>
            )}
            {!read.theirs.length && (
              <p className="trades__line">{name} has nothing you can trade for right now.</p>
            )}
          </>
        ) : (
          <>
            {list('What will you give?', 'give', read.mine)}
            {list(
              `What will you ask ${name} for?`,
              'want',
              read.theirs.map((id) => ({ id, why: null })),
            )}
            {give && want && (
              <div ref={preview} className="trades__preview">
                <Sides give={give} get={want} look={look} grouped />
                <Button kind="main" busy={busy} onClick={() => onSend(give, want)}>
                  Send the offer
                </Button>
              </div>
            )}
          </>
        ))}
    </div>
  );
}
