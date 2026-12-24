/** Room for the ink line around the outermost points, in the drawing's pixels. */
const PAD = 3;

/**
 * The box around a drawing's paths, as an SVG viewBox [x, y, width, height], or nothing for a
 * drawing with no path. The figure's paths are only absolute M, L and z (art/people/), so every
 * number in them is half of a point.
 */
export function boundsOf(art: string): [number, number, number, number] | undefined {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [, d = ''] of art.matchAll(/ d="([^"]*)"/g))
    for (const [, x, y] of d.matchAll(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g)) {
      left = Math.min(left, Number(x));
      right = Math.max(right, Number(x));
      top = Math.min(top, Number(y));
      bottom = Math.max(bottom, Number(y));
    }
  if (left > right) return undefined;
  return [left - PAD, top - PAD, right - left + 2 * PAD, bottom - top + 2 * PAD];
}
