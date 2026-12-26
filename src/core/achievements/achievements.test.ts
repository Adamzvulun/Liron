import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import pack from '../../../content/core/achievements.json' with { type: 'json' };
import { ACHIEVEMENTS, earnedTitles, plaques } from './achievements.ts';

// The app trusts the file, so it is checked here (#1611).
const AchievementData = z.strictObject({
  order: z.int().check(z.positive()),
  name: z.string(),
  text: z.string(),
  condition: z.looseObject({ kind: z.string(), n: z.int().check(z.positive()) }),
  gems: z.int().check(z.minimum(1), z.maximum(5)),
  title: z.optional(z.string()),
});

describe('achievements (#177)', () => {
  it('reads every achievement from content, in order, each with a target', () => {
    expect(ACHIEVEMENTS).toHaveLength(25);
    expect(ACHIEVEMENTS[0]).toMatchObject({ id: 'first-light', name: 'First Light', gems: 1 });
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) expect(a.condition.n).toBeGreaterThan(0);
    // Every title is someone's to earn, once.
    const titles = ACHIEVEMENTS.flatMap((a) => (a.title ? [a.title] : []));
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('has only well-formed achievements in content', () => {
    const items = pack.items.filter((i) => i.type === 'achievement');
    expect(items).toHaveLength(ACHIEVEMENTS.length);
    for (const i of items) expect(AchievementData.safeParse(i.data).error, i.id).toBeUndefined();
  });

  it('reads them as the schema did', () => {
    const parsed = pack.items
      .filter((i) => i.type === 'achievement')
      .map((i) => ({ id: i.id, ...AchievementData.parse(i.data) }));
    expect(ACHIEVEMENTS).toStrictEqual(parsed.sort((a, b) => a.order - b.order));
  });

  it('refuses a wrong one', () => {
    const good = pack.items[0]?.data;
    for (const wrong of [
      { gems: 6 },
      { order: 0 },
      { name: undefined },
      { condition: { kind: 'streak', n: 0 } },
      { titel: 'the Typo' },
    ]) {
      expect(AchievementData.safeParse({ ...good, ...wrong }).success).toBe(false);
    }
  });

  it('joins the player’s progress, and lists only the titles earned', () => {
    const mine = {
      title: '',
      gems: 3,
      achievements: [
        { id: 'chest-hunter', progress: 4, target: 10, earnedAt: null },
        { id: 'overspeed', progress: 1, target: 1, earnedAt: '2026-11-10T08:00:00Z' },
        { id: 'first-light', progress: 1, target: 1, earnedAt: '2026-11-09T08:00:00Z' },
      ],
    };
    const p = plaques(mine);
    expect(p.find((a) => a.id === 'chest-hunter')).toMatchObject({
      progress: 4,
      target: 10,
      earned: false,
    });
    expect(p.find((a) => a.id === 'long-burn')).toMatchObject({ progress: 0, target: 30 });
    expect(earnedTitles(mine)).toEqual(['the Quick-Eared']);
    expect(plaques(null).every((a) => !a.earned)).toBe(true);
  });

  it('marks a plaque as a sample only when its status is one (#1216)', () => {
    const earnedAt = '2026-12-23T00:00:00.000Z';
    const p = plaques({
      title: '',
      gems: 0,
      achievements: [
        { id: 'first-light', progress: 1, target: 1, earnedAt },
        { id: 'overspeed', progress: 1, target: 1, earnedAt, sample: true },
      ],
    });
    expect(p.find((a) => a.id === 'overspeed')?.sample).toBe(true);
    expect(p.find((a) => a.id === 'first-light')).not.toHaveProperty('sample');
    expect(p.find((a) => a.id === 'long-burn')).not.toHaveProperty('sample');
  });
});
