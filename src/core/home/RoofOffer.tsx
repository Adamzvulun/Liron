// What the roof is, its price and the choice to open it (task 8.4).
import type { ReactNode } from 'react';
import { NO_ANSWER } from '../progress/store.ts';
import { useBackStep } from '../ui/backStep.ts';
import { ROOF_PRICE } from './layout.ts';
import { UNREAD_PURSE } from './useRoof.ts';

export function RoofOffer({
  gems,
  unread,
  opening,
  late,
  onOpen,
  onLater,
  press,
}: {
  gems: number | null;
  /** The gems couldn't be read again: said, in place of a number that may be old. */
  unread?: boolean;
  opening: boolean;
  /** The purchase has had no answer for too long. */
  late?: boolean;
  onOpen: () => void;
  onLater: () => void;
  /** The holder's button; `main` is the one that pays. */
  press: (
    props: { children: ReactNode; disabled?: boolean; onClick: () => void },
    main: boolean,
  ) => ReactNode;
}) {
  // The browser’s Back is “Not now” (#1407).
  useBackStep(() => {
    onLater();
    return false;
  });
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
      {late && (
        <p className="room-cozy__more" role="alert">
          {NO_ANSWER}
        </p>
      )}
      {unread && <p className="room-cozy__more">{UNREAD_PURSE}</p>}
      {gems !== null && gems < ROOF_PRICE && (
        <p className="room-cozy__more">
          {ROOF_PRICE - gems} more {ROOF_PRICE - gems === 1 ? 'gem' : 'gems'} to go. Achievements
          and chests give gems.
        </p>
      )}
    </div>
  );
}
