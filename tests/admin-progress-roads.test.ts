import { describe, expect, it } from 'vitest';
import { ARABIC_ROAD, arabicRoad, arabicRules, arabicSeed } from '../src/subjects/arabic/road.ts';
import { MORSE_ROAD, morseRoad, morseRules, morseSeed } from '../src/subjects/morse/road.ts';
import { NEW_PROGRESS as ARABIC_NEW } from '../src/subjects/arabic/progress.ts';
import { NEW_PROGRESS as MORSE_NEW } from '../src/subjects/morse/lesson/progress.ts';
import {
  countRoads as countAll,
  playerRoads,
  type ProgressRow,
} from '../src/core/admin/progress.ts';
import { seedTo, type RoadContext, type RoadRules, type RoadStep } from '../src/core/road/road.ts';

// The registry's two roads, without the registry (it pulls in the pages).
const SUBJECTS = [
  { id: 'morse', road: async (s: unknown, c: RoadContext) => morseRoad(s, c) },
  { id: 'arabic', road: async (s: unknown, c: RoadContext) => arabicRoad(s, c) },
];
const countRoads = (rows: readonly ProgressRow[], today: string) => countAll(rows, today, SUBJECTS);

const TODAY = '2027-03-10';
const row = (subject_id: string, state: unknown, last_day: string | null): ProgressRow => ({
  subject_id,
  state,
  last_day,
});
type Roads = Awaited<ReturnType<typeof countRoads>>;
const pick = (r: Roads, s: string) => {
  const x = r.find((c) => c.subject === s);
  if (!x) throw new Error(s);
  return x;
};
const morse = (r: Roads) => pick(r, 'morse');
const arabic = (r: Roads) => pick(r, 'arabic');

describe('countRoads', () => {
  it('counts players at each step of each road, in road order', async () => {
    const roads = await countRoads(
      [
        row('morse', morseSeed(0), TODAY),
        row('morse', morseSeed(0), TODAY),
        row('morse', morseSeed(3), TODAY),
        row('arabic', arabicSeed(2), TODAY),
      ],
      TODAY,
    );
    expect(morse(roads).steps.map((s) => [s.id, s.players])).toEqual([
      [MORSE_ROAD[0]?.id, 2],
      [MORSE_ROAD[3]?.id, 1],
    ]);
    expect(arabic(roads).steps).toEqual([
      { id: ARABIC_ROAD[2]?.id, title: `A1.3 ${ARABIC_ROAD[2]?.title}`, players: 1, stalled: 0 },
    ]);
  });

  it('counts a finished road as finished, and an empty state as the first step', async () => {
    const roads = await countRoads(
      [row('morse', morseSeed(MORSE_ROAD.length), TODAY), row('arabic', null, TODAY)],
      TODAY,
    );
    expect(morse(roads).finished.players).toBe(1);
    expect(morse(roads).steps).toEqual([]);
    expect(arabic(roads).steps.map((s) => [s.id, s.players])).toEqual([[ARABIC_ROAD[0]?.id, 1]]);
    expect(arabic(roads).finished.players).toBe(0);
  });

  it('counts stalled players: more than 7 days back, or no date', async () => {
    const roads = await countRoads(
      [
        row('morse', morseSeed(1), '2027-03-03'), // exactly 7 days: not stalled
        row('morse', morseSeed(1), '2027-03-02'),
        row('morse', morseSeed(1), null),
        row('arabic', arabicSeed(ARABIC_ROAD.length), '2027-01-01'),
      ],
      TODAY,
    );
    expect(morse(roads).steps).toMatchObject([{ id: MORSE_ROAD[1]?.id, players: 3, stalled: 2 }]);
    expect(arabic(roads).finished).toMatchObject({ players: 1, stalled: 0 }); // finished: never stalled
  });

  it('is empty with no rows, and ignores a subject it has no road for', async () => {
    const roads = await countRoads([row('chess', {}, TODAY)], TODAY);
    expect(roads.map((r) => r.subject)).toEqual(['morse', 'arabic']);
    expect(roads.every((r) => r.steps.length === 0 && r.finished.players === 0)).toBe(true);
  });

  // What the SQL keeps: the station as `set`, the chat as three numbers.
  const cut = (subject: string, full: unknown) => {
    const s = full as { radio?: Record<string, unknown>; chat?: Record<string, unknown> };
    if (subject === 'morse' && s.radio) {
      const { call, name, qth, contacts, cleanFast } = s.radio;
      return { ...s, radio: { contacts, cleanFast, set: !!(call && name && qth) } };
    }
    if (s.chat) {
      const { chats, best, met } = s.chat;
      return { ...s, chat: { chats, best, met } };
    }
    return s;
  };
  // The seed of every step, each made from the one before: seeding each from the start redid the
  // same steps over and over (2.7 s for Arabic, over the 5 s limit on a busy machine).
  const seeds = <P>(steps: readonly RoadStep[], rules: RoadRules<P>, start: P) => {
    let p = start;
    return [start, ...steps.map((step) => (p = seedTo([step], rules, 1, p)))].map(
      (x) => JSON.parse(JSON.stringify(x)) as unknown,
    );
  };
  it.each([
    ['morse', () => seeds(MORSE_ROAD, morseRules, MORSE_NEW), morseSeed],
    ['arabic', () => seeds(ARABIC_ROAD, arabicRules, ARABIC_NEW), arabicSeed],
  ])(
    'puts a %s state cut as the server cuts it at the same step as the full one',
    async (subject, states, seed) => {
      const all = states();
      expect(all.at(-1)).toEqual(seed(all.length - 1));
      for (const [n, full] of all.entries()) {
        const at = async (state: unknown) =>
          pick(await countRoads([row(subject, state, TODAY)], TODAY), subject);
        expect(await at(cut(subject, full)), `${subject} ${n}`).toEqual(await at(full));
      }
    },
  );
});

describe('playerRoads', () => {
  it('names the step, Finished, and null for a road never started', async () => {
    const r = await playerRoads(
      [row('morse', morseSeed(3), null), row('arabic', arabicSeed(ARABIC_ROAD.length), null)],
      SUBJECTS,
    );
    expect(r.find((x) => x.subject === 'morse')?.step).toBe(`M1.4 ${MORSE_ROAD[3]?.title}`);
    expect(r.find((x) => x.subject === 'arabic')?.step).toBe('Finished');
    expect(r.find((x) => x.subject === 'morse')).toMatchObject({
      done: 3,
      total: MORSE_ROAD.length,
    });
    expect(r.find((x) => x.subject === 'arabic')).toMatchObject({
      done: ARABIC_ROAD.length,
      total: ARABIC_ROAD.length,
    });
    const bare = await playerRoads([row('morse', morseSeed(3), null)], [{ id: 'morse' }]);
    expect(bare).toEqual([{ subject: 'morse', step: null, done: 0, total: 0 }]);
    expect((await playerRoads([], SUBJECTS)).map((x) => x.step)).toEqual([null, null]);
  });
});
