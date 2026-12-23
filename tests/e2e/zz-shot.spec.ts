import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
test('shot', async ({ page }) => {
  await signedIn(page);
  await page.route('**/assets/walls-*.avif', () => new Promise(() => {}));
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/house?view=corner', { waitUntil: 'commit' });
  await expect(page.locator('.corner__loading')).toBeVisible();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: '/tmp/claude-0/s/317664824994/scratchpad/shots/1015/loading-room.png' });
});
