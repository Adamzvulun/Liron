import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { WarePicture } from '../home/corner/WarePicture.tsx';
import type { Look } from '../avatar/looks.ts';
import { shapes, useShapes } from '../avatar/shapes.ts';
import { cameFrom } from '../router.ts';
import {
  NO_ANSWER,
  NO_ANSWER_PURSE,
  WARE_GONE,
  type MarketStall,
  type Ware,
} from '../progress/store.ts';
import { Link } from '../Link.tsx';
import { Button } from '../ui/Button.tsx';
import { Panel } from '../ui/Panel.tsx';
import { LATE_AFTER_MS, PlaceWait } from '../ui/PlaceWait.tsx';
import { CoinIcon, ShieldIcon } from './icons.tsx';
import { askAgain, newWaresIn, nextMidnight } from './newWares.ts';
import { READING_HOME, UNREAD_HOME, wareName, wareNote, whereIs } from './market.ts';
import { TryOn, type Home } from './TryOn.tsx';
import { useBackTidy } from '../ui/backStep.ts';
import { parseLayout, STARTER, type RoomId } from '../home/layout.ts';
import { GiftOffer, type Giving } from '../fellowship/GiftOffer.tsx';
import { DyeCloth, WareThing } from './WareThing.tsx';
import './market.css';

/** A ware for your house: shown in your room. */
const forHome = (w: Ware) => w.kind === 'furniture' || w.kind === 'style';

/** The ware as a thing: the piece of gear, a dyed cloth, the shield, or the furniture in a room. */
function WareArt({
  ware,
  look,
  home,
  onLost,
}: {
  ware: Ware;
  look: Look;
  home: Home;
  onLost: () => void;
}) {
  if (forHome(ware))
    // Waits for your room, so your walls aren't swapped in over the starting ones.
    return home === undefined ? (
      <span className="market__room" />
    ) : (
      <WarePicture id={ware.id} home={home ?? STARTER} onLost={onLost} className="market__room" />
    );
  if (ware.kind === 'functional') {
    return (
      <span className="market__shield">
        <ShieldIcon />
      </span>
    );
  }
  if (ware.kind === 'color') return <DyeCloth id={ware.id} />;
  return <WareThing id={ware.id} look={look} />;
}

/** The words on a ware’s way to look before buying (#1280). */
const lookWords = (w: Ware) =>
  forHome(w) ? 'See it at home' : w.slot === 'pet' ? 'See it with you' : 'Try it on';

const STILL_UNREAD = 'The stall couldn’t be read again. Check your connection.';

/** Said of wares whose own drawing didn’t come. */
const UNDRAWN = 'Some of the wares’ pictures couldn’t be loaded.';

/** How long after the wares are first seen no price takes a tap or click (#1695). */
const FIRST_LOOK_MS = 1000;

/**
 * The Market's stall (#49): 5 wares a day, bought with gold. The database checks the stock, the
 * price and what you own; the stall only shows what it's told.
 */
