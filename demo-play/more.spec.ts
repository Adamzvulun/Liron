import { expect, test, devices } from '@playwright/test';
import { appendFileSync } from 'node:fs';
const OUT = '/tmp/claude-0/s/317664824994/scratchpad/play1002';
const say = (s: string) => appendFileSync(`${OUT}/log-more.txt`, s + '\n');
const { defaultBrowserType: _, ...pixel } = devices['Pixel 7'];
test.use(pixel);

test('follow-ups', async ({ page }) => {
  // the chosen tab a moment after a tap
  await page.goto('/demo.html');
  await expect(page.locator('.place-picture img')).toHaveClass(/--in/);
  await page.getByRole('tab', { name: /Common room/ }).tap();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/shots/412-inn-later.png` });
  // double tap on the singer: where the second tap lands
  const b = (await page.getByRole('button', { name: /singer/ }).boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  for (const gap of [80, 250]) {
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(gap);
    const under = await page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.className, [x, y]);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(500);
    say(`double tap ${gap}ms: under 2nd tap=${under}; dialogs after=${await page.getByRole('dialog').count()}`);
    if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape');
  }
  // how long a story can be before the panel opens at its end
  await page.setViewportSize({ width: 360, height: 640 });
  for (const n of [3, 6, 8, 10]) {
    await page.goto(`/demo.html?storylen=${n}`);
    await page.getByRole('button', { name: /Chapter 1/ }).tap();
    await page.waitForTimeout(700);
    say(`story ${n * 63} chars: ` + (await page.locator('.dialog__board').evaluate((e) => `scrollTop ${e.scrollTop} of ${e.scrollHeight - e.clientHeight}`)));
    if (n === 10) await page.screenshot({ path: `${OUT}/shots/360-story630.png` });
  }
  await page.setViewportSize({ width: 600, height: 900 });
  await page.goto('/demo.html?rank=Ghost%20of%20the%20Ether&color=var(--teal)');
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/shots/600-ghost.png` });
});
