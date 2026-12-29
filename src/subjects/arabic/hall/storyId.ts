// Which story the Caravanserai's hall is telling: the chapter the road stands in (#1578), and as
// its id `<chapter or finale>:<intro | milestones lit | outro>` (#1009). Only an intro or an
// outro opens by itself (core/hall/storySeen.ts).
import { standingChapter, type RoadAnswer, type RoadContext } from '../../../core/road/road.ts';
import { FINALE_STORY } from '../finale/stranger.ts';
import type { ArabicProgress } from '../progress.ts';
import { CHAPTER, questStatus, regularStatus } from '../questline.ts';
import { ARABIC_ROAD_CHAPTERS, arabicRoad, FINALE_CHAPTER } from '../road.ts';

/** Where the road stands doesn't depend on the day or the partner. */
const ANY: RoadContext = { today: '', partner: 'ready', licensee: true, due: 0 };

export function arabicStory(
  progress: ArabicProgress,
  road: RoadAnswer = arabicRoad(progress, ANY),
) {
  const { number, title, intro = '' } = standingChapter(road, ARABIC_ROAD_CHAPTERS);
  const told = (part: string | number, line: string, of: string | number = number) => ({
    number,
    title,
    intro,
    line,
    id: `${of}:${part}`,
  });
  // Not its chapter number, which moves when a regular is added.
  if (number === FINALE_CHAPTER) {
    return progress.finale
      ? told('outro', FINALE_STORY.epilogue, 'finale')
      : told('intro', intro, 'finale');
  }
  const table = number === CHAPTER.number ? undefined : regularStatus(progress, number);
  if (table) return told(table.passed ? 'outro' : table.lit || 'intro', table.beat ?? intro);
  const quest = questStatus(progress);
  return quest.guest
    ? told('outro', quest.chapter.outro)
    : // Placed past lessons by the start test: the start's "can't read the signs" isn't for them (#1697).
      told(quest.lit ? (progress.placed ? 'past' : quest.lit) : 'intro', quest.beat ?? intro);
}

export const arabicStoryId = (progress: ArabicProgress): string => arabicStory(progress).id;
