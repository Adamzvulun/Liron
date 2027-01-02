// One run of something a touch starts in the house (#1959): the bird’s tune, the train’s round.
import { useEffect, useRef, useState } from 'react';

/**
 * `start` does nothing while a run is on. `tell` gets how far it is, 0 to 1, and null once it
 * stands again. With `frames` it is told each frame; else only as it begins and ends. `begin`
 * starts what is heard and returns what stops it.
 */
export function oneRound(
  ms: number,
  tell: (progress: number | null) => void,
  { frames = false, begin }: { frames?: boolean; begin?: () => () => void } = {},
) {
  let silence: (() => void) | undefined;
  let cancel: (() => void) | undefined;
  const stop = () => {
    if (!cancel) return;
    cancel();
    cancel = undefined;
    silence?.();
    tell(null);
  };
  const start = () => {
    if (cancel || document.hidden) return;
    silence = begin?.();
    tell(0);
    const end = setTimeout(stop, ms);
    let frame = 0;
    if (frames) {
      let from: number | undefined;
      const step = (now: number) => {
        from ??= now;
        tell(Math.min(1, (now - from) / ms));
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }
    cancel = () => {
      clearTimeout(end);
      if (frames) cancelAnimationFrame(frame);
    };
  };
  return { start, stop };
}

/** Calls `run` each time the tab is hidden; returns the way to stop listening. */
export function onHidden(run: () => void): () => void {
  const changed = () => document.hidden && run();
  document.addEventListener('visibilitychange', changed);
  return () => document.removeEventListener('visibilitychange', changed);
}

/** `oneRound` for a component: stopped as the tab hides and as the component goes. */
export function useRound(ms: number, options?: Parameters<typeof oneRound>[2]) {
  const [progress, setProgress] = useState<number | null>(null);
  const [round] = useState(() => oneRound(ms, setProgress, options));
  const stop = useRef(round.stop);
  useEffect(() => {
    const off = onHidden(stop.current);
    const end = stop.current;
    return () => {
      off();
      end();
    };
  }, []);
  return { running: progress !== null, progress: progress ?? 0, ...round };
}
