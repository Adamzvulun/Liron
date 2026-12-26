import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lessonNow, lessonTimeout, pauseLessons } from './pause.ts';

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('lessons paused (#1555)', () => {
  it('stops the clock until the last pause ends, a resume counting once', async () => {
    const start = lessonNow() ?? 0;
    const one = pauseLessons();
    expect(one).toBeTypeOf('function');
    await tick(100);
    const two = pauseLessons();
    one();
    one();
    await tick(100);
    expect(lessonNow()).toBe(start);
    two();
    await tick(50);
    expect(lessonNow()).toBe(start + 50);
  });

  it('gives a timeout only the time it had left, and one made meanwhile all of it', async () => {
    const early = vi.fn();
    const late = vi.fn();
    lessonTimeout(early, 1000);
    await tick(400);
    const resume = pauseLessons();
    expect(resume).toBeTypeOf('function');
    lessonTimeout(late, 300);
    await tick(5000);
    expect(early).not.toHaveBeenCalled();
    expect(late).not.toHaveBeenCalled();
    resume();
    await tick(599);
    expect(early).not.toHaveBeenCalled();
    expect(late).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(early).toHaveBeenCalledTimes(1);
  });

  it('never runs a cancelled timeout', async () => {
    const fn = vi.fn();
    const cancel = lessonTimeout(fn, 100);
    expect(cancel).toBeTypeOf('function');
    const resume = pauseLessons();
    cancel();
    resume();
    await tick(500);
    expect(fn).not.toHaveBeenCalled();
  });
});
