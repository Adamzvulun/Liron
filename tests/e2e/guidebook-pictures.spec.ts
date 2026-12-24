import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// The Guidebook's pictures (the-guide.md §3.5; #976).
const TILES = [
  'Finding your way',
  'The Notice Board',
  'The Market',
  'Your House',
  'The Fellowship',
  'The Arena',
  'The Signal Tower',
  'The Caravanserai',
];

/** Waits until the picture is here: a lazy one only comes once it is on screen. */
async function loaded(img: Locator) {
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
}

test('every tile of the city and the guilds, and its page, has its picture', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 3, runs: 2 });
  await page.goto('/guidebook');
  const contents = page.getByRole('navigation', { name: 'Pages' });
  for (const name of TILES) {
    const tile = contents.getByRole('button', { name, exact: true }).locator('img');
    await expect(tile).toHaveAttribute('alt', '');
    await loaded(tile);
  }
  await contents.getByRole('button', { name: 'Your House' }).click();
  const shown = page.getByRole('article');
  await loaded(shown.locator('.guidebook__picture'));
  const parts = shown.locator('.guidebook__parts img');
  await expect(parts).toHaveCount(4);
  for (const part of await parts.all()) await loaded(part);
});

/** A clear picture stands in for a failed one, so no broken-picture mark: the ground shows. */
const standsBlank = (img: Locator) =>
  expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1);

/** How much of a picture its box shows: `object-fit: cover` cuts off the rest. */
const shown = (img: Locator) =>
  img.evaluate((i: HTMLImageElement) => {
    const shape = i.clientWidth / i.clientHeight / (i.naturalWidth / i.naturalHeight);
    return Math.min(shape, 1 / shape);
  });

for (const size of [
  { width: 667, height: 375 },
  { width: 390, height: 664 },
]) {
  test(`at ${size.width} x ${size.height} a page shows its whole picture`, async ({ page }) => {
    await page.setViewportSize(size);
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/guidebook?page=fellowship');
    const picture = page.getByRole('article').locator('.guidebook__picture');
    await loaded(picture);
    expect(await shown(picture)).toBeGreaterThan(0.97);
  });
}

test('at 200% text a tile as wide as the page still shows its subject', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await signedIn(page, [], [], { unlocked: 3, runs: 2 });
  await page.goto('/guidebook');
  await page.addStyleTag({ content: ':root { font-size: 200%; }' });
  for (const name of ['The Fellowship', 'The Signal Tower']) {
    const tile = page.getByRole('button', { name, exact: true }).locator('img');
    await loaded(tile);
    expect(await shown(tile)).toBeGreaterThan(0.97);
  }
});

test('Back from the place returns to the very spot, the guilds’ tiles and all', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await signedIn(page, [], [], { unlocked: 3, runs: 2 });
  await page.goto('/guidebook');
  await expect(page.locator('#guidebook-entry-guild-arabic')).toBeVisible();
  await page.getByRole('button', { name: 'The Market', exact: true }).click();
  const go = page.getByRole('link', { name: 'Take me there' });
  await go.scrollIntoViewIfNeeded();
  const left = await page.evaluate(() => window.scrollY);
  expect(left).toBeGreaterThan(0);
  await go.click();
  await expect(page).toHaveURL(/\/market$/);
  await page.goBack();
  await expect(go).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(left);
});

test('a picture that fails leaves the tile its name, and the tile opens its page', async ({
  page,
}) => {
  await signedIn(page, [], [], { unlocked: 3, runs: 2 });
  const refused: string[] = [];
  await page.route(/\/assets\/(market|tower)-(360|720)-[^/]*\.avif$/, (route) => {
    refused.push(route.request().url());
    return route.abort();
  });
  await page.goto('/guidebook');
  for (const name of ['The Market', 'The Signal Tower']) {
    const tile = page
      .getByRole('navigation', { name: 'Pages' })
      .getByRole('button', { name, exact: true });
    await tile.scrollIntoViewIfNeeded();
    await expect(tile.getByText(name)).toBeVisible();
    await expect
      .poll(() => tile.locator('img').evaluate((i: HTMLImageElement) => i.complete))
      .toBe(true);
    await standsBlank(tile.locator('img'));
    await tile.click();
    await expect(page.getByRole('article').getByRole('heading', { name })).toBeFocused();
    const back = page.getByRole('button', { name: '← All pages' });
    if (await back.isVisible()) await back.click();
  }
  expect(refused.length).toBeGreaterThanOrEqual(2);
});

test('the page’s picture and the house’s pieces leave no mark when they fail', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 3, runs: 2 });
  await page.route(/\/assets\/(house-720|home-desk)[-.][^/]*\.avif$/, (route) => route.abort());
  await page.goto('/guidebook?page=house');
  const article = page.getByRole('article');
  await standsBlank(article.locator('.guidebook__picture'));
  const desk = article.locator('.guidebook__parts [data-pictured]', { hasText: 'Desk' });
  await desk.scrollIntoViewIfNeeded();
  await standsBlank(desk.locator('img'));
});
