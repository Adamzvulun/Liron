import { lazy } from 'react';
import type { SubjectInfo } from '../../core/subject.ts';
// The hall loads when you enter it, so the square doesn't wait for it (#124).
const Caravanserai = lazy(() =>
  import('./Caravanserai.tsx').then((m) => ({ default: m.Caravanserai })),
);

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
  road: (state, ctx) => import('./road.ts').then((m) => m.arabicRoad(state, ctx)),
  testRoad: async () => {
    const [r, l] = await Promise.all([import('./road.ts'), import('./level.ts')]);
    return {
      steps: r.ARABIC_ROAD,
      chapters: r.ARABIC_ROAD_CHAPTERS,
      seed: r.arabicSeed,
      levels: l.LEVEL_MAX,
    };
  },
  ledger: (state, look) => import('./ledger.ts').then((m) => m.arabicLedger(state, look)),
  milestone: () => import('./milestone.ts').then((m) => m.kit),
  guidebook: () => import('./guide.ts').then((m) => m.chapter()),
  skills: ['listen', 'read', 'write', 'speak'],
  hallPlaces: ['court', 'common'],
  Hall: Caravanserai,
};
