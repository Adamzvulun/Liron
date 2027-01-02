// Wrong meanings for a phrase or a sentence (#1854): of the right one's own kind, never a second
// right answer. Shared by the coffee corner, Hear it and the finale's page.
import { nearest } from './wrongAnswers.ts';

/** The meaning without its notes, "(to a man)": an ear can't always tell those apart. */
const bare = (m: string) => m.replace(/\([^)]*\)/g, ' ').trim() || m;

const words = (m: string) =>
  bare(m)
    .toLowerCase()
    .replace(/'/g, '’')
    // "twenty-five" is one word: it is not "five" with one more.
    .match(/[\p{L}\p{N}’-]+/gu) ?? [];

/** Equal for two meanings that say the same, whatever the order, case and punctuation. */
const FILLER = new Set(['a', 'an', 'the', 'so', 'because', 'some', 'very', 'is', 'there’s']);
// Two of our meanings' words for one thing, as the near pairs of the real sentences showed.
const SAME: Record<string, string> = {
  could: 'can',
  mom: 'mother',
  kids: 'children',
  prefer: 'like',
  unbelievable: 'impossible',
  delicious: 'tasty',
  examination: 'exam',
  operation: 'surgery',
  recites: 'reads',
};
export const meaningKey = (m: string) =>
  words(m.replace(/stick shift/gi, 'manual'))
    .map((w) => SAME[w] ?? w)
    .filter((w) => !FILLER.has(w))
    .sort()
    .join(' ');

/** Adjectives English capitalizes: "Turkish coffee" is still a short term, not a saying. */
const PROPER =
  'American|Arab|Arabic|British|Egyptian|English|French|German|Greek|Hebrew|Indian|Italian|Jordanian|Lebanese|Moroccan|Palestinian|Syrian|Turkish';
const TERM = new RegExp(`^(?:${PROPER}) \\p{Ll}`, 'u');

/** A question, a sentence or saying, or a word or short term ("seven", "Turkish coffee"). */
export function formOf(m: string): 'question' | 'saying' | 'word' {
  const b = bare(m);
  if (b.endsWith('?')) return 'question';
  // Our meanings write a word in small letters and a saying with a capital: "Excuse me".
  return /[.!]$/.test(b) || (/^\p{Lu}/u.test(b) && !TERM.test(b)) ? 'saying' : 'word';
}

/**
 * Both could be right: the same words, or two sentences where one is the other with a word or two
 * more ("I’m full, thank you." and "No thank you, I’m full."). Words and terms may nest: "coffee".
 */
function clashing(a: string, b: string): boolean {
  const [x, y] = [meaningKey(a), meaningKey(b)];
  if (x === y) return true;
  if (formOf(a) === 'word' || formOf(b) === 'word') return false;
  const [short = [], long = []] = [x.split(' '), y.split(' ')].sort((p, q) => p.length - q.length);
  return long.length - short.length <= 2 && short.every((w) => long.includes(w));
}

// Words too common to be a shared subject.
const COMMON = new Set(['a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'is', 'are', 'and', 'it']);

/** Short, middling or long: a class, not a distance from the answer, which would single it out. */
// Its notes count here: the player reads them.
const size = (m: string) =>
  Math.min(2, Math.floor((m.match(/[\p{L}\p{N}'’-]+/gu)?.length ?? 0) / 4));

/**
 * `n` wrong meanings for `right` out of `others`: the same form first, then whatever `more` adds,
 * then about its length and sharing a word. Coarse on purpose, so they vary from time to time.
 * The shared word is one and the same for all of them: wrong answers that each resembled the
 * right one in their own way would leave it in the middle, to be guessed.
 */
export function wrongMeanings(
  right: string,
  others: readonly string[],
  n: number,
  rand: () => number,
  more: (m: string) => number = () => 0,
  twins: (a: string, b: string) => boolean = () => false,
): string[] {
  const clash = (a: string, b: string) => clashing(a, b) || twins(a, b);
  const form = formOf(right);
  const length = size(right);
  const rest = others.filter((m) => m && !clash(right, m));
  const sets = new Map(rest.map((m) => [m, new Set(words(m))]));
  const shared = words(right).filter(
    (w) => !COMMON.has(w) && rest.filter((m) => sets.get(m)?.has(w)).length >= n,
  );
  const word = shared[Math.floor(rand() * shared.length)] ?? '';
  const ranked = nearest(
    rest,
    (m) =>
      (formOf(m) === form ? 8 : 0) +
      more(m) +
      (size(m) === length ? 1 : 0) +
      (sets.get(m)?.has(word) ? 1 : 0),
    rest.length,
    rand,
  );
  const picked: string[] = [];
  for (const m of ranked) if (picked.length < n && !picked.some((p) => clash(p, m))) picked.push(m);
  // A small pool: two of the wrong ones may mean the same, rather than a choice short.
  const text = (m: string) => m.trim().toLowerCase();
  for (const m of ranked)
    if (picked.length < n && !picked.some((p) => text(p) === text(m))) picked.push(m);
  return picked;
}
