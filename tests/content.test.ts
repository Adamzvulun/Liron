import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkPack, ContentPack } from '../src/core/content/schema.ts';

// Every file in content/ is validated on every test run (issue #23, ADR 0023).
const ROOT = join(import.meta.dirname, '..');
const CONTENT = join(ROOT, 'content');

function jsonFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? jsonFiles(join(dir, e.name))
      : e.name.endsWith('.json')
        ? [join(dir, e.name)]
        : [],
  );
}
const load = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as unknown;
const pack = (path: string) => ContentPack.parse(load(join(CONTENT, path)));

describe('content/', () => {
  // The Maknuune word list, chapter titles and What’s new are not packs; they have their own checks
  // (ADR 0065, #814; src/core/news/releases.ts, #1511).
  const files = jsonFiles(CONTENT).filter(
    (f) => !/maknuune-(words|voiced|chapters)\.json$|core[\\/]news\.json$/.test(f),
  );

  it('is all valid public packs, each in the right folder', () => {
    expect(files).not.toEqual([]);
    for (const file of files) {
      const row = relative(ROOT, file);
      try {
        const data = load(file);
        expect.soft(checkPack(data, { public: true }), row).toEqual([]);
        expect
          .soft(relative(CONTENT, file).split(/[\\/]/)[0], row)
          .toBe((data as { subject: string }).subject);
      } catch (e) {
        expect.soft(e, row).toBeUndefined(); // not JSON: name the file, check the rest
      }
    }
  });
});

describe('checkPack', () => {
  const item = (id: string, extra: object = {}) => ({
    id,
    subject: 'morse',
    type: 'morse-char',
    data: {},
    ...extra,
  });
  const base = { subject: 'morse', source: 'waymark', license: 'Our own' };

  it('reports schema problems with their place', () => {
    expect(checkPack({ ...base, items: [item('bad id!')] }, { public: true })).toEqual([
      expect.stringMatching(/^items\.0\.id: /),
    ]);
  });

  it('catches repeated ids, foreign subjects and lessons pointing nowhere', () => {
    const problems = checkPack(
      {
        ...base,
        items: [item('a'), item('a'), item('b', { subject: 'arabic' })],
        lessons: [{ id: 'l1', subject: 'morse', title: 'One', order: 1, items: ['a', 'zzz'] }],
      },
      { public: true },
    );
    expect(problems).toEqual([
      'item a: id used twice',
      'item b: subject is not morse',
      'lesson l1: no item zzz',
    ]);
  });

  it('keeps private media out of public content, and allows it in private packs', () => {
    const p = {
      ...base,
      items: [item('a', { media: [{ kind: 'audio', store: 'private', path: 'x/a.mp3' }] })],
    };
    expect(checkPack(p, { public: true })).toEqual([
      'item a: private media can’t be in public content',
    ]);
    expect(checkPack(p, { public: false })).toEqual([]);
  });
});

describe('Morse characters', () => {
  const morse = pack('morse/characters.json');
  const chars = morse.items.map((i) => i.data as { char: string; code: string });

  it('follows the LCWO Koch order: 41 characters (26 letters, 10 digits, 5 signs) from K M', () => {
    expect(chars.map((c) => c.char).join(' ')).toBe(
      'K M U R E S N A P T L W I . J Z = F O Y , V G 5 / Q 9 2 H 3 8 B ? 4 7 C 1 D 6 0 X',
    );
  });

  it('has a distinct dot-dash code for every character', () => {
    for (const c of chars) expect(c.code).toMatch(/^[.-]{1,6}$/);
    expect(new Set(chars.map((c) => c.code)).size).toBe(chars.length);
  });

  it('has one lesson per added character, each a superset of the last', () => {
    expect(morse.lessons).toHaveLength(40);
    expect(morse.lessons[0]?.items).toEqual(['char:K', 'char:M']);
    morse.lessons.forEach((l, i) => expect(l.items).toHaveLength(i + 2));
  });
});

