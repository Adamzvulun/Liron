import type { Locator } from '@playwright/test';

// What the player sees, read off the screen: a system color can be see-through, and a track
// can keep the site's own.
export type Rgb = number[];
type Clip = { x: number; y: number; width: number; height: number };
/** The element's pixels, or a clip of the window's: a whole element takes seconds on a phone. */
export const pixels = async (el: Locator, clip?: Clip) => {
  const png = (
    await (clip
      ? el.page().screenshot({ animations: 'disabled', clip })
      : el.screenshot({ animations: 'disabled' }))
  ).toString('base64');
  return el.page().evaluate(async (png) => {
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await img.decode();
    const g = new OffscreenCanvas(img.width, img.height).getContext(
      '2d',
    ) as OffscreenCanvasRenderingContext2D;
    g.drawImage(img, 0, 0);
    const { data, width, height } = g.getImageData(0, 0, img.width, img.height);
    return { data: Array.from(data), width, height };
  }, png);
};

/** The color at a point of an element: across as a share of its width, at mid height. */
export const at = async (el: Locator, across: number, down = 0.5): Promise<Rgb> => {
  const { data, width, height } = await pixels(el);
  const i = 4 * (Math.floor(down * (height - 1)) * width + Math.floor(across * (width - 1)));
  return data.slice(i, i + 3);
};

/** An element's ground: the color most of it is. */
export const ground = async (el: Locator): Promise<Rgb> => {
  const { data } = await pixels(el);
  const seen = new Map<string, number>();
  for (let i = 0; i < data.length; i += 4) {
    const c = data.slice(i, i + 3).join();
    seen.set(c, (seen.get(c) ?? 0) + 1);
  }
  return ([...seen].sort((x, y) => y[1] - x[1])[0]?.[0] ?? '').split(',').map(Number);
};

/** WCAG's contrast ratio. */
export const ratio = (a: Rgb, b: Rgb) => {
  const lum = (c: Rgb) => {
    const [r = 0, g = 0, bl = 0] = c.map((v) =>
      v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi = 0, lo = 0] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
