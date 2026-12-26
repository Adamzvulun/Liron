import { describe, expect, it } from 'vitest';
import type { SubjectInfo } from '../subject.ts';
import { contractQuests, questRows, shieldNote, todaysQuests } from './quests.ts';

const tower: SubjectInfo = {
  id: 'beacon',
  place: 'Beacon Hall',
  tagline: 't',
  teaches: 't',
  guildColor: 'red',
  building: 'tower',
  quest: { text: 'Light the beacon', script: { text: 'שלום', lang: 'he', dir: 'rtl' } },
};

describe("today's quests (ADR 0019)", () => {
  it('lists each subject’s own line, linked to its building, then the daily contract', () => {
    const quests = todaysQuests([tower], 15);
    expect(quests).toEqual([
      {
        key: 'beacon',
        giver: 'Beacon Hall',
        text: 'Light the beacon',
        script: { text: 'שלום', lang: 'he', dir: 'rtl' },
        href: '/signal-tower',
        color: 'red',
      },
      expect.objectContaining({ giver: 'Daily goal', reward: 'The daily chest' }),
    ]);
  });

  it('keys a guild’s row the same before and after its road is read (#1342)', () => {
    const road = {
      subject: 'beacon',
      giver: 'Beacon Hall',
      color: 'red',
      href: '/signal-tower',
      text: 'Light the next lamp.',
      quiet: false,
      started: true,
    };
    const key = (compass?: (typeof road)[]) => todaysQuests([tower], 15, compass)[0]?.key;
    expect(key()).toBe('beacon');
    expect(key([road])).toBe(key());
  });

  it('promises no reward for a subject line, and skips subjects with no line or building', () => {
    const quests = todaysQuests(
      [tower, { ...tower, id: 'quiet', quest: undefined }, { ...tower, building: undefined }],
      10,
    );
    expect(quests).toHaveLength(2);
    expect(quests[0]?.reward).toBeUndefined();
  });

  it('shows a guild’s compass in place of its plain line, in the compass’s order', () => {
    const inn: SubjectInfo = { ...tower, id: 'inn', place: 'The Inn', building: 'caravanserai' };
    const line = (subject: string, giver: string, extra = {}) => ({
      subject,
      giver,
      color: 'red',
      href: `/${subject}?open=door`,
      text: `Do the next thing at ${giver}.`,
      progress: 'Step 3 of 74',
      quiet: false,
      started: true,
      ...extra,
    });
    const quests = todaysQuests([tower, inn], 15, [
      line('inn', 'The Inn', { waiting: 'The road goes on tomorrow: Milestone 2.' }),
      line('beacon', 'Beacon Hall', { quiet: true }),
    ]);
    expect(quests.slice(0, 2)).toEqual([
      {
        key: 'inn',
        giver: 'The Inn',
        text: 'Do the next thing at The Inn.',
        progress: 'Step 3 of 74',
        note: 'The road goes on tomorrow: Milestone 2.',
        href: '/inn?open=door',
        color: 'red',
      },
      {
        key: 'beacon',
        giver: 'Beacon Hall',
        text: 'Do the next thing at Beacon Hall.',
        progress: 'Step 3 of 74',
        quiet: true,
        href: '/beacon?open=door',
        color: 'red',
      },
    ]);
    // A guild whose road isn't loaded keeps its plain line, after the compass.
    expect(todaysQuests([tower, inn], 15, [line('inn', 'The Inn')]).map((q) => q.giver)).toEqual([
      'The Inn',
      'Beacon Hall',
      'Daily goal',
    ]);
  });

  it("lists each of today's contracts on the board, and a summary in the HUD (#46)", () => {
    const today = {
      day: '2026-11-09',
      gold: 50,
      paidNow: [],
      contracts: [
        {
          id: 'habit',
          subject: null,
          text: 'Finish 3 sessions today',
          progress: 1,
          target: 3,
          gold: 10,
          paid: false,
        },
        {
          id: 'b1',
          subject: 'beacon',
          text: 'Light it',
          progress: 1,
          target: 1,
          gold: 20,
          paid: true,
        },
      ],
    };
    expect(contractQuests([tower], today, true)).toEqual([
      expect.objectContaining({
        key: 'habit',
        giver: 'Habit contract',
        progress: '1/3',
        reward: '10 gold',
        href: '/notice-board',
        done: false,
      }),
      expect.objectContaining({
        key: 'b1',
        giver: 'Beacon Hall contract',
        progress: 'Done',
        href: '/signal-tower',
        color: 'red',
        done: true,
      }),
    ]);
    expect(contractQuests([tower], today, false)).toEqual([
      expect.objectContaining({ text: '1 of 2 done today', reward: '10 gold left to earn' }),
    ]);
    // Stamped done only once no gold is left to earn.
    expect(contractQuests([tower], today, false)[0]?.done).toBe(false);
    const paid = { ...today, contracts: today.contracts.map((c) => ({ ...c, paid: true })) };
    expect(contractQuests([tower], paid, false)[0]).toMatchObject({
      reward: 'All paid',
      done: true,
    });
    expect(contractQuests([tower], null, false)).toEqual([]);
  });

  it('says when a streak shield saved the streak (ADR 0034)', () => {
    expect(shieldNote({ streak: 12, shieldedDays: 0 })).toBeNull();
    expect(shieldNote({ streak: 12, shieldedDays: 1 })).toBe(
      'A streak shield saved your 12-day streak',
    );
    expect(shieldNote({ streak: 5, shieldedDays: 2 })).toBe(
      '2 streak shields saved your 5-day streak',
    );
  });
});

