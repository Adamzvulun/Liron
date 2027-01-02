import { describe, expect, it } from 'vitest';
import type { ReviewStatus } from '../../../core/subject.ts';
import {
  makeBlanks,
  parseSongItem,
  pickDue,
  songGrade,
  songItemId,
  songScore,
  songXp,
  sungBack,
  type Tries,
} from './review.ts';

// Made-up lines: no real lyrics live in git.
const SONG = ['بيت كبير جدا', 'قمر وشمس', 'نجمة بعيدة'];
const rand = () => 0.3;
const at = (days: number): ReviewStatus => ({
  due: new Date(Date.UTC(2027, 0, 10 + days)),
  phase: 'review',
  reps: 4,
  lapses: 0,
});

describe('song card ids', () => {
  it('round-trips, and refuses anything else', () => {
    expect(parseSongItem(songItemId('abcdefghijk', 12))).toEqual({
      video: 'abcdefghijk',
      line: 12,
    });
    for (const bad of [
      'song:short:1',
      'spell:abcdefghijk:1',
      'song:abcdefghijk:x',
      'song:abcdefghijk:1:2',
    ])
      expect(parseSongItem(bad)).toBeNull();
  });
});

describe('makeBlanks', () => {
  it('hides one word with 4 choices, the answer among them and no word twice', () => {
    const [b, ...rest] = makeBlanks(SONG[0] as string, SONG, 0, rand) ?? [];
    expect(rest).toEqual([]);
    expect(b?.choices).toHaveLength(4);
    expect(new Set(b?.choices).size).toBe(4);
    expect(b?.choices).toContain(b?.answer);
    expect(SONG[0]?.split(' ')[b?.at ?? -1]).toBe(b?.answer);
  });

  it('hides two words once the card is known', () => {
    const blanks = makeBlanks(SONG[0] as string, SONG, 3, rand) ?? [];
    expect(blanks).toHaveLength(2);
    expect(blanks[0]?.at).toBeLessThan(blanks[1]?.at ?? 0);
  });

  it('never hides a doubted word, and skips the line when only doubted ones are left', () => {
    // 'بيت كبير جدا': only the second word is sure.
    for (const r of [0.1, 0.5, 0.9]) {
      const blanks = makeBlanks(SONG[0] as string, SONG, 3, () => r, [0, 2]) ?? [];
      expect(blanks.map((b) => b.at)).toEqual([1]);
    }
    expect(makeBlanks(SONG[0] as string, SONG, 0, rand, [0, 1, 2])).toBeNull();
  });

  /** Which words are hidden, over several shuffles. */
  const hidden = (line: string, reps: number) =>
    [0.1, 0.5, 0.9].map((r) => makeBlanks(line, SONG, reps, () => r)?.map((b) => b.at));

  it('never hides a word the line shows again, in any spelling', () => {
    expect(hidden('ضوء قمر ضو', 0)).toEqual([[1], [1], [1]]);
  });

  it('still asks for one word when every word of the line comes twice', () => {
    for (const ats of hidden('نور ليل نور ليل', 3)) expect(ats).toHaveLength(1);
  });

  it('hides a second word only when three are sung once', () => {
    for (const ats of hidden('نور قمر نور بيت', 3)) expect(ats).toHaveLength(1);
  });

  it('skips a song with too few different words', () => {
    expect(makeBlanks('بيت كبير', ['بيت كبير'], 0, rand)).toBeNull();
    expect(makeBlanks('و', SONG, 0, rand)).toBeNull(); // no word of 2 letters
  });
});

