// Is the message form open over the screen (#1555)? Every icon opens the one form App mounts.
import { useSyncExternalStore } from 'react';

let open = false;
const watchers = new Set<() => void>();

export function setMessageOpen(next: boolean) {
  open = next;
  watchers.forEach((tell) => tell());
}
export const messageOpen = () => open;
export const useMessageOpen = () =>
  useSyncExternalStore(
    (tell) => {
      watchers.add(tell);
      return () => void watchers.delete(tell);
    },
    messageOpen,
    messageOpen,
  );
