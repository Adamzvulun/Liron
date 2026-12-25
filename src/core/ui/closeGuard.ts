import { createContext, type RefObject } from 'react';

/** What a panel asks before it closes: may it, for a press at this time? (#1398) */
export type CloseGuard = RefObject<((at: number) => boolean) | null>;
export const CloseGuardContext = createContext<CloseGuard | null>(null);
