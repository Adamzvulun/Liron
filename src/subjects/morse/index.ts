import { lazy } from 'react';
import { loadAgain } from '../../core/loadAgain.ts';
import type { SubjectInfo } from '../../core/subject.ts';
// The hall loads when you enter it, so the square doesn't wait for it (#124).
const loadHall = loadAgain(() => import('./TowerHall.tsx'), true);
const TowerHall = lazy(() => loadHall().then((m) => ({ default: m.TowerHall })));

// The Arena asks it for its rounds behind a “Try again” card (#1311).
const loadRoad = loadAgain(() => import('./road.ts'));
// For the keeper’s Tools, whose Try again must be able to ask for these again.
const loadLevels = loadAgain(() => import('./level.ts'));
const loadRooms = loadAgain(() => import('./hall/rooms.ts'));

export const morse: SubjectInfo = {
  id: 'morse',
  place: 'Signal Tower',
  tagline: 'Morse code by sound and light',
  teaches: 'Morse',
  guildColor: 'var(--guild-morse)',
  building: 'tower',
  quest: { text: 'The Silent Beacon, Chapter 1: hear K and M' },
  welcome: 'Climb the Signal Tower',
  road: (state, ctx) => loadRoad().then((m) => m.morseRoad(state, ctx)),
  testRoad: async () => {
    const [r, l, h] = await Promise.all([loadRoad(), loadLevels(), loadRooms()]);
    return {
      doorNames: h.DOOR_NAMES,
      steps: r.MORSE_ROAD,
      chapters: r.MORSE_ROAD_CHAPTERS,
      seed: r.morseSeed,
      levels: l.LEVEL_MAX,
    };
  },
  challenges: (state) => loadRoad().then((m) => m.morseChallenges(state)),
  ledger: (state, look) => import('./ledger.ts').then((m) => m.morseLedger(state, look)),
  milestone: () => import('./milestone.ts').then((m) => m.kit),
  guidebook: () => import('./guide.ts').then((m) => m.chapter()),
  numbers: (api) => import('./numbers.tsx').then((m) => m.morseNumbers(api)),
  skills: ['receive', 'send', 'head-copy'],
  Hall: TowerHall,
  fetchHall: loadHall,
  fetchRoad: loadRoad,
  hallPlaces: ['ground', 'lamp'],
};
