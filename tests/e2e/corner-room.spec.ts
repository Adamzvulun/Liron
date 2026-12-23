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

test('a room that can’t be read shows the plain walls and floor', async ({ page }) => {
  await signedIn(page);
  await page.route('**/rest/v1/rpc/my_home', (route) => route.fulfill({ status: 500, json: {} }));
  const warned = page.waitForEvent('console', (m) => m.text().includes('couldn’t be read'));
  await page.goto('/house?view=corner');
  await warned;
  const images = scene(page).locator('> image');
  await expect(images.nth(0)).toHaveAttribute('href', /floor-planks/);
  await expect(images.nth(1)).toHaveAttribute('href', /walls-plaster/);
});

test('with reduced motion the figure is on the new square at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.getByRole('group', { name: /^Your room, seen/ }).focus();
  await page.keyboard.press('ArrowRight');
  // Read once, without waiting: a walk would still be on its way.
  const [x, y] = floorPoint(1.5, 4.5);
  expect(await scene(page).locator('> g').getAttribute('transform')).toBe(`translate(${x} ${y})`);
});

test('an arrow pressed while the room loads does nothing', async ({ page }) => {
  await signedIn(page);
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route('**/rest/v1/rpc/my_home', async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/house?view=corner');
  await page.getByRole('group', { name: /^Your room, seen/ }).press('ArrowRight');
  arrive();
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
});

test('a direct visit waits for the profile, without showing the old house', async ({ page }) => {
  await signedIn(page);
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route('**/rest/v1/profiles*', async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/house?view=corner');
  await expect(page.getByText('Opening the doors…')).toBeVisible();
  await expect(page.locator('.place-screen')).toHaveCount(0);
  arrive();
  await expect(scene(page)).toBeVisible();
});

test('a picture that fails to load is hidden, and the room can still be walked', async ({
  page,
}) => {
  await page.route('**/assets/walls-*.avif', (route) => route.abort());
  await open(page);
  const images = scene(page).locator('> image');
  await expect(images.nth(1)).toHaveAttribute('visibility', 'hidden');
  await expect(images.nth(0)).not.toHaveAttribute('visibility', 'hidden');
  await expect(scene(page).locator('> g')).not.toHaveAttribute('visibility', 'hidden');
  await expect(page.getByText('Opening the doors…')).toHaveCount(0);
  await page.getByRole('group', { name: /^Your room, seen/ }).press('ArrowRight');
  await expect(scene(page)).toHaveAttribute('data-at', '1,4');
});

test('the figure waits for the walls, and there are words meanwhile', async ({ page }) => {
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route('**/assets/walls-*.avif', async (route) => {
    await held;
    await route.continue();
  });
  await open(page);
  await expect(page.getByText('Opening the doors…')).toBeVisible();
  await expect(scene(page).locator('> g')).toHaveAttribute('visibility', 'hidden');
  arrive();
  await expect(scene(page).locator('> g')).not.toHaveAttribute('visibility', 'hidden');
  await expect(page.getByText('Opening the doors…')).toHaveCount(0);
});

test('the title takes focus on arrival without a ring', async ({ page }) => {
  await open(page);
  const title = page.getByRole('heading', { name: 'Your House' });
  await expect(title).toBeFocused();
  await expect(title).toHaveCSS('outline-style', 'none');
});

test('the pictures carry no names of their own: the room’s name says what they show', async ({
  page,
}) => {
  await open(page);
  const images = scene(page).locator('> image');
  await expect(images).toHaveCount(3);
  for (const image of await images.all())
    await expect(image).toHaveAttribute('aria-hidden', 'true');
});

test('the room shows a gold ring with a dark line when the keyboard reaches it', async ({
  page,
}) => {
  await open(page);
  // From the title: the way back, then the room.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const room = page.getByRole('group', { name: /^Your room, seen/ });
  await expect(room).toBeFocused();
  const ring = await room.evaluate((el) => {
    const s = getComputedStyle(el, '::after');
    return [s.borderTopWidth, s.borderTopStyle, s.boxShadow];
  });
  expect(ring[0]).toBe('3px');
  expect(ring[1]).toBe('solid');
  expect(ring[2]).toContain('inset');
});

test('records that can’t be read are said, with a way to try again', async ({ page }) => {
  test.setTimeout(60_000);
  await signedIn(page);
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 503, body: '' }));
  await page.goto('/house?view=corner');
  await expect(page.getByRole('alert')).toContainText('Your records couldn’t be read.', {
    timeout: 30_000,
  });
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
});

test('a turned screen gets the view in its new shape, and a tap still finds its square', async ({
  page,
}) => {
  await open(page);
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  await page.setViewportSize({ width: height, height: width });
  await expect
    .poll(async () => {
      const { w, h } = await view(page);
      return w / h;
    })
    .toBeCloseTo(height / width);
  const { x, y, w, h } = await view(page);
  // A square near the door, in sight on either shape.
  const spot = floorPoint(2.5, 5.5);
  await page.mouse.click(((spot[0] - x) / w) * height, ((spot[1] - y) / h) * width);
  await expect(scene(page)).toHaveAttribute('data-at', '2,5');
});
