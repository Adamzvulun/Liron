import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/core/fonts.ts';
import '../src/core/theme.css';
import '../src/core/grounds.css';
import '../src/core/App.css';
import '../src/core/city/city.css';
import { PlaceScreen } from '../src/core/city/PlaceScreen.tsx';
import { HallFrame } from '../src/core/hall/HallFrame.tsx';

const q = new URLSearchParams(location.search);
const icon = (
  <svg viewBox="0 0 24 24" fill="currentColor">
    <circle cx="12" cy="12" r="8" />
  </svg>
);
const LINE = 'Learn the greetings at the coffee corner, then say each one back to the innkeeper.';

function Demo() {
  const [room, setRoom] = useState('yard');
  const [opened, setOpened] = useState('');
  const st = (id: string, title: string, note: string, more = {}) => ({
    id,
    title,
    note,
    icon,
    onOpen: () => setOpened((o) => `${o}${id};`),
    ...more,
  });
  return (
    <PlaceScreen place="caravanserai">
      <output data-testid="opened" hidden>
        {opened}
      </output>
      <HallFrame
        color={q.get('color') ?? 'var(--red)'}
        room={room}
        onRoom={setRoom}
        rank={{
          name: q.get('rank') ?? 'Stranger',
          panel: <p>Next rank: Guest. Finish lesson 5 and read ten words at the storyteller.</p>,
        }}
        rooms={[
          {
            id: 'yard',
            name: 'Courtyard',
            place: 'court',
            stations: [
              st('scribe', 'The scribe’s table', 'Lesson 1: the first letters', { next: true }),
              st('slate', 'The slate', 'Write your letters'),
              st('fountain', 'The fountain', 'Listen: which letter?'),
              st('well', 'The echo well', 'Opens at step 25', { locked: true }),
            ],
          },
          {
            id: 'inn',
            name: 'Common room',
            place: 'court',
            stations: [
              st('scribe', 'Coffee corner', 'Greetings, at the door'),
              st('slate', 'The innkeeper’s table', 'Opens at step 25', { locked: true }),
              st('fountain', 'The singer’s corner', 'Opens after a trial', { locked: true }),
              st('well', 'The storyteller', 'Read short words'),
            ],
          },
        ]}
        next={{
          room: q.get('nroom') ?? 'yard',
          icon,
          chapter: q.get('chapter') ?? 'Chapter 1: The Stranger at the Gate',
          story: q.get('nostory') ? undefined : (
            <p>
              {'You reach the gate at dusk. The keeper does not know you yet. '.repeat(
                Number(q.get('storylen') ?? 3),
              )}
            </p>
          ),
          line: q.get('line') ?? LINE,
          onGo: q.get('nogo') ? undefined : () => setOpened((o) => `${o}go;`),
        }}
      />
    </PlaceScreen>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
