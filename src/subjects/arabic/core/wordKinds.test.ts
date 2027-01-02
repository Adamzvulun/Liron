import { describe, expect, it } from 'vitest';
import mak from '../../../../content/arabic/maknuune-words.json' with { type: 'json' };
import pack from '../../../../content/arabic/word-kinds.json' with { type: 'json' };
import twins from '../../../../content/arabic/word-twins.json' with { type: 'json' };
import { WORD_CHAPTERS } from './wordChapters.ts';
import { WORD_KINDS, WORD_TWINS } from './wordKinds.ts';

describe('word kinds (#1855)', () => {
  // The voiced Maknuune words are in both; the rest are classed ahead of their voices.
  const words = new Set([
    ...WORD_CHAPTERS.flatMap((c) => c.words.map((w) => w.deck)),
    ...mak.words.map((w) => `mak:${w.id}`),
  ]);
  // `?.` and `??`: on the old code there is no list, and a test must fail at its expect, not crash.
  const listed = (pack.items ?? []).flatMap((i) => i.data.words);

  it('gives every word of the path, and every Maknuune word, a kind', () => {
    expect([...words].filter((id) => !WORD_KINDS?.has(id))).toEqual([]);
  });

  it('names no unknown word, and none twice', () => {
    expect(listed.filter((id) => !words.has(id))).toEqual([]);
    expect(listed.filter((id, i) => listed.indexOf(id) !== i)).toEqual([]);
  });

  it('names each kind once, with four words or more to choose among', () => {
    expect(new Set(pack.items.map((i) => i.data.name)).size).toBe(pack.items.length);
    expect(pack.items.filter((i) => i.data.words.length < 4)).toEqual([]);
  });

  it('lists near-twins as two known words or more, all of one kind', () => {
    const lines = (twins.items ?? []).flatMap((i) => i.data.lines).map((l) => l.split(' '));
    const bad = lines.filter(
      (ids) =>
        new Set(ids).size < 2 ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !words.has(id)) ||
        new Set(ids.map((id) => WORD_KINDS?.get(id))).size !== 1,
    );
    expect(bad).toEqual([]);
    // "in the evening" and "tonight", both ways.
    expect(WORD_TWINS?.get('pcav:4084')?.has('pcav:4099')).toBe(true);
    expect(WORD_TWINS?.get('pcav:4099')?.has('pcav:4084')).toBe(true);
  });

  it('lists a general word beside each special one, and not the special ones together', () => {
    const jewelry = 'pcav:0668';
    const ring = 'pcav:0669';
    const bracelet = 'pcav:0672';
    const listedWith = (a: string, b: string) => WORD_TWINS?.get(a)?.has(b) ?? false;
    expect([listedWith(jewelry, ring), listedWith(jewelry, bracelet)]).toEqual([true, true]);
    expect(listedWith(ring, bracelet)).toBe(false);
  });
});
