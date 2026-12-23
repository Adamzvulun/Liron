/** A path's closed rings of points. */
export const rings = (d: string) =>
  d
    .split('M')
    .filter(Boolean)
    .map((ring) =>
      ring
        .replace('z', '')
        .split('L')
        .map((p) => p.split(' ').map(Number) as [number, number]),
    );
/** The nonzero winding rule, as the browser fills a path. */
export function inside(shape: [number, number][][], x: number, y: number) {
  let winding = 0;
  for (const ring of shape)
    ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length] ?? [ax, ay];
      if (ay <= y !== by <= y && x < ax + ((y - ay) / (by - ay)) * (bx - ax))
        winding += by > ay ? 1 : -1;
    });
  return winding !== 0;
}