describe('the rows of the Quests list (#1010)', () => {
  it('lists the daily goal on the Notice Board only', () => {
    const rows = (full: boolean) => questRows?.([tower], 15, undefined, null, full);
    expect(rows(true)).toMatchObject([{ giver: 'Beacon Hall' }, { giver: 'Daily goal' }]);
    expect(rows(false)).toMatchObject([{ giver: 'Beacon Hall' }]);
  });
});

describe('a road that couldn’t be read (#1012)', () => {
  const road = { ...tower, road: () => Promise.reject(new Error('down')) };
  const contracts = {
    day: '2026-11-02',
    contracts: [
      { id: 'c', subject: null, text: 'Practice', target: 1, progress: 0, gold: 5, paid: false },
    ],
  };
  it('has no row: its opening step is not the player’s', () => {
    const rows = questRows([road], 15, [], contracts as never, false);
    expect(rows.map((q) => q.giver)).toEqual(['Contracts']);
  });
  it('keeps its plain line while the roads are still being read', () => {
    const rows = questRows([road], 15, undefined, null, false);
    expect(rows.map((q) => q.giver)).toEqual(['Beacon Hall']);
  });
});

describe('a story that is off (#1487)', () => {
  const inn: SubjectInfo = { ...tower, id: 'inn', place: 'The Inn', building: 'caravanserai' };
  const contract = (id: string, subject: string | null, gold: number, paid = false) => ({
    id,
    subject,
    text: id,
    progress: 0,
    target: 1,
    gold,
    paid,
  });
  const today = {
    day: '2026-11-09',
    gold: 0,
    paidNow: [],
    contracts: [
      contract('habit', null, 10, true),
      contract('lamp', 'beacon', 20),
      contract('tea', 'inn', 40),
    ],
  };
  const keys = (on?: SubjectInfo[]) =>
    contractQuests([tower, inn], today, true, on).map((q) => q.key);

  it('takes its unpaid contract away and keeps the one with no subject', () => {
    expect(keys([tower])).toEqual(['habit', 'lamp']);
    expect(keys([])).toEqual(['habit']);
    expect(keys()).toEqual(['habit', 'lamp', 'tea']);
  });

  it('counts what is left in the short list, up to the done line', () => {
    expect(contractQuests([tower, inn], today, false, [tower])).toMatchObject([
      { text: '1 of 2 done today', reward: '20 gold left to earn', done: false },
    ]);
    expect(contractQuests([tower, inn], today, false, [])).toMatchObject([
      { text: '1 of 1 done today', reward: 'All paid', done: true },
    ]);
  });

  it('keeps the name, place and color of its paid contract', () => {
    const paid = { ...today, contracts: [contract('tea', 'inn', 40, true)] };
    expect(contractQuests([tower, inn], paid, true, [tower])).toMatchObject([
      { giver: 'The Inn contract', href: '/caravanserai', color: 'red', done: true },
    ]);
  });

  it('gives no quest line, on the board or the square', () => {
    const rows = (full: boolean) =>
      questRows([tower, inn], 15, undefined, today, full, [tower]).map((q) => q.giver);
    expect(rows(true)).toEqual([
      'Beacon Hall',
      'Daily goal',
      'Habit contract',
      'Beacon Hall contract',
    ]);
    expect(rows(false)).toEqual(['Beacon Hall', 'Contracts']);
  });

  it('gives a guild on the compass one row, among other guilds’ lines', () => {
    const line = (subject: string, giver: string) => ({
      subject,
      giver,
      color: 'red',
      href: '/',
      text: 'Go.',
      quiet: false,
      started: true,
    });
    const compass = [line('inn', 'The Inn'), line('beacon', 'Beacon Hall')];
    expect(todaysQuests([tower], 15, compass).map((q) => q.giver)).toEqual([
      'The Inn',
      'Beacon Hall',
      'Daily goal',
    ]);
  });

  it('sends the daily goal and contracts to the Notice Board, in its gold', () => {
    const board = { href: '/notice-board', color: '#e8a93a' };
    expect(todaysQuests([], 15)).toMatchObject([{ text: 'Practice 15 minutes today', ...board }]);
    expect(contractQuests([], today, true)[0]).toMatchObject(board);
    expect(contractQuests([], today, false)).toMatchObject([board]);
  });
});
