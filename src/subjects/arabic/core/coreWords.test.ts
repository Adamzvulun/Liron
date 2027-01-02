import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { reportWordTrial } from './report.ts';
import type { Item } from '../../../core/content/schema.ts';
import { seeded } from '../lesson/questions.ts';
import { applyWordSession, NEW_PROGRESS, parseProgress, wordsOpen } from '../progress.ts';
import makFile from '../../../../content/arabic/maknuune-words.json' with { type: 'json' };
import voicedFile from '../../../../content/arabic/maknuune-voiced.json' with { type: 'json' };
import { OWN_SENTENCES } from './ownSentences.ts';
import {
  byRoot,
  coreWordsFrom,
  loadOwnSentences,
  NEW_PER_SESSION,
  pickSession,
  reachedWords,
  sameChapter,
  SESSION_WORDS,
  WORD_CHAPTERS,
  wordQuestions,
  type CoreWord,
} from './coreWords.ts';
import { WORD_KINDS, WORD_TWINS } from './wordKinds.ts';

const item = (id: string, arabic: string, pronunciation: string, english = 'x'): Item => ({
  id,
  subject: 'arabic',
  type: 'vocab',
  data: { arabic, pronunciation, english },
  media: [{ kind: 'audio', store: 'private', path: `deck/${id}.mp3` }],
  tags: [],
});

/** A stand-in deck: every listed word, plus the sentences the list points at. */
const deck = (): Item[] =>
  WORD_CHAPTERS.flatMap((c) =>
    c.words.flatMap((w, i) => [
      item(w.deck, `كلمة${c.chapter}x${i}`, `kilma${i}`),
      ...(w.sentence ? [item(w.sentence, 'جملة طويلة هون.', 'jumla', 'A sentence.')] : []),
    ]),
  );

describe('the word path (#160)', () => {
  it('gives a word that shares its root with a Hebrew word that Hebrew word (ADR 0002)', () => {
    const words = coreWordsFrom(deck()).flat();
    expect(words.find((w) => w.deck === 'pcav:0686')?.kin).toMatchObject({ hebrew: 'בית' });
    expect(words.find((w) => w.deck === 'pcav:4751')?.kin).toBeUndefined();
  });

  it('builds every chapter from the deck, with our gloss and the sentence when there is one', () => {
    const chapters = coreWordsFrom(deck(), OWN_SENTENCES);
    expect(chapters.map((c) => c.length)).toEqual(WORD_CHAPTERS.map((c) => c.words.length));
    const first = chapters[0]?.[0];
    expect(first).toMatchObject({ deck: 'pcav:4751', itemId: 'word:pcav:4751', meaning: 'yes' });
    expect(first?.sentence).toMatchObject({ english: 'A sentence.' });
    expect(chapters.flat().filter((w) => w.sentence).length).toBe(
      WORD_CHAPTERS.flatMap((c) => c.words).filter((w) => w.sentence).length,
    );
  });

  it('leaves out words the deck lacks', () => {
    const chapters = coreWordsFrom(
      deck().filter((i) => i.id !== 'pcav:4751'),
      OWN_SENTENCES,
    );
    expect(chapters[0]).toHaveLength(29);
  });

  it('cleans the deck’s blanks and tags', () => {
    const chapters = coreWordsFrom([item('pcav:3970', '__ واحد [m.]', '__ wāɧad [m.]')]);
    expect(chapters[2]?.[0]).toMatchObject({ arabic: 'واحد', latin: 'wāɧad' });
  });
});

