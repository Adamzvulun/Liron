import { useMemo, useState, type CSSProperties } from 'react';
import { paintFigure, type FigureOptions } from './figure.ts';
import type { Look } from './looks.ts';
import { AVATAR_BOX, isTall } from './paint.ts';
import { shapes, shapesOf, useShapes } from './shapes.ts';

/** Full figure, or head and shoulders for the HUD portrait. */
const VIEWS = {
  full: `0 0 ${AVATAR_BOX.width} ${AVATAR_BOX.height + 10}`,
  // Wide enough for the tallest hats to stay inside the round frames.
  portrait: '25 17 150 150',
} as const;

/** A full figure left to size itself (the mirrors) takes in what is held up past the box (#1955):
 * the same shape, so nothing around it moves, with the feet as far up from its foot. */
const TALL = '0 -105 270 445.5';

/**
 * A person, painted from their look (#28, #1054). The same drawing serves the city, the HUD
 * portrait, the cards and Your House; only the size and the view change. Its box has its size from
 * the start; nobody is seen half dressed, and a new look takes over only once it is whole.
 */
export function Avatar({
  look,
  view = 'full',
  shadow = view === 'full',
  className,
  width,
  height,
  style,
  pole = false,
  pet = true,
  sit = false,
  side,
  flip,
  aloft,
}: {
  look: Look;
  view?: keyof typeof VIEWS;
  shadow?: boolean;
  className?: string;
  width?: number | string;
  height?: number | string;
  style?: CSSProperties;
  /** Nour's staff and lantern; only the guide carries it. */
  pole?: boolean;
  /** The companion beside the person; the home draws it on its own (task 7.5). */
  pet?: boolean;
  /** Sitting down (the home, task 7.6). */
  sit?: boolean;
  /** Seen from behind, or mirrored: walking in Your House from the corner (#1023). */
  side?: FigureOptions['side'];
  flip?: boolean;
  /** Only what is held up, or all but it (figure.ts). */
  aloft?: FigureOptions['aloft'];
}) {
  const needs = shapesOf(look, pole);
  const settled = useShapes(needs);
  const full = shapes.ready(needs);
  const [last, setLast] = useState<Look>();
  // The first look makes do without a piece that failed; a later one waits until it has it.
  const draws = (full || (settled && !last)) && !!shapes.figure(look, pole);
  if (draws && last !== look) setLast(look);
  const shown = draws ? look : last;
  // The pieces that are in: one that comes late is painted though the look is the same.
  const here = needs.filter(shapes.piece).length;

  // The markup comes from our own shapes and validated look values, never from free text.
  const svg = useMemo(() => {
    const got = shown && shapes.figure(shown, pole);
    return got ? paintFigure(shown, got, { side, flip, shadow, pole, pet, sit, aloft }) : '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, here, shadow, pole, pet, sit, side, flip, aloft]);

  return (
    <svg
      className={className}
      aria-hidden="true"
      width={width}
      height={height}
      style={style}
      viewBox={view === 'full' && !width && !height && isTall(look) ? TALL : VIEWS[view]}
      overflow={view === 'full' ? 'visible' : 'hidden'}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
