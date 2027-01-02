import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useRailway, WENT_ROUND } from './railway.ts';

const t = vi.hoisted(() => ({
  moving: true,
  start: vi.fn(),
  say: vi.fn(),
  progress: 0.4,
}));
vi.mock('../city/movement.ts', () => ({ useMoving: () => t.moving }));
vi.mock('./round.ts', () => ({
  useRound: () => ({ running: false, progress: t.progress, start: t.start, stop: vi.fn() }),
}));
vi.mock('./corner/useNews.ts', () => ({ useSaid: () => [[], t.say] }));

beforeEach(() => vi.clearAllMocks());

describe('the little railway', () => {
  it('goes round where things move', () => {
    t.moving = true;
    const train = useRailway();
    train.start();
    expect(t.start).toHaveBeenCalledTimes(1);
    expect(t.say).not.toHaveBeenCalled();
    expect(train.progress).toBe(0.4);
  });

  it('with movement off stays at the station, runs nothing and says it went round', () => {
    t.moving = false;
    const train = useRailway();
    train.start();
    expect(t.start).not.toHaveBeenCalled();
    expect(t.say).toHaveBeenCalledWith(WENT_ROUND);
    expect(train.progress).toBe(0);
  });
});