describe('our own sentences (#164)', () => {
  const words = WORD_CHAPTERS.flatMap((c) => c.words).filter((w) => !w.deck.startsWith('mak:'));

  it('only for path words the deck has no sentence for', () => {
    const lacking = new Set(
      WORD_CHAPTERS.flatMap((c) => c.words)
        .filter((w) => !w.sentence)
        .map((w) => w.deck),
    );
    expect(OWN_SENTENCES.size).toBeGreaterThan(0);
    for (const word of OWN_SENTENCES.keys()) expect(lacking.has(word), word).toBe(true);
  });

  it('cover every path word that lacks a deck sentence', () => {
    for (const w of words.filter((x) => !x.sentence)) {
      expect(OWN_SENTENCES.has(w.deck), w.deck).toBe(true);
    }
  });

  it('give the word its sentence, text only, and leave deck sentences alone', () => {
    const all = coreWordsFrom(deck(), OWN_SENTENCES).flat();
    const yes = all.find((w) => w.deck === 'pcav:4751');
    expect(yes?.written).toBeUndefined();
    const welcome = all.find((w) => w.deck === 'pcav:4758');
    expect(welcome?.sentence).toBeUndefined();
    expect(welcome?.written).toMatchObject({ latin: 'šúkran! — 3áfwan.' });
    expect(welcome?.written?.hebrew).toMatch(/[א-ת]/);
    expect(all.filter((w) => w.written)).toHaveLength(OWN_SENTENCES.size);
  });

  it('give a Maknuune word its sentence too (#818)', () => {
    const all = coreWordsFrom(deck(), OWN_SENTENCES).flat();
    const people = all.find((w) => w.deck === 'mak:33748');
    expect(people?.written).toMatchObject({ latin: 'fī ktīr nās hān.' });
    expect(
      coreWordsFrom(deck())
        .flat()
        .find((w) => w.deck === 'mak:33748')?.written,
    ).toBeUndefined();
  });

  it('load on demand, and without them no word is written (#137)', async () => {
    expect(await loadOwnSentences()).toBe(OWN_SENTENCES);
    expect(
      coreWordsFrom(deck())
        .flat()
        .filter((w) => w.written),
    ).toHaveLength(0);
  });
});

describe('a word session', () => {
  const chapters = coreWordsFrom(deck(), OWN_SENTENCES);
  const ids = (ws: readonly CoreWord[]) => ws.map((w) => w.deck);

  it('starts with the chapter’s first 5 words, in teaching order', () => {
    const s = pickSession(chapters, 1, new Set(), new Set(), seeded(1));
    expect(ids(s.fresh)).toEqual(ids(chapters[0]?.slice(0, NEW_PER_SESSION) ?? []));
    expect(s.words).toHaveLength(NEW_PER_SESSION);
  });

  it('puts due words first, then new ones, then fills with words you know', () => {
    const ch1 = chapters[0] ?? [];
    const met = new Set(ids(ch1.slice(0, 20)));
    const due = new Set(ch1.slice(0, 3).map((w) => w.itemId));
    const s = pickSession(chapters, 2, met, due, seeded(2));
    expect(s.words).toHaveLength(SESSION_WORDS);
    // Chapter 1 still has 10 words you haven't met: they come first (review, 2026-11-15).
    expect(ids(s.fresh)).toEqual(ids(ch1.slice(20, 25)));
    for (const w of ch1.slice(0, 3)) expect(ids(s.words)).toContain(w.deck);
    // Words from chapters you haven't reached never come.
    expect(s.words.every((w) => w.chapter <= 2)).toBe(true);
    expect(new Set(ids(s.words)).size).toBe(s.words.length);
  });

  it('brings your chapter’s new words once every earlier word is met', () => {
    const met = new Set(ids(chapters[0] ?? []));
    const s = pickSession(chapters, 2, met, new Set(), seeded(4));
    expect(ids(s.fresh)).toEqual(ids(chapters[1]?.slice(0, 5) ?? []));
  });

  it('asks each word once, taking turns, with 4 different choices including the answer', () => {
    const words = chapters[0]?.slice(0, 9) ?? [];
    const qs = wordQuestions(words, chapters.flat(), seeded(3));
    expect(qs.map((q) => q.kind)).toEqual([
      'listen',
      'read',
      'recall',
      'listen',
      'read',
      'recall',
      'listen',
      'read',
      'recall',
    ]);
    for (const q of qs) {
      expect(q.choices).toHaveLength(4);
      expect(new Set(q.choices).size).toBe(4);
      expect(q.choices).toContain(q.answer);
      expect(q.answer).toBe(q.kind === 'recall' ? q.word.arabic : q.word.meaning);
    }
  });

  it('never offers a second word for the same thing as a wrong choice', () => {
    const [a, b, c, d, e] = chapters[0] ?? [];
    if (!a || !b || !c || !d || !e) throw new Error('chapter 1 is short');
    // Two words for one thing, in a pool so small the twin would surely be picked.
    const twin = { ...b, meaning: a.meaning };
    const pool = [a, twin, c, d, e];
    for (let s = 0; s < 10; s++) {
      // The third word is asked as recall: pick the Arabic.
      for (const q of wordQuestions([c, twin, a], pool, seeded(s))) {
        expect(q.choices).toHaveLength(4);
        const other = q.word === a ? twin : q.word === twin ? a : null;
        if (!other) continue;
        const wrong = q.choices.filter((x) => x !== q.answer);
        expect(wrong).not.toContain(other.arabic);
        expect(wrong).not.toContain(other.meaning);
      }
    }
  });

  it('never offers a word with the same Arabic as a wrong choice, marks or not', () => {
    const [a, b, c, d, e] = chapters[0] ?? [];
    if (!a || !b || !c || !d || !e) throw new Error('chapter 1 is short');
    // Same letters as a, another meaning; one twin with a vowel mark added.
    const twin = { ...b, arabic: a.arabic };
    const marked = { ...c, arabic: `${a.arabic}\u064e` };
    const pool = [a, twin, marked, d, e];
    for (let s = 0; s < 10; s++) {
      for (const q of wordQuestions([a, twin, marked], pool, seeded(s))) {
        const wrong = q.choices.filter((x) => x !== q.answer);
        for (const other of [a, twin, marked].filter((w) => w !== q.word)) {
          expect(wrong).not.toContain(other.meaning);
          expect(wrong).not.toContain(other.arabic);
        }
      }
    }
  });
});

