import { describe, expect, it } from 'vitest';
import pack from '../../../../content/arabic/phrases.json' with { type: 'json' };
import type { Item } from '../../../core/content/schema.ts';
import { seeded } from '../lesson/questions.ts';
import { NEW_PROGRESS, parseProgress } from '../progress.ts';
import { dropGroups, latinToHebrew } from './hebrew.ts';
import { PHRASE_SETS, phrasesOf, understandQuestions } from './sets.ts';
import { judge } from './understood.ts';

const he = (s: string) => s.normalize('NFC');

describe('the Hebrew bridge for phrases (#45)', () => {
  it('writes the deck’s Latin in Hebrew letters with niqqud', () => {
    expect(latinToHebrew('tamām')).toBe(he('תַמַאם'));
    expect(latinToHebrew('kēf ɧālak?')).toBe(he('כֵּיף חַאלַכּ?'));
    expect(latinToHebrew('ʂabāɧ ilxēr!')).toBe(he('צַבַּאח אִלחֵ׳יר!'));
  });

  it('doubles with a dagesh and writes final vowels with a letter', () => {
    expect(latinToHebrew('gaddēš ɧággu?')).toBe(he('גַדֵּיש חַגּוּ?'));
    expect(latinToHebrew('márɧaba!')).toBe(he('מַרחַבַּא!'));
    expect(latinToHebrew('hādi')).toBe(he('הַאדִי'));
    expect(latinToHebrew('āsfe')).toBe(he('אַספֶה')); // a final e takes a ה, not a final-form ף
    expect(latinToHebrew('knāfe')).toBe(he('כּנַאפֶה')); // every line ending in e, not only the new phrases
  });

  it('drops the deck’s notes, blanks and hyphens', () => {
    expect(latinToHebrew('__ wāɧad [m.]')).toBe(he('וַאחַד'));
    expect(latinToHebrew('b-xēr')).toBe(he('בּחֵ׳יר'));
    expect(latinToHebrew('laʔ/lā')).toBe(he('לַא / לַא'));
  });

  // Found in the 2026-11-04 learning review.
  it('puts niqqud on the letter, never after a geresh', () => {
    for (const latin of ['ilxēr', 'xámsa', 'ɣāli', 'tfáɖɖal', 'xūd']) {
      expect(latinToHebrew(latin)).not.toMatch(/׳[\u05B0-\u05BC]/);
    }
    expect(latinToHebrew('tfáɖɖal')).toBe(he('תפַצַּ׳ל'));
  });

  it('drops nested construct forms without leaving stray letters', () => {
    expect(latinToHebrew('talāta (tál(a)t __)')).toBe(he('תַלַאתַא'));
    expect(latinToHebrew('xámsa (xámas(t) __)')).toBe(he('חַ׳מסַא'));
  });

  it('writes a long ā at the start with one alef', () => {
    expect(latinToHebrew('āsif')).toBe(he('אַסִף'));
  });
});

const deckItem = (id: string, arabic: string, pronunciation: string, english: string): Item => ({
  id,
  subject: 'arabic',
  type: 'vocab',
  data: { arabic, pronunciation, english },
  media: [{ kind: 'audio', store: 'private', path: `deck/${id}.mp3` }],
  tags: [],
});

describe('dropGroups', () => {
  it('removes balanced groups, nested ones too, and can keep some', () => {
    expect(dropGroups('تلاتة (تلات __)', (g) => !g.includes('_')).trim()).toBe('تلاتة');
    expect(dropGroups('a (b (c) d) e')).toBe('a  e');
    expect(dropGroups('Thanks (to a man)', (g) => !g.includes('_'))).toBe('Thanks (to a man)');
  });
});

