import { useLayoutEffect, useRef } from 'react';
import { Button } from '../ui/Button.tsx';

/**
 * A load that failed, with a way to ask again (#1415). The words and the button usually go with the
 * press: the keyboard's place then moves to what held them, so it stays in the room.
 */
export function LoadFailed({ children, onRetry }: { children: string; onRetry?: () => void }) {
  const at = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = at.current;
    const box = el?.parentElement;
    // What holds the box, for when the box goes too (“Needs you”, as Home says it all once).
    const outer = box?.parentElement;
    return () => {
      if (!el || !box || !el.contains(document.activeElement)) return;
      queueMicrotask(() => {
        const to = box.isConnected ? box : outer;
        // Only when nothing has the place (the page, or a dialog around the box): Back from a
        // player has already put it on their name.
        if (!to?.isConnected || !document.activeElement?.contains(to)) return;
        // A panel that is a Tab stop already stays one.
        if (!to.hasAttribute('tabindex')) to.tabIndex = -1;
        to.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <div ref={at} className="admin-failed">
      <p role="alert">{children}</p>
      {onRetry && (
        <Button kind="plain" className="admin-retry" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
