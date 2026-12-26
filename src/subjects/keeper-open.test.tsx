// The keeper's Open (#1554), every step of both roads one by one: the room it draws, and that the
// account it is drawn for stands at that very lesson, set, pair, chapter or trial.
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { everyRow } from '../core/everyRow.fixture.ts';
import type { RoadFacts } from '../core/road/facts.ts';
import { PlayingAgainContext, type Replay } from '../core/road/replay.ts';
import type { RoadStep } from '../core/road/road.ts';
import type { SubjectApi } from '../core/subject.ts';
import { currentPair, PAIRS } from './arabic/echo/pairs.ts';
import { LESSONS } from './arabic/letters.ts';
import { marksOfLesson } from './arabic/marks.ts';
import { openArabic } from './arabic/open.tsx';
import type { ArabicProgress } from './arabic/progress.ts';
import { REGULARS, regularStatus } from './arabic/questline.ts';
import { ARABIC_CHECKS, ARABIC_ROAD } from './arabic/road.ts';
import { MORSE_CHARS } from './morse/code.ts';
import { parseProgress, pendingTrial, type MorseProgress } from './morse/lesson/progress.ts';
import { openMorse } from './morse/open.tsx';
import { Log } from './morse/qso/RadioRoom.tsx';
import { MORSE_ROAD } from './morse/road.ts';

const FACTS: RoadFacts = { licensee: true, partner: 'ready' };
const api = {} as SubjectApi;

/** The room's component and props, inside whatever guard the hall puts round it. */
function room(replay: Replay) {
  let el = replay.render(api) as ReactElement<Record<string, unknown>>;
  const { name } = el.type as { name: string };
  if (name === 'NoDoubleTap') el = el.props.children as typeof el;
  const { ...props } = el.props;
  // What every room is handed, and nothing it is told to show.
  delete props.api;
  delete props.onLeave;
  return [(el.type as { name: string }).name, props] as const;
}
const opened = (open: typeof openArabic, step: RoadStep) => {
  const replay = open(step.id, FACTS);
  if (replay === null || typeof replay === 'string') throw new Error(`${step.id}: ${replay}`);
  return replay;
};

const MORSE_DOORS: Record<string, [string, object?]> = {
  koch: ['KochLesson'],
  recognition: ['Recognition'],
  trial: ['Trial'],
  sending: ['SendDrill'],
  lamp: ['SendDrill', { start: 'lamp' }],
  words: ['WordDrill'],
  watch: ['WordDrill', { start: 'watch' }],
  far: ['FarStation'],
  radio: ['RadioRoom'],
  beacon: ['FortyWinters'],
};
const ARABIC_DOORS: Record<string, [string, object?]> = {
  lesson: ['ScriptLesson'],
  listen: ['ScriptLesson', { only: 'listen' }],
  read: ['ScriptLesson', { only: 'read' }],
  write: ['Slate'],
  phrases: ['CoffeeCorner'],
  echo: ['EchoWell', { shadowFirst: false }],
  trial: ['Trial'],
  words: ['WordLessons'],
  regular: ['WordLessons', { trial: true }],
  chat: ['InnChat'],
  gate: ['StrangerAtTheGate'],
};

describe('the radio’s end under Open', () => {
  const contact = {
    op: { terse: true, call: 'MARTA', name: 'Marta', qth: 'PORTO', sign: '73' },
    me: { call: '4X1AB', name: 'ADAM', qth: 'HAIFA' },
    rst: '579',
    temp: '20',
    news: 'RAIN',
  };
  const result = { logged: true, copied: 0, copyTotal: 0, keyed: 0, keyTotal: 0 };
  const end = (opened: boolean) =>
    renderToStaticMarkup(
      <PlayingAgainContext value={{ opened, back: () => {}, again: () => {} }}>
        <Log
          stage={{ kind: 'result', contact, copies: {}, reads: [], result } as never}
          onAgain={() => {}}
          onLeave={() => {}}
        />
      </PlayingAgainContext>,
    );

  it('claims no log, which Play again’s end still does', () => {
    expect(end(true)).toContain('Contact with Marta complete. 73!');
    expect(end(true)).not.toContain('logged');
    expect(end(false)).toContain('Contact with Marta logged. 73!');
  });
});

