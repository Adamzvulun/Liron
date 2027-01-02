import { describe, expect, it } from 'vitest';
import type { Item } from '../../../core/content/schema.ts';
import { WORD_CHAPTERS } from '../core/coreWords.ts';
import { seeded } from '../lesson/questions.ts';
import { LETTERS, LESSON_COUNT, LESSONS } from '../letters.ts';
import { NEW_PROGRESS, place, type ArabicProgress } from '../progress.ts';
import { REVIEW } from '../words.ts';
import { dealGame, soundKey, type Game } from './deal.ts';

// A stand-in deck. Its words go in the places of word-path words the letter lessons don't list,
// so they give the letters game nothing to ask.
const PATH = WORD_CHAPTERS.flatMap((c) => c.words).filter(
  (w) => w.deck.startsWith('pcav:') && !REVIEW.words.has(w.deck),
);
const SLOTS = PATH.map((w) => w.deck);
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
const short = (missing: number) => ({ missing, of: 'words' });
const play = (words: readonly Said[], p = player(SLOTS.slice(0, words.length)), seed = 1) =>
  dealGame(p, deck(words), seeded(seed));

describe('which words an Arabic game of Pairs deals (#1914)', () => {
  it('deals six of the words you have met, each with its recording, writing and meaning', () => {
    const g = play(PLAIN);
    expect(g).toMatchObject({ kind: 'words' });
    expect(ids(g)).toHaveLength(6);
    const bab = play(PLAIN.slice(0, 4));
    expect('pairs' in bab && bab.pairs.find((p) => p.id === SLOTS[0])).toEqual({
      id: SLOTS[0],
      audio: `deck/${SLOTS[0]}.mp3`,
      arabic: 'بَاب',
      latin: 'bāb',
      hebrew: expect.stringMatching(/[א-ת]/),
      meaning: PATH[0]?.gloss,
    });
  });

  it('deals five or four when you know that few, and says how many are missing under four', () => {
    expect(ids(play(PLAIN.slice(0, 5)))).toHaveLength(5);
    expect(ids(play(PLAIN.slice(0, 4)))).toHaveLength(4);
    expect(play(PLAIN.slice(0, 4))).toMatchObject({ kind: 'words' });
    expect(play(PLAIN.slice(0, 3))).toEqual(short(1));
    // Nothing at all: the letters come first, so they are what is missing.
    expect(play([])).toEqual({ missing: 4, of: 'letters' });
    expect(dealGame(NEW_PROGRESS, [], seeded(1))).toEqual({ missing: 4, of: 'letters' });
  });

  it('leaves out words not met, words with a letter you can’t read, and phrases', () => {
    expect(play(PLAIN, player(SLOTS.slice(0, 3)))).toEqual(short(1));
    const noBeh = ALL_LETTERS.filter((id) => id !== 'letter:beh');
    expect(ids(play(PLAIN.slice(0, 5), player(SLOTS, noBeh)))).toEqual(SLOTS.slice(1, 5).sort());
    const words: Said[] = [...PLAIN.slice(0, 3), ['صَبَاح الخَير', 'ṣabāḥ il-xēr']];
    expect(play(words)).toEqual(short(1));
  });

  it('counts the letters of the lessons a placed player was placed past', () => {
    const placed = place(player(SLOTS, []), LESSON_COUNT);
    expect(ids(play(PLAIN.slice(0, 4), placed))).toHaveLength(4);
    // Being placed meets no words: the other rooms say none either.
    expect(play(PLAIN, place(NEW_PROGRESS, LESSON_COUNT + 3))).toEqual({
      missing: 4,
      of: 'letters',
    });
  });

  it.each<[string, Said, Said]>([
    ['the same letters, other marks', ['لُوَز', 'lúwaz'], ['لَوْز', 'lōz']],
    ['spellings read as one (أ, ا)', ['أَب', 'ʔabb'], ['اِبّ', 'ʔibb']],
    ['the same sound, other letters', ['سَبّ', 'sabb'], ['صَبّ', 'ʂabb']],
    ['vowel length and stress', ['جَمَل', 'jámal'], ['جَمَال', 'jamāl']],
    ['ع and a catch', ['عَلَم', '3alam'], ['أَلَم', 'ʔalam']],
    ['ح and ه', ['حَبّ', 'ɧabb'], ['هَبّ', 'habb']],
    ['one of two ways to say it', ['قَلْب', 'qalb, ʔalb'], ['أَلْب', 'alb']],
    ['a doubled letter', ['سِتّ', 'sitt'], ['صِت', 'sit']],
    ['a final h', ['نَبِيه', 'nabih'], ['نَبِي', 'nabi']],
    ['e and i', ['بِن', 'bin'], ['بَيْن', 'ben']],
    ['o and u', ['دُم', 'dum'], ['دَوْم', 'dom']],
    ['a sound in brackets that may be left out', ['تَلَت', 'tál(a)t'], ['طَلْت', 'talt']],
    ['a bracketed sound that may be said', ['تَلَت', 'tál(a)t'], ['طَلَت', 'talat']],
    ['a second form in brackets', ['قَهْوَة', 'gahwa (ʔahwe)'], ['أَهْوَ', 'ahwi']],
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

  it('takes a bracketed letter or two as a note, not as a word of its own', () => {
    const words: Said[] = [['بَاب', 'bāb (m)'], ['دَم', 'damm (m)'], ...PLAIN.slice(2, 4)];
    expect(ids(play(words))).toHaveLength(4);
  });

  it('passes over a word that blocks two others when that leaves too few', () => {
    // The first shares letters with the second and its sound with the third.
    const words: Said[] = [['لُوَز', 'sabb'], ['لَوْز', 'lōz'], ['صَبّ', 'ʂabb'], ...PLAIN.slice(2, 4)];
    for (let seed = 0; seed < 30; seed++)
      expect(ids(play(words, undefined, seed))).toEqual(SLOTS.slice(1, 5).sort());
  });

  it('leaves out a word with no romanization', () => {
    expect(play([...PLAIN.slice(0, 3), ['فِيل', '']])).toEqual(short(1));
  });
});

describe('the letters of an Arabic game of Pairs (#1914)', () => {
  // Reviewed lesson words' places in the deck, one to a letter, with no romanization of ours.
  const LISTED = [...REVIEW.words].filter(([, w]) => !w.latin).map(([id]) => id);
  const STARTS = LETTERS.filter((l) => !['ا', 'ة', 'ى', 'لا'].includes(l.letter));
  /** A word that starts with each letter, said as the deck writes that letter. */
  const SAYS = 'btŧjɧxdđrzsšʂɖʈʐ3ɣfqklmnhwyʔ';
  const lessonDeck = STARTS.map((l, i) => item(LISTED[i] ?? '', [`${l.letter}ب`, `${SAYS[i]}ab`]));
  const deal = (p: ArabicProgress, items = lessonDeck, seed = 1) =>
    dealGame(p, items, seeded(seed));
  /** Met the cards of every lesson up to `n`. */
  const after = (n: number, words: readonly string[] = []) =>
    player(
      words,
      LETTERS.filter((l) => l.lesson <= n).map((l) => l.id),
    );
  const dealt = (g: Game) => ('pairs' in g ? g.pairs : []);

  it.each(LESSONS.map((l) => l.order))('deals letters after lesson %i', (n) => {
    for (let seed = 0; seed < 50; seed++) {
      const g = deal(after(n), lessonDeck, seed);
      expect(g).toMatchObject({ kind: 'letters' });
      expect(dealt(g)).toHaveLength(n === 1 ? 4 : 6);
      for (const p of dealt(g))
        expect(LETTERS.find((l) => l.id === p.id)?.lesson).toBeLessThanOrEqual(n);
    }
  });

  it('gives a letter its card, the word’s recording and writing, and what is true of both', () => {
    const beh = dealt(deal(after(1))).find((p) => p.id === 'letter:beh');
    expect(beh).toEqual({
      id: 'letter:beh',
      audio: `deck/${LISTED[0]}.mp3`,
      arabic: 'ب',
      latin: 'bab',
      hebrew: expect.stringMatching(/[א-ת]/),
      meaning: `bāʾ, as\u00a0in بب (${REVIEW.words.get(LISTED[0] ?? '')?.gloss.split(';')[0]})`,
    });
  });

  it('asks only what the Listen questions would: not alif, not long, not said as another', () => {
    const odd = [
      item(LISTED[0] ?? '', ['اب', 'ab']),
      item(LISTED[1] ?? '', ['بببببب' + 'ب', 'bab']),
      item(LISTED[2] ?? '', ['ثب', 'sāb']),
    ];
    expect(deal(after(8), odd)).toEqual({ missing: 4, of: 'letters' });
  });

  it('never deals a letter that could be taken for another’s recording', () => {
    // ث can be said s, and here س’s word is the only one to start so.
    const clash = [
      ['letter:teh', 'letter:tah'],
      ['letter:theh', 'letter:seen'],
      ['letter:hah', 'letter:heh'],
      ['letter:kaf', 'letter:qaf'],
      ['letter:dal', 'letter:dad'],
      ['letter:zain', 'letter:thal'],
    ];
    for (let seed = 0; seed < 200; seed++) {
      const got = dealt(deal(after(8), lessonDeck, seed)).map((p) => p.id);
      expect(got).toHaveLength(6);
      for (const two of clash) expect(two.filter((id) => got.includes(id)).length).toBeLessThan(2);
    }
  });

  it('keeps apart a letter and a word that starts with a sound it can be said with', () => {
    // ظ is said z: a word of ج that starts z can't sit beside it.
    const words = (['ظ', 'ج', 'ب', 'ن'] as const).map((c, i) =>
      item(LISTED[i] ?? '', [
        `${c}ب`,
        c === 'ج' ? 'zab' : c === 'ظ' ? 'ʐab' : c === 'ب' ? 'ba' : 'na',
      ]),
    );
    expect(deal(after(8), words)).toEqual({ missing: 1, of: 'letters' });
  });

  /** A lesson word for each letter of `words`, in order. */
  const lessonWords = (...words: Said[]) => words.map((w, i) => item(LISTED[i] ?? '', w));

  it('keeps apart two letters whose words really start with one sound', () => {
    // ض said as ز: not a sound either letter lists.
    const words = lessonWords(['ضب', 'ʐab'], ['زب', 'zab'], ['بب', 'bab'], ['نب', 'nab']);
    for (let seed = 0; seed < 30; seed++)
      expect(deal(after(8), words, seed)).toEqual({ missing: 1, of: 'letters' });
  });

  it('takes another of a letter’s words when one starts like another letter’s', () => {
    const words = lessonWords(
      ['ضب', 'ʐab'],
      ['ضد', 'ɖad'],
      ['زب', 'zab'],
      ['بب', 'bab'],
      ['نب', 'nab'],
    );
    for (let seed = 0; seed < 30; seed++) {
      // ض and ز share no listed sound, so all four fit by way of ضد.
      const got = dealt(deal(after(8), words, seed));
      expect(got.map((p) => p.latin).sort()).toEqual(['bab', 'nab', 'zab', 'ɖad']);
    }
  });

  it('deals five letters when only five have a word', () => {
    // Not ث, which is said as ت.
    const words = lessonDeck.slice(0, 6).filter((_, i) => i !== 2);
    expect(dealt(deal(after(8), words))).toHaveLength(5);
  });

  it('asks no letter with a word that has no romanization', () => {
    const words = lessonWords(['بب', 'bab'], ['نب', 'nab'], ['تب', 'tab'], ['يب', '']);
    expect(deal(after(1), words)).toEqual({ missing: 1, of: 'letters' });
  });

  it('deals words once six fit, and letters until then, never both', () => {
    const many = [...lessonDeck, ...deck(PLAIN)];
    const few = deal(after(8, SLOTS.slice(0, 5)), many);
    expect(few).toMatchObject({ kind: 'letters' });
    expect(dealt(few).every((p) => p.id.startsWith('letter:'))).toBe(true);
    const six = deal(after(8, SLOTS.slice(0, 8)), many);
    expect(six).toMatchObject({ kind: 'words' });
    expect(dealt(six).every((p) => p.id.startsWith('pcav:'))).toBe(true);
  });

  it('deals letters to a player the entrance test placed, from the lessons counted', () => {
    expect(deal(place(NEW_PROGRESS, 1))).toMatchObject({ kind: 'letters' });
    expect(dealt(deal(place(NEW_PROGRESS, LESSON_COUNT + 3)))).toHaveLength(6);
  });

  it('says how many letters are missing when the deck has no word for them', () => {
    expect(deal(after(1), lessonDeck.slice(0, 1))).toEqual({ missing: 3, of: 'letters' });
    expect(deal(after(8), [])).toEqual({ missing: 4, of: 'letters' });
  });
});
