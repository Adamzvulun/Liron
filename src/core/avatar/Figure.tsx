import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { paintFigure, type FigureOptions } from './figure.ts';
import type { Look } from './looks.ts';
import { AVATAR_BOX } from './paint.ts';
import { shapes, shapesOf } from './shapes.ts';

/** Full figure, or head and shoulders for the HUD portrait. */
const VIEWS = {
  full: `0 0 ${AVATAR_BOX.width} ${AVATAR_BOX.height + 10}`,
  portrait: '35 32 130 130',
} as const;

/**
 * The new traveler (#1054), with `Avatar`'s options. Its box has its size from the start and stays
 * empty until every shape is here, so nobody is seen half dressed. #1039 puts it in `Avatar`.
 */
export function Figure({
  look,
  view = 'full',
  shadow = view === 'full',
  className,
  width,
  height,
  style,
  side,
  flip,
  pole = false,
  pet,
  sit,
  turns,
}: FigureOptions & {
  look: Look;
  view?: keyof typeof VIEWS;
  className?: string;
  width?: number | string;
  height?: number | string;
  style?: CSSProperties;
}) {
  const needs = shapesOf(look, pole);
  const key = needs.join(' ');
  const [tried, setTried] = useState('');
  const settled = shapes.ready(needs) || tried === key;

  useEffect(() => {
    let here = true;
    void shapes.load(key.split(' ')).then(() => here && setTried(key));
    return () => {
      here = false;
    };
  }, [key]);

  const svg = useMemo(() => {
    const got = settled ? shapes.figure(look, pole) : undefined;
    return got ? paintFigure(look, got, { side, flip, shadow, pole, pet, sit, turns }) : '';
  }, [settled, look, side, flip, shadow, pole, pet, sit, turns]);

  return (
    <svg
      className={className}
      aria-hidden="true"
      width={width}
      height={height}
      style={style}
      viewBox={VIEWS[view]}
      overflow={view === 'full' ? 'visible' : 'hidden'}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
