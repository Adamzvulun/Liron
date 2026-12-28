import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test, fadesDone } from './fixtures.ts';
import { FAKE_SUPABASE_URL, signedIn } from './fake-supabase.ts';

// #1221: what a short screen or large text did to the first page and a chest's loot.

for (const [width, height] of [[640, 360]] as const)
  test(`the first page opens on its title: ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await signedIn(page, [], [], null, [], { firstPage: true });
    await page.goto('/');
    const first = page.getByRole('dialog', { name: 'Waymark' });
    const main = first.getByRole('link', { name: 'Climb the Signal Tower' });
    await expect(main).toBeFocused();
    await expect(first.getByRole('heading', { name: 'Waymark' })).toBeInViewport({ ratio: 1 });
    await expect(main).toBeInViewport({ ratio: 1 });
    // #1209: axe can't read a drawn face, so the gold under the words says what they're on.
    if (width === 640) {
      await fadesDone(page);
      const { violations } = await new AxeBuilder({ page })
        .include('.firstpage__foot')
        .withRules(['color-contrast'])
        .analyze();
      expect(violations).toEqual([]);
    }
    // The rest is reached by Tab, whole.
    await page.keyboard.press('Tab');
    await expect(first.getByRole('link', { name: /Caravanserai/ })).toBeInViewport({ ratio: 1 });
  });

/** The longest a chest can hold: each line's coin, gem and shield beside words that wrap. */
async function openLongChest(page: Page) {
  await signedIn(page, [], [], null, [], {
    chests: [{ id: 'c1', kind: 'jeweled', source: 'streak', source_key: '2026-11-02:30' }],
  });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/open_chest`, (route) =>
    route.fulfill({
      json: {
        id: 'c1',
        kind: 'jeweled',
        gold: 150,
        gems: 2,
        item: 'gold-sirwal',
        item_gold: 450,
        shield: true,
        shield_gold: 40,
        already_open: false,
        wallet: { gold: 999, gems: 9, streak_shields: 2 },
      },
    }),
  );
  await page.goto('/notice-board');
  await page.getByRole('region', { name: 'Chests' }).getByRole('button', { name: 'Open' }).click();
  const dialog = page.getByRole('dialog', { name: 'Jeweled chest' });
  await expect(dialog.getByRole('button', { name: 'Collect' })).toBeFocused();
  return dialog;
}

async function largeText(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
}

test('a coin keeps its size when its line wraps, at 200% text', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await largeText(page);
  const dialog = await openLongChest(page);
  const pictures = dialog.getByRole('list', { name: 'Inside' }).locator('svg');
  await expect(pictures).toHaveCount(4);
  // Layout widths: a box on screen would be scaled while the card is still popping.
  await expect
    .poll(() => pictures.evaluateAll((all) => all.map((s) => getComputedStyle(s).width)))
    .toEqual(['24px', '24px', '24px', '24px']);
});

// #1601: with its subject in each button, the first page still holds on a short or small screen.
for (const [width, height, large] of [[320, 568, true]] as const)
  test(
    `each first-page button holds its subject, whole: ${width} × ${height}${large ? ' at 200% text' : ''}`,
    { tag: '@phone' },
    async ({ page }) => {
      await page.setViewportSize({ width, height });
      if (large) await largeText(page);
      await signedIn(page, [], [], null, [], { firstPage: true });
      await page.goto('/');
      const first = page.getByRole('dialog', { name: 'Waymark' });
      const main = first.getByRole('link', { name: 'Climb the Signal Tower' });
      await expect(main).toBeFocused();
      await expect(main.getByText('Morse', { exact: true })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await fadesDone(page);
      if (!large) {
        await expect(first.getByRole('heading', { name: 'Waymark' })).toBeInViewport({ ratio: 1 });
        await expect(main).toBeInViewport({ ratio: 1 });
      }
      for (const [name, subject] of [
        ['Climb the Signal Tower', 'Morse'],
        ['Or sit down at the Caravanserai', 'Arabic'],
      ] as const) {
        const way = first.getByRole('link', { name });
        await way.scrollIntoViewIfNeeded();
        await expect(way).toBeInViewport({ ratio: 1 });
        await expect(way.getByText(subject, { exact: true })).toBeInViewport({ ratio: 1 });
        // Every line inside the button’s own box, and nothing lying over it.
        const spill = await way.evaluate((a) => {
          const edge = a.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(a);
          return [...range.getClientRects()].filter(
            (r) =>
              r.width > 1 &&
              (r.left < edge.left - 1 ||
                r.right > edge.right + 1 ||
                r.top < edge.top - 1 ||
                r.bottom > edge.bottom + 1),
          ).length;
        });
        expect(spill).toBe(0);
        await way.click({ trial: true });
      }
      expect(
        await page.locator('.firstpage').evaluate((e) => e.scrollWidth - e.clientWidth),
      ).toBeLessThanOrEqual(0);
    },
  );
