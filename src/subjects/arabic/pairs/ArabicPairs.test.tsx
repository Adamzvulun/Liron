import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { ArabicTable } from './ArabicPairs.tsx';
import { pairsSign } from './cards.tsx';
import { dealGame } from './deal.ts';
import { dealAgain, loadPairs } from './load.ts';
import { WORD_CHAPTERS } from '../core/coreWords.ts';
import { seeded } from '../lesson/questions.ts';
import { LETTERS } from '../letters.ts';
import { NEW_PROGRESS } from '../progress.ts';
import { REVIEW } from '../words.ts';

const api = (privateContent = async () => ({ items: [], lessons: [] })) => ({
  loadState: vi.fn(async () => null),
  privateContent: vi.fn(privateContent),
  finishPairs: vi.fn(async () => ({ paid: 0 })),
});
const table = (loaded: Parameters<typeof ArabicTable>[0]['loaded']) =>
  renderToStaticMarkup(<ArabicTable api={api() as unknown as SubjectApi} loaded={loaded} />);
const item = { id: 'x', data: {}, media: [] };
const few = (of: 'words' | 'letters', missing: number) =>
  ({ progress: null, items: [item], first: { of, missing } }) as unknown as Parameters<
    typeof table
  >[0];

describe('the Pairs screen in the Caravanserai (#1914)', () => {
  it('says how many more letters or words a game needs, with no way to deal', () => {
    for (const [of, missing] of [
      ['letters', 2],
      ['words', 1],
    ] as const) {
      const html = table(few(of, missing));
      expect(html).toContain(`Pairs needs 4 ${of}. Learn ${missing} more first.`);
      expect(html).not.toContain('Deal the cards');
    }
  });

  it('says when there is no deck', async () => {
    await expect(loadPairs(api())).resolves.toMatchObject({ items: [] });
    expect(table(await loadPairs(api()))).toContain('deck’s words');
  });

  it('a deck that fails to load: says so with a way to try again, and asks for no gold', async () => {
    const down = api(() => Promise.reject(new Error('offline')));
    await expect(loadPairs(down)).rejects.toThrow('offline');
    const html = table('failed');
    expect(html).toContain('The cards couldn’t be found.');
    expect(html).toContain('Try again');
    expect(html).not.toContain('Deal the cards');
    expect(down.finishPairs).not.toHaveBeenCalled();
  });
});

describe('Pairs’ sign in the courtyard (#1914)', () => {
  it('names the game it would deal, and locks with the too-few line', () => {
    const open = (note: string) => ({ note, locked: false });
    expect(pairsSign({ kind: 'words', pairs: [] })).toEqual(open('Match words to their sounds'));
    expect(pairsSign({ kind: 'letters', pairs: [] })).toEqual(
      open('Match words to their first letters'),
    );
    expect(pairsSign({ of: 'letters', missing: 2 })).toEqual({
      note: 'Pairs needs 4 letters. Learn 2 more first.',
      locked: true,
    });
    // Until the deck is here, or without it: open, and the screen says why.
    expect(pairsSign(null)).toEqual(open('Match words to their sounds'));
  });
});

/**
 * Eight made-up words that sound alike in a knot: 0 to 3 can all sit together, 4 clashes with 0
 * and 1, and 5 to 7 with each other and with 0 to 3. Some shuffles find four, others three.
 */
function knot() {
  const edges = [
    [4, 0],
    [4, 1],
    [5, 6],
    [5, 7],
    [6, 7],
    ...[5, 6, 7].flatMap((c) => [0, 1, 2, 3].map((a) => [c, a])),
  ];
  const sounds = [...'bdfgkl'].flatMap((c) => [...'aiu'].map((v) => c + v));
  const words = ['بَاب', 'دَم', 'نُور', 'فِيل', 'زَيْت', 'مَوْز', 'وَلَد', 'شَمْس'];
  // Words the letter lessons don't list, so there is no game of letters to fall to.
  const ids = WORD_CHAPTERS.flatMap((c) => c.words)
    .filter((w) => w.deck.startsWith('pcav:') && !REVIEW.words.has(w.deck))
    .map((w) => w.deck)
    .slice(0, words.length);
  return {
    progress: {
      ...NEW_PROGRESS,
      met: LETTERS.map((l) => l.id),
      words: { ...NEW_PROGRESS.words, met: ids },
    },
    items: words.map((arabic, i) => ({
      id: ids[i] as string,
      subject: 'arabic' as const,
      type: 'vocab' as const,
      data: {
        arabic,
        pronunciation: sounds.filter((_, e) => edges[e]?.includes(i)).join(', '),
        english: 'x',
      },
      media: [{ kind: 'audio' as const, store: 'private' as const, path: `deck/${i}.mp3` }],
      tags: [],
    })),
  };
}

describe('dealing again (#1914)', () => {
  it('deals the first cards again when a later shuffle finds fewer than four', () => {
    const { progress, items } = knot();
    const seeds = Array.from({ length: 50 }, (_, i) => i + 1);
    const deals = (seed: number) => dealGame(progress, items, seeded(seed));
    const good = seeds.find((s) => 'kind' in deals(s)) ?? 0;
    const bad = seeds.find((s) => 'missing' in deals(s)) ?? 0;
    expect([good, bad]).not.toContain(0);
    const first = deals(good);
    const loaded = { progress, items, first };
    expect(dealAgain(loaded, seeded(bad))).toEqual(first);
    expect(dealAgain(loaded, seeded(good))).toEqual(deals(good));
  });
});
