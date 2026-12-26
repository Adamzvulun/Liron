// The hall of a story that is off (#1487): the app says so, the shared frame shows it, and no
// subject has to know.
import { createContext } from 'react';

/**
 * Follows this hall's story again, resolving false if it couldn't be saved. Null while it is on,
 * 'unread' while the choice is still on its way: the bar holds its place and asks for nothing.
 */
export const FollowContext = createContext<(() => Promise<boolean>) | 'unread' | null>(null);
