import { lazy } from 'react';
import { loadSchema } from '../../core/content/privateContent.ts';
import { loadAgain } from '../../core/loadAgain.ts';
import type { SubjectInfo } from '../../core/subject.ts';
// The deck’s row checks, asked for beside whatever will read the deck, so its first read doesn’t
// wait for one more file (#1611). A failure is told again by the read itself.
const checksAhead = () => {
  loadSchema().catch((e: unknown) =>
    console.error('Waymark: the deck’s checks didn’t load ahead', e),
  );
};

// The hall loads when you enter it, so the square doesn't wait for it (#124).
const hall = loadAgain(() => import('./Caravanserai.tsx'), true);
const loadHall = () => {
  checksAhead();
  return hall();
};
const Caravanserai = lazy(() => loadHall().then((m) => ({ default: m.Caravanserai })));
const loadRoad = loadAgain(() => import('./road.ts'));
// For the keeper’s Tools, whose Try again must be able to ask for these again.
const loadLevels = loadAgain(() => import('./level.ts'));
const loadRooms = loadAgain(() => import('./hall/rooms.ts'));

const loadGramophone = loadAgain(() => import('./song/Gramophone.tsx'), true);

export const arabic: SubjectInfo = {
  id: 'arabic',
  place: 'Caravanserai',
  tagline: 'Spoken Palestinian Arabic',
  teaches: 'Arabic',
  guildColor: 'var(--guild-arabic)',
  building: 'caravanserai',
  quest: {
    text: 'The Long Road In, Chapter 1:',
    script: { text: 'ا ب ت ن ي', lang: 'ar', dir: 'rtl' },
  },
  welcome: 'Sit down at the Caravanserai',
  road: (state, ctx) => loadRoad().then((m) => m.arabicRoad(state, ctx)),
  testRoad: async () => {
    const [r, l, h] = await Promise.all([loadRoad(), loadLevels(), loadRooms()]);
    return {
      doorNames: h.DOOR_NAMES,
      steps: r.ARABIC_ROAD,
      chapters: r.ARABIC_ROAD_CHAPTERS,
      seed: r.arabicSeed,
      levels: l.LEVEL_MAX,
    };
  },
  songsPanel: () => loadGramophone().then((m) => m.Gramophone),
  ledger: (state, look) => import('./ledger.ts').then((m) => m.arabicLedger(state, look)),
  milestone: () => {
    checksAhead();
    return import('./milestone.ts').then((m) => m.kit);
  },
  guidebook: () => import('./guide.ts').then((m) => m.chapter()),
  skills: ['listen', 'read', 'write', 'speak'],
  hallPlaces: ['court', 'common'],
  Hall: Caravanserai,
  fetchHall: loadHall,
  fetchRoad: loadRoad,
};
