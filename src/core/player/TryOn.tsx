import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Avatar } from '../avatar/Avatar.tsx';
import type { Look } from '../avatar/looks.ts';
import { shapes, shapesOf, useShapes } from '../avatar/shapes.ts';
import { Swatch, WarePicture, WholeRoom } from '../home/corner/WarePicture.tsx';
import { STARTER, type Layout } from '../home/layout.ts';
import type { Ware } from '../progress/store.ts';
import { useBackStep } from '../ui/backStep.ts';
import { BackLink } from '../ui/BackLink.tsx';
import { CoinIcon } from './icons.tsx';
import { Button } from '../ui/Button.tsx';
import { DialogPanel } from '../ui/Panel.tsx';
import { PlaceWait } from '../ui/PlaceWait.tsx';
import { READING_HOME, UNREAD_HOME, wareName } from './market.ts';
import '../avatar/wardrobe.css';

const Wait = ({ className }: { className: string }) => (
  <div className={`tryon tryon--wait ${className}`}>
    <PlaceWait of="answer" className="tryon__wait">
      Getting it ready…
    </PlaceWait>
  </div>
);

/** A line about what failed and another go at it, with the window still open. */
function Lost({
  says,
  onAgain,
  className,
}: {
  says: string;
  onAgain: () => void;
  className: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  // It goes once the go is made, or the picture comes: a keyboard on it goes to the way back.
  useLayoutEffect(() => {
    const el = box.current;
    return () => {
      if (el?.contains(document.activeElement))
        el.closest('[role="dialog"]')?.querySelector<HTMLElement>('.dialog__go')?.focus();
    };
  }, []);
  return (
    <div ref={box} className={className}>
      <p role="alert">{says}</p>
      <Button kind="plain" onClick={onAgain}>
        Try again
      </Button>
    </div>
  );
}

const NO_PICTURE = 'The picture couldn’t be loaded. Check your connection.';

/** The Wardrobe’s mirror with you in the ware, once every shape of the look is here. */
function Mirror({
  look,
  described,
  onAgain,
}: {
  look: Look;
  described: string;
  onAgain: () => void;
}) {
  const needs = shapesOf(look);
  const tried = useShapes(needs);
  // Not `Avatar` alone: it would show you without a ware that failed to load.
  if (!shapes.ready(needs))
    return tried ? (
      <Lost
        says={NO_PICTURE}
        onAgain={onAgain}
        className="tryon tryon--wait wardrobe__mirror tryon__mirror"
      />
    ) : (
      <Wait className="wardrobe__mirror tryon__mirror" />
    );
  return (
    <div className="tryon wardrobe__mirror tryon__mirror" role="img" aria-label={described}>
      <div className="wardrobe__room" />
      <Avatar look={look} className="wardrobe__figure" />
    </div>
  );
}

/** A new mirror asks for the files again. */
function Traveler(props: { look: Look; described: string }) {
  const [go, setGo] = useState(0);
  return <Mirror key={go} {...props} onAgain={() => setGo(go + 1)} />;
}

/** Your walls and floor: undefined while they are read, null when they can’t be. */
export type Home = Pick<Layout, 'wallpaper' | 'floor'> | null | undefined;

/** Your room with the ware in it. */
function AtHome({
  ware,
  look,
  home,
  reading,
  onReread,
}: {
  ware: Ware;
  look: Look;
  home: Home;
  reading: boolean;
  onReread: () => void;
}) {
  const [picture, setPicture] = useState<{ go: number; is?: 'in' | 'lost' }>({ go: 0 });
  if (home === undefined) return <Wait className="tryon__room" />;
  if (picture.is === 'lost')
    return (
      <Lost
        says={NO_PICTURE}
        onAgain={() => setPicture({ go: picture.go + 1 })}
        className="tryon tryon--wait tryon__room"
      />
    );
  const name = wareName(ware);
  const shown = picture.is === 'in';
  return (
    <>
      <div
        className="tryon tryon__room"
        {...(shown && {
          role: 'img',
          'aria-label':
            home && ware.kind === 'furniture'
              ? `A room with your wallpaper and floor, and: ${name}`
              : `A room with: ${name}`,
        })}
      >
        <WarePicture
          key={picture.go}
          id={ware.id}
          home={home ?? STARTER}
          look={look}
          onIn={() => setPicture((p) => ({ ...p, is: 'in' }))}
          onLost={() => setPicture((p) => ({ ...p, is: 'lost' }))}
        />
        {!shown && (
          <PlaceWait of="answer" className="tryon__wait">
            Getting it ready…
          </PlaceWait>
        )}
      </div>
      {(window as any).__s === 'B' && ware.id.startsWith('wallpaper') && (
        <figure className="tryon__swatch">
          <Swatch style={ware.id} wide={window.innerWidth < 900 ? 440 : 256} />
          <figcaption>The pattern up close</figcaption>
        </figure>
      )}
      {home === null && (
        <Lost
          says={reading ? READING_HOME : UNREAD_HOME}
          onAgain={onReread}
          className="tryon__unread"
        />
      )}
    </>
  );
}

/** A ware on you, or in your room, before buying it (#1280). Nothing is bought or saved. */
export function TryOn({
  ware,
  look,
  home,
  reading,
  onReread,
  onClose,
}: {
  ware: Ware;
  look: Look;
  home: Home;
  reading: boolean;
  /** Reads your room again, after it couldn’t be. */
  onReread: () => void;
  onClose: () => void;
}) {
  const promise = useId();
  useBackStep(() => {
    onClose();
    return false;
  });
  const name = wareName(ware);
  const pet = ware.slot === 'pet';
  const atHome = ware.kind === 'furniture' || ware.kind === 'style';
  if ((window as any).__s === 'C' && atHome && home)
    return (
      <div className="wholeroom" role="dialog" aria-modal="true" aria-label={name}>
        <WholeRoom id={ware.id} home={home as Layout} look={look} />
        <BackLink onClick={onClose}>← Back to the wares</BackLink>
        <div className="wholeroom__board wood-board">
          <h2>{name}</h2>
          <p className="wholeroom__price">
            <CoinIcon /> {ware.price} gold
          </p>
          <p>Only you see this. Nothing is bought or saved.</p>
        </div>
      </div>
    );
  return (
    <DialogPanel
      kicker={atHome ? 'At home' : pet ? 'Beside you' : 'Trying on'}
      title={name}
      go="Back to the wares"
      onClose={onClose}
      settle
      describedBy={promise}
    >
      {atHome ? (
        <AtHome
          // Your walls arriving start the picture afresh, so it is waited for again.
          key={home ? 'yours' : 'plain'}
          ware={ware}
          look={look}
          home={home}
          reading={reading}
          onReread={onReread}
        />
      ) : ware.kind === 'color' ? (
        // A dye colors only the tunic, so the picture puts it on.
        <Traveler
          look={{
            ...look,
            dye: ware.id as Look['dye'],
            gear: { ...look.gear, torso: 'tunic' },
          }}
          described={`Your traveler’s tunic in: ${name}`}
        />
      ) : (
        <Traveler
          look={{ ...look, gear: { ...look.gear, [ware.slot as string]: ware.id } }}
          described={`Your traveler ${pet ? 'with' : 'wearing'}: ${name}`}
        />
      )}
      <p id={promise} className="tryon__promise">
        Only you see this. Nothing is bought or saved.
      </p>
    </DialogPanel>
  );
}
