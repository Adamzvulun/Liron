import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button.tsx';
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
  name,
  price,
  affordable,
  giving,
}: {
  item: string;
  name: string;
  price: number;
  affordable: boolean;
  giving: Giving;
}) {
  // null until first opened.
  const [open, setOpen] = useState<boolean | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [given, setGiven] = useState<string[]>([]);

  // The list takes the keyboard, keeps it when a picked friend's button goes off, and gives it back.
  // Never onto a friend: one more Enter there would spend the gold.
  useEffect(() => {
    if (open === false) opener.current?.focus();
    const at = document.activeElement;
    if (open && (at === document.body || (list.current?.contains(at) && at?.matches(':disabled'))))
      list.current?.focus();
  }, [open, given]);

  const give = (f: { id: string; name: string }) => {
    setBusy(true);
    setSaid(null);
    giving.give(f, item).then(
      (problem) => {
        setBusy(false);
        if (problem) setSaid(problem);
        else {
          setGiven((g) => [...g, f.id]);
          setSaid(`${name} is on its way to ${f.name}.`);
        }
      },
      // Not meant to happen (give says its problems), but a button must never stay dead.
      (e: unknown) => {
        setBusy(false);
        setSaid(giftProblem(e, f.name));
      },
    );
  };

  return (
    <div className="gift">
      {open ? (
        <div
          ref={list}
          className="gift__friends"
          role="group"
          aria-label={`Give ${name} to a friend`}
          // So a click on its words keeps focus in here, where Escape is heard.
          tabIndex={-1}
          onKeyDown={(e) => e.key === 'Escape' && !busy && setOpen(false)}
        >
          <p className="gift__ask">For {price} gold, to:</p>
          {giving.friends.map((f) => (
            <Button
              key={f.id}
              kind="plain"
              disabled={given.includes(f.id)}
              busy={busy}
              onClick={() => give(f)}
            >
              {f.name}
            </Button>
          ))}
          {/* Waits while a gift is on its way: closing must not look like calling it back. */}
          <Button kind="quiet" busy={busy} onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        // Once opened it stays reachable when the gold runs short, so the keyboard can come back.
        <Button
          ref={opener}
          kind="quiet"
          className="gift__open"
          disabled={!affordable && open === null}
          aria-disabled={!affordable || undefined}
          onClick={() => affordable && setOpen(true)}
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
