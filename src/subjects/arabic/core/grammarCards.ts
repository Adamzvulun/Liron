// The grammar cards' text (#162), in its own chunk: it loads with the word lessons, not with the
// Caravanserai's doors (#137). The text is ours (content/arabic/grammar.json).
import * as z from 'zod/mini';
import pack from '../../../../content/arabic/grammar.json' with { type: 'json' };
import { hallChapter } from '../questline.ts';

const Card = z.object({
  chapter: z.number().check(z.int(), z.positive()),
  title: z.string(),
  points: z.array(z.string()).check(z.minLength(1)),
  table: z.optional(z.array(z.tuple([z.string(), z.string()]))),
  letters: z.optional(z.string()),
  examples: z.array(z.string()),
});

export type GrammarCardData = z.infer<typeof Card> & { id: string };

/** The text cites another card by its `chapter`: shown as that card’s label does, one on (#1672). */
const cite = (json: string) =>
  json.replace(
    /\b([Cc]hapter )(\d+)/g,
    (_, word: string, n: string) => word + hallChapter(Number(n)),
  );

export const GRAMMAR_CARDS: readonly GrammarCardData[] = pack.items
  .map((i) => ({ id: i.id, ...Card.parse(JSON.parse(cite(JSON.stringify(i.data)))) }))
  .sort((a, b) => a.chapter - b.chapter);
