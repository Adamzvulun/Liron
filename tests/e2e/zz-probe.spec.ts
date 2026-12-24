import { test } from '@playwright/test';

test('a double click selects a word', async ({ page }) => {
  await page.goto('/welcome/');
  await page.evaluate(() => (document.body.innerHTML = '<p id="p" style="font-size:30px">Selectable words here</p>'));
  await page.locator('#p').dblclick();
  console.log('PROBE selection on a plain paragraph:', JSON.stringify(await page.evaluate(() => String(getSelection()))));
});
