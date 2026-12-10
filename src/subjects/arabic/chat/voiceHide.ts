import type { InnTurn } from '../../../core/partner.ts';

// ADR 0064: the player's name stays out of Google's voice. A regular's greeting often holds the
// name in Arabic script, so no "Hear it" on the greeting, and none on a later line that holds the
// name as typed or any word of the greeting that isn't a common greeting word.

const MARKS = /[ً-ٰٟـ]/g;
const simple = (s: string) =>
  s.replace(MARKS, '').replace(/[أإآ]/g, 'ا').replace(/[ى]/g, 'ي').toLowerCase();
const wordsOf = (s: string) => simple(s).match(/[\p{L}\p{N}]+/gu) ?? [];

/** Common greeting words that don't give a name away, kept with the button. */
const COMMON = new Set(
  [
    'أهلا',
    'أهلين',
    'مرحبا',
    'مرحبتين',
    'هلا',
    'يا',
    'و',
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
    'صباح',
    'مسا',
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

/** Whether the line at `index` must have no "Hear it": the greeting, or a line echoing the name. */
export function hidesVoice(turns: readonly InnTurn[], index: number, name: string): boolean {
  const line = turns[index];
  if (!line || line.who !== 'them') return true;
  const first = turns.findIndex((t) => t.who === 'them');
  if (index === first) return true;
  const typed = name.trim().toLowerCase();
  if (typed && line.text.toLowerCase().includes(typed)) return true;
  const names = new Set(wordsOf(turns[first]?.text ?? '').filter((w) => !COMMON.has(w)));
  return wordsOf(line.text).some((w) => names.has(w));
}
