import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { ArabicTable } from './ArabicPairs.tsx';
import { pairsSign } from './cards.tsx';
import { loadPairs } from './load.ts';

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
