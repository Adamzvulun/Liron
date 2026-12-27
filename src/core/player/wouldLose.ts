import type { Unsaved } from '../ui/useSaveFirst.ts';

/** Why a way out of the account waits. */
export function wouldLose(doing: string, { here, tabs }: Unsaved) {
  // Only the device holds it, and no open tab sends it until it loads again (#1698).
  if (!here && !tabs)
    return `Your progress isn’t all saved yet, and ${doing} now would lose it. Reload this page while you’re online, and it saves by itself.`;
  const other = tabs > 1 ? 'other tabs' : 'another tab';
  const whose = here ? 'Your progress' : `Your progress in ${other}`;
  // Another tab may hold a chat or a round open, which saves only when it ends or is left.
  const then = tabs
    ? `Finish any round or chat you have open ${here ? `in ${other}` : 'there'}. It then saves`
    : 'It saves';
  return `${whose} isn’t all saved yet, and ${doing} now would lose it. ${then} by itself once you’re online.`;
}
