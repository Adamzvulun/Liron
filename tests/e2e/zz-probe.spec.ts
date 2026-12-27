import type { Page } from '@playwright/test';
import { codeFor } from '../../src/subjects/morse/code.ts';
import { test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// The edges of the keying desk (#1557) that morse-key-in-sight.spec.ts leaves: a long reading on
// a computer, and a failed save under the desk.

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


for (const [width, height] of [[375, 548], [320, 548], [844, 340]] as const)
  test(`probe ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await signedIn(page, [], [], listener);
    await page.route('**/rest/v1/rpc/save_session_on', (route) => route.fulfill({ status: 500, json: { message: 'down' } }));
    await page.goto('/signal-tower?open=sending');
    await page.getByRole('button', { name: 'Sit at the key' }).click();
    await key(page, 'E');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('button', { name: 'Key another' }).click();
    await page.getByRole('button', { name: 'Try again' }).waitFor();
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: `/tmp/claude-0/s/104994666028/scratchpad/low-${width}x${height}.png` });
    await page.unroute('**/rest/v1/rpc/save_session_on');
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByText('It’s saved now.').waitFor();
    await page.screenshot({ path: `/tmp/claude-0/s/104994666028/scratchpad/saved-${width}x${height}.png` });
  });
