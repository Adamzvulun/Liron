import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, expectCrash, removedByRelease, test, fadesDone } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

const PLACES = [
  ['arena', '/arena'],
  ['tower', '/signal-tower'],
  ['caravanserai', '/caravanserai'],
  ['board', '/notice-board'],
  ['house', '/house'],
  ['market', '/market'],
] as const;

test.describe('the city square (#24)', () => {
  test(
    'shows every place with its plaque, and your character',
    { tag: '@phone' },
    async ({ page }) => {
      await signedIn(page);
      await page.goto('/');
      await expect(page).toHaveTitle('Waymark');
      await expect(page.getByRole('heading', { level: 1, name: 'Waymark' })).toBeVisible();
      for (const name of ['Signal Tower', 'Caravanserai', 'Notice Board', 'Your House', 'Market']) {
        // An upright view hides a sign that isn't wholly in it (#1011): bring it in first.
        await page
          .locator('.city__plaque', { hasText: name })
          .evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
        await expect(page.getByRole('heading', { name })).toBeVisible();
      }
      await expect(
        page.getByRole('link', { name: 'Signal Tower: Morse code by sound and light' }),
      ).toBeAttached();
      await expect(page.getByRole('img', { name: 'Your character' })).toBeAttached();
      await expect(page.getByRole('link', { name: 'The Arena' })).toBeVisible();
    },
  );

  // Signs, names and places must not depend on the picture arriving (ADR 0071).
  test(
    'every place opens, by tap or click and by keyboard',
    { tag: '@phone' },
    async ({ page }, info) => {
      test.slow();
      await signedIn(page);
      await page.emulateMedia({ reducedMotion: 'reduce' }); // no walk to the door
      await page.goto('/');
      const touch = info.project.name === 'phone';
      for (const [id, path] of PLACES) {
        await page.getByText('Adam', { exact: true }).waitFor();
        const place = page.locator(`a.city__place--${id}`);
        // On its building, not on its sign: where the outline says it is.
        const at = await place.evaluate((link) => {
          link.scrollIntoView({ block: 'nearest', inline: 'center' });
          const r = link.getBoundingClientRect();
          for (let row = 1; row < 20; row++)
            for (let col = 1; col < 20; col++) {
              // Whole pixels, as a click has them: a fraction on the edge can round off the building.
              const x = Math.round(r.left + (r.width * col) / 20);
              const y = Math.round(r.top + (r.height * row) / 20);
              // Well inside it: a finger a pixel from a neighbor's sign goes to the sign.
              const inside = [-8, 0, 8].every((dx) =>
                [-8, 0, 8].every((dy) => {
                  const hit = document.elementFromPoint(x + dx, y + dy);
                  return hit?.tagName === 'polygon' && link.contains(hit);
                }),
              );
              if (inside) return { x, y };
            }
          return null;
        });
        if (!at) throw new Error(`no building to press for ${id}`);
        if (touch) await page.touchscreen.tap(at.x, at.y);
        else await page.mouse.click(at.x, at.y);
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await page.goBack();
        await place.focus();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await page.goBack();
      }
    },
  );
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
    await fadesDone(page);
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

test.describe('what is asked for ahead (#137)', () => {
  const bar = (page: Page) => page.getByRole('navigation', { name: 'Next on your road' });

  for (const kind of ['css', 'js'].slice(0, 1)) {
    test(`a release that took a hall’s ${kind} before it was asked for early still reloads once (#990)`, async ({
      page,
    }) => {
      expectCrash();
      await signedIn(page);
      await page.goto('/');
      await expect(bar(page)).toBeVisible();
      // Under a new address too, as a release takes the file whatever follows its name.
      const seen = await removedByRelease(page, new RegExp(`/assets/TowerHall-.*\\.${kind}`));
      seen.loads = 1; // the load above
      const door = page.locator('a.city__place[href="/signal-tower"]');
      await door.focus();
      await expect.poll(() => seen.missed).toBeGreaterThan(0);
      await page.waitForTimeout(500); // the second early try
      expect(seen.loads).toBe(1);
      await page.keyboard.press('Enter');
      await expect(page.getByText('Chapter 1: Embers', { exact: true })).toBeVisible();
      expect(seen.loads).toBe(2);
    });
  }
});
