import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../achievements/achievements.ts';
import { ROOF_PRICE } from '../home/layout.ts';
import { DAILY_MINUTES_CAP, DAILY_XP_CAP } from './economy.ts';
import { memoryStore, type SessionWrite } from './store.ts';

// The rules the in-memory store copies from the database: what it pays, refuses and dates.
const session = (over: Partial<SessionWrite>): SessionWrite => ({
  sessionId: 'b5d3c7a0-0000-4000-8000-000000000001',
  state: { n: 1 },
  reviews: [],
  results: [],
  xp: 0,
  minutes: 0,
  events: [],
  ...over,
});
const answer = (due: Date, reviewedAt: Date) => ({
  itemId: 'a',
  review: { due, card: {} } as SessionWrite['reviews'][number]['review'],
  reviewedAt,
});

describe('memoryStore', () => {
  it('takes only the amounts the database takes', async () => {
    const amounts = [
      [-1, 1, false],
      [1, -1, false],
      [10_001, 0, false],
      [0, 241, false],
      [0, 0, false],
      [10_000, 0, true],
      [0, 240, true],
    ] as const;
    for (const [xp, minutes, ok] of amounts) {
      const got = await memoryStore()
        .record('morse', xp, minutes)
        .then(
          () => true,
          () => false,
        );
      expect.soft(got, `${xp} XP, ${minutes} min`).toBe(ok);
    }
  });

  it('a refused session leaves nothing behind, its id included', async () => {
    const tomorrow = new Date(Date.now() + 2 * 86_400_000);
    const refused = {
      'too much XP': { xp: 10_001 },
      'too many minutes': { minutes: 241 },
      'a review from the future': { reviews: [answer(tomorrow, tomorrow)] },
    };
    for (const [name, over] of Object.entries(refused)) {
      const store = memoryStore();
      await expect.soft(store.saveSession('morse', session(over)), name).rejects.toThrow();
      expect.soft(await store.loadState('morse'), name).toBeNull();
      const again = await store.saveSession('morse', session({ xp: 5 }));
      expect.soft(again.award?.xpEarned, name).toBe(5);
    }
  });

  it('pays up to the day’s caps, and again the next day', async () => {
    const store = memoryStore();
    await store.record('morse', DAILY_XP_CAP - 5, 0);
    expect((await store.record('morse', 20, 0)).xpEarned).toBe(5);
    for (let left = DAILY_MINUTES_CAP; left > 0; left -= 240)
      await store.record('morse', 0, Math.min(left, 240));
    expect(await store.record('morse', 7, 7)).toMatchObject({ xpEarned: 0 });
    expect(await store.summary('morse')).toEqual({
      xp: DAILY_XP_CAP,
      minutes: DAILY_MINUTES_CAP,
    });
    store.travel(1);
    expect((await store.record('morse', 20, 0)).xpEarned).toBe(20);
  });

  it('the wallet gains what the awards and the daily chests say they paid', async () => {
    const store = memoryStore();
    let gold = 0;
    let gems = 0;
    let chestGems = 0;
    for (let day = 0; day < 7; day++) {
      const a = await store.record('morse', 200, 15);
      gold += a.goldEarned + a.today.chestGold;
      gems += a.gemsEarned + a.today.chestGems;
      chestGems += a.today.chestGems;
      store.travel(1);
    }
    expect(chestGems).toBeGreaterThan(0);
    expect(await store.wallet()).toEqual({ xp: 1400, gold, gems });
  });

  it('pays an achievement’s gems once, and the roof costs its price once', async () => {
    const store = memoryStore();
    await expect(store.openRoof()).rejects.toThrow('too few gems');
    const gems = async () => (await store.wallet()).gems;
    let had = 0;
    for (const a of ACHIEVEMENTS) {
      store.earnAchievement(a.id);
      store.earnAchievement(a.id);
      had += a.gems;
      expect.soft(await gems(), a.id).toBe(had);
    }
    expect(had).toBeGreaterThanOrEqual(ROOF_PRICE);
    expect(await store.openRoof()).toMatchObject({ gems: had - ROOF_PRICE });
    await expect(store.openRoof()).rejects.toThrow('already open');
    expect(await gems()).toBe(had - ROOF_PRICE);
  });

  it('takes a daily goal of 5 to 240 minutes', async () => {
    for (const [minutes, ok] of [
      [4, false],
      [5, true],
      [240, true],
      [241, false],
    ] as const) {
      const got = await memoryStore()
        .setDailyGoal(minutes)
        .then(
          () => true,
          () => false,
        );
      expect.soft(got, `${minutes} min`).toBe(ok);
    }
  });

  it('dates reviews, practice days and milestone checks', async () => {
    const store = memoryStore();
    const at = new Date('2026-11-04T10:00:00Z');
    const { review } = answer(at, at);
    await store.saveReview('morse', 'before', review, new Date(at.getTime() - 1));
    await store.saveReview('morse', 'on', review, at);
    await store.saveReview('arabic', 'other', review, at);
    expect(await store.reviewsSince('morse', at)).toEqual(['on']);

    const first = (await store.today()).day;
    await store.record('morse', 5, 0); // XP without minutes is no day of practice
    store.travel(1);
    await store.record('morse', 0, 3);
    const second = (await store.today()).day;
    expect(await store.activity()).toEqual([{ day: second, minutes: 3 }]);

    store.travel(-1);
    await store.saveMilestoneCheck('morse', [1], null);
    await store.saveMilestoneCheck('morse', [0], null); // once a subject a day
    await store.saveMilestoneCheck('arabic', [1], null);
    store.travel(1);
    await store.saveMilestoneCheck('morse', [1], null);
    expect((await store.milestoneChecks()).map((c) => [c.subject, c.day])).toEqual([
      ['morse', first],
      ['arabic', first],
      ['morse', second],
    ]);
  });
});
