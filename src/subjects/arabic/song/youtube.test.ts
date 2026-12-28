import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pauseLessons } from '../../../core/pause.ts';
import { setVolume } from '../../../core/sound/sound.ts';
import { holdVideo, setVoices, type YtPlayer } from './youtube.ts';

/** A player whose video moves with the timers while it plays; it starts a moment after asked. */
function fake() {
  let state = 5; // cued
  let time = 0;
  const moving = setInterval(() => state === 1 && (time += 0.1), 100);
  const p = {
    getPlayerState: () => state,
    getCurrentTime: () => time,
    getDuration: () => 100,
    seekTo: vi.fn((s: number) => void (time = s)),
    playVideo: vi.fn(() => void (state = 1)),
    pauseVideo: vi.fn(() => void (state = 2)),
    destroy: () => clearInterval(moving),
    setVolume: () => {},
  } satisfies YtPlayer;
  return p;
}
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
function held() {
  const hold = holdVideo();
  expect(hold).toBeDefined();
  const p = fake();
  hold.ready(p);
  return { hold, p };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('a video under a paused lesson (#1555)', () => {
  it('stops a playing one and goes on with it', () => {
    const { hold, p } = held();
    p.playVideo();
    const resume = pauseLessons();
    expect(p.getPlayerState()).toBe(2);
    resume();
    expect(p.getPlayerState()).toBe(1);
    hold.off();
  });

  it('leaves a paused one paused', () => {
    const { hold, p } = held();
    p.playVideo();
    p.pauseVideo();
    pauseLessons()();
    expect(p.playVideo).toHaveBeenCalledTimes(1);
    hold.off();
  });

  it('stops one that only starts under the pause', () => {
    const { hold, p } = held();
    const resume = pauseLessons();
    p.playVideo();
    hold.changed();
    expect(p.getPlayerState()).toBe(2);
    resume();
    expect(p.getPlayerState()).toBe(1);
    hold.off();
  });

  it('ends a clip at its end after a pause', async () => {
    const { hold, p } = held();
    hold.clip(10, 12);
    await tick(1000);
    const resume = pauseLessons();
    await tick(60_000);
    expect(p.getCurrentTime()).toBeLessThan(12);
    resume();
    expect(p.getPlayerState()).toBe(1);
    await tick(1500);
    expect(p.getPlayerState()).toBe(2);
    expect(p.getCurrentTime()).toBeLessThan(12.3);
    hold.off();
  });

  it('doesn’t go on with a clip that had reached its end', async () => {
    const { hold, p } = held();
    hold.clip(10, 11);
    // Past the end, before the next look at the time.
    await tick(1100);
    const resume = pauseLessons();
    await tick(500);
    resume();
    expect(p.getPlayerState()).toBe(2);
    hold.off();
  });

  it('neither seeks nor plays a clip asked for under the pause until it ends', () => {
    const { hold, p } = held();
    const resume = pauseLessons();
    hold.clip(10, 12);
    expect(p.seekTo).not.toHaveBeenCalled();
    expect(p.playVideo).not.toHaveBeenCalled();
    resume();
    expect(p.seekTo).toHaveBeenCalledWith(10, true);
    expect(p.getPlayerState()).toBe(1);
    hold.off();
  });

  it('touches nothing once its player is gone', () => {
    const { hold, p } = held();
    p.playVideo();
    hold.off();
    pauseLessons()();
    expect(p.pauseVideo).not.toHaveBeenCalled();
  });
});

// YouTube keeps a volume of its own (#1531). In this order: a choice can't be taken back.
it('sets the player only to a voices level the player chose', () => {
  const player = { setVolume: vi.fn() } as unknown as YtPlayer;
  setVoices(player);
  expect(player.setVolume).not.toHaveBeenCalled();
  setVolume('voices', 50);
  setVoices(player);
  expect(player.setVolume).toHaveBeenCalledWith(25);
});
