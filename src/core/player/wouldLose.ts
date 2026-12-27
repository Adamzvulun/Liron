import type { Unsaved } from '../ui/useSaveFirst.ts';

/** Why a way out of the account waits, and what would save everything. */
export function wouldLose(doing: string, { here, there, places, tabs }: Unsaved) {
  const many = tabs > 1;
  const whose = here ? 'Your progress' : `Your progress in ${many ? 'other tabs' : 'another tab'}`;
  const others = !many ? 'in another tab' : `in ${places > 1 ? '' : 'each of '}the other tabs`;
  // Each tab saves only its own.
  const where = !many ? 'there' : places > 1 ? 'in those tabs' : 'in each of those tabs';
  const finish = !there
    ? here
    : !here
      ? `${there} ${where}`
      : `${here} in this tab, and ${there} ${others},`;
  return `${whose} isn’t all saved yet, and ${doing} now would lose it. Finish ${finish} to save it.`;
}