describe('wrong answers near the right one (#1855)', () => {
  const chapters = coreWordsFrom(deck());
  const all = chapters.flat();
  const byDeck = new Map(all.map((w) => [w.deck, w]));
  const word = (deck: string): CoreWord => {
    const w = byDeck.get(deck);
    if (!w) throw new Error(`no ${deck}`);
    return w;
  };
  // `?.`: on the old code there are no kinds, and a test must fail at its expect, not crash.
  const kind = (w: CoreWord | undefined) => WORD_KINDS?.get(w?.deck ?? '');
  /** The words behind a Read question’s wrong meanings, over many rounds. */
  const wrongs = (w: CoreWord, pool: readonly CoreWord[], score?: typeof sameChapter) =>
    Array.from({ length: 40 }, (_, s) => {
      const [q] = wordQuestions([w], pool, seeded(s), ['read'], score);
      return (q?.choices ?? [])
        .filter((c) => c !== q?.answer)
        .map((c) => pool.find((x) => x.meaning === c));
    });

  it.each([
    ['number', 'pcav:3970'],
    ['day of the week', 'pcav:4114'],
    ['month', 'pcav:4130'],
    ['family', 'pcav:0080'],
    ['verb', 'pcav:0951'],
  ])('stands three of its own kind beside a %s', (name, deck) => {
    for (const three of wrongs(word(deck), all))
      expect(three.map(kind)).toEqual([name, name, name]);
  });

  it('never puts near-twins side by side, beside the answer or beside each other', () => {
    const [evening, tonight] = [word('pcav:4084'), word('pcav:4099')];
    const others = all.filter((w) => kind(w) === 'when').slice(0, 12);
    const pool = [...new Set([evening, tonight, ...others])];
    for (const three of wrongs(evening, pool)) expect(three).not.toContain(tonight);
    const third = pool.find((w) => w !== evening && w !== tonight) as CoreWord;
    for (const three of wrongs(third, pool))
      expect(three.filter((w) => w === evening || w === tonight).length).toBeLessThan(2);
  });

  it('takes a shared sense, brackets aside, for the same meaning', () => {
    const numbers = all.filter((w) => kind(w) === 'number').slice(0, 7);
    const [a, b, c, ...rest] = numbers as [CoreWord, CoreWord, CoreWord, ...CoreWord[]];
    const army = { ...a, meaning: 'army' };
    const military = { ...b, meaning: 'army; the military' };
    const bracket = { ...c, meaning: 'army (the troops)' };
    const comma = { ...(rest.pop() as CoreWord), meaning: 'troops, army' };
    for (const three of wrongs(army, [army, military, bracket, comma, ...rest])) {
      expect(three).toHaveLength(3);
      expect(three).not.toContain(military);
      expect(three).not.toContain(bracket);
      expect(three).not.toContain(comma);
    }
  });

  it('puts a look-alike beside the answer in Arabic, and makes the other two a pair too', () => {
    const five = all.filter((w) => kind(w) === 'number').slice(0, 6);
    const spelled = ['سبعة', 'سبعين', 'تلت', 'تلتين', 'دوز', 'دوزين'];
    const pool = five.map((w, i) => ({ ...w, chapter: 1, arabic: spelled[i] as string }));
    for (let s = 0; s < 40; s++) {
      const [q] = wordQuestions([pool[0] as CoreWord], pool, seeded(s), ['recall']);
      expect(q?.choices).toContain('سبعين');
      const rest = q?.choices.filter((c) => c !== 'سبعة' && c !== 'سبعين') ?? [];
      expect(rest.map((c) => c.slice(0, 2))).toEqual([rest[0]?.slice(0, 2), rest[0]?.slice(0, 2)]);
    }
  });

  it('draws no wrong answer from a chapter you haven’t reached', () => {
    const asked = [all.find((w) => w.chapter === 2) as CoreWord];
    expect(new Set(reachedWords(chapters, 4, asked).map((w) => w.chapter))).toEqual(
      new Set([1, 2, 3, 4]),
    );
    expect(reachedWords(chapters, 1, asked)).toEqual(chapters.slice(0, 2).flat());
  });

  it('keeps the monthly check to the chapter alone, whatever the kind', () => {
    const one = word('pcav:3970');
    const seen = wrongs(one, all, sameChapter).flat();
    expect(seen.every((w) => w?.chapter === one.chapter)).toBe(true);
    expect(seen.some((w) => kind(w) !== 'number')).toBe(true);
  });
});

