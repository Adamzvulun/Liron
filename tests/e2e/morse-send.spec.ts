import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn, type SubjectCall } from './fake-supabase.ts';

/** Keys a code ("-.-") on the space bar at 10 wpm. */
async function key(page: Page, code: string) {
  for (const e of code) {
    await page.keyboard.down('Space');
    await page.waitForTimeout(e === '-' ? 360 : 120);
    await page.keyboard.up('Space');
    await page.waitForTimeout(120);
  }
}

test.describe('Sending at the telegraph table (#35, #36, #37)', () => {
  test('keying K with the space bar reads as K, and the drill is saved', async ({ page }) => {
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls);
    await page.goto('/signal-tower');
    await page.getByRole('tab', { name: /^Lamp room/ }).click();
    await page.getByRole('button', { name: /Sending/ }).click();
    await page.getByRole('button', { name: 'Sit at the key' }).click();
    await expect(page.getByText('Key this')).toBeVisible();

    await key(page, '-.-');
    await page.waitForTimeout(400);
    await expect(page.locator('.send__read-text')).toHaveText('K');

    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('heading', { name: 'Your fist' })).toBeVisible();
    await expect(page.getByText('Dah ÷ dit')).toBeVisible();
    await expect.poll(() => calls.some((c) => c.rpc === 'record_result')).toBe(true);
    for (const c of calls.filter((c) => c.rpc === 'record_result')) {
      expect(c.args).toMatchObject({ p_subject: 'morse', p_skill: 'send' });
    }
    expect(calls.find((c) => c.rpc === 'save_subject_state')?.args).toMatchObject({
      p_state: { sending: { drills: 1 } },
    });
  });
});
