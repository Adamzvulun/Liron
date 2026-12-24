// Which story the Caravanserai's hall is telling, as `<chapter or finale>:<intro | milestones lit | outro>`
// (#1009). Only an intro or an outro opens by itself (core/hall/storySeen.ts).
import { finaleOpen } from '../finale/stranger.ts';
import type { ArabicProgress } from '../progress.ts';
import { questStatus, regularStatus } from '../questline.ts';

export function arabicStoryId(progress: ArabicProgress): string {
  const quest = questStatus(progress);
  const road = quest.guest ? regularStatus(progress) : undefined;
  // The finale holds the gate unless a regular's trial waits.
  if (finaleOpen(progress) && !road?.trialReady)
    // Not its chapter number, which moves when a regular is added.
    return `finale:${progress.finale ? 'outro' : 'intro'}`;
  return road
    ? `${road.regular.number}:${road.passed ? 'outro' : road.lit || 'intro'}`
    : `${quest.chapter.number}:${quest.guest ? 'outro' : quest.lit || 'intro'}`;
}
