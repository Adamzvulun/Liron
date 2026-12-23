import { expect, test } from './fixtures.ts';

for (const name of ['blocked', 'fine'] as const) {
  test(name, async ({ page }) => {
    test.setTimeout(8000);
    await page.goto('/');
    await page.setContent('<a href="#x">go</a>');
    if (name === 'blocked')
      await page.evaluate(() => {
        (window as never as { spin: () => void }).spin = function spinForever() { for (;;); };
        document.querySelector('a')!.onclick = () => setTimeout((window as never as { spin: () => void }).spin, 0);
      });
    await page.getByRole('link').click();
    await expect(page).toHaveURL(/nope$/);
  });
}
test('passes', async ({ page }) => {
  await page.goto('/');
});
