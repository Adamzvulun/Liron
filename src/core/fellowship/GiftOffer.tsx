import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { NO_ANSWER } from '../progress/store.ts';
import { Button } from '../ui/Button.tsx';
import { LATE_AFTER_MS } from '../ui/PlaceWait.tsx';
import { moveFocus } from '../ui/screenFocus.ts';
import { giftProblem } from './together.ts';
import './together.css';

/** What the Market needs to offer gifts (task 3.5): your friends, and a way to give. */
export interface Giving {
  friends: { id: string; name: string }[];
  /** Gives the ware; resolves null, or what to say instead. */
  give(friend: { id: string; name: string }, item: string): Promise<string | null>;
}

/** "Give to a friend" under one of the Market's wares. */
export function GiftOffer({
  item,
  day,
  name,
  price,
  affordable,
  giving,
  onMoved,
}: {
  item: string;
  /** The stall’s day: what was said and opened for an earlier one goes. */
  day: string;
  name: string;
  price: number;
  affordable: boolean;
  giving: Giving;
  /** A press at `at` (-Infinity: a key) opened or closed a list, or gave: things move under it. */
  onMoved: (at: number) => void;
}) {
  // null until first opened.
  const [open, setOpen] = useState<boolean | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  // Where the page stood at the press that opened or closed the list; null after a key.
  const pressedAt = useRef<number | null>(null);
  // How far along its line the opener stood (#1280): Cancel stays there.
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [given, setGiven] = useState<string[]>([]);
  // The newest try, and who a gift has reached: an older try’s failure says nothing.
  const tries = useRef(0);
  const reached = useRef(new Set<string>());
  // A gift still on its way keeps the list, so its answer has somewhere to be said.
  const [shown, setShown] = useState(day);
  if (day !== shown) {
    setShown(day);
    if (!busy) {
      setOpen(null);
      setSaid(null);
      setGiven([]);
    }
  }
  // Before the next effect: a new day scrolls nowhere.
  useLayoutEffect(() => {
    pressedAt.current = null;
    reached.current.clear();
  }, [day]);

  // The browser scrolls to hold on to what is below, moving the pressed place away: put the page
  // back, as far as its length allows. A gift's late answer keeps the browser's way.
  useLayoutEffect(() => {
    if (pressedAt.current !== null)
      window.scrollTo({ top: pressedAt.current, behavior: 'instant' });
  }, [open]);

  // The list takes the keyboard, keeps it when a picked friend's button goes off, and gives it back.
  // Never onto a friend: one more Enter there would spend the gold.
  useEffect(() => {
    // After a press it never scrolls: that would slide another button under the pointer. After a
    // key the page follows the focus, and Safari's focus() alone does not (#981). A late gift
    // answer comes here again: only focus that was lost is moved.
    if (open === false && document.activeElement === document.body) {
      if (pressedAt.current !== null) opener.current?.focus({ preventScroll: true });
      else {
        moveFocus(opener.current);
        // Its whole ware, so the name comes too (#1419). Only where the ring shows, as moveFocus
        // scrolls: after a click elsewhere, a late answer leaves the page where it is.
        if (opener.current?.matches(':focus-visible'))
          opener.current.closest('li')?.scrollIntoView({ block: 'nearest' });
      }
    }
    const at = document.activeElement;
    if (open && (at === document.body || (list.current?.contains(at) && at?.matches(':disabled'))))
      list.current?.focus({ preventScroll: true });
  }, [open, given]);

  const toggle = (e: { detail: number; timeStamp: number }, to: boolean) => {
    pressedAt.current = e.detail > 0 ? window.scrollY : null;
    onMoved(e.detail > 0 ? e.timeStamp : -Infinity);
    // shortcut: read at the press; a phone turned while the list is open keeps the old spot.
    if (to) setAt(opener.current?.parentElement?.offsetLeft ?? 0);
    setOpen(to);
  };

  const give = (f: { id: string; name: string }, e: { detail: number; timeStamp: number }) => {
    if (e.detail > 0) onMoved(e.timeStamp);
    const mine = ++tries.current;
    // The answer adds a line, or takes gold another ware then lacks: that moves things too.
    const free = () => {
      if (e.detail > 0) onMoved(performance.now());
      if (mine === tries.current) setBusy(false);
    };
    // No answer yet: the buttons work again, and a late answer still counts (#1418).
    const late = setTimeout(() => {
      free();
      setSaid(NO_ANSWER);
    }, LATE_AFTER_MS);
    const answered = () => {
      clearTimeout(late);
      free();
    };
    const failed = (problem: string) => {
      if (mine === tries.current && !reached.current.has(f.id)) setSaid(problem);
    };
    setBusy(true);
    setSaid(null);
    giving.give(f, item).then(
      (problem) => {
        answered();
        if (problem) failed(problem);
        else {
          reached.current.add(f.id);
          setGiven((g) => [...g, f.id]);
          setSaid(`${name} is on its way to ${f.name}.`);
        }
      },
      // Not meant to happen (give says its problems), but a button must never stay dead.
      (error: unknown) => {
        answered();
        failed(giftProblem(error, f.name));
      },
    );
  };

  return (
    <div
      className={at ? 'gift gift--beside' : 'gift'}
      style={{ '--opener-at': `${at}px` } as CSSProperties}
    >
      {open ? (
        <div
          ref={list}
          className="gift__friends"
          role="group"
          aria-label={`Give ${name} to a friend`}
          // So a click on its words keeps focus in here, where Escape is heard.
          tabIndex={-1}
          onKeyDown={(e) =>
            e.key === 'Escape' && !busy && toggle({ detail: 0, timeStamp: e.timeStamp }, false)
          }
        >
          {/* First, where the opener stood, so a second press lands on nothing that spends. Waits
              while a gift is on its way: closing must not look like calling it back. Once one is
              sent there is nothing left to cancel. */}
          <Button kind="quiet" className="gift__open" busy={busy} onClick={(e) => toggle(e, false)}>
            {given.length ? 'Close' : 'Cancel'}
          </Button>
          <p className="gift__ask">For {price} gold, to:</p>
          {giving.friends.map((f) => (
            <Button
              key={f.id}
              kind="plain"
              disabled={given.includes(f.id)}
              busy={busy}
              onClick={(e) => give(f, e)}
            >
              {f.name}
            </Button>
          ))}
        </div>
      ) : (
        // Once opened it stays reachable when the gold runs short, so the keyboard can come back.
        <Button
          ref={opener}
          kind="quiet"
          className="gift__open"
          disabled={!affordable && open === null}
          aria-disabled={!affordable || undefined}
          onClick={(e) => affordable && toggle(e, true)}
        >
          Give to a friend
        </Button>
      )}
      <span className="market__said" role="status">
        {said ?? ''}
      </span>
    </div>
  );
}
