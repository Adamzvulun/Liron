import { loadAgain } from '../loadAgain.ts';

/** The keeper’s room’s code, for its sheet and for the page at its address alike. */
export const adminPart = loadAgain(() => import('./Admin.tsx'), true);
