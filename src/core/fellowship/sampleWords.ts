// What the screens say where a sample would otherwise sound real (#1216; samples.ts).

import { isSample } from './samples.ts';
import type { LeagueRow } from './together.ts';

/** What a friend's letterbox says once you have left a note: a sample's got nothing. */
export const noteSaid = (friend: string, name: string, sent: string): string =>
  isSample(friend) ? `${name} is only a sample, so nothing was sent.` : sent;

/** The line under the league table: the sample league pays nothing. */
export const leagueRule = (rows: LeagueRow[]): string =>
  rows.some((r) => isSample(r.id))
    ? 'It’s only a sample: no gold is paid for it.'
    : 'Each week’s top 3 earn 30 gold, the next 5 earn 20, and the next 5 earn 10. Collect it here the week after.';

/** The wire while your line is open and theirs isn't. */
export const wireWaiting = (friend: { id: string; name: string }): string =>
  isSample(friend.id)
    ? `${friend.name} is only a sample, and a sample never opens a line.`
    : `Your line is open. Waiting for ${friend.name} to open theirs.`;
