import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

test.describe('achievements and titles in Your House (#177)', () => {
  test('wearing a title saves it, and the HUD shows it under your name', async ({ page }) => {
    const updates: unknown[] = [];
    await signedIn(page, updates, [], null, [], { earned: ['overspeed'] });
    await page.goto('/');
    await expect(page.locator('.hud__title')).toHaveText('Wanderer');
    await page.goto('/house#trophies');
    const wall = page.getByRole('region', { name: 'Achievements' });
    await expect(wall.getByRole('radio', { name: 'Your level’s title' })).toBeChecked();
    await wall.locator('label', { hasText: 'the Quick-Eared' }).click();
    await expect(wall.getByRole('radio', { name: 'the Quick-Eared' })).toBeChecked();
    await expect.poll(() => updates).toContainEqual({ title: 'the Quick-Eared' });
    await page.goto('/');
    await expect(page.locator('.hud__title')).toHaveText('the Quick-Eared');
  });
});
