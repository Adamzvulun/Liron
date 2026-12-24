// What the roof is, its price and the choice to open it (task 8.4): both views of your house.
import type { ReactNode } from 'react';
import { ROOF_PRICE } from './layout.ts';

export function RoofOffer({
  gems,
  unread,
  opening,
  onOpen,
  onLater,
  press,
}: {
  gems: number | null;
  /** The gems couldn't be read again: said, in place of a number that may be old. */
  unread?: boolean;
  opening: boolean;
  onOpen: () => void;
  onLater: () => void;
  /** The view's own button; `main` is the one that pays. */
  press: (
    props: { children: ReactNode; disabled?: boolean; onClick: () => void },
    main: boolean,
  ) => ReactNode;
}) {
  return (
    <div className="room-cozy__ask" role="group" aria-label="Open the roof">
      <p>
        Stairs lead up to a flat roof over the city, a second room to set out what you own. It opens
        for {ROOF_PRICE} gems, once
        {gems === null ? '' : `; you have ${gems}`}.
      </p>
      {press(
        {
          children: opening ? 'Opening…' : `Open the roof for ${ROOF_PRICE} gems`,
          disabled: opening || (gems !== null && gems < ROOF_PRICE),
          onClick: onOpen,
        },
        true,
      )}
      {press({ children: 'Not now', onClick: onLater }, false)}
      {unread && (
        <p className="room-cozy__more">Your records couldn’t be read. Check your connection.</p>
      )}
      {gems !== null && gems < ROOF_PRICE && (
        <p className="room-cozy__more">
          {ROOF_PRICE - gems} more {ROOF_PRICE - gems === 1 ? 'gem' : 'gems'} to go. Achievements
          and chests give gems.
        </p>
      )}
    </div>
  );
}
