// What the room says of your own look while a piece of it isn't here (#1694).
import { useEffect, useState } from 'react';
import type { Look } from '../../avatar/looks.ts';
import { shapes, shapesOf } from '../../avatar/shapes.ts';

/** A load this long is slow enough to speak of. */
export const SLOW_MS = 1500;

/** `tried`: `useShapes` of the whole look. 'lost' only with a figure to stand there without it. */
export function useLookLine(look: Look, tried: boolean): 'slow' | 'lost' | undefined {
  const here = shapes.ready(shapesOf(look));
  const waiting = !here && !tried;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLate(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [waiting]);
  // A piece known to be missing is said, whatever else is still on its way. Without a body or a
  // head the room's own failure line speaks.
  const lost = !here && (tried || shapes.missing(shapesOf(look)));
  if (lost && shapes.figure(look)) return 'lost';
  return waiting && late ? 'slow' : undefined;
}