describe('each rule for the wrong answers, by itself (#1855)', () => {
  const all = coreWordsFrom(deck()).flat();
  const made: CoreWord[] = [];
  /** A meaning no other shares: no comma, which would split it into senses. */
  const named = (kind: string, at: number) => `${kind.replace(',', '')} ${at}`;
  /** A word of one kind, moved to a chapter and respelled: a new one each time in a test. */
  const make = (kind: string, chapter = 1, patch: Partial<CoreWord> = {}): CoreWord => {
    const w = all.find(
      (x) =>
        WORD_KINDS.get(x.deck) === kind &&
        !made.some((m) => m.deck === x.deck || WORD_TWINS.get(m.deck)?.has(x.deck)),
    );
    if (!w) throw new Error(`no ${kind} left`);
    const word = { ...w, chapter, meaning: named(kind, made.length), root: undefined, ...patch };
    made.push(word);
    return word;
  };
  beforeEach(() => void made.splice(0));
  /** What stands beside the first word, by seed: the wrong words’ choices. */
  const beside = (pool: CoreWord[], ask: 'read' | 'recall' = 'read') =>
    Array.from({ length: 40 }, (_, s) => {
      const [q] = wordQuestions([pool[0] as CoreWord], pool, seeded(s), [ask]);
      return (q?.choices ?? []).filter((c) => c !== q?.answer).sort();
    });
  const meanings = (words: CoreWord[]) => words.map((w) => w.meaning).sort();
  const filler = (n: number, kind = 'animal', chapter = 1) =>
    Array.from({ length: n }, () => make(kind, chapter));

  it('takes its own kind from the same chapter before an earlier one', () => {
    const here = [make('verb', 2), make('verb', 2), make('verb', 2)];
    const pool = [make('verb', 2), ...here, make('verb'), make('verb'), make('verb')];
    for (const three of beside(pool)) expect(three).toEqual(meanings(here));
  });

  it('takes its own kind from an earlier chapter before a neighbor from this one', () => {
    const own = [make('number'), make('number'), make('number')];
    const near = [1, 2, 3].map(() => make('ordinal number', 2));
    for (const three of beside([make('number', 2), ...own, ...near]))
      expect(three).toEqual(meanings(own));
  });

  const groups = [
    ['number', 'ordinal number'],
    ['question', 'sentence', 'greeting or set phrase'],
    ['day of the week', 'month', 'when', 'length of time'],
    ['food', 'fruit, vegetable or spice', 'drink'],
    ['job', 'person', 'family'],
    ['color', 'adjective'],
  ];
  it.each(groups.flatMap((g) => g.flatMap((a) => g.filter((b) => b !== a).map((b) => [a, b]))))(
    'with no other %s, stands %s beside it',
    (a = '', b = '') => {
      const near = [make(b), make(b), make(b)];
      for (const three of beside([make(a, 2), ...near, ...filler(4, 'animal', 2)]))
        expect(three).toEqual(meanings(near));
    },
  );

  it.each([
    ['capitals', 'Army', 'army'],
    ['a closing mark', 'army!', 'army'],
    ['nothing but the same note', '(said)', '(said)'],
  ])('takes two glosses apart only in %s for one', (_, a, b) => {
    const pool = [make('verb', 1, { meaning: a }), make('verb', 1, { meaning: b }), ...filler(4)];
    for (const three of beside(pool)) {
      expect(three).toHaveLength(3);
      expect(three).not.toContain(b);
    }
  });

  it('keeps words apart whose notes differ', () => {
    const pool = ['you (to a man)', 'you (to a woman)', 'we', 'they'].map((meaning) =>
      make('verb', 1, { meaning }),
    );
    for (const three of beside(pool)) expect(three).toContain('you (to a woman)');
  });

  it('does not take two different notes for the same meaning', () => {
    const notes = ['(a)', '(b)', '(c)', '(d)'].map((meaning) => make('verb', 1, { meaning }));
    for (const three of beside(notes)) expect(three).toHaveLength(3);
  });

  it('never shows one spelling twice, and no empty choice', () => {
    const pool = [
      make('verb', 1, { arabic: 'سبعة' }),
      make('verb', 1, { arabic: 'منديل' }),
      make('verb', 1, { arabic: 'منديل' }),
      make('verb', 1, { arabic: '' }),
      make('verb', 1, { arabic: 'قطار' }),
      make('verb', 1, { arabic: 'خيمة' }),
    ];
    for (const three of beside(pool, 'recall'))
      expect(three).toEqual(['خيمة', 'قطار', 'منديل'].sort());
  });

  const unrelated = ['منديل', 'خيمة', 'قطار', 'ثعلب', 'صندوق', 'فنجان'];
  const spelled = (answer: string, other: string, patch: Partial<CoreWord> = {}) => [
    make('verb', 1, { arabic: answer, ...patch }),
    make('verb', 1, { arabic: other, ...patch }),
    ...unrelated.map((arabic) => make('verb', 1, { arabic })),
  ];

  it.each([
    ['the same start', 'مكتبة', 'مكرونه', {}],
    ['the same start under its marks and article', 'الْمَكتبة', 'مكرونه', {}],
    ['one letter apart', 'تلت', 'بلت', {}],
    ['two letters apart in longer words', 'سفينة', 'دفينه', {}],
    ['the same root', 'استكتب', 'مكاتيب', { root: 'ك.ت.ب' }],
  ])('puts a word with %s beside the answer in Arabic', (_, answer, other, patch) => {
    for (const three of beside(spelled(answer, other, patch), 'recall'))
      expect(three).toContain(other);
  });

  it('asks more of short words: two letters apart is not alike', () => {
    const seen = beside(spelled('تلت', 'بلح'), 'recall');
    expect(seen.some((three) => !three.includes('بلح'))).toBe(true);
  });

  it('looks for look-alikes only when the choices are in Arabic', () => {
    const pool = spelled('مكتبة', 'مكرونه');
    const other = pool[1]?.meaning ?? '';
    expect(beside(pool).some((three) => !three.includes(other))).toBe(true);
  });

  it('does not let a look-alike from an earlier chapter jump ahead', () => {
    const here = unrelated.slice(0, 3).map((arabic) => make('verb', 2, { arabic }));
    const pool = [
      make('verb', 2, { arabic: 'مكتبة' }),
      ...here,
      make('verb', 1, { arabic: 'مكرونه' }),
    ];
    for (const three of beside(pool, 'recall')) expect(three).not.toContain('مكرونه');
  });

  it('pairs the other two only when a look-alike stands beside the answer', () => {
    // Three pairs, none like the answer: some round takes one of each.
    const pairs = ['دوز', 'دوزين', 'خيمة', 'خيمتين', 'قطار', 'قطارين'];
    const pool = ['سبعة', ...pairs].map((arabic) => make('verb', 1, { arabic }));
    const apart = (three: string[]) => new Set(three.map((c) => c.slice(0, 2))).size === 3;
    expect(beside(pool, 'recall').some(apart)).toBe(true);
  });
});

