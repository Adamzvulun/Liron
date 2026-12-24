import { describe, expect, it } from 'vitest';
import { NEW_PROGRESS, applyTrial } from '../progress.ts';
import { CHAPTER, questStatus } from '../questline.ts';
import { arabicStanding } from '../ranks.ts';
import { paintKhan, wholeCourtyard } from './paintKhan.ts';

describe('the painted courtyard behind the stations (#42)', () => {
  it('paints every station, the same every time', () => {
    const painted = paintKhan();
    expect(paintKhan()).toEqual(painted);
    expect(Object.keys(painted.stations)).toHaveLength(7);
    for (const svg of Object.values(painted.stations)) {
      expect(svg).toContain('<path');
      expect(wholeCourtyard()).toContain('<path');
      expect(svg).not.toContain('NaN');
    }
  });
});

describe('"The Long Road In" (#43)', () => {
  it('has a milestone beat for every script lesson', () => {
    expect(CHAPTER.lessons).toBe(8);
    expect(CHAPTER.milestones).toHaveLength(8);
    expect(CHAPTER.trial.accuracy).toBe(0.9);
  });

  it('lights a milestone per lesson passed, and opens the trial when all are', () => {
    const start = questStatus(NEW_PROGRESS);
    expect(start.lit).toBe(0);
    expect(start.beat).toBeUndefined();
    expect(start.trialReady).toBe(false);
    const mid = questStatus({ ...NEW_PROGRESS, lesson: 4 });
    expect(mid.lit).toBe(3);
    expect(mid.beat).toBe(CHAPTER.milestones[2]);
    const done = questStatus({ ...NEW_PROGRESS, lesson: 8, done: true });
    expect(done.lit).toBe(8);
    expect(done.trialReady).toBe(true);
    expect(questStatus({ ...NEW_PROGRESS, done: true, guest: true }).trialReady).toBe(false);
  });

  it('makes you a guest at 90% on the Painted Sign, once', () => {
    const ready = { ...NEW_PROGRESS, lesson: 8, done: true };
    expect(applyTrial(ready, 0.85, 0.9)).toMatchObject({ passed: false, next: { guest: false } });
    const won = applyTrial(ready, 0.9, 0.9);
    expect(won).toMatchObject({ passed: true, next: { guest: true, sessions: 1 } });
    expect(applyTrial(won.next, 1, 0.9).passed).toBe(false);
    expect(arabicStanding(ready).rank.name).toBe('Stranger');
    expect(arabicStanding(won.next).rank).toMatchObject({ arabic: 'ضيف', name: 'Guest' });
  });
});
