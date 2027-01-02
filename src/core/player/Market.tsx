import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type RefObject,
} from 'react';
import { WarePicture } from '../home/corner/WarePicture.tsx';
import type { Look } from '../avatar/looks.ts';
import { shapes, useShapes } from '../avatar/shapes.ts';
import {
  cost,
  NO_ANSWER,
  NO_ANSWER_PURSE,
  WARE_GONE,
  type BoughtChest,
  type MarketStall,
  type Ware,
} from '../progress/store.ts';
import { ChestShop } from './ChestShop.tsx';
import { useTapGuard } from './tapGuard.ts';
import { Link } from '../Link.tsx';
import { Button } from '../ui/Button.tsx';
import { Panel } from '../ui/Panel.tsx';
import { LATE_AFTER_MS, PlaceWait } from '../ui/PlaceWait.tsx';
import { CoinIcon, ShieldIcon } from './icons.tsx';
import { askAgain, newWaresIn, nextMidnight } from './newWares.ts';
import {
  forHome,
  isFurniture,
  READING_HOME,
  UNREAD_HOME,
  wareName,
  wareNote,
  whereIs,
} from './market.ts';
import { TryOn, type Home } from './TryOn.tsx';
import { useBackTidy } from '../ui/backStep.ts';
import { parseLayout, STARTER, type RoomId } from '../home/layout.ts';
import { GiftOffer, type Giving } from '../fellowship/GiftOffer.tsx';
import { DyeCloth, WareThing } from './WareThing.tsx';
import './market.css';
import type { HaggleCounter } from '../haggle/haggle.ts';
import { useHaggle } from '../haggle/useHaggle.tsx';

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
  // A rare thing stands bare, so it needs no room (#1910).
  if (ware.kind === 'treasure')
    return (
      <WarePicture
        id={ware.id}
        home={STARTER}
        onLost={onLost}
        lazy
        bare
        className="market__room market__bare"
      />
    );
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

const UNDRAWN_HOME = 'The pictures for your house couldn’t be loaded. Check your connection.';

const gp = (n: number) => n.toLocaleString('en-US');

/**
 * The guards for a line about pictures over a list of things: as it comes, changes or goes, the
 * list moves. Returns whether the keyboard is on the line’s button.
 */
function useLineOver(
  says: string,
  about: string | undefined,
  list: RefObject<HTMLUListElement | null>,
  move: () => void,
) {
  const lineWas = useRef('');
  const pressedAgainRef = useRef(false);
  const wasAbout = useRef(about);
  // Before the next press is heard (a layout effect), so also at a press that changes them.
  useLayoutEffect(() => {
    const was = lineWas.current;
    lineWas.current = says;
    if (says) wasAbout.current = about;
    if (was === says) return;
    // A second tap right after isn’t a buy (#1305).
    move();
    // Still there: the focus stays on its button.
    if (says) return;
    // The keyboard was on the line's button: it goes to that ware.
    if (pressedAgainRef.current && document.activeElement === document.body)
      list.current
        ?.querySelector<HTMLElement>(`[data-price="${wasAbout.current}"]`)
        ?.focus({ preventScroll: true });
    pressedAgainRef.current = false;
  }, [says, about, list, move]);
  return pressedAgainRef;
}

