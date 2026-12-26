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
    return () => {
      if (!el || !box || !el.contains(document.activeElement)) return;
      queueMicrotask(() => {
        if (!box.isConnected) return;
        box.tabIndex = -1;
        box.focus({ preventScroll: true });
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
