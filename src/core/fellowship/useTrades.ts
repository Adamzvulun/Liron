// The offers, and one press at a time on them (#1948).
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTapGuard } from '../player/tapGuard.ts';
import { NO_ANSWER } from '../progress/store.ts';
import { LATE_AFTER_MS } from '../ui/PlaceWait.tsx';
import { onePress, tradeProblem, yesWords } from './tradeWords.ts';
import type { Offer, Trades } from './trades.ts';

/** A line said where the press was: 'top', or a friend's id. */
export type Said = { at: string; words: string } | null;
export type Press = { detail: number; timeStamp: number };

export function useTrades(source: Trades | undefined, onAnswered?: () => void) {
  // null: not read, or a database that doesn't know trades. Then nothing of them is shown.
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [said, setSaid] = useState<Said>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // Counts refusals, so an open picker reads its lists again.
  const [refusals, setRefusals] = useState(0);
  const [press] = useState(() => onePress(LATE_AFTER_MS, setBusy));
  const guard = useTapGuard(false);
  const reads = useRef(0);
  const load = useCallback(
    (fresh?: boolean) => {
      const mine = ++reads.current;
      source?.list(fresh).then(
        (o) => mine === reads.current && setOffers(o),
        (error: unknown) => console.warn('trades: not read', error),
      );
    },
    [source],
  );
  useEffect(() => load(true), [load]);

  const act = (
    what: string,
    at: string,
    name: string,
    call: () => Promise<Offer>,
    words: (o: Offer) => string,
  ) => {
    const say = (line: string) => {
      // The answer moves things: a tap just now was aimed at what stood there before.
      guard.move();
      setSaid({ at, words: line });
    };
    const started = press(what, call, {
      late: () => say(NO_ANSWER),
      done: (o) => {
        say(words(o));
        // Shown at once; the read below is the database's word.
        reads.current++;
        setOffers((all) => all && [o, ...all.filter((x) => x.id !== o.id)]);
        if (what.startsWith('offer ')) setOpen((now) => (now === at ? null : now));
        else onAnswered?.();
        load();
      },
      failed: (e) => {
        say(tradeProblem(e, name));
        setRefusals((n) => n + 1);
        load();
      },
    });
    if (started) setSaid(null);
  };

  return {
    source,
    offers,
    said,
    busy: busy !== null,
    open,
    refusals,
    guard,
    toggle: (friend: string | null, e: Press) => {
      guard.move(e.detail > 0 ? e.timeStamp : -Infinity);
      setSaid(null);
      setOpen(friend);
    },
    send: (friend: { id: string; name: string }, give: string, want: string) =>
      source &&
      act(
        `offer ${friend.id} ${give} ${want}`,
        friend.id,
        friend.name,
        () => source.offer(friend.id, give, want),
        () => `Your offer is on its way to ${friend.name}.`,
      ),
    answer: (o: Offer, yes: boolean) =>
      source &&
      act(
        `answer ${o.id} ${yes}`,
        'top',
        o.name,
        () => source.answer(o.id, yes),
        (done) => (yes ? yesWords(done) : `You said no to ${o.name}.`),
      ),
    withdraw: (o: Offer) =>
      source &&
      act(
        `back ${o.id}`,
        'top',
        o.name,
        () => source.withdraw(o.id),
        () => 'You took your offer back.',
      ),
  };
}
export type Trading = ReturnType<typeof useTrades>;
