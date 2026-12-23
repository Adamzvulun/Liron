import { describe, expect, it } from 'vitest';
import maknuune from '../content/arabic/maknuune-words.json';
import { caphiToLatin } from '../src/subjects/arabic/caphi';
import { latinToHebrew } from '../src/subjects/arabic/phrases/hebrew';

const words = maknuune.words as { lemma: string; caphi: string }[];

describe('caphiToLatin (#777)', () => {
  it('knows every CAPHI++ symbol the Maknuune words use', () => {
    const symbols = new Set(words.flatMap((w) => w.caphi.split(' ')).filter((p) => p !== ','));
    expect(symbols.size).toBeGreaterThan(30);
    for (const s of symbols) expect(() => caphiToLatin(s), s).not.toThrow();
    for (const w of words) expect(caphiToLatin(w.caphi), w.lemma).toMatch(/^[^\s]+(, [^\s]+)?$/);
  });

  it("gives the lemma's own form where the lexicon gave a plural or a feminine (#891)", () => {
    const latin = (id: number) =>
      caphiToLatin(
        (maknuune.words as { id: number; caphi: string }[]).find((w) => w.id === id)?.caphi ?? '',
      );
    expect([19032, 35706, 6895, 2742, 17806].map(latin)).toEqual([
      'ʈarīʔa',
      'wađīfa',
      'ʔaɧmar',
      'ʔabyaɖ',
      'ʂɣīr',
    ]);
  });

  it('throws on a symbol it does not know', () => {
    expect(() => caphiToLatin('w a zz')).toThrow(/Unknown CAPHI\+\+ symbol: zz/);
  });

  // [Arabic, CAPHI++, Latin, Hebrew]
  const samples: [string, string, string, string][] = [
    ['ناس', 'n aa s', 'nās', 'נַאס'],
    ['جديد', 'J d ii d', 'jdīd', 'ג׳דִיד'],
    ['يوم', 'y oo m', 'yōm', 'יוֹם'],
    ['شركة', 'sh i r k e', 'širka', 'שִרכַּא'],
    ['صغير', 'z. gh ii r', 'ʐɣīr', 'ט׳עִ׳יר'],
    ['دكتور', 'd u k t uu r', 'duktūr', 'דֻכּתוּר'],
    ['وضع', 'w a D. i 3', 'waɖi3', 'וַצִ׳ע'],
    ['أسبوع', '2 u s b uu 3', 'ʔusbū3', 'אֻסבּוּע'],
    ['شهر', 'sh a h a r', 'šahar', 'שַהַר'],
    ['ليل', 'l ee l', 'lēl', 'לֵיל'],
    ['رحلة', 'r i 7 l e', 'riɧla', 'רִחלַא'],
    ['صيف', 's. ee f', 'ʂēf', 'צֵיף'],
    ['مية', 'm a. y y', 'mayy', 'מַיּ'],
    ['قهوة', 'Q a h w e', 'ʔahwa', 'אַהוַא'],
    ['حديقة', '7 a d ii q a', 'ɧadīqa', 'חַדִיקַא'],
    ['أستاذ', '2 u s t aa Z', 'ʔustāđ', 'אֻסתַאד׳'],
    ['نظر', 'n a Z. a r', 'naʐar', 'נַטַ׳ר'],
    ['كلب', 'K a l i b', 'kalib', 'כַּלִבּ'],
    ['شنطة', 'sh a n t.IIt a', 'šanʈa', 'שַנטַא'],
    ['شجرة', 'sh a J a r a , s a j a r a', 'šajara, sajara', 'שַגַ׳רַא, סַגַ׳רַא'],
  ];

  it('writes each sample in Latin and Hebrew letters', () => {
    expect(samples).not.toEqual([]);
    for (const [ar, caphi, latin, hebrew] of samples) {
      const row = `${ar}: ${caphi}`;
      try {
        expect.soft(caphiToLatin(caphi), row).toBe(latin);
        expect.soft(latinToHebrew(latin), row).toBe(hebrew);
      } catch (e) {
        expect.soft(e, row).toBeUndefined(); // an unknown symbol throws: name the word, go on
      }
    }
  });
});
