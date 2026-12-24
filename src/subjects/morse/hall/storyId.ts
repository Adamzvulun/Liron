// Which story the Signal Tower's hall is telling, as `<chapter>:<intro | newest letter | outro>`
// (#1009). Only an intro or an outro opens by itself (core/hall/storySeen.ts).
import { unlockedChars, type MorseProgress } from '../lesson/progress.ts';
import { questStatus } from '../questline.ts';

export function morseStoryId(progress: MorseProgress): string | undefined {
  const unlocked = unlockedChars(progress);
  const quest = questStatus(unlocked);
  if (!quest) return undefined;
  const { number } = quest.chapter;
  if (progress.trials.includes(number)) return `${number}:outro`;
  // A chapter begins with its first letter; the first chapter with K and M, which come together.
  const start = quest.lit.length <= (number === 1 ? 2 : 1);
  return `${number}:${start ? 'intro' : unlocked[unlocked.length - 1]}`;
}