describe('the word path’s gate', () => {
  const guest = { ...NEW_PROGRESS, guest: true };

  it('opens once you are a guest of the house', () => {
    expect(wordsOpen(NEW_PROGRESS)).toBe(false);
    expect(wordsOpen(guest)).toBe(true);
  });

  it('passes a chapter at 90% in two sessions, the second on a later day', () => {
    const a = applyWordSession(guest, 0.95, ['pcav:4751'], 10, '2026-11-10');
    expect(a.passed).toBe(false);
    const same = applyWordSession(a.next, 0.95, [], 10, '2026-11-10');
    expect(same).toMatchObject({ passed: false, sameDay: true });
    const b = applyWordSession(a.next, 0.92, ['pcav:4753'], 10, '2026-11-11');
    expect(b.passed).toBe(true);
    expect(b.next.words).toMatchObject({ chapter: 2, streak: 0, met: ['pcav:4751', 'pcav:4753'] });
    expect(applyWordSession(a.next, 0.5, [], 10, '2026-11-11').next.words.streak).toBe(0);
  });

  it('waits for every word of the chapter to be met before it passes (review, 2026-11-15)', () => {
    const a = applyWordSession(guest, 0.95, ['pcav:4751'], 10, '2026-11-10', false);
    const b = applyWordSession(a.next, 0.95, ['pcav:4753'], 10, '2026-11-11', false);
    expect(b).toMatchObject({ passed: false, next: { words: { chapter: 1, streak: 2 } } });
    // The session that meets the last of them passes, the good days already behind it.
    // A third good day, still not all met: the streak stays at 2, which a reload keeps
    // (more would read back as 0) (review, 2026-11-19).
    const more = applyWordSession(b.next, 0.95, [], 10, '2026-11-12', false);
    expect(more.next.words.streak).toBe(2);
    expect(parseProgress(JSON.parse(JSON.stringify(more.next))).words.streak).toBe(2);
    const c = applyWordSession(more.next, 0.95, ['pcav:4755'], 10, '2026-11-13', true);
    expect(c).toMatchObject({ passed: true, next: { words: { chapter: 2 } } });
  });

  it('ends after the last chapter, and reads old saves without a word path', () => {
    const last = { ...guest, words: { ...guest.words, chapter: 10, streak: 1, passDay: 'x' } };
    const r = applyWordSession(last, 1, [], 10, '2026-11-12');
    expect(r.next.words).toMatchObject({ chapter: 10, done: true });
    expect(parseProgress({ lesson: 3 }).words).toEqual(NEW_PROGRESS.words);
  });
});

