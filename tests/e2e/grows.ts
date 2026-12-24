import type { Page } from '@playwright/test';
import { expect } from './fixtures.ts';

/** Each selector's text is twice as big at 200% text; the page is left at its own size. */
export async function grows(page: Page, ...selectors: string[]) {
  const size = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  for (const selector of selectors) await expect(page.locator(selector).first()).toBeVisible();
  const before = await Promise.all(selectors.map(size));
  // 200% text: the root is 112.5% of the browser's size, so twice that is 225%.
  const doubled = await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  for (const [i, selector] of selectors.entries())
    await expect.poll(() => size(selector), selector).toBeCloseTo((before[i] ?? 0) * 2, 1);
  await doubled.evaluate((tag) => (tag as Element).remove());
}
