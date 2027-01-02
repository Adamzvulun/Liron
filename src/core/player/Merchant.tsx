// The merchant’s board at the Market (#1950): one of your things for one of his of the same price,
// and a fee in gold. One swap a day. The database checks all of it; the board shows what it’s told.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Look } from '../avatar/looks.ts';
import { shapes, useShapes } from '../avatar/shapes.ts';
import { reportError } from '../errorReport.ts';
import { Link } from '../Link.tsx';
import {
  MARKET_UNREACHED,
  NO_ANSWER,
  Unreachable,
  type MarketStall,
  type MerchantDay,
} from '../progress/store.ts';
import { useBackStep } from '../ui/backStep.ts';
import { Button } from '../ui/Button.tsx';
import { DialogPanel, Panel } from '../ui/Panel.tsx';
import { LATE_AFTER_MS } from '../ui/PlaceWait.tsx';
import { PictureLine, UNDRAWN, UNDRAWN_HOME, useLineOver, WareArt } from './boardArt.tsx';
import { forHome, wareName, whereIs } from './market.ts';
import { heldWords, swappedDay, swapProblem, thingOf, type Thing } from './merchant.ts';
import { useTapGuard } from './tapGuard.ts';
import type { Home } from './TryOn.tsx';

const gp = (n: number) => n.toLocaleString('en-US');

