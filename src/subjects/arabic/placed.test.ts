// Placing a player in the Caravanserai, the trials skipped that way and the way back (#1550).
import { describe, expect, it } from 'vitest';
import type { SubjectApi } from '../../core/subject.ts';
import { regularsToTalkTo } from './chat/innChat.ts';
import { reportWords, reportWordTrial } from './core/report.ts';
import { WORD_CHAPTERS } from './core/wordChapters.ts';
import { LESSON_COUNT } from './letters.ts';
import { reportSession } from './lesson/report.ts';
import {
  NEW_PROGRESS,
  parseProgress,
  place,
  skippedTrials,
  songOpen,
  startOver,
  wordsOpen,
} from './progress.ts';
import { questStatus, regularStatus } from './questline.ts';

const L = LESSON_COUNT;
const spy = () => {
  const sent: { events: string[]; xp: number }[] = [];
  const api = {
    saveSession: (r: { events?: { kind: string }[]; xp?: number }) => {
      sent.push({ events: (r.events ?? []).map((e) => e.kind), xp: r.xp ?? 0 });
      return Promise.resolve();
    },
  } as unknown as SubjectApi;
  const trials = () => sent.flatMap((s) => s.events).filter((k) => /^trial-\d+$/.test(k));
  return { api, sent, trials };
};

describe('place', () => {
  it('counts letter lessons first, then word chapters, and changes nothing else', () => {
    expect(place(NEW_PROGRESS, 0)).toEqual(NEW_PROGRESS);
    expect(place(NEW_PROGRESS, 3)).toEqual({ ...NEW_PROGRESS, lesson: 4, placed: 3 });
    expect(place(NEW_PROGRESS, L)).toEqual({ ...NEW_PROGRESS, lesson: L, done: true, placed: L });
    expect(place(NEW_PROGRESS, L + 3)).toEqual({
      ...NEW_PROGRESS,
      lesson: L,
      done: true,
      placed: L + 3,
      words: { ...NEW_PROGRESS.words, chapter: 4 },
    });
  });

  it('never skips the last word chapter, and takes odd numbers as 0', () => {
    expect(place(NEW_PROGRESS, 10_000).words.chapter).toBe(WORD_CHAPTERS.length);
    expect(place(NEW_PROGRESS, -4).placed).toBe(0);
    expect(place(NEW_PROGRESS, NaN).placed).toBe(0);
  });
});

describe('a saved state', () => {
  it('without `placed`, or with a broken one, reads as never placed', () => {
    for (const state of [{}, { placed: 'ten' }, { placed: -1 }, { placed: 2.5 }]) {
      const p = parseProgress(state);
      expect(p.placed).toBe(0);
      expect(skippedTrials(p)).toEqual([]);
      expect(wordsOpen(p)).toBe(false);
      expect(songOpen(p)).toBe(false);
    }
  });
});

describe('what a placed player has open', () => {
  it('skips the Painted Sign once every letter is known, then the regulars in order', () => {
    expect(skippedTrials(place(NEW_PROGRESS, L - 1))).toEqual([]);
    expect(skippedTrials(place(NEW_PROGRESS, L))).toEqual([1]);
    expect(skippedTrials(place(NEW_PROGRESS, L + 2))).toEqual([1, 2, 3]);
    const p = place(NEW_PROGRESS, L + 2);
    expect(skippedTrials({ ...p, guest: true, words: { ...p.words, trials: [3] } })).toEqual([2]);
  });

  it('the Sign is at the gate only for one who was not placed past it', () => {
    expect(questStatus(place(NEW_PROGRESS, L)).trialReady).toBe(false);
    expect(questStatus({ ...place(NEW_PROGRESS, L - 1), done: true }).trialReady).toBe(true);
  });

  it('the word path and the chat, and the singer’s corner with its chapter', () => {
    expect(wordsOpen(place(NEW_PROGRESS, L - 1))).toBe(false);
    expect(wordsOpen(place(NEW_PROGRESS, L))).toBe(true);
    expect(songOpen(place(NEW_PROGRESS, L + 3))).toBe(false);
    expect(songOpen(place(NEW_PROGRESS, L + 4))).toBe(true);
  });

  it('the regular of their own chapter is at the table; a skipped one joins when passed', () => {
    const p = place(NEW_PROGRESS, L + 2);
    expect(regularStatus(p)?.regular.number).toBe(4);
    expect(regularsToTalkTo(p).map((r) => r.number)).toEqual([4]);
    const passed = { ...p, words: { ...p.words, trials: [2] } };
    expect(regularsToTalkTo(passed).map((r) => r.number)).toEqual([2, 4]);
  });
});

describe('startOver', () => {
  const p = {
    ...place(NEW_PROGRESS, L + 4),
    guest: true,
    ranks: ['guest'],
    streak: 1,
    passDay: '2026-12-20',
    words: {
      ...NEW_PROGRESS.words,
      chapter: 5,
      sessions: 1,
      streak: 1,
      passDay: '2026-12-20',
      trials: [2],
    },
  };

  it('lowers the lessons only', () => {
    expect(startOver(p)).toEqual({
      ...p,
      lesson: 1,
      done: false,
      streak: 0,
      passDay: null,
      placed: 0,
      words: { ...p.words, chapter: 1, streak: 0, passDay: null },
    });
  });

  it('keeps the word path open after a word session, and closes the singer’s corner', () => {
    expect(wordsOpen(startOver({ ...p, guest: false }))).toBe(true);
    expect(songOpen(startOver(p))).toBe(false);
    expect(songOpen({ ...startOver(p), songKept: true })).toBe(true);
    expect(songOpen(startOver({ ...p, words: { ...p.words, trials: [5] } }))).toBe(true);
  });
});

describe('the trial events a save carries', () => {
  const placed = place(NEW_PROGRESS, L + 2);

  it('none after being placed: not for a session, nor a word session', async () => {
    const { api, sent, trials } = spy();
    await reportSession(api, placed, [], 0, 60);
    await reportWords(api, placed, [], false, 60);
    expect(sent).toHaveLength(2);
    expect(trials()).toEqual([]);
  });

  it('their own trial is sent, and sent again after the ones before it', async () => {
    const own = { ...placed, words: { ...placed.words, trials: [4] } };
    const first = spy();
    await reportWordTrial(first.api, own, [], { road: 4, xp: 100, passed: true }, 60);
    expect(first.trials()).toEqual(['trial-4']);

    const filled = { ...own, guest: true, words: { ...own.words, trials: [4, 2, 3] } };
    const last = spy();
    await reportWordTrial(last.api, filled, [], { road: 3, xp: 100, passed: true }, 60);
    expect(last.trials()).toEqual(['trial-1', 'trial-2', 'trial-3', 'trial-4']);
    expect(last.sent.map((s) => s.xp)).toEqual([100]);
  });

  it('more than a save takes go in several, 50 events at most, the XP once', async () => {
    const many = Array.from({ length: 119 }, (_, i) => i + 2);
    const p = { ...placed, guest: true, words: { ...placed.words, trials: many } };
    const { api, sent, trials } = spy();
    await reportWordTrial(api, p, [], { road: 2, xp: 100, passed: true }, 60);
    expect(trials()).toEqual([1, ...many].map((n) => `trial-${n}`));
    expect(sent.map((s) => s.xp)).toEqual([100, 0, 0]);
    expect(Math.max(...sent.map((s) => s.events.length))).toBeLessThanOrEqual(50);
  });
});
