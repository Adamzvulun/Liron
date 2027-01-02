import { describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { seeded } from '../lesson/questions.ts';
import { NEW_PROGRESS, parseProgress } from '../progress.ts';
import {
  gradeHear,
  HEAR_SENTENCES,
  hearCard,
  hearEvents,
  hearScore,
  hearIdOf,
  hearPool,
  hearOpen,
  markPlaced,
  meaningChoices,
  pickSentences,
  wordBank,
  type HearSentence,
} from './hear.ts';
import type { Item } from '../../../core/content/schema.ts';
import { reportHear } from './report.ts';
import { XP_PER_SENTENCE } from './shadow.ts';

const s = (n: number, chapter: number): HearSentence => ({
  deck: `pcav:${n}`,
  itemId: hearIdOf(`pcav:${n}`),
  chapter,
});
const POOL = [s(1, 1), s(2, 1), s(3, 2), s(4, 2), s(5, 3), s(6, 2)];
const at = (chapter: number) => ({ ...NEW_PROGRESS, words: { ...NEW_PROGRESS.words, chapter } });
const first = () => 0;

describe('Hear it (#503): choosing', () => {
  it('only takes sentences your chapter has taught: due, then new, then known', () => {
    const picked = pickSentences(
      at(2),
      new Set(['hear:pcav:3']),
      new Set(['hear:pcav:3', 'hear:pcav:1']),
      first,
      POOL,
      8,
    );
    const decks = picked.map((p) => p.deck);
    expect(decks[0]).toBe('pcav:3');
    expect(decks.slice(1, 4).sort()).toEqual(['pcav:2', 'pcav:4', 'pcav:6']);
    expect(decks[4]).toBe('pcav:1');
  });

  it('stops at the round size, and takes what qualifies when it is short', () => {
    expect(pickSentences(at(3), new Set(), new Set(), first, POOL, 2)).toHaveLength(2);
    expect(pickSentences(at(1), new Set(), new Set(), first, POOL, 8)).toHaveLength(2);
  });

  it('treats an old save with no hear: items as all new', () => {
    const old = parseProgress({ lesson: 3 });
    const picked = pickSentences(old, new Set(), new Set(), first, POOL, 8);
    expect(picked.map((p) => p.deck).sort()).toEqual(['pcav:1', 'pcav:2']);
  });

  it('opens after chapter 1 and with at least 4 sentences', () => {
    expect(hearOpen(at(1), POOL)).toBe(false);
    expect(hearOpen(at(2), POOL)).toBe(true);
    expect(hearOpen(at(2), POOL.slice(0, 3))).toBe(false);
  });
});

describe('Hear it (#503): the question', () => {
  it('offers the right meaning with three different wrong ones', () => {
    const c = meaningChoices(
      'I am hungry',
      ['I am hungry', 'Go home', 'go home ', 'Sit', 'Eat', 'Run'],
      first,
    );
    expect(c).toHaveLength(4);
    expect(c).toContain('I am hungry');
    expect(new Set(c.map((x) => x.trim().toLowerCase())).size).toBe(4);
  });

  it('puts the right meaning among others of its form, not among any (#1854)', () => {
    const others = [
      'Go home.',
      'Sit down.',
      'Eat now.',
      'Who is it?',
      'Where is he?',
      'Is it far?',
    ];
    for (let n = 1; n <= 20; n++) {
      const c = meaningChoices('Are you ready?', others, seeded(n));
      expect(c.filter((m) => m.endsWith('?'))).toHaveLength(4);
    }
    // The card looks through every meaning it is given, not only its spare words' lines.
    const l = (audio: string, arabic: string, english: string) => ({
      arabic,
      latin: '',
      english,
      audio,
    });
    const card = hearCard(s(1, 1), l('mine', 'ليش', 'Why?'), [l('x', 'لا', 'No.')], seeded(1), [
      'No.',
      ...others,
    ]);
    expect(card.choices.every((m) => m.endsWith('?'))).toBe(true);
  });

  it('offers 3 choices when only 2 other meanings differ', () => {
    expect(meaningChoices('Yes', ['No', 'no', 'Yes'], first)).toHaveLength(2);
    expect(meaningChoices('Yes', ['No', 'Maybe'], first)).toHaveLength(3);
  });

  it('builds a bank of the sentence’s words (each copy) plus 2 spares it does not use', () => {
    const bank = wordBank(['a', 'b', 'a'], ['a', 'x', 'y', 'z'], first);
    const texts = bank.map((w) => w.text);
    expect(texts.filter((t) => t === 'a' || t === 'b').sort()).toEqual(['a', 'a', 'b']);
    expect(texts.filter((t) => 'xyz'.includes(t))).toHaveLength(2);
    expect(texts).toHaveLength(5);
    expect(new Set(bank.map((w) => w.id)).size).toBe(5);
  });

  it('marks words in or out of place; a repeated word fits either of its places', () => {
    expect(markPlaced(['a', 'c', 'a'], ['a', 'b', 'a'])).toEqual([true, false, true]);
    expect(markPlaced(['b', 'a'], ['a', 'a'])).toEqual([false, true]);
  });
});

describe('Hear it (#503): grading and saving', () => {
  it('grades both right Good, one Hard, neither Again', () => {
    expect(gradeHear(true, true)).toBe('good');
    expect(gradeHear(true, false)).toBe('hard');
    expect(gradeHear(false, true)).toBe('hard');
    expect(gradeHear(false, false)).toBe('again');
  });

  it('saves a review and two listen results per sentence answered', async () => {
    const saveSession = vi.fn(async (report: unknown) => void report);
    const api = { saveSession } as unknown as SubjectApi;
    await reportHear(api, [{ sentence: s(1, 1), meaning: true, order: false }], 30);
    expect(saveSession.mock.calls[0]?.[0]).toMatchObject({
      reviews: [{ itemId: 'hear:pcav:1', grade: 'hard' }],
      results: [
        { skill: 'listen', itemId: 'hear:pcav:1', score: 1 },
        { skill: 'listen', itemId: 'hear:pcav:1', score: 0 },
      ],
    });
  });

  it('scores both parts of each answered sentence, and sends hear-90 only at 90%', () => {
    const right = { meaning: true, order: true };
    const half = { meaning: true, order: false };
    expect(hearScore([])).toBe(0);
    expect(hearScore([right, half])).toBe(0.75);
    expect(hearEvents(0.89)).toEqual([{ kind: 'hear-round' }]);
    expect(hearEvents(0.9)).toEqual([{ kind: 'hear-round' }, { kind: 'hear-90' }]);
    // 9 of 10 parts: 0.9 exactly; 8 of 10 is short.
    expect(hearScore([right, right, right, right, half])).toBe(0.9);
    expect(hearScore([right, right, right, half, half])).toBe(0.8);
  });

  it('sends 3 XP a sentence and the round’s events in the same save', async () => {
    const saveSession = vi.fn(async (report: unknown) => void report);
    const api = { saveSession } as unknown as SubjectApi;
    const all = [1, 2].map((n) => ({ sentence: s(n, 1), meaning: true, order: true }));
    await reportHear(api, all, 30);
    expect(saveSession.mock.calls[0]?.[0]).toMatchObject({
      xp: 2 * XP_PER_SENTENCE,
      events: [{ kind: 'hear-round' }, { kind: 'hear-90' }],
    });
    await reportHear(api, [{ sentence: s(3, 1), meaning: false, order: true }], 30);
    expect(saveSession.mock.calls[1]?.[0]).toMatchObject({
      xp: XP_PER_SENTENCE,
      events: [{ kind: 'hear-round' }],
    });
  });

  it('saves an all-wrong sentence as Again with two zero scores', async () => {
    const saveSession = vi.fn(async (report: unknown) => void report);
    const api = { saveSession } as unknown as SubjectApi;
    await reportHear(api, [{ sentence: s(2, 1), meaning: false, order: false }], 30);
    expect(saveSession.mock.calls[0]?.[0]).toMatchObject({
      reviews: [{ itemId: 'hear:pcav:2', grade: 'again' }],
      results: [{ score: 0 }, { score: 0 }],
    });
  });
});

const item = (id: string, arabic: string, audio = true): Item => ({
  id,
  subject: 'arabic',
  type: 'vocab',
  data: { arabic, pronunciation: 'x', english: `say ${id}` },
  media: audio ? [{ kind: 'audio', store: 'private', path: `p/${id}.mp3` }] : [],
  tags: [],
});

describe('Hear it (#504): the pool and a card', () => {
  it('keeps only list sentences the deck has with a recording', () => {
    const [a, b] = HEAR_SENTENCES;
    const { pool, lines } = hearPool([
      item(a?.deck ?? '', 'أنا هون'),
      item(b?.deck ?? '', 'لا', false),
    ]);
    expect(pool.map((p) => p.deck)).toEqual([a?.deck]);
    expect(lines.get(a?.deck ?? '')?.audio).toBe(`p/${a?.deck}.mp3`);
    expect(hearPool([]).pool).toEqual([]);
  });

  it('builds a card: the right meaning among wrong ones, every word in the bank', () => {
    const l = (n: string, arabic: string) => ({ arabic, latin: '', english: n, audio: n });
    const card = hearCard(
      s(1, 1),
      l('mine', 'أنا جاهز اليوم'),
      [l('x', 'لا مش هلأ'), l('y', 'كيف حالك')],
      first,
    );
    expect(card.words).toEqual(['أنا', 'جاهز', 'اليوم']);
    expect(card.choices).toContain('mine');
    expect(card.choices).toHaveLength(3);
    for (const w of card.words) expect(card.bank.map((b) => b.text)).toContain(w);
    expect(card.bank).toHaveLength(5);
  });
});
