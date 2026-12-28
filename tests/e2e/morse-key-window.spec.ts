import type { Page } from '@playwright/test';
import { codeFor } from '../../src/subjects/morse/code.ts';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// The edge of the keying desk (#1557) that morse-key-in-sight.spec.ts leaves: a failed save
// under it.

const DIT = 90;

async function key(page: Page, letter: string) {
  for (const element of codeFor(letter) ?? '') {
    await page.keyboard.down('Space');
    await page.waitForTimeout(element === '.' ? DIT : 3 * DIT);
    await page.keyboard.up('Space');
    await page.waitForTimeout(DIT);
  }
  await page.waitForTimeout(3 * DIT);
}

const listener = {
  unlocked: 6,
  met: [...'KMURES'],
  trials: [],
  sending: { drills: 0, ditMs: DIT },
};

test('a failed save is seen whole under the desk (375x548)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 548 });
  await signedIn(page, [], [], listener);
  await page.route('**/rest/v1/rpc/save_session_on', (route) =>
    route.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.goto('/signal-tower?open=sending');
  await page.getByRole('button', { name: 'Sit at the key' }).click();
  await key(page, 'E');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Key another' }).click();
  await expect(page.getByText('Key this')).toBeAttached();
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 });
  // And its button: all in sight, with nothing over it.
  const again = page.getByRole('button', { name: 'Try again' });
  await expect(again).toBeInViewport({ ratio: 1 });
  await again.click({ trial: true, timeout: 2000 });
  // With text twice the size, the key's words stay inside the key.
  await page.addStyleTag({ content: ':root { font-size: 200% !important }' });
  const spill = () =>
    page.locator('.send__key').evaluate((key) => {
      const words = key.querySelector('.send__key-hint')?.getBoundingClientRect();
      const box = key.getBoundingClientRect();
      if (!words) return Infinity;
      return Math.max(0, box.top - words.top, words.bottom - box.bottom);
    });
  await expect.poll(spill).toBe(0);
});
