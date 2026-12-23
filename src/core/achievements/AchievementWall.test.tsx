import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AchievementWall } from './AchievementWall.tsx';
import { ACHIEVEMENTS } from './achievements.ts';

/** The count line for a wall with `real` earned and `samples` more shown as samples. */
const count = (real: number, samples: number) => {
  const achievements = ACHIEVEMENTS.slice(0, real + samples).map((a, i) => ({
    id: a.id,
    progress: 1,
    target: 1,
    earnedAt: '2026-12-23T00:00:00.000Z',
    ...(i >= real && { sample: true }),
  }));
  const html = renderToStaticMarkup(
    <AchievementWall
      mine={{ title: '', gems: 0, achievements }}
      title=""
      onLoad={async () => true}
      onWear={async () => true}
    />,
  );
  return /trophies__count"[^>]*>([^<]*)</.exec(html)?.[1];
};

describe('the wall’s count with the keeper’s samples (#1216)', () => {
  it('counts only what is really earned, and says how many are samples', () => {
    const all = ACHIEVEMENTS.length;
    expect(count(1, 24)).toBe(`1 of ${all} earned. The other 24 are shown as samples.`);
    expect(count(0, all)).toBe(`0 of ${all} earned. The other ${all} are shown as samples.`);
    expect(count(24, 1)).toBe(`24 of ${all} earned. The other one is shown as a sample.`);
    expect(count(all, 0)).toBe(`${all} of ${all} earned`);
  });
});
