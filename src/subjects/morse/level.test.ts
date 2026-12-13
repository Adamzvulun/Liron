import { describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../core/subject.ts';
import { adminFor, atLevel, doorApi, parseLevel, withLevel } from './level.ts';
import { CHAPTERS } from './questline.ts';
import { pendingTrial, unlockedChars } from './lesson/progress.ts';
import { MORSE_CHARS } from './code.ts';

describe('parseLevel', () => {
  it('reads a level for each door', () => {
    expect(parseLevel('?open=koch&level=7', 'koch')).toBe(7);
    expect(parseLevel('?open=recognition&level=12', 'recognition')).toBe(12);
    expect(parseLevel('?open=trial&level=2', 'trial')).toBe(2);
    expect(parseLevel('?open=words&level=3', 'words')).toBe(3);
  });
  it('ignores bad values, other doors and no level', () => {
    for (const bad of ['0', '-1', '1.5', 'x', '', '1e2', ' 3', '999'])
      expect(parseLevel(`?open=koch&level=${bad}`, 'koch')).toBeUndefined();
    expect(parseLevel(`?level=${CHAPTERS.length + 1}`, 'trial')).toBeUndefined();
    expect(parseLevel('?open=lamp&level=2', 'lamp')).toBeUndefined();
    expect(parseLevel('?open=koch&level=2', null)).toBeUndefined();
    expect(parseLevel('?open=koch', 'koch')).toBeUndefined();
  });
});

describe('atLevel', () => {
  it('moves a lesson to its number, even from no save', () => {
    expect(atLevel(null, 'koch', 5).unlocked).toBe(6);
    expect(atLevel(null, 'recognition', MORSE_CHARS.length - 1).unlocked).toBe(MORSE_CHARS.length);
    expect(unlockedChars(atLevel(null, 'koch', 1))).toHaveLength(2);
  });
  it('opens a chapter’s trial even when it was passed', () => {
    const passed = { unlocked: 30, trials: [1, 2] };
    expect(pendingTrial(atLevel(passed, 'trial', 2))?.number).toBe(2);
    expect(atLevel(passed, 'trial', 2).trials).toEqual([1]);
    expect(atLevel(passed, 'words', 2).trials).toEqual([1, 2]);
  });
  it('opens the words of a chapter through its last letter', () => {
    const n = CHAPTERS.slice(0, 2).reduce((s, c) => s + c.letters.length, 0);
    expect(atLevel(null, 'words', 2).unlocked).toBe(n);
  });
});

describe('withLevel', () => {
  const saved = { unlocked: 3 };
  const api = { loadState: async () => saved } as unknown as SubjectApi;
  it('shows the level to an admin only', async () => {
    const yes = await withLevel(api, 'koch', 9, Promise.resolve(true)).loadState();
    expect(yes).toMatchObject({ unlocked: 10 });
    expect(await withLevel(api, 'koch', 9, Promise.resolve(false)).loadState()).toBe(saved);
  });
});

describe('doorApi and adminFor', () => {
  const api = { loadState: async () => ({ unlocked: 3 }) } as unknown as SubjectApi;
  const yes = Promise.resolve(true);
  it('gives the plain api without a level, for another view, or with no door', () => {
    expect(doorApi(api, 'koch', 'koch', undefined, yes)).toBe(api);
    expect(doorApi(api, 'koch', 'words', 4, yes)).toBe(api);
    expect(doorApi(api, null, 'koch', 4, yes)).toBe(api);
    expect(doorApi(api, 'koch', 'koch', 4, yes)).not.toBe(api);
  });
  it('treats a rejected check as no', async () => {
    const shown = doorApi(api, 'koch', 'koch', 4, Promise.reject(new Error('x')));
    expect(await shown.loadState()).toEqual({ unlocked: 3 });
  });
  it('asks nobody without a level or a client, and answers no on an error', async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    const client = { rpc } as never;
    expect(await adminFor(client, undefined)).toBe(false);
    expect(await adminFor(null, 4)).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(await adminFor(client, 4)).toBe(true);
    expect(await adminFor({ rpc: async () => Promise.reject(new Error('x')) } as never, 4)).toBe(
      false,
    );
  });
  it('gives up on a hung check after 3 s', async () => {
    vi.useFakeTimers();
    const hung = adminFor({ rpc: () => new Promise(() => {}) } as never, 4);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await hung).toBe(false);
    vi.useRealTimers();
  });
});
