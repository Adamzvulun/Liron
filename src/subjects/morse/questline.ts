// "The Silent Beacon", the Signal Tower's main questline (#34, discovery 04): five chapters
// cover the whole Koch order, eight characters each (nine in the last), one lamp each, and each
// ends with a trial. The text is content data in
// content/morse/questline.json.

import * as z from 'zod/mini';
import questline from '../../../content/morse/questline.json' with { type: 'json' };

const Trial = z.object({
  name: z.string(),
  text: z.string(),
  chars: z.number().check(z.int(), z.positive()),
  accuracy: z.number().check(z.minimum(0), z.maximum(1)),
  xp: z.number().check(z.int(), z.positive()),
});

const Chapter = z.object({
  questline: z.string(),
  number: z.number().check(z.int(), z.positive()),
  title: z.string(),
  letters: z.array(z.string()).check(z.minLength(1)),
  intro: z.string(),
  trial: Trial,
  outro: z.string(),
});

export type Chapter = z.infer<typeof Chapter> & { lamps: Map<string, string> };

/** The chapters in order, each with its lamps' story beats by character. */
export const CHAPTERS: readonly Chapter[] = questline.items
  .filter((i) => i.type === 'chapter')
  .map((i) => {
    const chapter = Chapter.parse(i.data);
    const lamps = new Map(
      questline.items
        .filter((l) => l.type === 'lamp' && l.id.startsWith(`${i.id}:`))
        .map((l) => [String(l.data.char), String(l.data.text)]),
    );
    return { ...chapter, lamps };
  })
  .sort((a, b) => a.number - b.number);

/**
 * Where the learner is: the chapter holding their newest letter (or the last written chapter),
 * how many of its lamps are lit, and the newest lit lamp's story beat.
 */
export function questStatus(unlocked: readonly string[]) {
  const newest = unlocked[unlocked.length - 1];
  const chapter =
    CHAPTERS.find((c) => newest !== undefined && c.letters.includes(newest)) ??
    CHAPTERS[CHAPTERS.length - 1];
  if (!chapter) return null;
  const lit = chapter.letters.filter((c) => unlocked.includes(c));
  const beat = newest !== undefined ? chapter.lamps.get(newest) : undefined;
  return {
    chapter,
    lit,
    beat: lit.length ? beat : undefined,
    /** Every lamp of the chapter lit: the trial is next. */
    trialReady: lit.length === chapter.letters.length,
  };
}