describe('a regular’s trial (review, 2026-11-15)', () => {
  it('gives review cards only to the words you have met', async () => {
    const saveSession = vi.fn().mockResolvedValue(undefined);
    const api = { saveSession } as unknown as SubjectApi;
    const words = (coreWordsFrom(deck(), OWN_SENTENCES)[0] ?? []).slice(0, 4);
    const answers = wordQuestions(words, words, seeded(5)).map((question) => ({
      question,
      right: true,
    }));
    const met = new Set(words.slice(0, 2).map((w) => w.deck));
    await reportWordTrial(api, NEW_PROGRESS, answers, { road: 2, xp: 50, passed: true }, 60, met);
    const report = saveSession.mock.calls[0]?.[0];
    expect(report.reviews.map((r: { itemId: string }) => r.itemId).sort()).toEqual(
      words
        .slice(0, 2)
        .map((w) => w.itemId)
        .sort(),
    );
    // Every answer still rates you, and the trial still pays.
    expect(report.results).toHaveLength(4);
    expect(report.events).toContainEqual({ kind: 'trial-2' });
  });
});

describe('the Maknuune chapters (#779, ADR 0065)', () => {
  const mak = WORD_CHAPTERS.filter((c) => c.words.every((w) => w.deck.startsWith('mak:')));
  const makIds = mak.flatMap((c) => c.words.map((w) => w.deck));

  it('follow the deck’s 113, 30 voiced words each, the last one shorter', () => {
    expect(mak.length).toBeGreaterThan(0);
    expect(mak[0]?.chapter).toBe(114);
    expect(WORD_CHAPTERS.map((c) => c.chapter)).toEqual(WORD_CHAPTERS.map((_, i) => i + 1));
    for (const c of mak.slice(0, -1)) expect(c.words).toHaveLength(30);
    expect(mak.at(-1)?.words.length).toBeLessThanOrEqual(30);
    const voiced = new Set(voicedFile.ids.map((i) => `mak:${i}`));
    expect(makIds.every((id) => voiced.has(id))).toBe(true);
    expect(makIds).toHaveLength(voicedFile.ids.length);
  });

  it('give a word its Latin, Hebrew and a voice from /audio/, and no sentence', () => {
    const w = coreWordsFrom([])
      .flat()
      .find((x) => x.deck === makIds[0]);
    const src = makFile.words.find((x) => `mak:${x.id}` === makIds[0]);
    expect(w).toMatchObject({ itemId: `word:${makIds[0]}`, chapter: 114, arabic: src?.lemma });
    expect(w?.audio).toBe(`/audio/words/${src?.id}.mp3`);
    expect(w?.latin).not.toBe('');
    expect(w?.hebrew).toMatch(/[א-ת]/);
    expect(w?.sentence).toBeUndefined();
  });

  it('space Maknuune’s glosses after a semicolon (“busy; occupied”)', () => {
    const glosses = WORD_CHAPTERS.flatMap((c) => c.words)
      .filter((w) => w.deck.startsWith('mak:'))
      .map((w) => w.gloss);
    expect(glosses.filter((g) => /;\S/.test(g))).toEqual([]);
  });

  it('skip a word the player’s deck spells the same, vowel marks ignored', () => {
    const first = makFile.words.find((x) => `mak:${x.id}` === makIds[0]);
    const lemma = first?.lemma ?? '';
    const marked = lemma.replace(/(\p{Script=Arabic})/u, '$1\u064E');
    // a deck word with other marks on the same letters
    const items = [item('pcav:4751', marked, 'x')];
    const has = (list: CoreWord[][]) => list.flat().some((x) => x.deck === makIds[0]);
    expect(has(coreWordsFrom([]))).toBe(true);
    expect(has(coreWordsFrom(items))).toBe(false);
    expect(has(coreWordsFrom([item('pcav:4751', lemma + 'ن', 'x')]))).toBe(true);
  });
});

