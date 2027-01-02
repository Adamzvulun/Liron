import type { Pair } from './rules.ts';

/** Pairs with no subject, silent unless `play` says otherwise. */
export const somePairs = (n: number, play: Pair['play'] = async () => {}): Pair[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    play,
    sign: `S${i}`,
    lang: 'en',
    dir: 'ltr',
    written: `w${i}`,
    signName: `S${i}`,
    writtenName: `written ${i}`,
  }));
