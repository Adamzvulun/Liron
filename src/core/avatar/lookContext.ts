import { createContext } from 'react';
import { DEFAULT_LOOK, type Look } from './looks.ts';

/** The player's own look, for a screen that draws them without being handed it (a hall). */
export const LookContext = createContext<Look>(DEFAULT_LOOK);