describe('Arabic letters', () => {
  interface Letter {
    letter: string;
    connectsForward: boolean;
    alphabetPosition?: number;
    hebrew: string;
    sound: string;
    family: string;
    lesson: number;
  }
  const arabic = pack('arabic/letters.json');
  const all = arabic.items.map((i) => i.data as unknown as Letter);
  // The 28 letters of the alphabet; the extras (ة ء ى لا) have no alphabet position.
  const letters = all.filter((l) => l.alphabetPosition !== undefined);

  it('has the 28 letters in alphabetical order, then the 4 extras', () => {
    expect(letters.map((l) => l.letter).join('')).toBe('ابتثجحخدذرزسشصضطظعغفقكلمنهوي');
    expect(all.filter((l) => l.alphabetPosition === undefined).map((l) => l.letter)).toEqual([
      'ة',
      'ء',
      'ى',
      'لا',
    ]);
  });

  it('marks exactly ا د ذ ر ز و as not connecting forward', () => {
    expect(
      letters
        .filter((l) => !l.connectsForward)
        .map((l) => l.letter)
        .join(' '),
    ).toBe('ا د ذ ر ز و');
  });

  it('gives every letter a Hebrew bridge, a sound, a family and a lesson', () => {
    for (const l of all) {
      expect(l.hebrew).toMatch(/^[\u05D0-\u05EA׳ /]+$/);
      expect(l.sound.length).toBeGreaterThan(0);
      expect(l.family.length).toBeGreaterThan(0);
      expect(l.lesson).toBeGreaterThanOrEqual(1);
    }
  });

  it('teaches every letter in exactly one of the 8 script lessons, in order', () => {
    expect(arabic.lessons.map((l) => l.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const taught = arabic.lessons.flatMap((l) => l.items);
    expect(new Set(taught).size).toBe(taught.length);
    expect(taught.sort()).toEqual(arabic.items.map((i) => i.id).sort());
    for (const lesson of arabic.lessons) {
      for (const id of lesson.items) {
        const item = arabic.items.find((i) => i.id === id);
        expect((item?.data as unknown as Letter).lesson).toBe(lesson.order);
      }
    }
  });
});

describe('arabic/core-words.json (#159)', () => {
  const raw = readFileSync(join(CONTENT, 'arabic', 'core-words.json'), 'utf8');
  const chapters = pack('arabic/core-words.json').items.map(
    (i) =>
      i.data as { chapter: number; words: { deck: string; gloss: string; sentence?: string }[] },
  );

  it('is chapters of 30 words in order, each deck word once (#159, #163)', () => {
    expect(chapters.map((c) => c.chapter)).toEqual(chapters.map((_, i) => i + 1));
    expect(chapters.length).toBeGreaterThanOrEqual(20);
    expect(chapters.every((c) => c.words.length === 30)).toBe(true);
    const ids = chapters.flatMap((c) => c.words.map((w) => w.deck));
    expect(new Set(ids).size).toBe(chapters.length * 30);
    expect(ids.every((id) => /^pcav:\d{4}$/.test(id))).toBe(true);
  });

  it('holds only ids and our glosses: no Arabic from the private deck (ADR 0011)', () => {
    expect(raw).not.toMatch(/[؀-ۿ]/);
    const words = chapters.flatMap((c) => c.words);
    expect(
      words.every((w) => w.gloss.length > 0 && /^pcav:\d{4}$/.test(w.sentence ?? 'pcav:0000')),
    ).toBe(true);
  });
});

describe('arabic/grammar.json (#162)', () => {
  const cards = pack('arabic/grammar.json').items.map(
    (i) => i.data as { chapter: number; examples: string[]; letters?: string; points: string[] },
  );

  it('points only at deck ids, and its text has no deck Arabic (ADR 0011)', () => {
    expect(cards.every((c) => c.examples.every((id) => /^pcav:\d{4}$/.test(id)))).toBe(true);
    // Only the sun letters' list is in Arabic: letters, not deck text.
    const text = JSON.stringify(cards.map((c) => ({ ...c, letters: undefined })));
    expect(text).not.toMatch(/[\u0600-\u06ff]/);
    // Each card comes before a chapter the word path has.
    const chapters = new Set(
      pack('arabic/core-words.json').items.map((i) => (i.data as { chapter: number }).chapter),
    );
    expect(cards.every((c) => chapters.has(c.chapter) && c.points.length > 0)).toBe(true);
  });
});

describe('our own phrase recordings (#769)', () => {
  it('exist under public/ for every own phrase, since play() swallows a missing file', () => {
    const pack = JSON.parse(readFileSync(join(CONTENT, 'arabic', 'phrases.json'), 'utf8')) as {
      items: { data: { own?: Record<string, { audio: string }> } }[];
    };
    const paths = pack.items.flatMap((i) => Object.values(i.data.own ?? {}).map((o) => o.audio));
    expect(paths).toHaveLength(12);
    for (const p of paths) expect(existsSync(join(ROOT, 'public', p)), p).toBe(true);
  });
});

describe('content/arabic/maknuune-words.json (CC BY-SA 4.0, ADR 0065)', () => {
  const f = load(join(CONTENT, 'arabic/maknuune-words.json')) as {
    license: string;
    credit: string;
    source: string;
    changes: string;
    words: { id: number; lemma: string; gloss: string; pos: string; caphi: string }[];
  };

  it('carries the license, credit, source and change note', () => {
    expect(f.license).toBe('CC BY-SA 4.0');
    expect(f.credit).toContain('Maknuune');
    expect(f.source).toMatch(/^https:\/\//);
    expect(f.changes).toBe(
      'filtered, ranked, reformatted; a few pronunciations corrected to their lemma',
    );
  });

  it('matches its curation: no dropped spelling, and every picked word that ranks is the picked one', () => {
    const senses = JSON.parse(
      readFileSync(join(ROOT, 'scripts/content/maknuune-senses.json'), 'utf8'),
    ) as { pick: Record<string, number>; drop: string[] };
    const bare = (s: string) => s.replace(/[\u064B-\u0652\u0670\u0640]/g, '');
    const bySpelling = new Map(f.words.map((w) => [bare(w.lemma), w.id]));
    for (const d of senses.drop) expect(bySpelling.has(d), d).toBe(false);
    for (const [s, id] of Object.entries(senses.pick))
      if (bySpelling.has(s)) expect(bySpelling.get(s), s).toBe(id);
  });

  it('holds only the allowed fields: no annotator names or notes', () => {
    const allowed = ['id', 'lemma', 'root', 'gloss', 'pos', 'caphi', 'example'];
    for (const w of f.words) expect(Object.keys(w).filter((k) => !allowed.includes(k))).toEqual([]);
  });

  it('has a word voice only for an id in the list (#778)', () => {
    const dir = join(ROOT, 'public/audio/words');
    const ids = new Set(f.words.map((w) => `${w.id}.mp3`));
    const files = existsSync(dir) ? readdirSync(dir) : [];
    expect(files.filter((n) => !ids.has(n) && n !== 'README.md')).toEqual([]);
  });

  it('lists in maknuune-voiced.json exactly the voiced ids, sorted (#779)', () => {
    const dir = join(ROOT, 'public/audio/words');
    const ids = readdirSync(dir)
      .filter((n) => n.endsWith('.mp3'))
      .map((n) => Number(n.slice(0, -4)))
      .sort((a, b) => a - b);
    const voiced = load(join(CONTENT, 'arabic/maknuune-voiced.json')) as { ids: number[] };
    expect(voiced.ids).toEqual(ids);
  });

  it('has unique ids, Arabic lemmas and non-empty glosses', () => {
    expect(f.words).toHaveLength(360); // #776: 300 plus a margin of 60
    expect(new Set(f.words.map((w) => w.id)).size).toBe(f.words.length);
    for (const w of f.words) {
      expect(w.lemma).toMatch(/\p{Script=Arabic}/u);
      expect(w.gloss.trim()).not.toBe('');
      expect(w.pos).toMatch(/^(NOUN|ADJ|NOUN_ACT|VERB):/);
      expect(w.caphi).not.toBe('');
    }
  });
});

describe('our own sentences for Maknuune words (#818, #819)', () => {
  it('has one for each of the first 162 Maknuune words of the word path', async () => {
    const { WORD_CHAPTERS } = await import('../src/subjects/arabic/core/wordChapters.ts');
    const first = WORD_CHAPTERS.flatMap((c) => c.words)
      .filter((w) => w.deck.startsWith('mak:'))
      .slice(0, 162);
    const own = pack('arabic/own-sentences.json').items.map(
      (i) => (i.data as { word: string }).word,
    );
    expect(first).toHaveLength(162);
    expect(first.filter((w) => !own.includes(w.deck)).map((w) => w.deck)).toEqual([]);
  });
});
