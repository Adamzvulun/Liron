import { describe, expect, it } from 'vitest';
import type { Item } from '../../../core/content/schema.ts';
import { WORD_CHAPTERS } from '../core/coreWords.ts';
import { seeded } from '../lesson/questions.ts';
import { LETTERS, LESSON_COUNT } from '../letters.ts';
import { NEW_PROGRESS, place, type ArabicProgress } from '../progress.ts';
import { dealGame, soundKey, type Game } from './deal.ts';

// A stand-in deck: its words go in the places of the first chapter's deck words.
const SLOTS = (WORD_CHAPTERS[0]?.words ?? []).map((w) => w.deck);
type Said = [arabic: string, latin: string];
const item = (id: string, [arabic, pronunciation]: Said): Item => ({
  id,
  subject: 'arabic',
  type: 'vocab',
  data: { arabic, pronunciation, english: 'x' },
  media: [{ kind: 'audio', store: 'private', path: `deck/${id}.mp3` }],
  tags: [],
});
const deck = (words: readonly Said[]) => words.map((w, i) => item(SLOTS[i] ?? '', w));

/** All different in letters and sound. */
const PLAIN: Said[] = [
  ['بَاب', 'bāb'],
  ['دَم', 'damm'],
  ['نُور', 'nūr'],
  ['فِيل', 'fīl'],
  ['زَيْت', 'zēt'],
  ['مَوْز', 'mōz'],
  ['وَلَد', 'wálad'],
  ['شَمْس', 'šams'],
];

const ALL_LETTERS = LETTERS.map((l) => l.id);
const player = (met: readonly string[], letters = ALL_LETTERS): ArabicProgress => ({
  ...NEW_PROGRESS,
  met: [...letters],
  words: { ...NEW_PROGRESS.words, met: [...met] },
});
const ids = (g: Game) => ('pairs' in g ? g.pairs.map((p) => p.id).sort() : g);
const play = (words: readonly Said[], p = player(SLOTS.slice(0, words.length)), seed = 1) =>
  dealGame(p, deck(words), seeded(seed));

