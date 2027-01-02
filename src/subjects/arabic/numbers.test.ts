import { describe, expect, it, vi } from 'vitest';
import words from '../../../content/arabic/core-words.json' with { type: 'json' };
import type { Item } from '../../core/content/schema.ts';
import type { SubjectApi } from '../../core/subject.ts';
import { arabicNumbers, NUMBER_WORDS } from './numbers.ts';

const GLOSS = new Map(
  words.items.flatMap((c) =>
    (c.data as { words: { deck: string; gloss: string }[] }).words.map(
      (w) => [w.deck, w.gloss] as const,
    ),
  ),
);
const ONES = 'one two three four five six seven eight nine ten'.split(' ');
const TEENS = 'eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen';
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety';
const ENGLISH = new Map<number, string>([
  ...ONES.map((w, i) => [i + 1, w] as const),
  ...TEENS.split(' ').map((w, i) => [i + 11, w] as const),
  ...TENS.split(' ').map((w, i) => [(i + 2) * 10, w] as const),
  ...ONES.slice(0, 9).map((w, i) => [(i + 1) * 100, i ? `${w} hundred` : 'a hundred'] as const),
  [1000, 'a thousand'],
]);

const item = (id: string, audio = true): Item =>
  ({
    id,
    type: 'vocab',
    data: { arabic: ' خمسة ' },
    media: audio ? [{ kind: 'audio', store: 'private', path: `p/${id}.mp3` }] : [],
  }) as unknown as Item;

const api = (items: Item[], state: unknown = null) =>
  ({
    peek: async () => state,
    privateContent: async () => ({ items, lessons: [] }),
    mediaUrl: vi.fn(async (p: string) => p),
  }) as unknown as SubjectApi;

describe('the Arabic numbers (#1964)', () => {
  it('has a deck word for each of 1 to 20, the tens, the hundreds and a thousand', () => {
    expect([...NUMBER_WORDS.keys()]).toEqual([...ENGLISH.keys()]);
    for (const [n, id] of NUMBER_WORDS) expect(GLOSS.get(id), String(n)).toBe(ENGLISH.get(n));
  });

  it('writes the deck’s word, and says no number the deck gave no word', async () => {
    const [five] = await arabicNumbers(api([item('pcav:3975')])).cards([5]);
    expect(five).toMatchObject({ n: 5, written: 'خمسة', lang: 'ar', dir: 'rtl' });
    await expect(arabicNumbers(api([])).cards([5])).rejects.toThrow('no word for 5');
  });

  it('writes a word with no recording, and fails its sound', async () => {
    const [five] = await arabicNumbers(api([item('pcav:3975', false)])).cards([5]);
    expect(five?.written).toBe('خمسة');
    await expect(five?.play(new AbortController().signal)).rejects.toThrow('no recording');
  });

  it('has met the numbers whose words are met', async () => {
    const numbers = arabicNumbers(
      api([], { words: { met: ['pcav:3990', 'pcav:3970', 'pcav:4751'] } }),
    );
    expect(await numbers.met()).toEqual([1, 20]);
    expect(await arabicNumbers(api([])).met()).toEqual([]);
  });

  it('counts the coffee corner’s phrases as met too (#1962)', async () => {
    const numbers = arabicNumbers(
      api([], { words: { met: ['pcav:3970'] }, phrasesMet: ['pcav:3970', 'pcav:3975'] }),
    );
    expect(await numbers.met()).toEqual([1, 5]);
  });

  it('says what to learn, and what opens the counting set first (#1962)', async () => {
    const lacks = (state: unknown) => arabicNumbers(api([], state)).lacks?.(5);
    expect(await lacks(null)).toEqual({
      need: 'In Arabic, 5 numbers.',
      have: 'You have met none yet. One to ten are under “Counting”, at the coffee corner. It opens once you pass “At the door” and “Please and thanks”.',
      href: '/caravanserai',
      go: 'To the Caravanserai',
      started: false,
    });
    expect((await lacks({ phraseSet: 2 }))?.have).toMatch(/once you pass “Please and thanks”\.$/);
    const open = await lacks({ phraseSet: 3, words: { met: ['pcav:3970', 'pcav:3971'] } });
    expect(open).toMatchObject({
      have: 'You have met 2. One to ten are under “Counting”, at the coffee corner.',
      started: true,
    });
  });

  it('spells the word in Latin letters where the deck does (#1962)', async () => {
    const heard = (pronunciation: string) => ({
      ...item('pcav:3975'),
      data: { arabic: 'خمسة', pronunciation },
    });
    const card = async (p: string) => (await arabicNumbers(api([heard(p) as Item])).cards([5]))[0];
    expect((await card('xamse [f.]'))?.latin).toMatch(/^[a-z]/);
    expect(await card('خمسة')).not.toHaveProperty('latin');
  });
});
