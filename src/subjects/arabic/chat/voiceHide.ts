import type { InnTurn } from '../../../core/partner.ts';

// ADR 0064: the player's name stays out of Google's voice. A regular's greeting often holds the
// name in Arabic script, so no "Hear it" on the greeting, and none on a later line that holds the
// name as typed or any word of the greeting that isn't a common greeting word. Matching is by
// substring after folding spellings, so a name glued to و, ل or ب is caught; over-hiding is the
// safe side.

const MARKS = /[ً-ٰٟـ]/g;
const simple = (s: string) =>
  s
    .replace(MARKS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ء/g, '')
    .toLowerCase();
const wordsOf = (s: string): string[] => simple(s).match(/[\p{L}\p{N}]+/gu) ?? [];

/** Common greeting words that don't give a name away, kept with the button. */
const COMMON = new Set(
  [
    'أهلا',
    'أهلين',
    'مرحبا',
    'مرحبتين',
    'هلا',
    'يا',
    'فيك',
    'فيكي',
    'كيفك',
    'شو',
    'اشتقنالك',
    'وينك',
    'من',
    'زمان',
    'مرة',
    'تانية',
    'تشرفنا',
    'السلام',
    'عليكم',
    'الخير',
    'النور',
    'منيح',
    'الحمد',
    'لله',
    'وسهلا',
    'سهلا',
    'اليوم',
  ].map(simple),
);

/** Whether `word` appears in `text`: anywhere for 3 letters or more, else as a whole word. */
const holds = (text: string, word: string) =>
  word.length >= 3 ? simple(text).includes(word) : wordsOf(text).includes(word);

/** Whether the line at `index` must have no "Hear it": the greeting, or a line echoing the name. */
export function hidesVoice(turns: readonly InnTurn[], index: number, name: string): boolean {
  const line = turns[index];
  if (!line || line.who !== 'them') return true;
  const first = turns.findIndex((t) => t.who === 'them');
  if (index === first) return true;
  if (wordsOf(name).some((w) => holds(line.text, w))) return true;
  const names = wordsOf(turns[first]?.text ?? '').filter((w) => !COMMON.has(w));
  // A greeting with no name word gives no way to spot the name later: no voice that sitting.
  if (!names.length) return true;
  return names.some((w) => holds(line.text, w));
}