/** Your things of his thing’s price, to pick one of and swap. Nothing is picked beforehand. */
function Choosing({
  get,
  fee,
  mine,
  short,
  closed,
  sending,
  problem,
  onSwap,
  onClose,
}: {
  get: Thing;
  fee: number;
  mine: MerchantDay['mine'];
  /** The gold no longer covers the fee. */
  short: boolean;
  /** No swap can be made now: done for today, or the thing is yours. */
  closed: boolean;
  sending: boolean;
  problem: string;
  onSwap: (give: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [pick, setPick] = useState('');
  useBackStep(() => {
    onClose();
    return false;
  });
  // Worn, placed or gone since it was picked, it is no longer a pick.
  const give = mine.find((m) => m.id === pick && !m.why)?.id;
  return (
    <DialogPanel
      kicker="The merchant"
      title={`Swap for ${wareName(get)}`}
      go="Back to the merchant"
      onClose={onClose}
      settle
    >
      <fieldset className="merchant__mine">
        <legend>What you give</legend>
        {mine.map((m) => (
          <div key={m.id}>
            <label>
              <input
                type="radio"
                name={id}
                checked={give === m.id}
                disabled={!!m.why}
                aria-describedby={m.why ? `${id}${m.id}` : undefined}
                onChange={() => setPick(m.id)}
              />
              <span>{wareName(m)}</span>
            </label>
            {m.why && (
              <span id={`${id}${m.id}`} className="merchant__why">
                {heldWords(m.why, m.id)}
              </span>
            )}
          </div>
        ))}
      </fieldset>
      <div id={`${id}deal`} className="merchant__deal">
        <p>{`You give: ${give ? wareName({ id: give }) : 'pick one above'}`}</p>
        <p>{`You get: ${wareName(get)}`}</p>
        <p>{`Fee: ${gp(fee)} gold`}</p>
      </div>
      <p className="market__said" role="alert">
        {problem}
      </p>
      <Button
        busy={sending}
        disabled={!give || short || closed}
        aria-describedby={`${id}deal`}
        onClick={() => give && onSwap(give)}
      >
        {sending ? 'Swapping…' : 'Swap'}
      </Button>
    </DialogPanel>
  );
}

export function Merchant({
  stall,
  gold,
  look,
  home,
  purse,
  onRead,
  onSwap,
}: {
  /** The wares’ stall: read anew, it may have changed what is yours, or the day. */
  stall: MarketStall;
  gold: number | null;
  look: Look;
  home: Home;
  purse: ReactNode;
  onRead: () => Promise<MerchantDay>;
  onSwap: (give: string, get: string) => Promise<void>;
}) {
  const [data, setData] = useState<MerchantDay | null>(null);
  const [unread, setUnread] = useState(false);
  // Only the newest read is shown.
  const reads = useRef(0);
  const read = useCallback(async (): Promise<MerchantDay | null> => {
    const mine = ++reads.current;
    try {
      const got = await onRead();
      if (mine === reads.current) {
        setData(got);
        setUnread(false);
      }
      return got;
    } catch (e) {
      // A database from before him says no: no board.
      console.warn('merchant: couldn’t be read', e);
      if (mine === reads.current && e instanceof Unreachable) setUnread(true);
      return null;
    }
  }, [onRead]);
  useEffect(() => {
    void read();
  }, [read, stall]);

  // His thing whose list is open, and the day it was opened.
  const [open, setOpen] = useState<{ id: string; day: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<{ get: string; text: string; ok: boolean; day: string } | null>(
    null,
  );
  // The newest press to swap: an older one that fails late says nothing.
  const tries = useRef(0);
  const latest = useRef({ day: stall.day, open });
  useEffect(() => {
    latest.current = { day: stall.day, open };
  });
  const list = useRef<HTMLUListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Where the keyboard goes once the list is closed.
  const [back, setBack] = useState<{ id: string; ok: boolean }>();
  // An effect: the dialog gives its own focus back first.
  useEffect(() => {
    if (!back || document.querySelector('[aria-modal="true"]')) return;
    const li = list.current?.querySelector<HTMLElement>(`[data-thing="${back.id}"]`);
    const at = document.activeElement;
    // After a swap on to its thing; closed without one, only if its button took no focus.
    if (back.ok || at === document.body) li?.focus();
  }, [back]);
  const close = () => {
    if (open) setBack({ id: open.id, ok: false });
    setOpen(null);
  };
  // A new day: what he brought is gone, and its list with it.
  useEffect(() => {
    if (!latest.current.open || latest.current.open.day === stall.day) return;
    setOpen(null);
    heading.current?.focus();
  }, [stall.day]);

  const things = (data?.things ?? []).flatMap((t) => {
    const thing = thingOf(t.id);
    return thing ? [{ ...t, thing }] : [];
  });
  const mine = (data?.mine ?? []).filter((m) => thingOf(m.id));

  // The guards of the other boards: a second tap right after a change presses nothing.
  const guard = useTapGuard(things.length > 0);
  const { move } = guard;
  const shown = data && `${data.day} ${!!data.swapped} ${unread}`;
  const was = useRef(shown);
  useLayoutEffect(() => {
    if (was.current && was.current !== shown) move();
    was.current = shown;
  }, [shown, move]);

  const [lost, setLost] = useState(false);
  const [drawn, setDrawn] = useState(0);
  const worn = things.filter((t) => t.thing.kind === 'gear').map((t) => t.id);
  const undrawn = useShapes(worn) ? worn.filter((id) => !shapes.ready([id])) : [];
  const says = undrawn.length
    ? `${UNDRAWN} Check your connection.`
    : lost && things.some((t) => forHome(t.thing))
      ? UNDRAWN_HOME
      : '';
  const about = undrawn[0] ?? things.find((t) => forHome(t.thing))?.id;
  const pressedAgainRef = useLineOver(says, about, list, move);

  if (!things.length && !unread) return null;

  const swap = async (give: string, get: string) => {
    const press = ++tries.current;
    const say = (text: string, ok: boolean) => setSaid({ get, text, ok, day: latest.current.day });
    setSending(true);
    setSaid(null);
    // No answer yet: the button works again, and a late answer still counts.
    const late = setTimeout(() => {
      setSending(false);
      say(NO_ANSWER, false);
    }, LATE_AFTER_MS);
    const done = () => {
      // The keyboard follows only from the list, or from nowhere.
      if (latest.current.open || document.activeElement === document.body)
        setBack({ id: get, ok: true });
      setData((d) => d && swappedDay(d, give, get));
      setOpen(null);
      say(`${wareName({ id: get })} is yours.`, true);
    };
    try {
      await onSwap(give, get);
      done();
      void read();
    } catch (e) {
      console.warn('swap', e);
      const now = await read();
      // Made, with its answer lost.
      if (now?.swapped?.gave === give && now.swapped.got === get) done();
      else if (press !== tries.current) return;
      else {
        const why = swapProblem(e, give);
        if (!why) reportError(e);
        say(why ?? 'The Market couldn’t do that. Try again in a moment.', false);
      }
    }
    clearTimeout(late);
    if (press === tries.current) setSending(false);
  };

  const now = said && said.day === stall.day ? said : null;
  const chosen = open?.day === stall.day ? things.find((t) => t.id === open.id) : undefined;
  const short = (fee: number) => (gold === null ? 0 : Math.max(0, fee - gold));
  return (
    <>
      <Panel title="The merchant" titleRef={heading} className="market merchant" aside={purse}>
        <p className="panel__note">He takes one of your things for one of his. One swap a day.</p>
        {data?.swapped && <p className="merchant__done">The merchant is done for today.</p>}
        {unread && (
          <p className="market__lost" role="status">
            {MARKET_UNREACHED}{' '}
            <Button kind="plain" onClick={() => void read()}>
              Try again
            </Button>
          </p>
        )}
        <p className="market__said" role="status">
          {!chosen && now && !things.some((t) => t.id === now.get) ? now.text : ''}
        </p>
        <PictureLine
          says={says}
          onRedraw={() => {
            pressedAgainRef.current = true;
            setLost(false);
            setDrawn((n) => n + 1);
          }}
          pressedAgainRef={pressedAgainRef}
        />
        <ul className="market__wares merchant__things" ref={list} {...guard.list}>
          {things.map(({ id, price, fee, owned, thing }) => {
            const got = now?.ok && now.get === id;
            const can = !owned && !data?.swapped && mine.some((m) => m.price === price);
            const none = !owned && !data?.swapped && !can;
            return (
              <li key={id} className="market__ware" data-thing={id} tabIndex={-1}>
                <WareArt
                  key={drawn}
                  ware={thing}
                  look={look}
                  home={home}
                  onLost={() => setLost(true)}
                />
                <div className="market__words">
                  <span className="market__name">{wareName(thing)}</span>
                  <span className="panel__note">
                    {got
                      ? whereIs(thing)
                      : `One of your things of the same price, and ${gp(fee)} gold.`}
                  </span>
                </div>
                <div className="market__price" data-price={id} tabIndex={-1}>
                  {owned && <span className="market__owned">Yours</span>}
                  {can && (
                    <>
                      <Button
                        className="market__buy"
                        disabled={gold === null || short(fee) > 0}
                        aria-label={`Choose what to give for ${wareName(thing)}`}
                        onClick={(e) => {
                          // Safari doesn’t focus a tapped button, and the focus comes back to it.
                          e.currentTarget.focus({ preventScroll: true });
                          setSaid(null);
                          setOpen({ id, day: stall.day });
                        }}
                      >
                        Choose
                      </Button>
                      {short(fee) > 0 && (
                        <span className="market__short">{gp(short(fee))} more gold</span>
                      )}
                    </>
                  )}
                </div>
                <div className="market__more">
                  <span className="market__said" role="status">
                    {!chosen && now?.get === id ? now.text : ''}
                  </span>
                  {none && <span className="merchant__none">You have nothing of that price.</span>}
                  {got && forHome(thing) && (
                    <Link className="market__try" href="/house">
                      {thing.kind === 'style' ? 'Choose it in your room' : 'Place it in your room'}
                    </Link>
                  )}
                  {got && !forHome(thing) && (
                    <Link className="market__try" href="/house#wardrobe">
                      {thing.slot === 'pet' ? 'Choose it at your house' : 'Try it on at your house'}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>
      {/* Beside the board, as “See it at home” is: the board is a container. */}
      {chosen && (
        <Choosing
          key={chosen.id}
          get={chosen.thing}
          fee={chosen.fee}
          mine={mine.filter((m) => m.price === chosen.price)}
          short={gold === null || short(chosen.fee) > 0}
          closed={chosen.owned || !!data?.swapped}
          sending={sending}
          problem={now && !now.ok && now.get === chosen.id ? now.text : ''}
          onSwap={(give) => void swap(give, chosen.id)}
          onClose={close}
        />
      )}
    </>
  );
}
