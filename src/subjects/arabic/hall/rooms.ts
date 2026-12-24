// Which sign of the inn's two rooms each door is behind (#1008), for the gold board, the dot and
// the room a player comes back to.

export type RoomId = 'court' | 'common';

/** Door to the station's point in places.json. `gate` is in the courtyard, `trial` at the table. */
export const HOME: Partial<Record<string, string>> = {
  lesson: 'scribe',
  write: 'slate',
  listen: 'fountain',
  echo: 'well',
  trial: 'gate',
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
  return ['scribe', 'slate', 'fountain', 'well', 'gate'].includes(at) ? 'court' : 'common';
};
