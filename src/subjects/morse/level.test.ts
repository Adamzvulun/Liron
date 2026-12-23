import { describe, expect, it } from 'vitest';
import type { SubjectApi } from '../../core/subject.ts';
import { atLevel, doorApi, parseLevel, withLevel } from './level.ts';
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

describe('withLevel and doorApi', () => {
  const api = { loadState: async () => ({ unlocked: 3 }) } as unknown as SubjectApi;
  const yes = Promise.resolve(true);
  it('show a Morse level (the rest is in src/core/admin/level.test.ts)', async () => {
    expect(await withLevel(api, 'koch', 9, yes).loadState()).toMatchObject({ unlocked: 10 });
    expect(await doorApi(api, 'koch', 'koch', 4, yes).loadState()).toMatchObject({ unlocked: 5 });
  });
});
