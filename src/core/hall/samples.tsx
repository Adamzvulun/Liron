// THROWAWAY (#1295): what the three samples for a phone need. Not for `dev`.
import type { CSSProperties } from 'react';
import places from '../../assets/places/places.json';
import { Avatar } from '../avatar/Avatar.tsx';
import { DEFAULT_LOOK } from '../avatar/looks.ts';
import { AVATAR_BOX } from '../avatar/paint.ts';
import { cutoutSources, pictureSources, type PlaceId } from '../places/pictures.ts';
import { LockIcon } from '../player/icons.tsx';
import { Button } from '../ui/Button.tsx';
import type { HallStation } from './StationSign.tsx';

const W = 780;
const H = 1688;

/** Your feet in each tall picture, as in the approved phones-1.jpg. */
const FEET: Record<string, [number, number]> = {
  court: [398, 1186],
  common: [398, 1112],
  ground: [394, 1086],
  lamp: [330, 1190],
};
/** Your height in the tall picture's px: 200 in the approved picture. */
const TALL = 196;

export function You({ place }: { place: PlaceId }) {
  const [x, y] = FEET[place] ?? [390, 1150];
  const k = TALL / AVATAR_BOX.feetY / W;
  return (
    <div
      className="hall-you"
      style={{ '--tfx': x / W, '--tfy': y / H, '--k': k, '--feet': AVATAR_BOX.feetY } as CSSProperties}
    >
      <Avatar
        look={DEFAULT_LOOK}
        width={`calc(${AVATAR_BOX.width * k} * var(--stage))`}
        height={`calc(${(AVATAR_BOX.height + 10) * k} * var(--stage))`}
      />
    </div>
  );
}

type Box = [number, number, number, number];
const EXTRA: Record<string, Box> = { gate: [292, 404, 488, 660] };
/** B: clear of the finale's tag. */
const TAP: Record<string, Box> = { fountain: [562, 561, 777, 784], slate: [70, 579, 206, 774] };

function boxOf(place: PlaceId, id: string): Box {
  const tall = places[place].pictures.find((p) => p.height > p.width) as unknown as {
    boxes?: Record<string, Box>;
  };
  return tall.boxes?.[id] ?? tall.boxes?.[id === 'gate' ? 'gateway' : id] ?? EXTRA[id] ?? [0, 0, 90, 90];
}

/** B: the thing itself is the button. */
export function thingStyle(place: PlaceId, id: string): CSSProperties {
  const [l, t, r, b] = TAP[id] ?? boxOf(place, id);
  return { '--l': l / W, '--t': t / H, '--r': r / W, '--b': b / H } as CSSProperties;
}

/** A name on two lines of nearly the same length. */
function halves(title: string) {
  const words = title.split(' ');
  let best = 1;
  const long = (i: number) =>
    Math.max(words.slice(0, i).join(' ').length, words.slice(i).join(' ').length);
  for (let i = 2; i < words.length; i++) if (long(i) < long(best)) best = i;
  return [words.slice(0, best).join('\u00a0'), words.slice(best).join('\u00a0')].join(' ').trim();
}

const THUMB = 46;
const OPENED: Record<string, string> = { gate: 'doorway', radio: 'doorway' };

/** C: a station on the shelf, with its own piece of the room's picture. */
export function ShelfThing({
  place,
  station: s,
  onLocked,
}: {
  place: PlaceId;
  station: HallStation;
  onLocked: () => void;
}) {
  const [l, t, r, b] = boxOf(place, s.id);
  const side = Math.min(Math.max(r - l, b - t), 230);
  const k = THUMB / side;
  const x0 = (l + r) / 2 - side / 2;
  const y0 = (t + b) / 2 - side / 2;
  const layers = [
    { src: pictureSources(place).tall, x: 0, y: 0, w: W },
  ];
  const open = !s.locked && OPENED[s.id];
  if (open) {
    const { tall } = cutoutSources(place, 'open');
    const list = places[place].pictures.find((p) => p.height > p.width) as unknown as {
      stations: Record<string, [number, number]>;
      cutouts: Record<string, { width: number; height: number }>;
    };
    const [cx, cy] = list.stations[open] ?? [0, 0];
    const cut = list.cutouts.open ?? { width: 0, height: 0 };
    layers.unshift({ src: tall.src, x: cx - cut.width / 2, y: cy - cut.height / 2, w: cut.width });
  }
  return (
    <Button
      kind="quiet"
      className={`shelf__thing${s.locked ? ' is-locked' : s.next ? ' is-next' : ''}`}
      onClick={s.locked ? onLocked : s.onOpen}
    >
      <span className="shelf__frame" aria-hidden="true">
        <span
          className="shelf__picture"
          style={{
            width: THUMB,
            height: THUMB,
            backgroundImage: layers.map((a) => `url("${a.src}")`).join(', '),
            backgroundSize: layers.map((a) => `${a.w * k}px auto`).join(', '),
            backgroundPosition: layers.map((a) => `${(a.x - x0) * k}px ${(a.y - y0) * k}px`).join(', '),
          }}
        />
        {s.locked && <LockIcon />}
      </span>
      <span className="shelf__name">{halves(s.title)}</span>
      <span className="visually-hidden">
        . {s.note}
        {s.locked ? ', not open yet' : s.next ? ', your next step' : ''}
      </span>
    </Button>
  );
}
