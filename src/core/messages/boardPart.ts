// The form's own file (#1555), asked for apart from the first load.
import { loadAgain } from '../loadAgain.ts';

const load = loadAgain(() => import('./MessageBoard.tsx'), true);
let got: typeof import('./MessageBoard.tsx').MessageBoard | undefined;
/** The form once it is here. */
export const board = () => got;
export const fetchBoard = async () => (got = (await load()).MessageBoard);
