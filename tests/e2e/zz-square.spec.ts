// PROBE: the tap test again, waiting until the view has been drawn at its final size.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { player } from './square.ts';

const sign = (page: Page, id: string) => page.locator(`a.city__place--${id}`).locator('.city__plaque');

for (const drawn of [false, true])
  test(`a tap on each sign opens, ${drawn ? 'drawn first' : 'as written'}`, async ({ page }) => {
    await player(page);
    await page.goto('/');
    for (const id of ['tower', 'tower', 'caravanserai', 'board', 'house', 'market', 'arena']) {
      await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
      await expect(page.getByRole('navigation', { name: 'Next on your road' })).toBeVisible();
      await expect(page.locator('.city__plaque')).toHaveCount(6);
      await page.evaluate(() => document.fonts.ready);
      if (drawn)
        await page.waitForFunction(() => {
          const view = document.querySelector('.city__view');
          const sizer = document.querySelector('.city__sizer');
          return !!view && !!sizer && Math.abs(sizer.getBoundingClientRect().height - view.clientHeight) < 1;
        });
      await sign(page, id).evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
      await expect(sign(page, id)).toBeVisible();
      await sign(page, id).tap({ timeout: 8000 });
      await expect(page).not.toHaveURL(/\/$/);
      await page.goBack();
      await expect(page).toHaveURL(/\/$/);
    }
  });
