// The roof on small phones (#1027): at its four corners nothing lies over the figure.
import type { Locator, Page } from '@playwright/test';
import { GRIDS } from '../../src/core/home/corner/grid.ts';
import { expect } from './fixtures.ts';

export const SMALL_PHONES = [
  [320, 568, 100],
  [320, 568, 200],
  [375, 667, 100],
  [375, 667, 200],
] as const;

/** The view is set again a frame after a resize or a change: waits two frames. */
export const viewSet = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** What of the buttons and lines lies over the figure. */
export const overFigure = (figure: Locator) =>
  figure.locator('path, ellipse, circle, rect, polygon').evaluateAll((all) => {
    const boxes = all.map((el) => el.getBoundingClientRect()).filter((r) => r.width);
    const left = Math.min(...boxes.map((r) => r.left));
    const top = Math.min(...boxes.map((r) => r.top));
    const right = Math.max(...boxes.map((r) => r.right));
    const bottom = Math.max(...boxes.map((r) => r.bottom));
    return [
      ...document.querySelectorAll(
        '.corner__ways > .btn, .corner__things > .btn, .corner__bar p, .corner .btn--main',
      ),
    ].flatMap((el) => {
      const r = el.getBoundingClientRect();
      const wide = Math.min(right, r.right) - Math.max(left, r.left);
      const high = Math.min(bottom, r.bottom) - Math.max(top, r.top);
      return wide > 0 && high > 0 ? [`${el.textContent}: ${Math.round(wide * high)}px²`] : [];
    });
  });

/** A small phone at this text size: walks the roof from the way in to each corner. */
export async function roundTheRoof(
  page: Page,
  figure: Locator,
  roof: Locator,
  [width, height, text]: readonly [number, number, number],
) {
  await page.setViewportSize({ width, height });
  await page.addStyleTag({ content: `:root { font-size: ${text * 1.125}% !important }` });
  const where = `${width}x${height} at ${text}%`;
  const { cols, rows } = GRIDS.roof;
  for (const [key, times, end] of [
    // From the way in, or from the back corner where the last round ended.
    ['ArrowDown', 0, 'the start'],
    ['ArrowDown', rows - 1, 'the left corner'],
    ['ArrowRight', cols - 1, 'the front corner'],
    ['ArrowUp', rows - 1, 'the right corner'],
    ['ArrowLeft', cols - 1, 'the back corner'],
  ] as const) {
    for (let i = 0; i < times; i++) await roof.press(key);
    await expect(page.locator('.corner__scene')).not.toHaveAttribute('data-walking', /.*/);
    // The start has no step to wait through.
    await viewSet(page);
    expect.soft(await overFigure(figure), `${where}, over the figure at ${end}`).toEqual([]);
  }
}
