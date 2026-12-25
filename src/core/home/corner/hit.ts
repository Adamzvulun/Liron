// Which piece a tap met (#1024): the topmost one painted there, as the player sees it.
import type { Drawn } from './pictures.ts';

const art = new Map<string, HTMLImageElement>();
/** A picture to read pixels from; the browser already has it for the scene. */
export function artOf(href: string): HTMLImageElement {
  let image = art.get(href);
  if (!image) {
    image = new Image();
    // One that failed is asked for again at the next look.
    image.onerror = () => art.delete(href);
    image.src = href;
    art.set(href, image);
  }
  return image;
}

let pen: CanvasRenderingContext2D | null | undefined;

/** Whether the piece's picture is painted at a point of the stage. */
function painted({ href, box: [left, top, width, height] }: Drawn, x: number, y: number) {
  const [u, v] = [(x - left) / width, (y - top) / height];
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return false;
  const image = artOf(href);
  if (!image.naturalWidth) return false;
  // One pixel to read in: a tap's reach looks at many points.
  pen ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!pen) return false;
  pen.clearRect(0, 0, 1, 1);
  pen.drawImage(image, u * image.naturalWidth, v * image.naturalHeight, 1, 1, 0, 0, 1, 1);
  return (pen.getImageData(0, 0, 1, 1).data[3] ?? 0) > 128;
}

/** `drawn` is in the order drawn, so the last painted there is the one seen. Rugs are floor. */
export const pieceAt = (drawn: readonly Drawn[], x: number, y: number): string | null =>
  drawn.findLast((p) => !p.flat && painted(p, x, y))?.id ?? null;

/** How far off a finger still means it, and how near a small piece wins, in screen px (#1473). */
export const REACH = 22;
export const SMALL_REACH = 12;
/** A piece drawn narrower or lower than this on the screen is small. */
export const SMALL = 24;

/**
 * What `find` first answers at a point within `reach` of (`x`, `y`), the point itself left out:
 * rings, nearest first.
 */
export function within<T>(
  x: number,
  y: number,
  reach: number,
  find: (x: number, y: number) => T | null | undefined,
): T | null {
  for (let ring = 1; ring <= 6; ring++)
    for (let turn = 0; turn < 16; turn++) {
      const [r, a] = [(reach * ring) / 6, (turn * Math.PI) / 8];
      const found = find(x + r * Math.cos(a), y + r * Math.sin(a));
      if (found) return found;
    }
  return null;
}
