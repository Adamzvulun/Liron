import { describe, expect, it, vi } from 'vitest';
import { ARABIC_ROAD } from '../src/subjects/arabic/road.ts';
import { MORSE_ROAD } from '../src/subjects/morse/road.ts';
import { loadOpen } from '../src/core/road/loadOpen.ts';
import { numberSteps, stepNumber } from '../src/core/road/number.ts';

const numbers = (id: string, road: readonly { chapter: number }[]) =>
  numberSteps(id, road).map((s) => s.number);

describe('step numbers (#1554)', () => {
  it('no two steps of all stories share one', () => {
    const all = [...numbers('morse', MORSE_ROAD), ...numbers('arabic', ARABIC_ROAD)];
    expect(new Set(all).size).toBe(all.length);
  });

  it('a step added at a chapter’s end changes no other', () => {
    const chapter = MORSE_ROAD[0]?.chapter ?? 1;
    const end = MORSE_ROAD.findLastIndex((s) => s.chapter === chapter) + 1;
    const longer = [...MORSE_ROAD.slice(0, end), { chapter }, ...MORSE_ROAD.slice(end)];
    const now = numbers('morse', longer);
    expect(now.toSpliced(end, 1)).toEqual(numbers('morse', MORSE_ROAD));
    expect(now[end]).toBe(stepNumber('morse', chapter, end + 1));
  });
});

describe('who gets an opened step (#1554)', () => {
  const open = () => null;
  const openStep = vi.fn(async () => open);
  const client = (answer: () => Promise<unknown>) => ({ rpc: answer }) as never;

  it('the keeper alone: a no or an error loads nothing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const answer of [
      async () => ({ data: false, error: null }),
      async () => ({ data: null, error: { message: 'boom' } }),
      () => Promise.reject(new Error('offline')),
    ])
      await expect(loadOpen(client(answer), { openStep })).resolves.toBeNull();
    await expect(loadOpen(null, { openStep })).resolves.toBeNull();
    expect(openStep).not.toHaveBeenCalled();
    const yes = client(async () => ({ data: true, error: null }));
    await expect(loadOpen(yes, { openStep })).resolves.toBe(open);
  });
});
