import { comboBonus } from '../../../core/progress/combo.ts';
import { shuffle } from '../core/coreWords.ts';
import { wrongMeanings } from '../core/meanings.ts';
import { enoughAnswered } from '../progress.ts';
// The coffee corner's survival phrases (#45): small sets of the deck's own phrases, picked for
// a first week of daily life (content/arabic/phrases.json lists the deck ids, plus our own four
// under `own`; the deck's phrases stay private, ADR 0011). Each phrase carries its recording, its Arabic, the deck's
// Latin, the Hebrew bridge made from that Latin, and its meaning.
import * as z from 'zod/mini';
import type { Item } from '../../../core/content/schema.ts';
import pack from '../../../../content/arabic/phrases.json' with { type: 'json' };
import { dropGroups, latinToHebrew } from './hebrew.ts';

const PhraseSet = z.object({
  order: z.number().check(z.int(), z.positive()),
  title: z.string(),
  intro: z.string(),
  items: z.array(z.string()).check(z.minLength(4)),
  /** Our own meaning where the deck's needs context: who it's said to, what it's for (#125). */
  glosses: z._default(z.record(z.string(), z.string()), {}),
  /** Our own Latin where the deck's gives two forms ("laʔ/lā"). */
  latin: z._default(z.record(z.string(), z.string()), {}),
  /** Our own phrases the deck lacks (#566): ids `own:…`, recorded with a made voice, served from /audio/. */
  own: z._default(
    z.record(
      z.string().check(z.startsWith('own:')),
      z.object({
        arabic: z.string(),
        latin: z.string(),
        meaning: z.string(),
        audio: z.string().check(z.startsWith('/audio/')),
      }),
    ),
    {},
  ),
});
export type PhraseSet = z.infer<typeof PhraseSet>;

export const PHRASE_SETS: readonly PhraseSet[] = pack.items
  .map((i) => PhraseSet.parse(i.data))
  .sort((a, b) => a.order - b.order);

/** Phrases whose meanings a player could fairly take for each other: never side by side. */
const TWINS: readonly (readonly string[])[] = pack.twins;

/** A set is passed when you understand this share of its phrases in one session. */
export const SET_PASS = 0.9;

export interface Phrase {
  /** The deck item, e.g. `pcav:4757`; spaced repetition points at it. */
  id: string;
  arabic: string;
  latin: string;
  hebrew: string;
  meaning: string;
  audio: string;
}

/** Deck notes that don't belong in a phrase: blanks for a noun, "(plural)" forms, "[m.]". */
// A construct form with a blank, "تلاتة (تلات __)", is dropped: a phrase shows its counting form.
const tidy = (s: string) =>
  dropGroups(s, (g) => !g.includes('_'))
    .replace(/_+\s*/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** A set's phrases from the deck's items, in the set's order; missing ones are left out. */
export function phrasesOf(set: PhraseSet, items: readonly Item[]): Phrase[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  // Our own phrases are taught inside the deck's sets: without the deck a set is empty, and the
  // corner says why (ADR 0050 §3), rather than opening a set of only our own few.
  if (!set.items.some((id) => byId.has(id))) return [];
  return set.items.flatMap((id) => {
    const mine = set.own[id];
    if (mine) return [{ id, ...mine, hebrew: latinToHebrew(mine.latin) }];
    const item = byId.get(id);
    const d = item?.data as { arabic?: unknown; pronunciation?: unknown; english?: unknown };
    const audio = item?.media.find((m) => m.kind === 'audio')?.path;
    if (!item || !audio || typeof d.arabic !== 'string') return [];
    const latin = set.latin[id] ?? tidy(typeof d.pronunciation === 'string' ? d.pronunciation : '');
    return [
      {
        id,
        arabic: tidy(d.arabic),
        latin,
        hebrew: latinToHebrew(latin),
        meaning:
          set.glosses[id] ??
          tidy(typeof d.english === 'string' ? d.english : '').replace(/;\s*/g, ' / '),
        audio,
      },
    ];
  });
}

/** Hear a phrase, pick its meaning: the other choices are other phrases' meanings, of its own
 * kind and its own set first (#1854). */
export interface UnderstandQuestion {
  phrase: Phrase;
  choices: string[];
}

export function understandQuestions(
  phrases: readonly Phrase[],
  pool: readonly Phrase[],
  rand: () => number,
): UnderstandQuestion[] {
  const meanings = pool.map((p) => p.meaning);
  const groups = TWINS.map((ids) => {
    const set = new Set(ids);
    return new Set(pool.filter((p) => set.has(p.id)).map((p) => p.meaning));
  });
  const twins = (x: string, y: string) => groups.some((g) => g.has(x) && g.has(y));
  return shuffle(phrases, rand).map((phrase) => {
    // Its own set's, not the set being played: a review comes from an earlier one.
    const ids = new Set(PHRASE_SETS.find((s) => s.items.includes(phrase.id))?.items);
    const own = new Set(pool.filter((p) => ids.has(p.id)).map((p) => p.meaning));
    const more = (m: string) => (own.has(m) ? 4 : 0);
    const wrong = wrongMeanings(phrase.meaning, meanings, 3, rand, more, twins);
    return { phrase, choices: shuffle([phrase.meaning, ...wrong], rand) };
  });
}

/** XP for passing a set, on top of 2 per phrase understood and 2 per phrase said. */
export const SET_BONUS = 20;
/** About 10 XP a minute over a 6–8 minute round (2026-11-04 review). */
export const coffeeXp = (byEar: readonly boolean[], said: number, passed: boolean) =>
  2 * byEar.filter(Boolean).length + comboBonus(byEar) + 2 * said + (passed ? SET_BONUS : 0);

/** A round's daily contract and event: none when too few of the set's phrases were answered. */
export const coffeeEvents = (counts: boolean) => (counts ? [{ kind: 'coffee' }] : []);

/**
 * Whether a round passes its set: enough of the set's phrases understood, out of those asked.
 * A phrase skipped because its recording couldn't play isn't asked (#1373).
 */
export function setPassed(
  phrases: readonly { id: string }[],
  right: readonly string[],
  skipped: readonly string[],
): boolean {
  const asked = phrases.filter((p) => !skipped.includes(p.id));
  return (
    enoughAnswered(asked.length, phrases.length) &&
    asked.filter((p) => right.includes(p.id)).length >= Math.ceil(asked.length * SET_PASS)
  );
}
