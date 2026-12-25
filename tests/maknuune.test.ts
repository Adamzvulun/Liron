import { describe, expect, it } from 'vitest';
import {
  applySenses,
  dropFunctionWords,
  filterRows,
  oneWordPerSpelling,
  palestinianSentences,
  parseTsv,
  rankWords,
} from '../scripts/content/maknuune.ts';

const row = (ID: number, ANALYSIS: string, extra: Record<string, string> = {}) => ({
  ID: String(ID),
  ROOT: 'ك.ت.ب',
  LEMMA: `كَلِمة${ID}`,
  'CAPHI++': 'k a l',
  ANALYSIS,
  GLOSS: 'word',
  ...extra,
});

describe('maknuune filter', () => {
  it('keeps nouns, adjectives and the VERB:P base only', () => {
    const rows = [row(1, 'NOUN:MS'), row(2, 'VERB:P'), row(3, 'VERB:I'), row(4, 'VERB:C')];
    expect(filterRows(rows).map((w) => w.id)).toEqual([1, 2]);
  });

  it('drops phrases, proper nouns, spaced lemmas and empty glosses', () => {
    const rows = [
      row(1, 'NOUN:PHRASE'),
      row(2, 'NOUN_PROP:MS'),
      row(3, 'NOUN:MS', { LEMMA: 'كلمة اثنتين' }),
      row(4, 'NOUN:MS', { GLOSS: '' }),
      row(5, 'NOUN:MS', { GLOSS: '_[auto]' }),
    ];
    expect(filterRows(rows)).toEqual([]);
  });

  it('keeps the first row per lemma and cleans the gloss', () => {
    const rows = [
      row(9, 'NOUN:FS', { LEMMA: 'س', GLOSS: 'second' }),
      row(2, 'NOUN:MS', { LEMMA: 'س', GLOSS: 'big_house_[auto]', EXAMPLE_USAGE: 'a#b' }),
    ];
    expect(filterRows(rows)).toEqual([
      {
        id: 2,
        lemma: 'س',
        root: 'ك.ت.ب',
        gloss: 'big house',
        pos: 'NOUN:MS',
        caphi: 'k a l',
        example: 'a',
      },
    ]);
  });

  it('makes glosses American with curly quotes', () => {
    const g = filterRows([row(1, 'NOUN:MS', { GLOSS: 'colour;towards;it\'s "x" and "y' })])[0]
      ?.gloss;
    expect(g).toBe('color;toward;it’s “x” and y');
  });

  it('fails loudly on a changed header', () => {
    expect(() => parseTsv('ID\tROOT\n1\tx')).toThrow(/header/);
  });
});

describe('maknuune ranking', () => {
  const w = (id: number, lemma: string) => ({
    id,
    lemma,
    root: '',
    gloss: 'g',
    pos: 'NOUN:MS',
    caphi: 'x',
  });
  const words = [w(1, 'كَلْب'), w(2, 'بَيْت'), w(3, 'قِطّة'), w(4, 'نَجْم')];

  it('ranks by whole-token count, strips a prefix, ties by id, drops zero counts', () => {
    const sentences = ['البيت كبير', 'وبيت جديد', 'كلب', 'قطة', 'كلبان', 'بالبيت'];
    // بيت x3 (ال, و then بيت, بال), كلب x1 (not كلبان), قطة x1, نجم x0
    expect(rankWords(words, sentences).map((x) => x.id)).toEqual([2, 1, 3]);
  });

  it('never strips a bare ب, ل or ف', () => {
    const out = rankWords([w(1, 'عَضّ'), w(2, 'بَيْت')], ['بعض', 'لبيت', 'فبيت', 'بالبيت']);
    expect(out.map((x) => x.id)).toEqual([2]);
  });

  it('keeps only the first `limit`', () => {
    expect(rankWords(words, ['كلب بيت قطة'], 2).map((x) => x.id)).toEqual([1, 2]);
  });

  it('reads only Palestinian rows, including quoted fields with commas and newlines', () => {
    const csv =
      '\uFEFFdialect,arabic,hebrew\nEgyptian,كلب,x\nPalestinian,"بيت, كبير\nجدا",y\nPalestinian,قطة,z\r\n';
    expect(palestinianSentences(csv)).toEqual(['بيت, كبير\nجدا', 'قطة']);
  });

  it('fails loudly on a changed header', () => {
    expect(() => palestinianSentences('a,b\n1,2')).toThrow(/header/);
  });
});

describe('maknuune function words and homographs', () => {
  const w = (id: number, lemma: string) => ({
    id,
    lemma,
    root: '',
    gloss: 'g',
    pos: 'NOUN:MS',
    caphi: 'x',
  });

  it('drops a word whose bare spelling is a function word anywhere in the lexicon', () => {
    const rows = [
      row(1, 'PREP', { LEMMA: 'فِي' }),
      row(2, 'NOUN:MS', { LEMMA: 'فَيّ' }),
      row(3, 'PRON_DEM', { LEMMA: 'هَاد' }),
      row(4, 'NOUN:MS', { LEMMA: 'بَيْت' }),
    ];
    expect(dropFunctionWords(filterRows(rows), rows).map((x) => x.lemma)).toEqual(['بَيْت']);
  });

  it('keeps the lowest id per bare spelling', () => {
    const out = oneWordPerSpelling([w(9, 'بَيت'), w(2, 'بِيت'), w(5, 'كلب')]);
    expect(out.map((x) => x.id)).toEqual([2, 5]);
  });

  it('applies a pick, a drop, and throws on an unknown id', () => {
    const cands = [w(1, 'سُنَّة'), w(2, 'سَنِة'), w(3, 'كلب'), w(4, 'قدر')];
    const chosen = oneWordPerSpelling(cands);
    const out = applySenses(chosen, cands, { pick: { سنة: 2 }, drop: ['قدر'] });
    expect(out.map((x) => x.id)).toEqual([2, 3]);
    expect(() => applySenses(chosen, cands, { pick: { سنة: 99 }, drop: [] })).toThrow(/99/);
    expect(() => applySenses(chosen, cands, { pick: { كلب: 2 }, drop: [] })).toThrow(/كلب/);
    expect(() => applySenses(chosen, cands, { pick: {}, drop: ['قطر'] })).toThrow(/قطر/);
  });

  it('replaces a pronunciation that gives another form than the lemma (#891)', () => {
    const cands = [w(1, 'كلب'), w(2, 'بيت')];
    const out = applySenses(cands, cands, { pick: {}, drop: [], caphi: { '2': 'b ee t' } });
    expect(out.map((x) => x.caphi)).toEqual([cands[0]?.caphi, 'b ee t']);
    expect(() => applySenses(cands, cands, { pick: {}, drop: [], caphi: { '9': 'x' } })).toThrow(
      /9/,
    );
  });
});
