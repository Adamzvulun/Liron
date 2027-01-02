import { describe, expect, it, vi } from 'vitest';
import { dueStory } from '../../../core/hall/storySeen.ts';
import { questWords } from '../../../core/messages/lastPlace.ts';
import { parseProgress } from '../progress.ts';
import {
  ARABIC_ROAD,
  ARABIC_ROAD_CHAPTERS,
  arabicRoad,
  arabicSeed,
  FINALE_CHAPTER,
} from '../road.ts';
import { arabicStoryId } from './storyId.ts';

/** Every story the hall tells along the whole road, in order, each once. */
const told = [
  ...new Set(
    Array.from({ length: ARABIC_ROAD.length + 1 }, (_, n) =>
      arabicStoryId(parseProgress(arabicSeed(n))),
    ),
  ),
];

describe('the Caravanserai’s story (#1009)', () => {
  it('has one start for each chapter, and an end where the road stays', () => {
    const chapters = ARABIC_ROAD_CHAPTERS.map((c) => c.number).filter((n) => n !== FINALE_CHAPTER);
    expect(told.filter((id) => id.endsWith(':intro'))).toEqual(
      [...chapters, 'finale'].map((n) => `${n}:intro`),
    );
    // Where a rank comes after the chapter's trial, and at the finished road. Another chapter's
    // last words are the trial's own screen (Trial.tsx, WordLessons.tsx).
    const ranked = ARABIC_ROAD.filter(
      (s, i) =>
        s.kind === 'rank' &&
        ARABIC_ROAD.slice(0, i).some((t) => t.kind === 'trial' && t.chapter === s.chapter),
    ).map((s) => s.chapter);
    expect(told.filter((id) => id.endsWith(':outro'))).toEqual(
      [...ranked, 'finale'].map((n) => `${n}:outro`),
    );
  });

  it('is of the chapter the journey says, at every step of the road (#1578)', () => {
    const ctx = { today: '2026-12-26', partner: 'ready', licensee: true, due: 0 } as const;
    const apart = Array.from({ length: ARABIC_ROAD.length + 1 }, (_, n) => {
      const state = arabicSeed(n);
      const journey = arabicRoad(state, ctx).position?.chapter.number ?? FINALE_CHAPTER;
      const id = arabicStoryId(parseProgress(state)).split(':')[0];
      const bar = id === 'finale' ? FINALE_CHAPTER : Number(id);
      return bar === journey ? [] : [`step ${n + 1}: bar ${bar}, journey ${journey}`];
    }).flat();
    expect(apart).toEqual([]);
  });

  it('a message names no other chapter than the hall’s bar (#1555)', () => {
    const ctx = { today: '2026-12-26', partner: 'ready', licensee: true, due: 0 } as const;
    const apart = Array.from({ length: ARABIC_ROAD.length + 1 }, (_, n) => {
      const state = arabicSeed(n);
      const road = arabicRoad(state, ctx);
      const door = road.now.kind === 'step' ? road.now.step.door : '';
      const named = /^chapter (\d+)/.exec(questWords(road, door, 'Codebook'))?.[1];
      const bar = arabicStoryId(parseProgress(state))?.split(':')[0];
      // No chapter is no disagreement: the walked road names none.
      return !named || (bar === 'finale' ? String(FINALE_CHAPTER) : bar) === named
        ? []
        : [`step ${n + 1}: bar ${bar}, message ${named}`];
    }).flat();
    expect(apart).toEqual([]);
  });

  it('keeps a player who skipped a station in that step’s chapter', () => {
    // A guest with no letters met stands in chapter 1, not at the regulars’ table.
    expect(arabicStoryId(parseProgress({ guest: true, words: { done: false } }))).toBe('1:outro');
  });
});

describe('a player who passed the start test (#1697)', () => {
  it('isn’t told in chapter 1 that they can’t read the signs', () => {
    const placed = parseProgress({ lesson: 7, placed: 6 });
    expect(arabicStoryId(placed)).toMatch(/^1:past$/);
    // Nour’s card was up as they left for the test, so the story was held.
    vi.stubGlobal('localStorage', { getItem: () => '', setItem: () => {} });
    expect(dueStory('u', 'arabic', arabicStoryId(placed))).toBeUndefined();
    vi.unstubAllGlobals();
  });
  it('still is when nothing was skipped, or they went back to lesson 1', () => {
    expect(arabicStoryId(parseProgress({}))).toBe('1:intro');
    expect(arabicStoryId(parseProgress({ lesson: 1, placed: 6 }))).toBe('1:intro');
  });
});