describe('every step opens its own room (#1554)', () => {
  it('the tower', () =>
    everyRow(
      MORSE_ROAD,
      (s) => s.id,
      (step) => {
        if (step.kind === 'rank') return void expect(openMorse(step.id, FACTS)).toBeNull();
        const replay = opened(openMorse, step);
        expect.soft(replay.where, step.id).toBe(`chapter ${step.chapter}, ${step.title}`);
        const [name, props = {}] = MORSE_DOORS[step.door] ?? [''];
        expect.soft(room(replay), step.id).toEqual([name, props]);
        const p: MorseProgress = parseProgress(replay.state);
        const [kind, key = ''] = step.id.split(':');
        // A lamp's lesson is the one whose newest letter it is; the first lesson teaches K and M.
        if (kind === 'lamp')
          expect.soft(p.unlocked, step.id).toBe(MORSE_CHARS.findIndex((c) => c.char === key) + 1);
        if (kind === 'first-sounds') expect.soft(p.unlocked, step.id).toBe(2);
        if (kind === 'trial') expect.soft(pendingTrial(p)?.number, step.id).toBe(Number(key));
      },
    ));

  it('the caravanserai', () =>
    everyRow(
      ARABIC_ROAD,
      (s) => s.id,
      (step) => {
        if (step.kind === 'rank') return void expect(openArabic(step.id, FACTS)).toBeNull();
        const replay = opened(openArabic, step);
        expect.soft(replay.where, step.id).toBe(`chapter ${step.chapter}, ${step.title}`);
        const [name, props = {}] = ARABIC_DOORS[step.door] ?? [''];
        const want = step.id === 'in-hassans-voice' ? { shadowFirst: true } : props;
        expect.soft(room(replay), step.id).toEqual([name, want]);
        const p = replay.state as ArabicProgress;
        const [kind, key] = step.id.split(':');
        if (kind === 'lesson') {
          expect.soft(p.lesson, step.id).toBe(Number(key));
          // None of its own cards is met yet, so “Meet” shows them all.
          const own = [...(LESSONS[Number(key) - 1]?.letters ?? []), ...marksOfLesson(Number(key))];
          expect
            .soft(
              own.filter((c) => p.met.includes(c.id)),
              step.id,
            )
            .toEqual([]);
        }
        const { set, pair } = ARABIC_CHECKS[step.id] ?? {};
        if (set) expect.soft(p.phraseSet, step.id).toBe(set);
        if (pair) expect.soft(currentPair(p)?.id, step.id).toBe(PAIRS[pair - 1]?.id);
        const regular = REGULARS.find((r) => r.number === Number(key));
        if (kind === 'pass') expect.soft(p.words.chapter, step.id).toBe(regular?.wordChapter);
        if (kind === 'trial' && step.door === 'regular') {
          const at = regularStatus(p);
          expect.soft([at?.regular.number, at?.trialReady], step.id).toEqual([Number(key), true]);
        }
      },
    ));

  it('no such step, or another story’s, opens nothing', () => {
    for (const id of ['', 'lamp:nothing', 'pass:2']) expect(openMorse(id, FACTS)).toBeNull();
    for (const id of ['', 'lamp:=']) expect(openArabic(id, FACTS)).toBeNull();
  });

  it('says why when the account can’t use the step', () => {
    expect(openArabic('pass:2', { ...FACTS, licensee: false })).toMatch(/can’t read/);
    expect(openArabic('sit-with-salim', { ...FACTS, partner: 'off' })).toMatch(/Nobody is at/);
  });
});
