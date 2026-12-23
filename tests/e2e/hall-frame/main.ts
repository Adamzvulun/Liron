// A test page for hall-frame.spec.ts, built by that spec alone: never part of the app's build. The
// three rooms a hall has pictures for, with their signs and cut-outs, on the frame.
import { createElement as el, StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/core/fonts.ts';
import '../../../src/core/theme.css';
import '../../../src/core/grounds.css';
import '../../../src/core/App.css';
import '../../../src/core/city/city.css';
import type { CSSProperties } from 'react';
import lamp from '../../../src/assets/places/ground-lamp-1920.avif';
import milestone from '../../../src/assets/places/court-milestone-1920.avif';
import { HallFrame, type HallRoom } from '../../../src/core/hall/HallFrame.tsx';
import { clearArea, spotStyle } from '../../../src/core/hall/layout.ts';
import type { HallStation } from '../../../src/core/hall/StationSign.tsx';
import type { PlaceId } from '../../../src/core/places/pictures.ts';

// The spec holds the real bars to it.
Object.assign(window, { clearArea });
const query = new URLSearchParams(location.search);

const icon = el(
  'svg',
  { viewBox: '0 0 24 24', fill: 'currentColor' },
  el('circle', { cx: 12, cy: 12, r: 8 }),
);
const station = (
  id: string,
  title: string,
  note: string,
  more: Partial<HallStation> = {},
): HallStation => ({ id, title, note, icon, onOpen: () => location.assign(`#${id}`), ...more });

/** Lamps or milestones: `wide` and `tall` are the cut-out's width in each picture's own pixels. */
const spots = (place: PlaceId, name: string, src: string, count: number, size: [number, number]) =>
  Array.from({ length: count }, (_, i) =>
    el('img', {
      key: i,
      className: 'hall-spot cut-out',
      'data-spot': `${name}${i + 1}`,
      src,
      alt: '',
      style: {
        ...spotStyle(place, `${name}${i + 1}`),
        '--w': size[0] / 1920,
        '--t': size[1] / 780,
      } as CSSProperties,
    }),
  );

const rooms: Record<string, HallRoom> = {
  ground: {
    id: 'ground',
    name: 'Ground floor',
    place: 'ground',
    children: spots('ground', 'lamp', lamp, 9, [78, 64]),
    stations: [
      station('lessons', 'Lessons', 'Lesson 11: add W and Y', { next: true }),
      station('instant', 'Instant Recognition', 'Your best: 14 in a row'),
      station('gate', 'The trial', 'Opens at step 25', { locked: true }),
    ],
  },
  court: {
    id: 'court',
    name: 'Courtyard',
    place: 'court',
    children: spots('court', 'milestone', milestone, 8, [72, 72]),
    stations: [
      station('scribe', 'Scribe’s table', 'Lesson 11: add ص', { next: true }),
      station('slate', 'The slate', 'Spell what you hear'),
      station('fountain', 'Fountain', '12 words to review'),
      station('well', 'Echo well', 'Opens at step 25', { locked: true }),
    ],
  },
  common: {
    id: 'common',
    name: 'Common room',
    place: 'common',
    stations: [
      station('coffee', 'Coffee corner', 'A short chat over a cup'),
      station('storyteller', 'Storyteller', 'Opens at step 40', { locked: true }),
      station('innkeeper', 'Innkeeper', 'Ask for a room'),
      station('singer', 'Singer’s corner', 'One song a week'),
    ],
  },
};

const STORY = 'The keeper lifts the lamp and points up the stair, where the wire hums at night. ';

function Page() {
  const [room, setRoom] = useState(query.get('room') ?? 'ground');
  // The Tower pairs its ground floor with a lamp room; the courtyard with the common room.
  const [pair] = useState(() => (room === 'ground' ? ['ground', 'common'] : ['court', 'common']));
  return el(
    'div',
    { className: 'place-screen' },
    el(HallFrame, {
      color: 'var(--teal)',
      room,
      onRoom: setRoom,
      rank: {
        name: query.get('rank') ?? 'Ghost of the Ether',
        panel: el('p', null, 'Next: Keeper of the Signal Tower.'),
      },
      rooms: pair.map((id) => rooms[id] as HallRoom),
      next: {
        room: pair[0],
        icon,
        chapter: query.get('chapter') ?? 'Chapter 2: The Upper Stair',
        story: query.has('nostory') ? undefined : el('p', null, STORY.repeat(8)),
        // About 80 characters, what clearArea() holds.
        line: 'Next: lesson 11, where you add W and Y and copy them among the letters you know.',
        onGo: () => location.assign('#go'),
      },
    }),
  );
}

const CUT_OUTS = `.cut-out { width: calc(var(--stage) * var(--w)); }
  @media (orientation: portrait) { .cut-out { width: calc(var(--stage) * var(--t)); } }`;

createRoot(document.querySelector('#root') ?? document.body).render(
  el(StrictMode, null, el('style', null, CUT_OUTS), el(Page)),
);
