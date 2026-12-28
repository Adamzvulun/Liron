import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

/**
 * The square picks one layout for a window and keeps it (#1132): the phone's, which pans
 * sideways, or the computer's, which holds wide. Every size is set here, so one project will do.
 */
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'phone', 'the sizes are set here; one run is enough');
});

declare global {
  interface Window {
    /** How often the view has changed layout; -1 until the view is first seen. */
    layoutChanges: number;
  }
}

/** From before the page loads: counts each time the view starts or stops panning sideways. */
const watch = (page: Page) =>
  page.addInitScript(() => {
    window.layoutChanges = -1;
    let was = false;
    new MutationObserver(() => {
      const el = document.querySelector('.city__view');
      if (!el) return;
      const pans =
        /auto|scroll/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1;
      if (window.layoutChanges < 0 || pans !== was) window.layoutChanges++;
      was = pans;
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });

const changes = (page: Page) => page.evaluate(() => window.layoutChanges);

/** Layout changes in a measured window from now. A flicker makes several a second. */
async function changesOver(page: Page) {
  const before = await changes(page);
  await page.waitForTimeout(1500);
  return (await changes(page)) - before;
}

/** At most one change while it loaded, and none after. */
async function holdsStill(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const loading = await changes(page);
  expect(loading, 'the square was never seen').toBeGreaterThanOrEqual(0);
  expect.soft(loading, 'layout changes while loading').toBeLessThanOrEqual(1);
  expect(await changesOver(page), 'layout changes after loading').toBe(0);
}

// Upright, but the view under the bar and over the dock is wider than tall: a layout picked from
// the view would flip without end.
test(
  'the square, just opened, holds still at 500x540 (#1132)',
  { tag: '@phone' },
  async ({ page }) => {
    await page.setViewportSize({ width: 500, height: 540 });
    await signedIn(page);
    await watch(page);
    await page.goto('/');
    // The bar’s landmark, there on either layout once it has a step.
    await expect(
      page.getByRole('navigation', { name: 'Next on your road', includeHidden: true }),
    ).toBeAttached();
    await holdsStill(page);
  },
);
