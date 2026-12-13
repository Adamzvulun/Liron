import { describe, expect, it } from 'vitest';
import { searchPlayers, type Player } from './players.ts';
import { playerRoads } from './progress.ts';
import { MORSE_ROAD, morseSeed } from '../../subjects/morse/road.ts';

const p = (name: string, email: string): Player => ({
  id: email,
  name,
  email,
  created_at: '2027-03-01T00:00:00Z',
  last_day: null,
  level: 1,
  gold: 0,
  gems: 0,
});
const ALL = [p('Dana', 'dana@x.com'), p('', 'Lee@Y.org'), p('Noa', 'noa@x.com')];

describe('searchPlayers', () => {
  it('matches name or email, ignoring case and outer spaces', () => {
    expect(searchPlayers(ALL, ' DANA ').map((x) => x.email)).toEqual(['dana@x.com']);
    expect(searchPlayers(ALL, 'lee@y').map((x) => x.email)).toEqual(['Lee@Y.org']);
    expect(searchPlayers(ALL, '@x.com')).toHaveLength(2);
  });
  it('keeps everyone for an empty query and no one for a miss', () => {
    expect(searchPlayers(ALL, '  ')).toHaveLength(3);
    expect(searchPlayers(ALL, 'zzz')).toEqual([]);
    expect(searchPlayers([], 'a')).toEqual([]);
  });
});

describe('playerRoads', () => {
  it('names the step, and null for a road never started', () => {
    const r = playerRoads([{ subject_id: 'morse', state: morseSeed(3), last_day: null }]);
    expect(r.find((x) => x.subject === 'morse')?.step).toBe(MORSE_ROAD[3]?.title);
    expect(r.find((x) => x.subject === 'arabic')?.step).toBeNull();
  });
});
