import type { Unsaved } from '../ui/useSaveFirst.ts';

/** Why a way out of the account waits. */
export function wouldLose(doing: string, { here, tabs }: Unsaved) {
  const whose = here
    ? 'Your progress'
    : `Your progress in ${tabs > 1 ? 'other tabs' : 'another tab'}`;
  return `${whose} isn’t all saved yet, and ${doing} now would lose it. It saves by itself once you’re online.`;
}
