import { describe, expect, it, vi } from 'vitest';
import type { InnTurn } from '../../../core/partner.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { NEW_PROGRESS } from '../progress.ts';
import { OWN_SENTENCES } from '../core/ownSentences.ts';
import { seeded } from '../lesson/questions.ts';
import {
  FINALE_STORY,
  finaleOpen,
  guestPage,
  PAGE_LINES,
  pageRead,
  pickStranger,
  readVerdict,
  reportFinale,
  STORY_LINES,
  storyPassed,
  STRANGERS,
} from './stranger.ts';

const met = [...OWN_SENTENCES.keys()];
const lines = (n: number): InnTurn[] =>
  Array.from({ length: n * 2 }, (_, i) => ({
    who: i % 2 === 0 ? 'them' : 'you',
    text: 'كلام',
  }));
const yes = { understood: true, answered: true, keptGoing: true, why: '' };

describe('The Stranger at the Gate (tasks 4.2 and 4.3)', () => {
  it('tells its whole story from content, with strangers whose names fit the slate', () => {
    for (const v of Object.values(FINALE_STORY)) expect(v.length).toBeGreaterThan(0);
    expect(STRANGERS.length).toBeGreaterThanOrEqual(6);
    for (const s of STRANGERS) {
      expect(s.latin).not.toBe('');
      expect(s.hebrew).toMatch(/^[֐-׿]+$/);
      expect(s.arabic).toMatch(/^[ء-ي]+$/);
    }
  });

  it('writes the page from our own sentences only, for words you have met', () => {
    const page = guestPage(met, OWN_SENTENCES, () => 0.3);
    expect(page).toHaveLength(PAGE_LINES);
    const ours = new Set([...OWN_SENTENCES.values()].map((s) => s.arabic));
    for (const l of page ?? []) {
      expect(ours.has(l.arabic)).toBe(true);
      expect(l.choices).toContain(l.english);
      expect(new Set(l.choices).size).toBe(l.choices.length);
      expect(l.choices.length).toBeGreaterThanOrEqual(2);
    }
    // Too few words met: no page yet.
    expect(guestPage(met.slice(0, 3), OWN_SENTENCES)).toBeNull();
  });

  it('offers each line two meanings of its own form, never another line’s (#1854)', () => {
    const own = new Map(
      Array.from({ length: 16 }, (_, i) => [
        `w${i}`,
        {
          word: `w${i}`,
          arabic: `ا${i}`,
          latin: '',
          english: i % 2 ? `Is this number ${i}?` : `This is number ${i}.`,
        },
      ]),
    );
    for (let n = 1; n <= 20; n++) {
      const page = guestPage([...own.keys()], own, seeded(n)) ?? [];
      expect(page).toHaveLength(PAGE_LINES);
      const lines = page.map((l) => l.english);
      for (const l of page) {
        expect(l.choices).toHaveLength(3);
        for (const c of l.choices) expect(c.endsWith('?')).toBe(l.english.endsWith('?'));
        expect(l.choices.filter((c) => lines.includes(c))).toEqual([l.english]);
      }
    }
  });

  it('offers no page rather than a line a choice short', () => {
    const page = (english: string[]) =>
      guestPage(
        english.map((_, i) => `w${i}`),
        new Map(
          english.map((e, i) => [`w${i}`, { word: `w${i}`, arabic: 'ا', latin: '', english: e }]),
        ),
        // Lines 1 to 4 make the page; 5 and 0 are left for the wrong answers.
        () => 0,
      );
    const six = ['Cats sleep.', 'We bake bread.', 'Rain fell.', 'He swims.', 'Doors open.', 'Go.'];
    expect(page(six)).toHaveLength(PAGE_LINES);
    // Now one of the two left may also be right for a line of the page.
    expect(page(['We bake fresh bread.', ...six.slice(1)])).toBeNull();
  });

  it('counts the lines read right', () => {
    const page = guestPage(met, OWN_SENTENCES, () => 0.5) ?? [];
    const right = page.map((l) => l.english);
    expect(pageRead(page, right)).toBe(PAGE_LINES);
    expect(pageRead(page, ['nope', ...right.slice(1)])).toBe(PAGE_LINES - 1);
  });

  it('picks a stranger', () => {
    expect(pickStranger(() => 0)).toBe(STRANGERS[0]);
    expect(pickStranger(() => 0.999)).toBe(STRANGERS.at(-1));
  });

  it('reads only a whole verdict', () => {
    expect(readVerdict(JSON.stringify(yes))).toEqual(yes);
    expect(readVerdict('{"understood":true}')).toBeNull();
    expect(readVerdict('not json')).toBeNull();
    for (const part of Object.keys(yes))
      expect.soft(readVerdict(JSON.stringify({ ...yes, [part]: 1 })), part).toBeNull();
  });

  it('passes on all three parts and enough lines of yours', () => {
    expect(storyPassed(yes, lines(STORY_LINES))).toBe(true);
    expect(storyPassed(yes, lines(STORY_LINES - 1))).toBe(false);
    for (const part of ['understood', 'answered', 'keptGoing'] as const)
      expect.soft(storyPassed({ ...yes, [part]: false }, lines(8)), part).toBe(false);
    // Only your own lines count.
    const theirs = lines(8).map((t) => ({ ...t, who: 'them' as const }));
    expect(storyPassed(yes, theirs)).toBe(false);
  });

  it('opens for a Storyteller only', () => {
    expect(finaleOpen(NEW_PROGRESS)).toBe(false);
    expect(finaleOpen({ ...NEW_PROGRESS, ranks: ['guest', 'storyteller'] })).toBe(true);
  });

  it('sends its event on the first pass only', async () => {
    const saveSession = vi.fn().mockResolvedValue(undefined);
    const api = { saveSession } as unknown as SubjectApi;
    const after = await reportFinale(api, NEW_PROGRESS, true, 600);
    expect(after.finale).toBe(true);
    expect(saveSession.mock.calls[0]?.[0]).toMatchObject({
      xp: 120,
      minutes: 10,
      events: [{ kind: 'trial-stranger-at-the-gate' }],
    });
    await reportFinale(api, after, true, 600);
    expect(saveSession.mock.calls[1]?.[0]).toMatchObject({ xp: 10, events: [] });
  });
});
