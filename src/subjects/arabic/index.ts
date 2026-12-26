import { lazy } from 'react';
import { loadAgain } from '../../core/loadAgain.ts';
import type { SubjectInfo } from '../../core/subject.ts';
// The hall loads when you enter it, so the square doesn't wait for it (#124).
const loadHall = loadAgain(() => import('./Caravanserai.tsx'), true);
const Caravanserai = lazy(() => loadHall().then((m) => ({ default: m.Caravanserai })));
const loadRoad = loadAgain(() => import('./road.ts'));

export const arabic: SubjectInfo = {
  id: 'arabic',
  place: 'Caravanserai',
  tagline: 'Spoken Palestinian Arabic',
  guildColor: 'var(--guild-arabic)',
  building: 'caravanserai',
  quest: {
    text: 'The Long Road In, Chapter 1:',
    script: { text: 'ا ب ت ن ي', lang: 'ar', dir: 'rtl' },
  },
  welcome: 'Sit down at the Caravanserai',
  road: (state, ctx) => loadRoad().then((m) => m.arabicRoad(state, ctx)),
  testRoad: async () => {
    const [r, l] = await Promise.all([loadRoad(), import('./level.ts')]);
    return {
      steps: r.ARABIC_ROAD,
      chapters: r.ARABIC_ROAD_CHAPTERS,
      seed: r.arabicSeed,
      levels: l.LEVEL_MAX,
    };
  },
  openStep: () => import('./open.tsx').then((m) => m.openArabic),
  ledger: (state, look) => import('./ledger.ts').then((m) => m.arabicLedger(state, look)),
  milestone: () => import('./milestone.ts').then((m) => m.kit),
  guidebook: () => import('./guide.ts').then((m) => m.chapter()),
  skills: ['listen', 'read', 'write', 'speak'],
  hallPlaces: ['court', 'common'],
  Hall: Caravanserai,
  fetchHall: loadHall,
  fetchRoad: loadRoad,
};
