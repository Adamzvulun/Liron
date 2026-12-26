// Which story the Signal Tower's hall is telling: the chapter the road stands in (#1578), and as
// its id `<chapter>:<intro | newest letter or step | outro>` (#1009). Only an intro or an outro
// opens by itself (core/hall/storySeen.ts).
import { standingChapter, type RoadAnswer, type RoadContext } from '../../../core/road/road.ts';
import { unlockedChars, type MorseProgress } from '../lesson/progress.ts';
import { CHAPTERS } from '../questline.ts';
import { MORSE_ROAD, MORSE_ROAD_CHAPTERS, morseDone, morseRoad } from '../road.ts';

/** Where the road stands doesn't depend on the day or the partner. */
const ANY: RoadContext = { today: '', partner: 'ready', licensee: true, due: 0 };

export function morseStory(progress: MorseProgress, road: RoadAnswer = morseRoad(progress, ANY)) {
  const { number, title, intro = '', outro = '' } = standingChapter(road, MORSE_ROAD_CHAPTERS);
  const told = (part: string, line: string) => ({
    number,
    title,
    intro,
    line,
    id: `${number}:${part}`,
  });
  // Chapter 10 has no outro of its own: the finale's beat is its end.
  if (!road.position) return told('outro', outro || (MORSE_ROAD.at(-1)?.beat ?? intro));
  // Chapters 1 to 5 are told by their lamps; 6 to 10 have none, so by their steps.
  const written = CHAPTERS.find((c) => c.number === number);
  if (!written) {
    const last = MORSE_ROAD.filter((s) => s.chapter === number && morseDone(s, progress)).at(-1);
    return told(last?.id ?? 'intro', last?.beat ?? intro);
  }
  if (progress.trials.includes(number)) return told('outro', outro);
  const lit = unlockedChars(progress).filter((c) => written.letters.includes(c));
  const newest = lit.at(-1);
  // A chapter begins with its first letter; the first chapter with K and M, which come together.
  const start = lit.length <= (number === 1 ? 2 : 1);
  return told(start ? 'intro' : String(newest), (newest && written.lamps.get(newest)) || intro);
}

export const morseStoryId = (progress: MorseProgress): string => morseStory(progress).id;
