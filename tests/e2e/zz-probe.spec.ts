import { test } from '@playwright/test';

test('the clock and an event’s timeStamp, restored as dialog-focus does', async ({ page }) => {
  await page.addInitScript(() => {
    const stamp = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp');
    Object.assign(window, { stamp });
  });
  await page.clock.install();
  await page.goto('/welcome/');
  const read = () => page.evaluate(() => `${new Event('n').timeStamp}`);
  console.log('PROBE faked', await read(), await page.waitForTimeout(600), await read());
  await page.evaluate(() =>
    Object.defineProperty(Event.prototype, 'timeStamp', (window as unknown as { stamp: PropertyDescriptor }).stamp),
  );
  console.log('PROBE restored', await read(), await page.waitForTimeout(600), await read());
});