describe('which words an Arabic game of Pairs deals (#1914)', () => {
  it('deals six of the words you have met, each with its recording, writing and meaning', () => {
    const g = play(PLAIN);
    expect(ids(g)).toHaveLength(6);
    const bab = play(PLAIN.slice(0, 4));
    expect('pairs' in bab && bab.pairs.find((p) => p.id === SLOTS[0])).toEqual({
      id: SLOTS[0],
      audio: `deck/${SLOTS[0]}.mp3`,
      arabic: 'بَاب',
      latin: 'bāb',
      hebrew: expect.stringMatching(/[א-ת]/),
      meaning: WORD_CHAPTERS[0]?.words[0]?.gloss,
    });
  });

  it('deals five or four when you know that few, and says how many are missing under four', () => {
    expect(ids(play(PLAIN.slice(0, 5)))).toHaveLength(5);
    expect(ids(play(PLAIN.slice(0, 4)))).toHaveLength(4);
    expect(play(PLAIN.slice(0, 3))).toEqual({ missing: 1 });
    expect(play([])).toEqual({ missing: 4 });
    expect(dealGame(NEW_PROGRESS, [], seeded(1))).toEqual({ missing: 4 });
  });

  it('leaves out words not met, words with a letter you can’t read, and phrases', () => {
    expect(play(PLAIN, player(SLOTS.slice(0, 3)))).toEqual({ missing: 1 });
    const noBeh = ALL_LETTERS.filter((id) => id !== 'letter:beh');
    expect(ids(play(PLAIN.slice(0, 5), player(SLOTS, noBeh)))).toEqual(SLOTS.slice(1, 5).sort());
    const words: Said[] = [...PLAIN.slice(0, 3), ['صَبَاح الخَير', 'ṣabāḥ il-xēr']];
    expect(play(words)).toEqual({ missing: 1 });
  });

  it('counts the letters of the lessons a placed player was placed past', () => {
    const placed = place(player(SLOTS, []), LESSON_COUNT);
    expect(ids(play(PLAIN.slice(0, 4), placed))).toHaveLength(4);
    // Being placed meets no words: the other rooms say none either.
    expect(play(PLAIN, place(NEW_PROGRESS, LESSON_COUNT + 3))).toEqual({ missing: 4 });
  });

  it.each<[string, Said, Said]>([
    ['the same letters, other marks', ['لُوَز', 'lúwaz'], ['لَوْز', 'lōz']],
    ['spellings read as one (أ, ا)', ['أَب', 'ʔabb'], ['اِبّ', 'ʔibb']],
    ['the same sound, other letters', ['سَبّ', 'sabb'], ['صَبّ', 'ʂabb']],
    ['vowel length and stress', ['جَمَل', 'jámal'], ['جَمَال', 'jamāl']],
    ['ع and a catch', ['عَلَم', '3alam'], ['أَلَم', 'ʔalam']],
    ['ح and ه', ['حَبّ', 'ɧabb'], ['هَبّ', 'habb']],
    ['one of two ways to say it', ['قَلْب', 'qalb, ʔalb'], ['أَلْب', 'alb']],
  ])('never deals both of two words with %s', (_, a, b) => {
    const words = [a, b, ...PLAIN.slice(2, 5)];
    for (let seed = 0; seed < 30; seed++) {
      const got = ids(play(words, undefined, seed));
      expect(got).toHaveLength(4);
      const both = [SLOTS[0], SLOTS[1]].filter((s) => (got as string[]).includes(s ?? ''));
      expect(both).toHaveLength(1);
    }
  });

  it('keeps apart what is not alike', () => {
    expect(soundKey('šams')).not.toBe(soundKey('sams'));
    expect(soundKey('xāl')).not.toBe(soundKey('ɣāl'));
    expect(soundKey('xāl')).not.toBe(soundKey('ɧāl'));
  });

  it('passes over a word that blocks two others when that leaves too few', () => {
    // The first shares letters with the second and its sound with the third.
    const words: Said[] = [['لُوَز', 'sabb'], ['لَوْز', 'lōz'], ['صَبّ', 'ʂabb'], ...PLAIN.slice(2, 4)];
    for (let seed = 0; seed < 30; seed++)
      expect(ids(play(words, undefined, seed))).toEqual(SLOTS.slice(1, 5).sort());
  });

  it('leaves out a word with no romanization', () => {
    expect(play([...PLAIN.slice(0, 3), ['فِيل', '']])).toEqual({ missing: 1 });
  });
});

describe('the letters of an Arabic game of Pairs (#1914)', () => {
  const recorded = new Map(ALL_LETTERS.map((id) => [id, `${id}.mp3`]));
  const deal = (p: ArabicProgress, words: readonly Said[] = [], seed = 1, audio = recorded) =>
    dealGame(p, deck(words), seeded(seed), audio);
  const letters = (n: number) => player(SLOTS, ALL_LETTERS.slice(0, n));

  it('deals no letter, since none has a recording today', () => {
    expect(dealGame(player([]), [], seeded(1))).toEqual({ missing: 4 });
  });

  it('fills a game of fewer than six words with letters, keeping the words', () => {
    const got = ids(deal(player(SLOTS.slice(0, 2)), PLAIN.slice(0, 2))) as string[];
    expect(got).toHaveLength(6);
    expect(got.filter((id) => id.startsWith('letter:'))).toHaveLength(4);
    const full = ids(deal(player(SLOTS), PLAIN)) as string[];
    expect(full.filter((id) => id.startsWith('letter:'))).toEqual([]);
  });

  it('deals only letters you have met', () => {
    expect(ids(deal(letters(2)))).toEqual({ missing: 2 });
    const g = deal(player([], ['letter:beh', 'letter:dal', 'letter:noon', 'letter:feh']));
    expect(ids(g)).toEqual(['letter:beh', 'letter:dal', 'letter:feh', 'letter:noon']);
  });

  it('never deals two letters with a sound in common', () => {
    const clash = [
      ['letter:teh', 'letter:tah'],
      ['letter:theh', 'letter:seen'],
      ['letter:alef', 'letter:hamza'],
      ['letter:dal', 'letter:dad'],
      ['letter:zain', 'letter:thal'],
    ];
    for (let seed = 0; seed < 200; seed++) {
      const got = ids(deal(player([]), [], seed)) as string[];
      for (const two of clash) expect(two.filter((id) => got.includes(id)).length).toBeLessThan(2);
    }
  });
});
