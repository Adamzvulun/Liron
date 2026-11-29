import { expect, test } from './fixtures.ts';

const night = (page: import('@playwright/test').Page) =>
  page.locator('.scene__night').evaluate((el) => Number(getComputedStyle(el).opacity));

test('scrolling down the landing page turns dusk into night', async ({ page }) => {
  await page.goto('/welcome/');
  await expect.poll(() => page.locator('.scene__night').count()).toBe(1);
  await expect.poll(() => page.evaluate(() => document.body.dataset.scene)).toBe('0');
  const before = await night(page);
  await page.locator('[data-scene="4"]').scrollIntoViewIfNeeded();
  await page.locator('[data-scene="4"]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect
    .poll(() => page.evaluate(() => Number(document.body.dataset.scene)))
    .toBeGreaterThanOrEqual(3);
  await expect.poll(() => night(page)).toBeGreaterThan(before);
});

test('under reduced motion the layers change instantly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/welcome/');
  await expect.poll(() => page.locator('.scene__night').count()).toBe(1);
  for (const sel of ['.scene__night', '.scene__stars', '.scene__glow--1']) {
    const d = await page.locator(sel).evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(d, sel).toBe('0s');
  }
  expect(
    await page.locator('.scene__glow--1').evaluate((el) => getComputedStyle(el).animationName),
  ).toBe('none');
});
