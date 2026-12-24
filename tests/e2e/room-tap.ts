import type { Page } from '@playwright/test';
import { cellFeet } from '../../src/core/home/projection.ts';

/** Taps a point of today's room's 1920 × 1080 stage, panning the room to it first if need be. */
export async function tapStage(page: Page, x: number, y: number) {
  // The room or the roof: whichever is shown, never the placeholder while it loads (after a
  // reload it matched that, and was gone by the time it was scrolled).
  const shown = page.locator('.room:not(.room--loading)');
  await shown.scrollIntoViewIfNeeded();
  await shown.evaluate(
    (el, [x]) => {
      const stage = el.querySelector('.room__stage') as HTMLElement;
      const scale = stage.getBoundingClientRect().width / 1920;
      const left = x * scale;
      if (left < el.scrollLeft + 40 || left > el.scrollLeft + el.clientWidth - 40)
        el.scrollTo({ left: left - el.clientWidth / 2 });
    },
    [x],
  );
  const box = await page.locator('.room__stage').boundingBox();
  if (!box) throw new Error('no room');
  const scale = box.width / 1920;
  await page.mouse.click(box.x + x * scale, box.y + y * scale);
}

/** Taps the middle of a floor cell. */
export const tapCell = (page: Page, col: number, row: number) =>
  tapStage(page, ...cellFeet(col, row));
