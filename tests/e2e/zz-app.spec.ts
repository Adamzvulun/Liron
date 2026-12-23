import { expect, test } from './fixtures.ts';
import { friendCard, signedIn } from './fake-supabase.ts';

test('the app once', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  const friends = Array.from({ length: 8 }, (_, i) => friendCard('00000000-0000-0000-0000-0000000000f' + i, 'Friend ' + (i + 1)));
  await signedIn(page, [], [], null, [], { fellowship: { friends } });
  if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  await expect(page.locator('.city__friend')).toHaveCount(8);
  await page.waitForTimeout(1500);
  const boxes = await page.locator('.city__friend svg').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }));
  console.log(info.project.name, 'friend boxes', JSON.stringify(boxes));
  await page.screenshot({ path: '/tmp/claude-0/s/317664824994/scratchpad/p1054/app-square-' + info.project.name + '.png' });
  await page.goto('/house');
  await expect(page.getByRole('group', { name: /^Your room/ })).toBeVisible();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: '/tmp/claude-0/s/317664824994/scratchpad/p1054/app-house-' + info.project.name + '.png' });
  await page.goto('/');
  await page.goto('/house#wardrobe');
  await expect(page.getByRole('button', { name: 'Save my look' })).toBeVisible();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: '/tmp/claude-0/s/317664824994/scratchpad/p1054/app-wardrobe-' + info.project.name + '.png' });
  console.log('errors', JSON.stringify(errors));
});
