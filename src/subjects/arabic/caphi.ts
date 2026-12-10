// Maknuune's CAPHI++ phonemes as the deck's Latin (#777, ADR 0065): 3 for ع, ɧ for ح, long vowels
// with macrons. Only the symbols the 360 Maknuune words use; tests/caphi.test.ts fails on a new one.
// Then latinToHebrew turns the Latin into Hebrew letters, as for the deck's words.

const TABLE: Record<string, string> = {
  '2': 'ʔ',
  Q: 'ʔ', // ق said as a glottal stop
  '3': '3',
  '7': 'ɧ',
  b: 'b',
  t: 't',
  S: 'ŧ', // ث
  J: 'j',
  j: 'j', // the variant sajara of شجرة
  kh: 'x',
  d: 'd',
  Z: 'đ', // ذ and the plain ظ
  r: 'r',
  z: 'z',
  s: 's',
  sh: 'š',
  's.': 'ʂ',
  'D.': 'ɖ',
  't.': 'ʈ',
  't.IIt': 'ʈ', // a typo in the source for t.
  'z.': 'ʐ', // Maknuune's emphatic z (صغير is said zghīr), not ص's ʂ
  'Z.': 'ʐ',
  gh: 'ɣ',
  f: 'f',
  q: 'q',
  'q||2': 'q', // q or a glottal stop: the first
  k: 'k',
  K: 'k', // a palatal k
  l: 'l',
  m: 'm',
  n: 'n',
  h: 'h',
  w: 'w',
  y: 'y',
  a: 'a',
  'a.': 'a', // an emphatic a
  i: 'i',
  u: 'u',
  e: 'a', // the final ة: the deck writes -a
  aa: 'ā',
  ii: 'ī',
  uu: 'ū',
  ee: 'ē',
  oo: 'ō',
};

/** A word's CAPHI++ ("w a kh a dh") as the deck's Latin. A word with two spellings ("," between) keeps both. Throws on an unknown symbol. */
export function caphiToLatin(caphi: string): string {
  return caphi
    .split(/\s+,\s+/)
    .map((variant) =>
      variant
        .split(' ')
        .map((p) => {
          const l = TABLE[p];
          if (l === undefined) throw new Error(`Unknown CAPHI++ symbol: ${p}`);
          return l;
        })
        .join(''),
    )
    .join(', ');
}
