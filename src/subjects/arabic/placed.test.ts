// Placing a player in the Caravanserai, the trials skipped that way and the way back (#1550).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SubjectApi } from '../../core/subject.ts';
import { regularsToTalkTo } from './chat/innChat.ts';
import { reportWords, reportWordTrial } from './core/report.ts';
import { WORD_CHAPTERS } from './core/wordChapters.ts';
import { LESSON_COUNT, LETTERS } from './letters.ts';
import { reportSession } from './lesson/report.ts';
import { ChestWaits } from './lesson/SkippedResult.tsx';
import {
  applyTrial,
  applyWordSession,
  applyWordTrial,
  type ArabicProgress,
  metIds,
  NEW_PROGRESS,
  parseProgress,
  place,
  skippedTrials,
  songOpen,
  startOver,
  wordsOpen,
} from './progress.ts';
import { milestonesPassed, questStatus, REGULARS, regularStatus } from './questline.ts';
import { ARABIC_CHECKS } from './road.ts';
import { spellOpen } from './write/spell.ts';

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
    expect(place(NEW_PROGRESS, 3)).toEqual({
      ...NEW_PROGRESS,
      lesson: 4,
      placed: 3,
      wasPlaced: true,
    });
    expect(place(NEW_PROGRESS, L)).toEqual({
      ...NEW_PROGRESS,
      lesson: L,
      done: true,
      placed: L,
      wasPlaced: true,
    });
    expect(place(NEW_PROGRESS, L + 3)).toEqual({
      ...NEW_PROGRESS,
      lesson: L,
      done: true,
      placed: L + 3,
      wasPlaced: true,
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

describe('letters known by being placed', () => {
  const letters = (to: number) => LETTERS.filter((l) => l.lesson <= to).map((l) => l.id);
  const open = (id: string, p: ReturnType<typeof place>) => ARABIC_CHECKS[id]?.open(p);

  it('count as met wherever met letters open something, without being written down', () => {
    const p = place(NEW_PROGRESS, L);
    expect(p.met).toEqual([]);
    expect(metIds(p)).toEqual(letters(L));
    expect(metIds(place(NEW_PROGRESS, 3))).toEqual(letters(3));
    expect(spellOpen(metIds(p))).toBe(true);
    for (const id of ['the-fountain', 'the-storyteller', 'the-whole-slate'])
      expect(open(id, p)).toBe(true);
    expect(open('the-fountain', NEW_PROGRESS)).toBe(false);
    expect(metIds(NEW_PROGRESS)).toEqual([]);
  });

  it('stay met after the Painted Sign, also when the player goes back', () => {
    const passed = applyTrial(place(NEW_PROGRESS, L), 1, 0.9).next;
    expect(metIds(startOver(passed))).toEqual(letters(L));
    expect(applyTrial(place(NEW_PROGRESS, L), 0.1, 0.9).next.met).toEqual([]);
    // Never placed: the Sign writes nothing new.
    expect(applyTrial({ ...NEW_PROGRESS, done: true }, 1, 0.9).next.met).toEqual([]);
  });
});

describe('the words of a trial passed by a placed player', () => {
  const words = (wc: number) => (WORD_CHAPTERS[wc - 1]?.words ?? []).map((w) => w.deck);

  it('count as met, once, and only when it’s passed', () => {
    const p = place(NEW_PROGRESS, L + 5);
    const next = applyWordTrial(p, 3, 1, 0.9).next;
    expect(next.words.met).toEqual(words(2));
    expect(applyWordTrial(next, 3, 1, 0.9).next.words.met).toEqual(words(2));
    expect(applyWordTrial(p, 3, 0.5, 0.9).next.words.met).toEqual([]);
  });

  it('all the skipped ones bring a player placed at chapter 60 past 2,000 words', () => {
    let p = place(NEW_PROGRESS, L + 59);
    for (const road of skippedTrials(p).slice(1)) p = applyWordTrial(p, road, 1, 0.9).next;
    const left = WORD_CHAPTERS.slice(59).flatMap((c) => c.words).length;
    expect(p.words.met.length + left).toBeGreaterThanOrEqual(2000);
  });

  it('never placed: nothing changes, the chapter itself needs every word met', () => {
    // A chapter with a word unmet doesn’t pass, so its trial never opens for them.
    const short = applyWordSession(NEW_PROGRESS, 1, [], 9, '2026-12-01', false).next;
    const again = applyWordSession(short, 1, [], 9, '2026-12-02', false);
    expect(again.passed).toBe(false);
    expect(applyWordTrial(NEW_PROGRESS, 3, 1, 0.9).next.words.met).toEqual([]);
  });
});

describe('a number out of range', () => {
  const last = L + WORD_CHAPTERS.length - 1;

  it('reads as never placed', () => {
    expect(parseProgress({ placed: last }).placed).toBe(last);
    for (const placed of [last + 1, 1e9]) expect(parseProgress({ placed }).placed).toBe(0);
  });

  it('placed past chapter 114, every skipped chapter has a regular with a trial', () => {
    const p = place(NEW_PROGRESS, last);
    expect(p.words.chapter).toBeGreaterThan(114);
    const trials = new Set([1, ...REGULARS.map((r) => r.number)]);
    expect(skippedTrials(p).filter((n) => !trials.has(n))).toEqual([]);
  });
});

describe('a player never placed, with many trials', () => {
  const trials = Array.from({ length: 59 }, (_, i) => i + 2);
  const p = {
    ...NEW_PROGRESS,
    lesson: L,
    done: true,
    guest: true,
    sessions: 3,
    words: { ...NEW_PROGRESS.words, chapter: 70, trials },
  };

  it('sends what was always sent', async () => {
    const { api, sent } = spy();
    await reportSession(api, p, [], 0, 1);
    await reportWords(api, p, [], false, 1);
    await reportWordTrial(api, p, [], { road: 60, xp: 1, passed: true }, 1);
    await reportWordTrial(api, p, [], { road: 61, xp: 1, passed: false }, 1);
    expect(sent.map((s) => s.events)).toEqual([
      ['letters-session', 'trial-1'],
      ['word-session'],
      ['word-session', 'trial-60'],
      ['word-session'],
    ]);
  });

  it('who was placed once, and went back, is sent them again, even in rising order', async () => {
    const { api, trials: kinds } = spy();
    const back = startOver(place(NEW_PROGRESS, L + 2));
    const state = { ...back, guest: true, words: { ...back.words, trials: [2, 3] } };
    await reportWords(api, parseProgress(state), [], false, 1);
    expect(kinds()).toEqual(['trial-1', 'trial-2', 'trial-3']);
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
      songKept: true,
      words: { ...p.words, chapter: 1, streak: 0, passDay: null },
    });
  });

  it('marks a placed player who has no mark yet, and no one else', () => {
    const unmarked = { ...p, wasPlaced: undefined };
    expect(startOver(unmarked).wasPlaced).toBe(true);
    expect(startOver(NEW_PROGRESS)).not.toHaveProperty('wasPlaced');
  });

  it('keeps the word path open after a word session', () => {
    expect(wordsOpen(startOver({ ...p, guest: false }))).toBe(true);
  });

  it('leaves the singer’s corner as it was: open stays open, however often; shut stays shut', () => {
    // Placed past it, or its trial passed.
    for (const open of [p, { ...NEW_PROGRESS, words: { ...NEW_PROGRESS.words, trials: [5] } }]) {
      expect(songOpen(open)).toBe(true);
      expect(songOpen(startOver(open))).toBe(true);
      expect(songOpen(startOver(startOver(open)))).toBe(true);
    }
    const shut = place(NEW_PROGRESS, L + 3);
    expect(songOpen(shut)).toBe(false);
    expect(songOpen(startOver(shut))).toBe(false);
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

describe('the note under a pass whose chest waits', () => {
  const said = (p: ArabicProgress, trial: number) =>
    renderToStaticMarkup(createElement(ChestWaits, { progress: p, trial })).replace(/<[^>]+>/g, '');
  /** Placed past five word chapters: the Sign and regulars’ trials 2 to 6 are skipped. */
  const at = (guest: boolean, trials: number[]) => {
    const p = place(NEW_PROGRESS, L + 5);
    return { ...p, guest, words: { ...p.words, trials } };
  };

  it('speaks of one trial when only one is missing', () => {
    const one =
      'This trial’s chest comes once you pass the earlier trial too. It’s in Your journey.';
    expect(said(at(false, []), 2)).toBe(one);
    expect(said(at(true, [3]), 3)).toBe(one);
  });

  it('speaks of several, and says nothing when none is', () => {
    expect(said(at(false, [3]), 3)).toBe(
      'This trial’s chest comes once you pass the earlier trials too. They’re in Your journey.',
    );
    expect(said(at(true, [2, 3]), 3)).toBe('');
    expect(said(at(true, []), 1)).toBe('');
  });

  it('after going back, doesn’t send them to Your journey: the road brings them', () => {
    expect(said(startOver(at(false, [])), 2)).toBe(
      'This trial’s chest comes once you pass the earlier trial too. The road brings you to it.',
    );
    expect(said(startOver(at(false, [])), 3)).toBe(
      'This trial’s chest comes once you pass the earlier trials too. The road brings you to them.',
    );
  });
});

describe('the hall’s milestones (#1672)', () => {
  const at = (p: Partial<ArabicProgress>) => milestonesPassed({ ...NEW_PROGRESS, ...p });

  it('count and light only the lessons passed, not those placed past', () => {
    expect(milestonesPassed(place(NEW_PROGRESS, 4))).toEqual([]);
    expect(at({ lesson: 7, placed: 4 })).toEqual([5, 6]);
    expect(at({ lesson: 8, done: true, placed: 4 })).toEqual([5, 6, 7, 8]);
    expect(at({ lesson: 8, done: true, placed: 8 })).toEqual([]);
    expect(milestonesPassed(place(NEW_PROGRESS, L + 30))).toEqual([]);
  });

  it('are all lit once the Painted Sign is read', () => {
    expect(at({ lesson: 8, done: true, placed: 8, guest: true })).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('stay as they were for a player never placed, from before the test too', () => {
    expect(at({})).toEqual([]);
    expect(at({ lesson: 5 })).toEqual([1, 2, 3, 4]);
    expect(milestonesPassed(parseProgress({ lesson: 5 }))).toEqual([1, 2, 3, 4]);
    expect(at({ lesson: 8, done: true })).toHaveLength(8);
  });

  it('leave the road’s own count alone: the Painted Sign still opens', () => {
    expect(questStatus({ ...NEW_PROGRESS, lesson: 8, done: true, placed: 4 }).trialReady).toBe(
      true,
    );
  });
});
