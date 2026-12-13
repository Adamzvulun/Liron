import { describe, expect, it } from 'vitest';
import { ARABIC_ROAD, arabicSeed } from '../../subjects/arabic/road.ts';
import { MORSE_ROAD, morseSeed } from '../../subjects/morse/road.ts';
import { countRoads, type ProgressRow } from './progress.ts';

const TODAY = '2027-03-10';
const row = (subject_id: string, state: unknown, last_day: string | null): ProgressRow => ({
  subject_id,
  state,
  last_day,
});
type Roads = ReturnType<typeof countRoads>;
const pick = (r: Roads, s: string) => {
  const x = r.find((c) => c.subject === s);
  if (!x) throw new Error(s);
  return x;
};
const morse = (r: Roads) => pick(r, 'morse');
const arabic = (r: Roads) => pick(r, 'arabic');

describe('countRoads', () => {
  it('counts players at each step of each road, in road order', () => {
    const roads = countRoads(
      [
        row('morse', morseSeed(0), TODAY),
        row('morse', morseSeed(0), TODAY),
        row('morse', morseSeed(3), TODAY),
        row('arabic', arabicSeed(2), TODAY),
      ],
      TODAY,
    );
    expect(morse(roads).steps.map((s) => s.id)).toEqual(MORSE_ROAD.map((s) => s.id));
    expect(
      morse(roads)
        .steps.map((s) => s.players)
        .slice(0, 4),
    ).toEqual([2, 0, 0, 1]);
    expect(arabic(roads).steps[2]?.players).toBe(1);
    expect(arabic(roads).steps[2]?.title).toBe(ARABIC_ROAD[2]?.title);
  });

  it('counts a finished road as finished, and an empty state as the first step', () => {
    const roads = countRoads(
      [row('morse', morseSeed(MORSE_ROAD.length), TODAY), row('arabic', null, TODAY)],
      TODAY,
    );
    expect(morse(roads).finished.players).toBe(1);
    expect(morse(roads).steps.every((s) => s.players === 0)).toBe(true);
    expect(arabic(roads).steps[0]?.players).toBe(1);
    expect(arabic(roads).finished.players).toBe(0);
  });

  it('counts stalled players: more than 7 days back, or no date', () => {
    const roads = countRoads(
      [
        row('morse', morseSeed(1), '2027-03-03'), // exactly 7 days: not stalled
        row('morse', morseSeed(1), '2027-03-02'),
        row('morse', morseSeed(1), null),
        row('arabic', arabicSeed(ARABIC_ROAD.length), '2027-01-01'),
      ],
      TODAY,
    );
    expect(morse(roads).steps[1]).toMatchObject({ players: 3, stalled: 2 });
    expect(arabic(roads).finished).toMatchObject({ players: 1, stalled: 0 }); // finished: never stalled
  });

  it('is all zeros with no rows, and ignores a subject it has no road for', () => {
    const roads = countRoads([row('chess', {}, TODAY)], TODAY);
    expect(roads).toHaveLength(2);
    expect(roads.every((r) => r.steps.every((s) => s.players === 0))).toBe(true);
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
  it.each([
    ['morse', MORSE_ROAD.length, morseSeed],
    ['arabic', ARABIC_ROAD.length, arabicSeed],
  ])(
    'puts a %s state cut as the server cuts it at the same step as the full one',
    (subject, len, seed) => {
      for (let n = 0; n <= len; n++) {
        const full = seed(n);
        const at = (state: unknown) => {
          const r = pick(countRoads([row(subject, state, TODAY)], TODAY), subject);
          return r.finished.players ? -1 : r.steps.findIndex((x) => x.players);
        };
        expect(at(cut(subject, full)), `${subject} ${n}`).toBe(at(full));
      }
    },
  );
});
