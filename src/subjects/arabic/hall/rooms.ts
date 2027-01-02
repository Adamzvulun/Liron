// Which sign of the inn's two rooms each door is behind (#1008), for the gold board, the dot and
// the room a player comes back to.

import type { PlaceId } from '../../../core/places/pictures.ts';

export type RoomId = 'court' | 'common';

/** What a message says it was sent from, where the road names no step for the door (#1555). */
export const DOOR_NAMES = {
  lesson: 'The scribe’s table',
  entrance: 'Show what you know',
  listen: 'The fountain',
  read: 'The storyteller',
  write: 'The slate',
  phrases: 'Coffee corner',
  words: 'The innkeeper’s table',
  trial: 'The Painted Sign',
  skipped: 'A skipped trial',
  regular: 'A regular’s trial',
  echo: 'The echo well',
  pairs: 'Pairs',
  chat: 'Sit and talk',
  song: 'The singer’s corner',
  gate: 'The Stranger at the Gate',
};

/** Door to the station's point in places.json. `gate` is in the courtyard, `trial` at the table. */
export const HOME: Partial<Record<string, string>> = {
  lesson: 'scribe',
  entrance: 'scribe',
  write: 'slate',
  listen: 'fountain',
  echo: 'well',
  pairs: 'pairs',
  trial: 'gate',
  skipped: 'gate',
  gate: 'gate',
  phrases: 'coffee',
  read: 'storyteller',
  words: 'innkeeper',
  chat: 'innkeeper',
  regular: 'trial',
  song: 'singer',
};

export const roomOf = (door: string): RoomId | undefined => {
  const at = HOME[door];
  if (!at) return undefined;
  return ['scribe', 'slate', 'fountain', 'well', 'pairs', 'gate'].includes(at) ? 'court' : 'common';
};

/** At the innkeeper's table, seen up close. */
const AT_THE_TABLE = ['words', 'regular', 'chat', 'song', 'gate'];

/** The picture behind a station's screen (#1043): the table, or else the station's own room. */
export const pictureOf = (door: string): PlaceId =>
  AT_THE_TABLE.includes(door) ? 'inn-table' : (roomOf(door) ?? 'court');
