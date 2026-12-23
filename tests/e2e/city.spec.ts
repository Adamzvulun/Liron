import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

test.describe('the city square (#24)', () => {
  test('shows every place with its plaque, and your character', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    await expect(page).toHaveTitle('Waymark');
    await expect(page.getByRole('heading', { level: 1, name: 'Waymark' })).toBeVisible();
    for (const name of ['Signal Tower', 'Caravanserai', 'Notice Board', 'Your House', 'Market']) {
      await expect(page.getByRole('heading', { name })).toBeVisible();
    }
    await expect(
      page.getByRole('link', { name: 'Signal Tower: Morse code by sound and light' }),
    ).toBeAttached();
    await expect(page.getByRole('img', { name: 'Your character' })).toBeAttached();
    await expect(page.getByRole('link', { name: 'The Arena' })).toBeVisible();
  });

  test('on a wide screen, fills the window without distortion, with no dock', async ({ page }) => {
    test.skip(test.info().project.name === 'phone', 'sets its own wide sizes; one run is enough');
    await signedIn(page);
    for (const size of [
      { width: 1366, height: 768 },
      { width: 1866, height: 935 },
      { width: 1600, height: 1000 },
    ]) {
      await page.setViewportSize(size);
      await page.goto('/');
      const box = await page.locator('.city__stage').boundingBox();
      expect(box).not.toBeNull();
      if (!box) return;
      expect(box.width / box.height).toBeCloseTo(1920 / 1080, 2);
      // Covers the whole window: no empty bands.
      expect(box.x).toBeLessThanOrEqual(0.5);
      expect(box.y).toBeLessThanOrEqual(0.5);
      expect(box.x + box.width).toBeGreaterThanOrEqual(size.width - 0.5);
      expect(box.y + box.height).toBeGreaterThanOrEqual(size.height - 0.5);
      // Wide screens have no dock (the square is loaded once the name shows).
      await page.getByText('Adam', { exact: true }).waitFor();
      await expect(
        page.getByRole('navigation', { name: 'Places' }),
        `a dock at ${size.width}×${size.height}`,
      ).toHaveCount(0);
    }
  });

  test('ambient animations stop when the system asks for reduced motion', async ({
    page,
  }, info) => {
    test.skip(info.project.name === 'phone', 'a touch screen keeps the square still anyway');
    await signedIn(page);
    await page.goto('/');
    const smoke = page.locator('.city .wm-smoke').first();
    expect(await smoke.evaluate((el) => getComputedStyle(el).animationName)).toBe('wm-smoke');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await smoke.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    // Still, a piece needs no layer of its own.
    expect(await smoke.evaluate((el) => getComputedStyle(el).willChange)).toBe('auto');
  });

  test('an upright phone fills the height, pans from the compass, and has a dock', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own phone size; one run is enough');
    await signedIn(page);
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto('/');
    await page.getByText('Adam', { exact: true }).waitFor();
    const view = page.locator('.city__view');
    const stage = page.locator('.city__stage');
    // The view shrinks once the HUD has loaded above it; the stage follows.
    await expect
      .poll(async () => {
        const [b, v] = [await stage.boundingBox(), await view.boundingBox()];
        return b && v ? Math.abs(b.height - v.height) : Infinity;
      })
      .toBeLessThan(1);
    const box = await stage.boundingBox();
    if (!box) return;
    expect(box.width / box.height).toBeCloseTo(1920 / 1080, 2);
    // The compass (x = 1010 of 1920) starts in the middle of the view.
    const centre = await view.evaluate(
      (el) => (el.scrollLeft + el.clientWidth / 2) / (el.scrollWidth / 1920),
    );
    expect(Math.abs(centre - 1010)).toBeLessThan(5);
    // No sideways page scroll: only the view pans.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      412,
    );
    const dock = page.getByRole('navigation', { name: 'Places' });
    for (const name of ['Signal Tower', 'Caravanserai', 'Quests', 'House', 'Market']) {
      const link = dock.getByRole('link', { name });
      await expect(link).toBeVisible();
      const b = await link.boundingBox();
      expect(b?.height ?? 0).toBeGreaterThanOrEqual(48); // thumb-sized
    }
    await dock.getByRole('link', { name: 'Quests' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Notice Board' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Hear your first two sounds/ })).toBeVisible();
  });
});

test.describe('the message to all players (#853)', () => {
  test('shows as a card, stays closed once closed, and axe is clean', async ({ page }) => {
    await signedIn(page);
    await page.route('**/rest/v1/announcements*', (route) =>
      route.fulfill({ json: [{ id: 7, text: 'Maintenance tonight <b>at nine</b>' }] }),
    );
    await page.goto('/');
    const card = page.getByRole('complementary', { name: 'A message from Waymark' });
    await expect(card).toContainText('Maintenance tonight <b>at nine</b>');
    await page.screenshot({ path: process.env.ANNOUNCE_SHOT ?? 'test-results/announce.png' });
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await card.getByRole('button', { name: 'Close message' }).click();
    await expect(card).toHaveCount(0);
    await expect(page.locator('body')).not.toBeFocused();
    await page.reload();
    await expect(page.getByRole('img', { name: 'Your character' })).toBeAttached();
    await expect(card).toHaveCount(0);
  });

  test('a failed load shows nothing and the square still works', async ({ page }) => {
    await signedIn(page);
    await page.route('**/rest/v1/announcements*', (route) =>
      route.fulfill({ status: 500, json: { message: 'boom' } }),
    );
    await page.goto('/');
    await expect(page.getByRole('img', { name: 'Your character' })).toBeAttached();
    await expect(page.getByRole('complementary', { name: 'A message from Waymark' })).toHaveCount(
      0,
    );
  });
});
