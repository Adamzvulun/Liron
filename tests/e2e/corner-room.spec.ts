import type { Page } from '@playwright/test';
import { floorPoint } from '../../src/core/home/corner/grid.ts';
import { STARTER } from '../../src/core/home/layout.ts';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// Your House from the corner (#1015, ADR 0069): look only, at /house?view=corner.

const scene = (page: Page) => page.locator('.corner__scene');
/** The view's viewBox: left, top, width, height on the stage. */
async function view(page: Page) {
  const box = (await scene(page).getAttribute('viewBox')) ?? '';
  const [x = 0, y = 0, w = 0, h = 0] = box.split(' ').map(Number);
  return { x, y, w, h };
}

async function open(page: Page, home?: unknown) {
  await signedIn(page, [], [], null, [], home === undefined ? {} : { home });
  await page.goto('/house?view=corner');
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
}

test('the room fills the screen with the saved wallpaper and floor, and each picture loads', async ({
  page,
}) => {
  await open(page, { ...STARTER, wallpaper: 'zellige', floor: 'dark-oak' });
  const hrefs = await scene(page)
    .locator('> image')
    .evaluateAll((all) => all.map((i) => i.getAttribute('href') ?? ''));
  expect(hrefs[0]).toContain('floor-dark-oak');
  expect(hrefs[1]).toContain('walls-zellige');
  for (const href of hrefs)
    expect(
      await page.evaluate(async (src) => {
        const i = new Image();
        i.src = src;
        await i.decode();
        return i.naturalWidth;
      }, href),
    ).toBeGreaterThan(0);
  expect(await scene(page).boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });
  await expect(page.getByRole('heading', { name: 'Your House' })).toBeFocused();
});

test('the figure walks where you tap, and the view follows it on a phone', async ({
  page,
  isMobile,
}) => {
  await open(page);
  const before = await view(page);
  // Three squares along the columns, toward the right wall’s window.
  await page.getByRole('group', { name: /^Your room, seen/ }).focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
  await expect(scene(page)).toHaveAttribute('data-at', '8,4');
  if (isMobile) await expect.poll(async () => (await view(page)).x).toBeGreaterThan(before.x + 100);
  else expect(await view(page)).toEqual(before);
  // A tap: the square the figure left, found through the view as it now stands.
  const { x, y, w, h } = await view(page);
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  // The middle of square 6,6 on the stage.
  const spot = floorPoint(6.5, 6.5);
  await page.mouse.click(((spot[0] - x) / w) * size.width, ((spot[1] - y) / h) * size.height);
  await expect(scene(page)).toHaveAttribute('data-at', '6,6');
});

test('there is no layer for the room, and the way back leads to the house', async ({ page }) => {
  await open(page);
  expect(
    await page.locator('.corner *').evaluateAll(
      (all) =>
        all.filter((el) => {
          const s = getComputedStyle(el);
          return s.willChange !== 'auto' || s.filter !== 'none' || s.mixBlendMode !== 'normal';
        }).length,
    ),
  ).toBe(0);
  await page.getByRole('link', { name: '← Back to your house' }).click();
  await expect(page).toHaveURL(/\/house$/);
  await expect(page.locator('.room__stage')).toBeVisible();
});
