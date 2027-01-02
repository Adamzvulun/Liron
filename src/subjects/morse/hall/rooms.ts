// Which sign of the tower's two rooms each door is behind (#1005), for the gold board and for the
// room a player comes back to.

import type { PlaceId } from '../../../core/places/pictures.ts';

export type RoomId = 'ground' | 'lamp';

/** What a message says it was sent from, where the road names no step for the door (#1555). */
export const DOOR_NAMES = {
  koch: 'Lessons',
  entrance: 'Show what you know',
  recognition: 'Instant Recognition',
  pairs: 'Pairs',
  trial: 'Trial',
  skipped: 'A skipped trial',
  sending: 'Sending',
  lamp: 'The Lamp Signal',
  words: 'Codebook',
  watch: 'The Night Watch',
  far: 'The Far Station',
  radio: 'Radio Room',
  wire: 'The wire',
  beacon: 'Forty Winters',
};

/** Door to the station's point in places.json. */
export const HOME: Partial<Record<string, string>> = {
  koch: 'lessons',
  entrance: 'lessons',
  recognition: 'instant',
  pairs: 'pairs',
  trial: 'gate',
  skipped: 'gate',
  sending: 'sending',
  lamp: 'sending',
  wire: 'sending',
  words: 'codebook',
  watch: 'codebook',
  far: 'radio',
  radio: 'radio',
  beacon: 'radio',
};

export const roomOf = (door: string): RoomId | undefined => {
  const at = HOME[door];
  if (!at) return undefined;
  return ['lessons', 'pairs', 'instant', 'gate'].includes(at) ? 'ground' : 'lamp';
};

/** The picture behind a station's screen (#1043, #1044). */
export const pictureOf = (door: string): PlaceId => {
  if (HOME[door] === 'radio') return 'radio';
  return door === 'trial' || door === 'skipped' ? 'ground' : 'desk';
};