describe('the coffee corner’s sets (#45)', () => {
  it('has nine sets of deck phrases, in order, and no phrase in two sets', () => {
    expect(PHRASE_SETS.map((s) => s.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (const s of PHRASE_SETS)
      expect(s.items.every((id) => /^(pcav:\d{4}|own:[a-z-]+)$/.test(id))).toBe(true);
    const all = PHRASE_SETS.flatMap((s) => s.items);
    expect(new Set(all).size).toBe(all.length);
  });

  it('lists as twins only phrases that are in a set, so a mistyped id is caught (#1854)', () => {
    const all = new Set(PHRASE_SETS.flatMap((s) => s.items));
    const listed = (pack as { twins?: string[][] }).twins?.flat() ?? [];
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.filter((id) => !all.has(id))).toEqual([]);
  });

  it('builds a set’s phrases from the deck, in order, skipping missing ones', () => {
    const [first] = PHRASE_SETS;
    if (!first) throw new Error('no sets');
    const items = [
      deckItem(first.items[1] ?? '', 'هلا!', 'hála!', 'Hi!; Hello!'),
      deckItem(first.items[0] ?? '', 'مرْحبا!', 'márɧaba!', 'Hi!; Hello!'),
    ];
    const phrases = phrasesOf(first, items).filter((p) => !p.id.startsWith('own:'));
    expect(phrases.map((p) => p.id)).toEqual(first.items.slice(0, 2));
    expect(phrases[0]).toMatchObject({ latin: 'márɧaba!', hebrew: he('מַרחַבַּא!') });
  });

  it('gives our own phrases (the forms to a woman: #783) from the content, with public recordings (#566)', () => {
    // Without the deck a set is empty, our own phrases too (ADR 0050 §3).
    expect(PHRASE_SETS.flatMap((s) => phrasesOf(s, []))).toEqual([]);
    const withDeck = (s: (typeof PHRASE_SETS)[number]) =>
      phrasesOf(s, [
        deckItem(s.items.find((id) => !id.startsWith('own:')) ?? '', 'هلا!', 'hála!', 'Hi!'),
      ]);
    const own = PHRASE_SETS.flatMap(withDeck).filter((p) => p.id.startsWith('own:'));
    expect(own.map((p) => p.id)).toEqual([
      'own:salam',
      'own:salam-reply',
      'own:sabah-nur',
      'own:kif-halik',
      'own:bikhatrik',
      'own:tfaddali',
      'own:asfe',
      'own:law-samahti',
      'own:biddik-kis',
      'own:shu-ismik',
      'own:min-wen-inti',
      'own:inshallah',
    ]);
    expect(own.map((p) => p.audio)).toEqual(
      [
        'salam',
        'salam-reply',
        'sabah-nur',
        'kif-halik',
        'bikhatrik',
        'tfaddali',
        'asfe',
        'law-samahti',
        'biddik-kis',
        'shu-ismik',
        'min-wen-inti',
        'inshallah',
      ].map((n) => `/audio/phrases/${n}.mp3`),
    );
    // Each one to a woman sits right after its masculine deck form and says who it is for.
    const next = (m: string) =>
      PHRASE_SETS.flatMap((s) => s.items).find((_, i, a) => a[i - 1] === m);
    expect([next('pcav:4765'), next('pcav:4754'), next('pcav:4759')]).toEqual([
      'own:kif-halik',
      'own:law-samahti',
      'own:asfe',
    ]);
    expect([next('pcav:0215'), next('pcav:3410')]).toEqual(['own:shu-ismik', 'own:min-wen-inti']);
    expect(own.filter((p) => /woman/.test(p.meaning)).map((p) => p.id)).toEqual(
      own.map((p) => p.id).filter((id) => !/salam|sabah|inshallah/.test(id)),
    );
    // Saying one of them, or good morning, never passes for another (#769).
    const said = [...own.map((p) => p.arabic), 'صباح الخير'];
    for (const p of own)
      for (const heard of said)
        if (heard !== p.arabic)
          expect(judge(heard, p.arabic).understood, `${heard} → ${p.id}`).toBe(false);
    expect(own.map((p) => p.hebrew)).toEqual([
      he('אִסַּלַאמוּ עַלֵיכֻּם'),
      he('ועַלֵיכֻּם אִסַּלַאם'),
      he('צַבַּאח אִנּוּר'),
      he('כֵּיף חַאלִכּ'),
      he('בּחַ׳אטרִכּ'),
      he('תפַצַּ׳לִי'),
      he('אַספֶה'),
      he('לַו סַמַחתִי'),
      he('בִּדִּכּ כִּיס?'),
      he('שוּ אִסמִכּ'),
      he('מִן וֵין אִנתִי'),
      he('אִנשַלַּא'),
    ]);
    // Set 1 puts the three after the deck's good-morning phrase (pcav:4764).
    expect(PHRASE_SETS[0]?.items.slice(2, 6)).toEqual([
      'pcav:4764',
      'own:salam',
      'own:salam-reply',
      'own:sabah-nur',
    ]);
    expect(PHRASE_SETS[8]?.items.at(-1)).toBe('own:inshallah');
  });

  it('asks the meaning of each phrase, never offering the same meaning twice', () => {
    const items = PHRASE_SETS[1]?.items.map((id, i) =>
      deckItem(id, 'شُكْراً', 'šúkran', ['Thank you.', 'Please.', 'yes', 'no', 'Sorry!'][i % 5] ?? ''),
    );
    const set = PHRASE_SETS[1];
    if (!set || !items) throw new Error('no set');
    const phrases = phrasesOf(set, items);
    const qs = understandQuestions(phrases, phrases, seeded(3));
    expect(qs).toHaveLength(phrases.length);
    for (const q of qs) {
      expect(q.choices).toContain(q.phrase.meaning);
      expect(new Set(q.choices).size).toBe(q.choices.length);
    }
  });

  it('starts on the first set, and old saved states read that way too', () => {
    expect(NEW_PROGRESS).toMatchObject({ phraseSet: 1, phrasesMet: [] });
    expect(parseProgress({ lesson: 3 })).toMatchObject({ lesson: 3, phraseSet: 1 });
  });
});
