import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// Windows high contrast (#998): what is on must show without the site's own colors.

const paint = (el: Locator) =>
  el.evaluate((e) => {
    const c = getComputedStyle(e);
    return { background: c.backgroundColor, width: parseFloat(c.width) };
  });

test.beforeEach(({ page }) => page.emulateMedia({ forcedColors: 'active' }));

for (const minutes of [0, 7]) {
  test(`the daily goal’s bar shows ${minutes} of 15 minutes`, async ({ page }) => {
    await signedIn(page, [], [], undefined, [], { today: { minutes } });
    await page.goto('/notice-board');
    const bar = page.getByRole('progressbar', { name: 'Daily goal progress' });
    await expect(bar).toBeVisible();
    const track = await paint(bar);
    const fill = await paint(bar.locator('.hud__fill'));
    expect(fill.background).not.toBe(track.background);
    expect(fill.background).not.toContain(', 0)'); // not see-through
    if (minutes === 0) expect(fill.width).toBe(0);
    else expect(fill.width).toBeGreaterThan(track.width / 3);
  });
}

test('a Morse lesson marks its newest letter', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 6, runs: 3 });
  await page.goto('/signal-tower?open=koch');
  const letters = page.getByLabel('Letters you have').locator('span');
  await expect(letters).toHaveCount(6);
  expect((await paint(letters.last())).background).not.toBe(
    (await paint(letters.first())).background,
  );
});

test('the sending drill marks the letter to key next', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 6, runs: 3 });
  await page.goto('/signal-tower?open=sending');
  await page.getByRole('button', { name: 'Sit at the key' }).click();
  const line = (el: Locator) => el.evaluate((e) => getComputedStyle(e).textDecorationLine);
  expect(await line(page.locator('.send__char.is-current'))).toBe('underline');
});

test('a switch in Settings is the system’s own, so on and off look different', async ({ page }) => {
  await signedIn(page);
  await page.goto('/settings');
  const sound = page.getByRole('switch', { name: 'Clicks and chimes' });
  // The painted block loses its colors here; the platform's box draws its own tick.
  await expect(sound).toHaveCSS('appearance', 'auto');
  await expect(sound).toBeChecked();
  const on = await sound.screenshot();
  await sound.click();
  await expect(sound).not.toBeChecked();
  await page.mouse.move(0, 0);
  await sound.blur();
  expect((await sound.screenshot()).equals(on)).toBe(false);
});
