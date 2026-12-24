import { useEffect, useId, useState } from 'react';
import { Avatar } from '../avatar/Avatar.tsx';
import type { Look } from '../avatar/looks.ts';
import { shapes, shapesOf, useShapes } from '../avatar/shapes.ts';
import { room, type RoomStyle } from '../city/paintHouse.ts';
import { FurniturePicture } from '../home/FurniturePicture.tsx';
import { parseLayout, STARTER, type RoomId } from '../home/layout.ts';
import type { Ware } from '../progress/store.ts';
import { DialogPanel } from '../ui/Panel.tsx';
import { PlaceWait } from '../ui/PlaceWait.tsx';
import { wareName } from './market.ts';
import '../avatar/wardrobe.css';

const Wait = ({ className }: { className: string }) => (
  <div className={`tryon tryon--wait ${className}`}>
    <PlaceWait of="answer" className="tryon__wait">
      Getting it ready…
    </PlaceWait>
  </div>
);

/** The Wardrobe’s mirror with you in the ware, once every shape of the look is here. */
function Traveler({ look, described }: { look: Look; described: string }) {
  const needs = shapesOf(look);
  useShapes(needs);
  // Not `Avatar` alone: it would show you without a ware that failed to load.
  if (!shapes.ready(needs)) return <Wait className="wardrobe__mirror tryon__mirror" />;
  return (
    <div className="tryon wardrobe__mirror tryon__mirror" role="img" aria-label={described}>
      <div className="wardrobe__room" />
      <Avatar look={look} className="wardrobe__figure" />
    </div>
  );
}

/** Your wallpaper and floor with the ware in it. */
function AtHome({ ware, onRoom }: { ware: Ware; onRoom: (where: RoomId) => Promise<unknown> }) {
  // undefined while it is read; null when it can’t be.
  const [yours, setYours] = useState<Parameters<typeof room>[0] | null>();
  useEffect(() => {
    let here = true;
    onRoom('home').then(
      (raw) => {
        // Never decorated: the room everyone starts with.
        const layout = raw === null ? STARTER : parseLayout(raw);
        if (here)
          setYours(layout && ({ wallpaper: layout.wallpaper, floor: layout.floor } as RoomStyle));
      },
      (error: unknown) => {
        console.warn('Your room couldn’t be read.', error);
        if (here) setYours(null);
      },
    );
    return () => {
      here = false;
    };
  }, [onRoom]);
  if (yours === undefined) return <Wait className="tryon__room" />;
  const name = wareName(ware);
  return (
    <div
      className="tryon tryon__room"
      role="img"
      aria-label={
        yours && ware.kind === 'furniture'
          ? `A room with your wallpaper and floor, and: ${name}`
          : `A room with: ${name}`
      }
    >
      <FurniturePicture id={ware.id} room={yours ?? undefined} wide />
    </div>
  );
}

/** A ware on you, or in your room, before buying it (#1280). Nothing is bought or saved. */
export function TryOn({
  ware,
  look,
  onRoom,
  onClose,
}: {
  ware: Ware;
  look: Look;
  onRoom: (where: RoomId) => Promise<unknown>;
  onClose: () => void;
}) {
  const promise = useId();
  const name = wareName(ware);
  const pet = ware.slot === 'pet';
  const atHome = ware.kind === 'furniture' || ware.kind === 'style';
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
        <AtHome ware={ware} onRoom={onRoom} />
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
