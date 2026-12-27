/* eslint-disable react-refresh/only-export-components -- a test page, never reloaded in place */
// A test subject for playing a step again (#1532): no real subject offers it yet, so this page
// stands a hall with one on core's journey, its guard and a store it can read back. Built by
// tests/e2e/replay.spec.ts; it is no part of the app.
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PlaceScreen } from '../city/PlaceScreen.tsx';
import { memoryStore } from '../progress/store.ts';
import { subjectApi } from '../progress/subjectApi.ts';
import { Journey, type JourneyData } from '../road/Journey.tsx';
import { NextStep } from '../road/NextStep.tsx';
import { usePlayingAgain } from '../road/replay.ts';
import type { RoadStep } from '../road/road.ts';
import { useStation } from '../station.ts';
import type { SubjectApi } from '../subject.ts';
import { Button } from '../ui/Button.tsx';
import '../theme.css';
import '../grounds.css';
import '../App.css';

const store = memoryStore();
const api = subjectApi<Record<string, unknown>>({ id: 'morse' }, store);
declare global {
  interface Window {
    saved: () => Promise<unknown>;
  }
}
window.saved = async () => ({
  state: (await store.loadState('morse')).state,
  cards: (await store.reviewCards('morse', ['k'])).size,
  wallet: await store.wallet(),
  minutes: (await store.summary('morse')).minutes,
});

function Lesson({ api }: { api: SubjectApi }) {
  const playing = usePlayingAgain();
  const [start, setStart] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  useEffect(() => void api.loadState().then(setStart), [api]);
  const finish = async () => {
    await api.saveSession({
      state: { lamps: 99 },
      reviews: [{ itemId: 'k', grade: 'good' }],
      xp: 20,
      minutes: 3,
    });
    setDone(true);
  };
  return (
    <section className="lesson" aria-label="Lesson">
      <h2>A lamp</h2>
      <p>Started at {JSON.stringify(start)}</p>
      {playing && <p>No XP here</p>}
      {done ? <NextStep /> : <Button onClick={() => void finish()}>Finish</Button>}
    </section>
  );
}

const STEPS: RoadStep[] = [1, 1, 2].map((chapter, i) => ({
  id: `s${i + 1}`,
  chapter,
  kind: 'lesson',
  title: `Lamp ${i + 1}`,
  invite: `Light lamp ${i + 1}.`,
  door: 'room',
}));

const HERE = STEPS[2] as RoadStep;

const read = (): JourneyData => ({
  answer: {
    questline: 'A test road',
    steps: 3,
    chapters: 2,
    position: {
      index: 2,
      step: HERE,
      chapter: { number: 2, title: 'Two' },
      inChapter: 1,
      ofChapter: 1,
    },
    now: { kind: 'step', index: 2, step: HERE },
  },
  steps: STEPS,
  chapters: [
    { number: 1, title: 'One' },
    { number: 2, title: 'Two' },
  ],
  done: (step) => step !== HERE,
  again: (step) => ({
    state: { lamps: Number(step.id.slice(1)) },
    render: (guarded) => <Lesson api={guarded} />,
  }),
});

const DOORS = ['journey'] as const;

function Hall() {
  const { view, show, visit } = useStation<'journey', never>('hall', DOORS, () => undefined);
  if (view === 'hall') return <Button onClick={() => show('journey')}>Open the journey</Button>;
  return (
    <Journey
      api={api}
      read={read}
      hall="Hall"
      place="desk"
      onBack={() => show('hall')}
      onOpen={() => show('hall')}
      onVisit={() => visit('journey')}
      loading="Loading"
      failed="Not read."
    />
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <PlaceScreen place="tower">
      <Hall />
    </PlaceScreen>
  </StrictMode>,
);
