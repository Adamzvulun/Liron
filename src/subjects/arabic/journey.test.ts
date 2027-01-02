import { journeyRows, rowsHolding } from '../../core/road/journey.ts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PlayingAgainContext } from '../../core/road/replay.ts';
import { LettersEnd } from './lesson/ScriptLesson.tsx';
import { arabicAgain } from './journey.tsx';
import type { RoadStep } from '../../core/road/road.ts';
import { PAIRS, currentPair } from './echo/pairs.ts';
import { LESSONS } from './letters.ts';
import { parseProgress, type ArabicProgress } from './progress.ts';
import { REGULARS, regularStatus } from './questline.ts';
import { ARABIC_CHECKS, ARABIC_ROAD, ARABIC_ROAD_CHAPTERS, arabicSeed } from './road.ts';

describe('which finished steps the journey opens again (#1532, #1533)', () => {
  const done = parseProgress(arabicSeed(ARABIC_ROAD.length));
  const way = (s: RoadStep) => arabicAgain(s, done);
  const stateOf = (s: RoadStep) => {
    const a = way(s);
    return a && a !== 'visit' ? (a.state as ArabicProgress) : undefined;
  };
  const step = (id: string) => ARABIC_ROAD.find((s) => s.id === id) as RoadStep;

  it('a lesson, trial, phrase set and sound pair play again; a rank never; the rest visit', () => {
    for (const s of ARABIC_ROAD) {
      const counts =
        /^(lesson|pass|trial):/.test(s.id) ||
        s.id === 'a-few-letters' ||
        s.door === 'phrases' ||
        (s.door === 'echo' && s.id !== 'in-hassans-voice');
      const want = s.kind === 'rank' ? null : counts ? 'replay' : 'visit';
      const a = way(s);
      expect([s.id, a && a !== 'visit' ? 'replay' : a]).toEqual([s.id, want]);
    }
  });

  it('each replay points at its own lesson, set, pair, chapter or regular', () => {
    expect(stateOf(step('a-few-letters'))).toMatchObject({ lesson: 1, done: false });
    for (let n = 1; n <= LESSONS.length; n++) {
      const state = stateOf(step(`lesson:${n}`));
      expect(state).toMatchObject({ lesson: n, done: false, streak: 0 });
      expect(state?.met).toEqual(
        expect.arrayContaining((LESSONS[n - 1]?.letters ?? []).map((l) => l.id)),
      );
    }
    for (const s of ARABIC_ROAD.filter((x) => x.door === 'phrases')) {
      const state = stateOf(s) as ArabicProgress;
      // Passing the set it opens finishes exactly this step.
      expect(ARABIC_CHECKS[s.id]?.done(state)).toBe(false);
      expect(ARABIC_CHECKS[s.id]?.done({ ...state, phraseSet: state.phraseSet + 1 })).toBe(true);
    }
    const pairs = ARABIC_ROAD.filter((s) => s.door === 'echo' && s.id !== 'in-hassans-voice');
    expect(pairs.map((s) => currentPair(stateOf(s) as ArabicProgress)?.id)).toEqual(
      PAIRS.map((x) => x.id),
    );
    for (const r of REGULARS) {
      const pass = stateOf(step(`pass:${r.number}`));
      expect(pass?.words).toMatchObject({ chapter: r.wordChapter, done: false, streak: 0 });
      const trial = regularStatus(stateOf(step(`trial:${r.number}`)) as ArabicProgress);
      expect([trial?.regular.number, trial?.trialReady]).toEqual([r.number, true]);
    }
  });

  it('a save from before letters were marked as met still opens the lesson at its start', () => {
    const old = { ...done, met: [] };
    const a = arabicAgain(step('lesson:2'), old);
    expect(a && a !== 'visit' && (a.state as ArabicProgress).met).toEqual(
      expect.arrayContaining((LESSONS[1]?.letters ?? []).map((l) => l.id)),
    );
  });
});

describe('the end of a letters replay (#1533)', () => {
  const end = (right: number, asked: number, kind: 'listen' | 'read' = 'listen') =>
    renderToStaticMarkup(
      createElement(
        PlayingAgainContext,
        { value: { back: () => {}, again: () => {} } },
        createElement(LettersEnd, {
          answers: Array.from({ length: asked }, (_, i) => ({
            kind,
            wordId: 'w',
            letters: [LESSONS[0]?.letters[0]?.id ?? ''],
            right: i < right,
          })),
        }),
      ),
    );

  it('says the line that fits the percent it prints', () => {
    // 43 of 48 is 89.6%: printed as 90%.
    expect(end(43, 48)).toContain('90%');
    expect(end(43, 48)).toContain('Sharp. Those letters are settling in.');
  });

  it('lists what was missed from 90% up too, and nothing when nothing was', () => {
    expect(end(19, 20)).toContain('Listen again for:');
    expect(end(20, 20)).not.toContain('Listen again for:');
  });

  // The Painted Sign asks only by eye.
  it('never says to listen again for what was only read, and still shows the letters', () => {
    const html = end(0, 5, 'read');
    expect(html).toContain(LESSONS[0]?.letters[0]?.letter);
    expect(html).not.toMatch(/listen/i);
  });
});

describe('a long road on the journey (#1532)', () => {
  it('folds each full ten before yours on a long road, never more than 21 rows', () => {
    const at = (here: number) =>
      journeyRows(
        ARABIC_ROAD,
        ARABIC_ROAD_CHAPTERS,
        (s) => here < 0 || ARABIC_ROAD.indexOf(s) < here,
        here,
      ).rows;
    const names = (here: number) =>
      at(here).map((r) => ('chapters' in r ? r.chapters.length : r.number));
    expect(names(140)).toEqual([10, 10, 10, 10, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50]);
    expect(names(-1)).toEqual([...Array<number>(12).fill(10), 121, 122, 123, 124, 125, 126]);
    for (let here = -1; here < ARABIC_ROAD.length; here++)
      expect(at(here).length).toBeLessThanOrEqual(21);
  });

  it('opens the ten and the chapter that hold a step, once they have folded (#1532)', () => {
    const { rows } = journeyRows(ARABIC_ROAD, ARABIC_ROAD_CHAPTERS, () => true, -1);
    const keys = rowsHolding(rows, 140);
    expect(keys).toEqual(['t41', 'c50']);
    expect(rowsHolding(rows, -1)).toEqual([]);
  });
});