describe('the wrong words beside the answer (#1856)', () => {
  /** The choices other than the answer, for a one-word line hidden from a made-up song. */
  const beside = (answer: string, others: string[], r = rand) =>
    makeBlanks(answer, [answer, others.join(' ')], 0, r)?.[0]
      ?.choices.filter((c) => c !== answer)
      .sort();

  it('are the song’s words with the same article and length, then the same first letter', () => {
    const near = ['قلم', 'قصر', 'قطف'];
    const far = ['شمس', 'مدرسة', 'القمر', 'يا', 'نافذة'];
    for (const r of [0.1, 0.5, 0.9])
      expect(beside('قمر', [...far, ...near], () => r)).toEqual([...near].sort());
    expect(beside('القمر', ['قلم', 'قصر', 'قطف', 'البيت', 'الورد', 'الباب'])).toEqual(
      ['البيت', 'الورد', 'الباب'].sort(),
    );
  });

  const plain = ['قلم', 'قصر', 'قطف'];
  const withArticle = ['الورد', 'البيت', 'الباب'];

  it.each([
    ['إلك', 'a hamza under the alef'],
    ['الك', 'the hamza left out'],
    ['إلكم'.normalize('NFD'), 'the hamza as a separate mark'],
    ['الككك', 'a stretched end'],
    ['الكـ', 'a tatweel after it'],
  ])('don’t take %s for a word with the article: %s', (answer) => {
    const others = ['الليل', 'القمر', 'الحب', ...plain];
    expect(beside(answer, others)).toEqual([...plain].sort());
  });

  it.each([
    ['الحب', 'as it is'],
    ['اَلْحُب', 'with vowel marks'],
    ['الـحب', 'with a tatweel'],
    ['ااالحب', 'with a stretched alef'],
    ['ٱلحب', 'with a wasla'],
  ])('take %s for a word with the article: %s', (answer) => {
    expect(beside(answer, [...plain, ...withArticle])).toEqual([...withArticle].sort());
  });

  it('read the first letter after the article', () => {
    const same = ['القلم', 'القصر', 'القطف'];
    expect(beside('القمر', [...withArticle, ...same])).toEqual([...same].sort());
  });

  it('read the first letter of a word like الك from its alef', () => {
    const alef = ['اسم', 'انا', 'امل'];
    expect(beside('الك', ['كرم', 'كلب', 'كنز', ...alef])).toEqual([...alef].sort());
  });

  it.each([
    ['a final alef written ى', 'رمى', 'رما'],
    ['a final ه sung as an a', 'كله', 'كلا'],
    ['a final و sung as an a', 'كلو', 'كلا'],
    ['a stretched spelling', 'حبيبي', 'حبيييبي'],
    ['ئ sung as ي', 'دائما', 'دايما'],
    ['ؤ sung as و', 'مؤمن', 'مومن'],
    ['ق sung as a hamza', 'قلبي', 'ألبي'],
    ['ق written as a bare hamza', 'قلبي', 'ءلبي'],
    ['a dropped hamza after ي', 'شيء', 'شي'],
    ['a dropped hamza after و', 'ضوء', 'ضو'],
    ['ث sung as ت', 'كثير', 'كتير'],
    ['ث sung as س', 'مثلا', 'مسلا'],
    ['ذ sung as د', 'ذهب', 'دهب'],
    ['ذ sung as ز', 'إذا', 'إزا'],
    ['ظ sung as ض', 'ظهر', 'ضهر'],
    ['ظ sung as ز', 'ظالم', 'زالم'],
  ])('never stand for the answer’s own sound: %s', (_, answer, again) => {
    const picked = beside(answer, [again, 'بيت', 'ورد', 'نجمة']);
    expect(picked).toEqual(['بيت', 'ورد', 'نجمة'].sort());
  });

  it('never repeat a word of the line or each other in a second spelling', () => {
    const blanks = makeBlanks('رمى حجر', ['رما بيت كله كلو ورد'], 0, () => 0.9);
    const picked = blanks?.[0]?.choices.filter((c) => c !== blanks[0]?.answer) ?? [];
    expect(picked.sort()).toEqual(['بيت', 'كله', 'ورد'].sort());
  });

  it('take turns when they are equally near', () => {
    const tied = ['قلم', 'قصر', 'قطف', 'قفل', 'قرد'];
    const seen = new Set([0.1, 0.5, 0.9].flatMap((r) => beside('قمر', tied, () => r) ?? []));
    expect(seen.size).toBeGreaterThan(3);
  });
});

describe('grading', () => {
  it('takes the worst blank: first try Good, second Hard, otherwise Again', () => {
    expect(songGrade([1])).toBe('good');
    expect(songGrade([1, 2])).toBe('hard');
    expect(songGrade([2, null])).toBe('again');
    expect(songGrade([2, 1])).toBe('hard'); // the worst, not the last
    expect(songScore([1, null])).toBe(0.5);
  });
});

describe('pickDue', () => {
  it('takes new and due cards, most overdue first, new last, and leaves the rest', () => {
    const status = new Map([
      ['a', at(-1)],
      ['b', at(-5)],
      ['c', at(5)],
    ]);
    expect(pickDue(['a', 'b', 'c', 'd', 'e'], status, new Date(Date.UTC(2027, 0, 10)))).toEqual([
      'b',
      'a',
      'd',
      'e',
    ]);
    // Due this very moment counts, and order doesn't hang on the order kept.
    expect(pickDue(['c', 'd', 'a', 'b'], status, status.get('c')?.due as Date)).toEqual([
      'b',
      'a',
      'c',
      'd',
    ]);
  });
});

describe('Sing it back’s XP, with combos (#570)', () => {
  // R: right first time, S: on the second try, M: missed.
  const cards = (run: string): Tries[][] =>
    [...run].map((c) => [c === 'R' ? 1 : c === 'S' ? 2 : null]);

  it('counts a card only when every blank was right, on either try', () => {
    expect([[1], [2], [1, 2], [null], [1, null]].map((t) => sungBack(t as Tries[]))).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it.each([
    ['an empty round', '', 0],
    ['4 a card, on either try', 'RSM', 8],
    ['the combo at five', 'RSRSR', 22],
    ['a miss breaks the run', 'RRRRMRRRR', 32],
    ['at most three combos', 'R'.repeat(25), 106],
  ])('%s', (_, run, xp) => {
    expect(songXp(cards(run))).toBe(xp);
  });
});
