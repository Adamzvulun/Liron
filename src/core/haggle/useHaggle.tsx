// What the Market's stall gets for Haggle (#1962): the way to it under each price, what the line
// over the wares adds, and the haggle's own board in the stall's place.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { wareName } from '../player/market.ts';
import { guardTap } from '../player/useDialogFocus.ts';
import type { Haggle, MarketStall, Ware } from '../progress/store.ts';
import { Button } from '../ui/Button.tsx';
import { pressHaggle, type HaggleCounter } from './haggle.ts';
import { HaggleScreen } from './HaggleScreen.tsx';
import './haggle.css';

export function useHaggle(
  counter: HaggleCounter | undefined,
  stall: MarketStall | null,
  /** The wares moved under a finger (`useTapGuard`). */
  move: () => void,
  /** Says why not, on the ware. */
  say: (id: string, text: string) => void,
) {
  const [open, setOpen] = useState<{ ware: Ware; rules: Haggle } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const pressed = useRef(false);
  // The ware to come back to.
  const back = useRef<string | null>(null);
  useLayoutEffect(() => {
    const id = back.current;
    if (open || !id) return;
    back.current = null;
    const prices = '.market:not(.rare) [data-price';
    (
      document.querySelector<HTMLElement>(`${prices}="${id}"]`) ??
      document.querySelector<HTMLElement>(`${prices}]`)
    )?.focus();
  }, [open]);
  const rules = counter ? stall?.haggle : undefined;
  const press = async (id: string) => {
    if (!counter || pressed.current) return;
    pressed.current = true;
    setAsking(id);
    const got = await pressHaggle(counter, id);
    pressed.current = false;
    setAsking(null);
    if (got.kind === 'refused') return say(id, got.text);
    guardTap();
    setOpen(got);
  };
  const close = () => {
    back.current = open?.ware.id ?? null;
    move();
    setOpen(null);
  };
  return {
    ware: open?.ware,
    screen: (art: ReactNode) =>
      open && counter ? (
        <HaggleScreen
          ware={open.ware}
          rules={open.rules}
          counter={counter}
          art={art}
          onClose={close}
        />
      ) : null,
    note: !rules
      ? ''
      : rules.done
        ? ` You haggled over one today: ${wareName({ id: rules.done.item })}. You can haggle again tomorrow.`
        : ' You can haggle over one of them each day.',
    under: (w: Ware) => (
      <>
        {w.now !== undefined && !w.owned && (
          <span className="market__was">Was {w.price.toLocaleString('en-US')}</span>
        )}
        {rules && !rules.done && !w.owned && (
          <Button
            kind="quiet"
            className="market__haggle"
            aria-label={`Haggle over ${wareName(w)}`}
            busy={asking === w.id}
            onClick={() => void press(w.id)}
          >
            Haggle
          </Button>
        )}
      </>
    ),
  };
}
