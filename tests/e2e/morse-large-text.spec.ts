import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// The Signal Tower's tightest screen: the Codebook on a small phone with large text (#1217).

/** 200% text: the root is 112.5% of the browser's size, so twice that is 225%. */
const doubled = (page: Page) =>
  page.addStyleTag({ content: ':root { font-size: 225% !important }' });

async function codebookWord(page: Page) {
  const met = [...'KMURESNAPTLWI.JZ=FOY,VG5'];
  await signedIn(page, [], [], { unlocked: met.length, met, trials: [1, 2] });
  await page.goto('/signal-tower?open=words');
  await page.getByRole('button', { name: 'Start a round' }).click();
  await expect(page.getByRole('button', { name: 'Answer' })).toBeVisible();
}

/** What is wider than the screen, or partly off it (#1251). */
const offScreen = (page: Page, controls: string) =>
  page.evaluate((selector) => {
    const screen = document.documentElement.clientWidth;
    const found: string[] = [];
    const over = document.documentElement.scrollWidth - screen;
    if (over > 0) found.push(`scrolls sideways by ${over}px`);
    for (const el of document.querySelectorAll(selector)) {
      const at = el.getBoundingClientRect();
      if (at.left < 0 || at.right > screen) found.push(`cut off: ${el.textContent}`);
    }
    return found;
  }, controls);

test('the Codebook’s keys, a long copy and its answer stay on a 320 px screen at 200% text (#1217, #1251)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await codebookWord(page);
  await doubled(page);
  await page.evaluate(() => document.fonts.ready);
  const key = page.locator('.lesson__pad').getByRole('button', { name: 'M', exact: true });
  await expect(key).toBeEnabled();
  for (let i = 0; i < 12; i++) await key.click();
  await expect(page.getByTestId('copied')).toHaveText('M'.repeat(12));
  expect(await offScreen(page, '.lesson__key, [data-testid="copied"] span')).toEqual([]);
  expect(
    await page
      .locator('.lesson__key')
      .evaluateAll((keys) =>
        keys.filter((k) => k.scrollWidth > k.clientWidth).map((k) => `spills: ${k.textContent}`),
      ),
  ).toEqual([]);
  await page.getByRole('button', { name: 'Answer' }).click();
  await expect(page.locator('.words__answer')).toContainText('M'.repeat(12));
  expect(await offScreen(page, '.words__verdict, .btn')).toEqual([]);
});