export function Market({
  stall,
  look,
  gold,
  onLoad,
  onBuy,
  onRoom,
  giving,
}: {
  stall: MarketStall | null;
  look: Look;
  gold: number | null;
  /** Reads the stall; resolves false if it couldn't. */
  onLoad: () => Promise<boolean>;
  onBuy: (id: string) => Promise<string | null>;
  /** Your saved room, for the pictures of what is for your house (#1365). */
  onRoom: (where: RoomId) => Promise<unknown>;
  /** Gifts for friends (task 3.5); absent for a player with no friend. */
  giving?: Giving | null;
}) {
  // A reload with a ware open leaves its history entry behind (#1407).
  useBackTidy();
  const [buying, setBuying] = useState<string | null>(null);
  const [said, setSaid] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [trying, setTrying] = useState<Ware | null>(null);
  const wares = useRef<HTMLUListElement>(null);
  // When a press last moved the wares, or was ignored.
  const moved = useRef(-Infinity);
  // When the wares were first drawn for a player who got here by a press: a slow second tap on the
  // Market’s sign lands on a price (#1695). A page opened at this address had no first tap.
  const seen = useRef(-Infinity);
  const out = !!stall;
  useLayoutEffect(() => {
    if (out && cameFrom !== undefined) seen.current = performance.now();
  }, [out]);
  // The newest press to buy: an older one that fails late says nothing (#1418).
  const tries = useRef(0);
  // What came of a gift, for when its ware has left the stall.
  const [sent, setSent] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  // “Try again” is reading.
  const [asking, setAsking] = useState(false);
  // Its presses: only the newest one’s read ends the reading.
  const asks = useRef(0);
  // Words about a ware that is no longer on the stall are said over the wares (#1418).
  const offStall = (of: { id: string; text: string } | null) =>
    of && stall && !stall.wares.some((w) => w.id === of.id) ? of.text : '';
  const gone = offStall(sent) || offStall(said);
  const goneLine = useRef<HTMLParagraphElement>(null);
  // A stall already out couldn’t be read again.
  const unread = failed && !!stall;
  // The day’s wares and that line: a change of either moves what is under a finger.
  const board = stall && `${stall.day} ${stall.wares.map((w) => w.id)} ${unread}`;
  // The last of the wares’ controls, or that line’s button, to have the focus.
  const held = useRef<Element>(null);
  // The ware it was on.
  const heldWare = useRef<Element>(null);
  const boardWas = useRef(board);
  const rescued = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    // New wares under a finger: a second tap buys nothing.
    if (boardWas.current && boardWas.current !== board) moved.current = performance.now();
    boardWas.current = board;
  }, [board]);
  useLayoutEffect(() => {
    if (!gone) return;
    moved.current = performance.now();
    // The pressed button went with its ware: the body has the focus, or the ware it was moved to.
    const at = document.activeElement;
    if (at === document.body || at === rescued.current) goneLine.current?.focus();
  }, [gone]);
  // Once bought, the Buy button goes or turns off: the keyboard stays on its ware.
  useLayoutEffect(() => {
    if (!said) return;
    const price = wares.current?.querySelector<HTMLElement>(`[data-price="${said.id}"]`);
    const at = document.activeElement;
    if (at === document.body || (price?.contains(at) && at?.matches(':disabled')))
      price?.focus({ preventScroll: true });
  }, [said]);
  // What had the focus went, with its ware, the line or old words: on to its ware’s way to give,
  // if that is still there (a friends list closed by a new day), else to the first ware.
  useLayoutEffect(() => {
    const at = document.activeElement;
    const emptied = at === goneLine.current && !gone;
    if (!emptied && (held.current?.isConnected !== false || at !== document.body)) return;
    const own =
      heldWare.current?.isConnected &&
      heldWare.current.querySelector<HTMLElement>('.gift__open:enabled');
    rescued.current = own || (wares.current?.querySelector<HTMLElement>('[data-price]') ?? null);
    rescued.current?.focus({ preventScroll: true });
  }, [board, said, gone]);
  // Your walls and floor, read once a stall with something for the house is out.
  const [home, setHome] = useState<Home>();
  const [reads, setReads] = useState(0);
  // Another go at a room that couldn't be read is on its way.
  const [reading, setReading] = useState(false);
  const needsHome = !!stall?.wares.some(forHome);
  useEffect(() => {
    if (!needsHome) return;
    let here = true;
    // A read that never answers counts as one that failed; its answer, if it comes, still counts.
    const late = setTimeout(() => {
      console.warn('Your room is taking too long to read.');
      setHome((h) => h ?? null);
      setReading(false);
    }, LATE_AFTER_MS);
    onRoom('home').then(
      (raw) => {
        // Never decorated: the room everyone starts with.
        if (!here) return;
        clearTimeout(late);
        setHome(raw === null ? STARTER : parseLayout(raw));
        setReading(false);
      },
      (error: unknown) => {
        console.warn('Your room couldn’t be read.', error);
        if (!here) return;
        clearTimeout(late);
        setHome(null);
        setReading(false);
      },
    );
    return () => {
      here = false;
      clearTimeout(late);
    };
  }, [onRoom, needsHome, reads]);
  // Only a room that wasn't read: offline, another read would lose the walls already shown.
  const reread = () => {
    if (home !== null) return;
    setReading(true);
    setReads((n) => n + 1);
  };
  // A picture on the board that couldn't load; each go draws them all anew.
  const [lost, setLost] = useState(false);
  const [drawn, setDrawn] = useState(0);
  // The wares drawn from their own files; `useShapes` asks again by itself.
  const worn = (stall?.wares ?? [])
    .filter((w) => !forHome(w) && w.kind !== 'functional' && w.kind !== 'color')
    .map((w) => w.id);
  const undrawn = useShapes(worn) ? worn.filter((id) => !shapes.ready([id])) : [];
  // What the line over the wares says about their pictures; nothing when all is well.
  const room = !needsHome
    ? ''
    : lost
      ? 'The pictures for your house couldn’t be loaded. Check your connection.'
      : home !== null
        ? ''
        : reading
          ? READING_HOME
          : UNREAD_HOME;
  const says = !undrawn.length
    ? room
    : room && !lost
      ? `${UNDRAWN} ${room}`
      : `${UNDRAWN} Check your connection.`;
  const lineWas = useRef('');
  const pressedAgain = useRef(false);
  // The first ware the line is about: where the keyboard goes when the line does.
  const about = undrawn[0] ?? stall?.wares.find(forHome)?.id;
  const wasAbout = useRef(about);
  // As the line comes, changes its words or goes, the wares move. Before the next press is heard
  // (a layout effect), so also at a press that changes them.
  useLayoutEffect(() => {
    const was = lineWas.current;
    lineWas.current = says;
    if (says) wasAbout.current = about;
    if (was === says) return;
    // A second tap right after isn’t a buy (#1305).
    moved.current = performance.now();
    // Still there: the focus stays on its button.
    if (says) return;
    // The keyboard was on the line's button: it goes to that ware.
    if (pressedAgain.current && document.activeElement === document.body)
      wares.current
        ?.querySelector<HTMLElement>(`[data-price="${wasAbout.current}"]`)
        ?.focus({ preventScroll: true });
    pressedAgain.current = false;
  }, [says, about]);
  const redraw = () => {
    pressedAgain.current = true;
    setLost(false);
    setDrawn((n) => n + 1);
    void shapes.load(worn);
    reread();
  };
  const load = useCallback(() => onLoad().then((ok) => setFailed(!ok)), [onLoad]);
  // By hand, so it shows; the reads that come by themselves change nothing until they answer.
  const again = () => {
    const mine = ++asks.current;
    setAsking(true);
    const done = () => {
      if (mine === asks.current) setAsking(false);
    };
    const late = setTimeout(done, LATE_AFTER_MS);
    void load().finally(() => {
      clearTimeout(late);
      done();
    });
  };
  const retry = () => {
    setFailed(false);
    void load();
  };
  useEffect(() => {
    void load();
  }, [load]);
  // The time left is read from the clock at each look, never counted: a phone sleeps.
  const [now, setNow] = useState(Date.now);
  // The midnight counted to, and the stall’s day from before it.
  const due = useRef(0);
  const before = useRef<string>(undefined);
  const [midnight, setMidnight] = useState<{ from: string }>();
  const day = stall?.day;
  // A new day’s stall was read, by whichever way: it is no longer one that couldn’t be.
  const [dayShown, setDayShown] = useState(day);
  if (day !== dayShown) {
    setDayShown(day);
    setFailed(false);
    // Of the failed tries, only these are still true of the new day.
    const stale = (of: { text: string; ok: boolean }) =>
      !of.ok && ![NO_ANSWER, NO_ANSWER_PURSE, WARE_GONE].includes(of.text);
    setSaid((s) => (s && stale(s) ? null : s));
    setSent((s) => (s && stale(s) ? null : s));
  }
  useLayoutEffect(() => {
    if (!before.current || Date.now() < due.current) before.current = day;
  }, [day]);
  useEffect(() => {
    let next: ReturnType<typeof setTimeout>;
    const look = () => {
      clearTimeout(next);
      const at = Date.now();
      if (due.current && at >= due.current) {
        // Yesterday’s words aren’t said over today’s wares; a buy under way says its own after.
        // Words that go move the wares: a tap right then buys nothing.
        if (
          goneLine.current?.textContent ||
          wares.current?.querySelector('.market__said:not(:empty)')
        )
          moved.current = performance.now();
        setSaid(null);
        setSent(null);
        if (before.current) setMidnight({ from: before.current });
      }
      due.current = nextMidnight(new Date(at));
      setNow(at);
      // Just after the words next change, the last minute’s too; never a tight loop.
      next = setTimeout(look, ((due.current - at) % 60_000) + 50);
    };
    look();
    document.addEventListener('visibilitychange', look);
    window.addEventListener('focus', look);
    return () => {
      clearTimeout(next);
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('focus', look);
    };
  }, []);
  // Reads until the stall’s day has turned; a buy under way is finished first.
  useEffect(() => {
    if (midnight && buying === null && day === midnight.from) return askAgain(() => void load());
  }, [midnight, buying, day, load]);
  if (!stall) {
    return failed ? (
      <p className="place__loading" role="status">
        The stall couldn’t be set out.{' '}
        <Button kind="plain" onClick={retry}>
          Try again
        </Button>
      </p>
    ) : (
      <PlaceWait of="answer" className="place__loading">
        Setting out the wares…
      </PlaceWait>
    );
  }
  const buy = async (w: Ware, pointer: boolean) => {
    const mine = ++tries.current;
    setBuying(w.id);
    setSent(null);
    // Cleared, so the same words are said again for this press.
    setSaid((s) => (s?.id === w.id ? null : s));
    // No answer yet: the buttons work again, and a late answer still counts (#1418).
    const late = setTimeout(() => {
      moved.current = performance.now();
      setBuying(null);
      setSaid({ id: w.id, text: NO_ANSWER, ok: false });
    }, LATE_AFTER_MS);
    const problem = await onBuy(w.id);
    clearTimeout(late);
    // A second tap right after the answer isn't the next buy (#1305).
    if (pointer) moved.current = performance.now();
    if (mine === tries.current) setBuying(null);
    else if (problem !== null) return;
    setSaid({ id: w.id, text: problem ?? `${wareName(w)} is yours.`, ok: problem === null });
  };
  const offer: Giving | null = giving
    ? {
        friends: giving.friends,
        give: async (friend, item) => {
          setSent(null);
          const ware = stall.wares.find((w) => w.id === item) as Ware;
          const problem = await giving.give(friend, item);
          const text = problem ?? `${wareName(ware)} is on its way to ${friend.name}.`;
          setSent({ id: item, text, ok: !problem });
          return problem;
        },
      }
    : null;
  return (
    <>
      <Panel
        title="Today’s wares"
        className="market"
        aside={
          gold !== null && (
            <span className="market__purse">
              <CoinIcon /> {gold.toLocaleString('en-US')} gold
            </span>
          )
        }
      >
        <p className="panel__note">Five wares a day. Gold only, earned by learning.</p>
        <p ref={goneLine} className="market__said" role="status" tabIndex={-1}>
          {gone}
        </p>
        <p className="market__unread" role="status">
          {unread && (
            <>
              {/* Other words while it reads, so a second failure is said again. The longer ones
                  keep their room, so nothing moves from under a finger. */}
              <span className="market__unread-words" data-room={STILL_UNREAD}>
                <span>{asking ? 'Reading the stall…' : STILL_UNREAD}</span>
              </span>
              <Button
                kind="plain"
                busy={asking}
                onClick={again}
                onFocus={(e) => {
                  held.current = e.currentTarget;
                  heldWare.current = null;
                }}
              >
                Try again
              </Button>
            </>
          )}
        </p>
        {/* In the page before it has words, so they are said as they come. */}
        <p className="market__lost" role="status">
          {says ? (
            <>
              {says}{' '}
              <Button
                kind="plain"
                onClick={redraw}
                // Reached but not pressed, it can still go under the keyboard: a late answer.
                onFocus={() => (pressedAgain.current = true)}
                // Left for elsewhere, a blank spot too; a tab switch keeps it.
                onBlur={(e) => {
                  if (document.activeElement !== e.currentTarget) pressedAgain.current = false;
                }}
              >
                Try again
              </Button>
            </>
          ) : null}
        </p>
        <ul
          className="market__wares"
          ref={wares}
          onFocus={(e) => {
            held.current = e.target;
            heldWare.current = e.target.closest('li');
          }}
          // A held Enter is one press: the shield's Buy stays on, and would buy the next one.
          onKeyDownCapture={(e) => e.key === 'Enter' && e.repeat && e.preventDefault()}
          // For the first second the stall is seen no price takes a press. For a moment after a
          // press moves the wares no tap or click lands at all: the second of a double tap would
          // press whatever came under the finger, even a Buy. Each one ignored in that moment
          // starts it again. Keys work at once.
          onClickCapture={(e) => {
            if (e.detail === 0) return;
            if (e.timeStamp - moved.current < 400) moved.current = e.timeStamp;
            else if (
              e.timeStamp - seen.current >= FIRST_LOOK_MS ||
              !(e.target as Element).closest('.market__buy')
            )
              return;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {stall.wares.map((w) => {
            // The purse shown is the newest; the stall's flag may be from before it moved.
            const affordable = gold !== null ? gold >= w.price : w.affordable;
            return (
              <li key={w.id} className="market__ware">
                <WareArt
                  key={drawn}
                  ware={w}
                  look={look}
                  home={home}
                  onLost={() => setLost(true)}
                />
                <div className="market__words">
                  <span className="market__name">{wareName(w)}</span>
                  {/* Once bought, where to find it, in the note’s place: the board has no line to spare. */}
                  <span className="panel__note">
                    {said?.id === w.id && said.ok && w.kind !== 'functional'
                      ? whereIs(w)
                      : wareNote(w)}
                  </span>
                </div>
                <div className="market__price" data-price={w.id} tabIndex={-1}>
                  {w.owned ? (
                    <span className="market__owned">
                      {w.kind === 'functional' ? 'You hold 2' : 'Yours'}
                    </span>
                  ) : (
                    <Button
                      className="market__buy"
                      busy={buying === w.id}
                      disabled={!affordable || (buying !== null && buying !== w.id)}
                      aria-label={`Buy ${wareName(w)} for ${w.price} gold`}
                      onClick={(e) => void buy(w, e.detail > 0)}
                    >
                      <CoinIcon />
                      {buying === w.id ? 'Buying…' : w.price}
                    </Button>
                  )}
                  {!w.owned && !affordable && gold !== null && (
                    <span className="market__short">{w.price - gold} more gold</span>
                  )}
                </div>
                <div className="market__more">
                  <span className="market__said" role="status">
                    {said?.id === w.id ? said.text : ''}
                  </span>
                  {!w.owned && w.kind !== 'functional' && (
                    <Button
                      kind="quiet"
                      className="market__look"
                      busy={buying === w.id}
                      aria-label={`${lookWords(w)}: ${wareName(w)}`}
                      onClick={(e) => {
                        // Safari doesn’t focus a tapped button, and the focus comes back to it.
                        e.currentTarget.focus({ preventScroll: true });
                        setTrying(w);
                      }}
                    >
                      {lookWords(w)}
                    </Button>
                  )}
                  {said?.id === w.id && said.ok && forHome(w) && (
                    <Link className="market__try" href="/house">
                      {w.kind === 'style' ? 'Choose it in your room' : 'Place it in your room'}
                    </Link>
                  )}
                  {said?.id === w.id && said.ok && (w.kind === 'gear' || w.kind === 'color') && (
                    <Link className="market__try" href="/house#wardrobe">
                      {w.slot === 'pet' ? 'Choose it at your house' : 'Try it on at your house'}
                    </Link>
                  )}
                  {offer && offer.friends.length > 0 && w.kind !== 'functional' && (
                    <GiftOffer
                      item={w.id}
                      day={stall.day}
                      name={wareName(w)}
                      price={w.price}
                      affordable={affordable}
                      giving={offer}
                      onMoved={(at) => (moved.current = at)}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="panel__note market__dawn">{newWaresIn(new Date(now))}</p>
      </Panel>
      {/* Beside the board, not in it: it is a container, which can hold a fixed child inside. */}
      {trying && (
        <TryOn
          ware={trying}
          look={look}
          home={home}
          reading={reading}
          onReread={reread}
          onClose={() => setTrying(null)}
        />
      )}
    </>
  );
}
