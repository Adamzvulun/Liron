// What the Market’s boards with things share: a thing’s drawing, and the line about a picture that
// couldn’t load.
import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { Look } from '../avatar/looks.ts';
import { WarePicture } from '../home/corner/WarePicture.tsx';
import { STARTER } from '../home/layout.ts';
import type { Ware } from '../progress/store.ts';
import { Button } from '../ui/Button.tsx';
import { ShieldIcon } from './icons.tsx';
import { forHome } from './market.ts';
import type { Home } from './TryOn.tsx';
import { DyeCloth, WareThing } from './WareThing.tsx';

/** The ware as a thing: the piece of gear, a dyed cloth, the shield, or the furniture in a room. */
export function WareArt({
  ware,
  look,
  home,
  onLost,
}: {
  ware: Pick<Ware, 'id' | 'kind' | 'slot'>;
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

/** Said of wares whose own drawing didn’t come. */
export const UNDRAWN = 'Some of the wares’ pictures couldn’t be loaded.';

export const UNDRAWN_HOME =
  'The pictures for your house couldn’t be loaded. Check your connection.';

/**
 * The guards for a line about pictures over a list of things: as it comes, changes or goes, the
 * list moves. Returns whether the keyboard is on the line’s button.
 */
export function useLineOver(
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
export function PictureLine({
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