/** The line and its “Try again”. In the page before it has words, so they are said as they come. */
function PictureLine({
  says,
  onRedraw,
  pressedAgainRef,
}: {
  says: string;
  onRedraw: () => void;
  pressedAgainRef: RefObject<boolean>;
}) {
  return (
    <p className="market__lost" role="status">
      {says ? (
        <>
          {says}{' '}
          <Button
            kind="plain"
            onClick={onRedraw}
            // Reached but not pressed, it can still go under the keyboard: a late answer.
            onFocus={() => (pressedAgainRef.current = true)}
            // Left for elsewhere, a blank spot too; a tab switch keeps it.
            onBlur={(e) => {
              if (document.activeElement !== e.currentTarget) pressedAgainRef.current = false;
            }}
          >
            Try again
          </Button>
        </>
      ) : null}
    </p>
  );
}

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
  gems = null,
  chests,
  haggle: counter,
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
  gems?: number | null;
  /** Haggle (#1962); no way to it without one, or on a database from before. */
  haggle?: HaggleCounter;
  /** Buying chests (#1898); the board shows when the database sells them. */
  chests?: {
    tries: Readonly<Record<string, string>>;
    buying: string | null;
    bought: BoughtChest | undefined;
    covered: boolean;
    onBuy: (kind: string) => Promise<BoughtChest | string | null>;
    onCollect: () => void;
  };
}) {
  // A reload with a ware open leaves its history entry behind (#1407).
  useBackTidy();
  const [buying, setBuying] = useState<string | null>(null);
  const [said, setSaid] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [trying, setTrying] = useState<Ware | null>(null);
  const wares = useRef<HTMLUListElement>(null);
  const rareList = useRef<HTMLUListElement>(null);
  // The rare things this build knows (#1910): none from a database before them.
  const rare = stall?.rare?.filter((w) => isFurniture(w.id)) ?? [];
  const all = [...(stall?.wares ?? []), ...rare];
  const priceOf = (id: string) =>
    [wares, rareList]
      .map((l) => l.current?.querySelector<HTMLElement>(`[data-price="${id}"]`))
      .find(Boolean);
  const guard = useTapGuard(!!stall);
  const { move } = guard;
  const haggle = useHaggle(counter, stall, move, (id, text) => setSaid({ id, text, ok: false }));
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
    of && stall && !all.some((w) => w.id === of.id) ? of.text : '';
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
    if (boardWas.current && boardWas.current !== board) move();
    boardWas.current = board;
  }, [board, move]);
  useLayoutEffect(() => {
    if (!gone) return;
    move();
    // The pressed button went with its ware: the body has the focus, or the ware it was moved to.
    const at = document.activeElement;
    if (at === document.body || at === rescued.current) goneLine.current?.focus();
  }, [gone, move]);
  // Once bought, the Buy button goes or turns off: the keyboard stays on its ware.
  useLayoutEffect(() => {
    if (!said) return;
    const price = priceOf(said.id);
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
  const waresAtHome = !!stall?.wares.some(forHome);
  const needsHome = waresAtHome || rare.length > 0;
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
  // A picture on a board that couldn't load; each go draws that board's anew.
  const [lost, setLost] = useState(false);
  const [drawn, setDrawn] = useState(0);
  const [rareLost, setRareLost] = useState(false);
  const [rareDrawn, setRareDrawn] = useState(0);
  // The wares drawn from their own files; `useShapes` asks again by itself.
  const worn = (stall?.wares ?? [])
    .filter((w) => !forHome(w) && w.kind !== 'functional' && w.kind !== 'color')
    .map((w) => w.id);
  const undrawn = useShapes(worn) ? worn.filter((id) => !shapes.ready([id])) : [];
  // What the line says about the pictures of your house; nothing when all is well.
  const room = !waresAtHome
    ? ''
    : lost
      ? UNDRAWN_HOME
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
  // The rare things’ own line. They stand bare: an unread room is nothing to them.
  const rareSays = rare.length && rareLost ? UNDRAWN_HOME : '';
  // The first ware a line is about: where the keyboard goes when the line does.
  const about = undrawn[0] ?? stall?.wares.find(forHome)?.id;
  const pressedAgainRef = useLineOver(says, about, wares, move);
  const rarePressedAgainRef = useLineOver(rareSays, rare[0]?.id, rareList, move);
  const redraw = () => {
    pressedAgainRef.current = true;
    setLost(false);
    setDrawn((n) => n + 1);
    reread();
  };
  const rareRedraw = () => {
    rarePressedAgainRef.current = true;
    setRareLost(false);
    setRareDrawn((n) => n + 1);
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
          wares.current?.querySelector('.market__said:not(:empty)') ||
          rareList.current?.querySelector('.market__said:not(:empty)')
        )
          move();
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
  }, [move]);
  // Reads until the stall’s day has turned; a buy under way is finished first.
  useEffect(() => {
    if (midnight && buying === null && day === midnight.from) return askAgain(() => void load());
  }, [midnight, buying, day, load]);
  if (!stall) {
    return failed ? (
      <p className="place__loading" role="alert">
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
  if (haggle.ware)
    return haggle.screen(<WareArt ware={haggle.ware} look={look} home={home} onLost={() => {}} />);
  const buy = async (w: Ware, pointer: boolean) => {
    const mine = ++tries.current;
    setBuying(w.id);
    setSent(null);
    // Cleared, so the same words are said again for this press.
    setSaid((s) => (s?.id === w.id ? null : s));
    // No answer yet: the buttons work again, and a late answer still counts (#1418).
    const late = setTimeout(() => {
      move();
      setBuying(null);
      setSaid({ id: w.id, text: NO_ANSWER, ok: false });
    }, LATE_AFTER_MS);
    const problem = await onBuy(w.id);
    clearTimeout(late);
    // A second tap right after the answer isn't the next buy (#1305).
    if (pointer) move();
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
  const item = (w: Ware, go: number, onLost: () => void) => {
    // The purse shown is the newest; the stall's flag may be from before it moved.
    const price = cost(w);
    const affordable = gold !== null ? gold >= price : w.affordable;
    return (
      <li key={w.id} className="market__ware">
        <WareArt key={go} ware={w} look={look} home={home} onLost={onLost} />
        <div className="market__words">
          <span className="market__name">{wareName(w)}</span>
          {/* Once bought, where to find it, in the note’s place: the board has no line to spare. */}
          <span className="panel__note">
            {said?.id === w.id && said.ok && w.kind !== 'functional' ? whereIs(w) : wareNote(w)}
          </span>
        </div>
        <div className="market__price" data-price={w.id} data-ware={w.id} tabIndex={-1}>
          {w.owned ? (
            <span className="market__owned">
              {w.kind === 'functional' ? 'You hold 2' : 'Yours'}
            </span>
          ) : (
            <Button
              className="market__buy"
              busy={buying === w.id}
              disabled={!affordable || (buying !== null && buying !== w.id)}
              aria-label={`Buy ${wareName(w)} for ${gp(price)} gold`}
              onClick={(e) => void buy(w, e.detail > 0)}
            >
              <CoinIcon />
              {buying === w.id ? 'Buying…' : gp(price)}
            </Button>
          )}
          {!w.owned && !affordable && gold !== null && (
            <span className="market__short">{gp(price - gold)} more gold</span>
          )}
          {haggle.under(w)}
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
          {offer &&
            offer.friends.length > 0 &&
            w.kind !== 'functional' &&
            w.kind !== 'treasure' && (
              <GiftOffer
                item={w.id}
                day={stall.day}
                name={wareName(w)}
                // A gift is at the full price.
                price={w.price}
                affordable={gold !== null ? gold >= w.price : !w.now && w.affordable}
                giving={offer}
                onMoved={move}
              />
            )}
        </div>
      </li>
    );
  };
  const listFocus = (e: FocusEvent<HTMLUListElement>) => {
    held.current = e.target;
    heldWare.current = e.target.closest('li');
  };
  const purse = gold !== null && (
    <span className="market__purse">
      <CoinIcon /> {gp(gold)} gold
    </span>
  );
  return (
    <>
      <Panel title="Today’s wares" className="market" aside={purse}>
        <p className="panel__note">Five wares a day. Gold only, earned by learning.{haggle.note}</p>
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
        <PictureLine says={says} onRedraw={redraw} pressedAgainRef={pressedAgainRef} />
        <ul className="market__wares" ref={wares} onFocus={listFocus} {...guard.list}>
          {stall.wares.map((w) => item(w, drawn, () => setLost(true)))}
        </ul>
        <p className="panel__note market__dawn">{newWaresIn(new Date(now))}</p>
      </Panel>
      {/* Beside the board, not in it: it is a container, which can hold a fixed child inside. Before
          the chests: a bought chest’s scene, which may come while this is open, lies over it. */}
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
      {stall.chests && chests && (
        <ChestShop
          shop={stall.chests}
          day={stall.day}
          gold={gold}
          gems={gems}
          guard={guard}
          {...chests}
        />
      )}
      {rare.length > 0 && (
        <Panel title="Rare things" className="market rare" aside={purse}>
          <p className="panel__note">Always here. Save up for the one you want.</p>
          <PictureLine
            says={rareSays}
            onRedraw={rareRedraw}
            pressedAgainRef={rarePressedAgainRef}
          />
          <ul
            className="market__wares rare__things"
            ref={rareList}
            onFocus={listFocus}
            {...guard.list}
          >
            {rare.map((w) => item(w, rareDrawn, () => setRareLost(true)))}
          </ul>
        </Panel>
      )}
    </>
  );
}