describe('roots (#781)', () => {
  const rooted = makFile.words.find((x) => x.root !== 'NTWS' && voicedFile.ids.includes(x.id));
  const loan = makFile.words.find((x) => x.root === 'NTWS' && voicedFile.ids.includes(x.id));
  const deckWord = (list: CoreWord[][]) => list.flat().find((x) => x.deck === 'pcav:4751');

  it('give a Maknuune word its own root, and a loanword none', () => {
    const all = coreWordsFrom([]).flat();
    expect(all.find((x) => x.deck === `mak:${rooted?.id}`)?.root).toBe(rooted?.root);
    expect(all.find((x) => x.deck === `mak:${loan?.id}`)?.root).toBeUndefined();
  });

  it('give a deck word the root of the lemma spelled alike, vowel marks ignored', () => {
    const lemma = rooted?.lemma ?? '';
    const marked = lemma.replace(/(\p{Script=Arabic})/u, '$1\u064E');
    expect(deckWord(coreWordsFrom([item('pcav:4751', marked, 'x')]))?.root).toBe(rooted?.root);
    expect(deckWord(coreWordsFrom([item('pcav:4751', 'ججججج', 'x')]))?.root).toBeUndefined();
  });

  it('group only the words met, by root', () => {
    const words = coreWordsFrom([])
      .flat()
      .filter((x) => x.root);
    // a root two words share, and one word of another root
    const a = words.find((x) => words.some((y) => y !== x && y.root === x.root));
    const twin = words.find((x) => x !== a && x.root === a?.root);
    const b = words.find((x) => x.root !== a?.root);
    const met = new Set([a?.deck, b?.deck, twin?.deck].filter((d): d is string => !!d));
    const groups = byRoot(words, met);
    expect([...groups.values()].flat().every((w) => met.has(w.deck))).toBe(true);
    expect([...groups.values()].flat()).toHaveLength(met.size);
    expect(twin).toBeDefined();
    expect(groups.get(a?.root ?? '')).toHaveLength(2);
  });
});
