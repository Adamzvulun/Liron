// Achievements and titles (E13, #177, ADR 0035). Each one is data (content/core/achievements.json);
// the database checks them and pays their gems, and says how far along each one is. This joins
// the two for Your House.
import pack from '../../../content/core/achievements.json' with { type: 'json' };

export interface Achievement {
  id: string;
  order: number;
  name: string;
  /** The condition, as the player reads it. */
  text: string;
  /** What the database counts (supabase/migrations/20261118000000_achievements.sql). */
  condition: { kind: string; n: number };
  gems: number;
  /** The title it unlocks, worn under your name. */
  title?: string;
}

// The file is ours and checked by achievements.test.ts, not again on each device (#1611).
export const ACHIEVEMENTS: readonly Achievement[] = pack.items
  .filter((i) => i.type === 'achievement')
  .map((i) => ({ id: i.id, ...i.data }))
  .sort((a, b) => a.order - b.order);

/** One achievement as the database reports it for the signed-in player. */
export interface AchievementStatus {
  id: string;
  progress: number;
  target: number;
  /** When it was earned; null while it isn't. */
  earnedAt: string | null;
  /** Shown as earned by the keeper's samples only (sampleGear.ts). */
  sample?: boolean;
}

/** The player's achievements, the title worn ('' for none) and the gems held. */
export interface MyAchievements {
  title: string;
  gems: number;
  achievements: AchievementStatus[];
}

export interface Plaque extends Achievement {
  progress: number;
  target: number;
  earned: boolean;
  sample?: boolean;
}

/** Every achievement in the content's order, with the player's progress (none if unknown). */
export function plaques(mine: MyAchievements | null): Plaque[] {
  const status = new Map(mine?.achievements.map((a) => [a.id, a]));
  return ACHIEVEMENTS.map((a) => {
    const s = status.get(a.id);
    return {
      ...a,
      progress: s?.progress ?? 0,
      target: s?.target ?? a.condition.n,
      earned: Boolean(s?.earnedAt),
      ...(s?.sample && { sample: true }),
    };
  });
}

/** The titles the player has earned and can wear, in the content's order. */
export const earnedTitles = (mine: MyAchievements | null): string[] =>
  plaques(mine).flatMap((p) => (p.earned && p.title ? [p.title] : []));
