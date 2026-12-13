import { describe, expect, it } from 'vitest';
import type { SubjectApi } from '../../core/subject.ts';
import { WORD_CHAPTERS } from './core/coreWords.ts';
import { currentPair, PAIRS } from './echo/pairs.ts';
import { LESSON_COUNT } from './letters.ts';
import { atLevel, doorApi, parseLevel } from './level.ts';
import { questStatus, regularStatus, REGULARS } from './questline.ts';
import { wordsOpen } from './progress.ts';

const top = {
  lesson: LESSON_COUNT,
  words: WORD_CHAPTERS.length,
  regular: REGULARS.length,
  echo: PAIRS.length,
};

describe('parseLevel', () => {
  it('reads a level for each door, up to its last', () => {
    for (const [door, max] of Object.entries(top)) {
      expect(parseLevel(`?open=${door}&level=1`, door)).toBe(1);
      expect(parseLevel(`?open=${door}&level=${max}`, door)).toBe(max);
      expect(parseLevel(`?open=${door}&level=${max + 1}`, door)).toBeUndefined();
    }
  });
  it('ignores bad values, other doors and no level', () => {
    for (const bad of ['0', '-1', '1.5', 'x', '', '1e2', ' 3', '999'])
      expect(parseLevel(`?open=lesson&level=${bad}`, 'lesson')).toBeUndefined();
    for (const door of ['trial', 'phrases', 'listen', 'chat', null])
      expect(parseLevel('?level=1', door)).toBeUndefined();
    expect(parseLevel('?open=lesson', 'lesson')).toBeUndefined();
  });
});

describe('atLevel', () => {
  it('moves the letter lesson, even a finished course, from no save', () => {
    expect(atLevel(null, 'lesson', 5)).toMatchObject({ lesson: 5, done: false, streak: 0 });
    expect(atLevel({ done: true, lesson: LESSON_COUNT }, 'lesson', 2)).toMatchObject({
      lesson: 2,
      done: false,
    });
  });
  it('opens a word chapter for a player who is not yet a guest', () => {
    const p = atLevel(null, 'words', 3);
    expect(p.words.chapter).toBe(3);
    expect(wordsOpen(p)).toBe(true);
    expect(
      atLevel({ guest: true, words: { chapter: 4, done: true } }, 'words', 2).words,
    ).toMatchObject({
      chapter: 2,
      done: false,
    });
  });
  it('faces a regular’s trial for each chapter, even when passed', () => {
    for (const r of REGULARS) {
      const passedAll = {
        guest: true,
        words: { done: true, chapter: 9, trials: REGULARS.map((x) => x.number) },
      };
      for (const save of [null, passedAll]) {
        const s = regularStatus(atLevel(save, 'regular', r.wordChapter));
        expect(s?.regular.number).toBe(r.number);
        expect(s?.trialReady).toBe(true);
      }
    }
  });
  it('keeps later passed trials when it opens an earlier one', () => {
    const last = REGULARS[REGULARS.length - 1] ?? REGULARS[0];
    if (!last) throw new Error('no regulars');
    expect(atLevel({ words: { trials: [last.number] } }, 'regular', 1).words.trials).toContain(
      last.number,
    );
  });
  it('sets the echo well to its pair, from a finished well too', () => {
    const all = PAIRS.map((x) => x.id);
    for (const [save, n] of [
      [null, 1],
      [{ echo: { heard: all } }, 2],
      [null, PAIRS.length],
    ] as const) {
      expect(currentPair(atLevel(save, 'echo', n))?.id).toBe(PAIRS[n - 1]?.id);
    }
  });
  it('leaves other doors as saved', () => {
    expect(atLevel(null, 'trial', 2)).toEqual(atLevel(null, 'phrases', 9));
    expect(questStatus(atLevel(null, 'trial', 2)).guest).toBe(false);
  });
});

describe('doorApi', () => {
  const saved = { lesson: 2 };
  const api = { loadState: async () => saved } as unknown as SubjectApi;
  const yes = Promise.resolve(true);
  it('gives the plain api without a level, for another view, or with no door', () => {
    expect(doorApi(api, 'lesson', 'lesson', undefined, yes)).toBe(api);
    expect(doorApi(api, 'lesson', 'words', 4, yes)).toBe(api);
    expect(doorApi(api, null, 'lesson', 4, yes)).toBe(api);
  });
  it('shows the level to an admin only', async () => {
    const shown = await doorApi(api, 'lesson', 'lesson', 4, yes).loadState();
    expect(shown).toMatchObject({ lesson: 4 });
    expect(await doorApi(api, 'lesson', 'lesson', 4, Promise.resolve(false)).loadState()).toBe(
      saved,
    );
    expect(
      await doorApi(api, 'lesson', 'lesson', 4, Promise.reject(new Error('x'))).loadState(),
    ).toBe(saved);
  });
});
