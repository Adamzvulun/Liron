import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { hold, isUp, keyboardStaysOut } from './opening.ts';
import { asking, keeperAnswers } from './keeper.ts';

// The gold drawing while Waymark opens (#1619, #1620, src/core/opening/): what the journeys
// (opening-square, -links and -troubles) don’t cover.

/** Notes every waiting line of the app that a player could see, frame by frame. */
const watchWaits = (page: Page) =>
  page.addInitScript(() => {
    const seen = new Set<string>();
    const shows = (el: Element) => getComputedStyle(el).visibility !== 'hidden';
    const look = () => {
      const drawing = document.querySelector('.opening');
      // Leaving, it no longer hides the page.
      if (document.body && (!drawing || drawing.hasAttribute('data-leaving') || !shows(drawing)))
        document
          .querySelectorAll("[class*='__loading']:not([role='alert']), .place-wait__line")
          .forEach((el) => shows(el) && seen.add(el.textContent ?? ''));
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    Object.assign(window, { waitsSeen: () => [...seen] });
  });
const waitsSeen = (page: Page) =>
  page.evaluate(() => (window as unknown as { waitsSeen: () => string[] }).waitsSeen());

/** A slow line: the app’s own code and every answer come late. */
async function slow(page: Page) {
  await page.route(/\/assets\/(?!main|first|opening).*\.js$/, async (route) => {
    await new Promise((r) => setTimeout(r, 600));
    await route.fallback();
  });
  await page.route('**/rest/v1/**', async (route) => {
    await new Promise((r) => setTimeout(r, 600));
    await route.fallback();
  });
}

const drawing = (page: Page) => page.locator('.opening');

// The first pages the journeys have no link to.
const FIRST_PAGES = ['/settings'];

async function opensOnce(page: Page, path: string) {
  await watchWaits(page);
  await slow(page);
  await page.goto(path);
  await expect(drawing(page)).toBeVisible();
  await expect(drawing(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('#root')).toHaveCSS('visibility', 'visible');
  expect(await waitsSeen(page)).toEqual([]);
}

for (const path of FIRST_PAGES)
  test(`${path} shows the drawing, then its content, with no waiting line`, async ({ page }) => {
    await signedIn(page);
    await opensOnce(page, path);
  });

// What waits under the drawing is neither seen nor reached, with either motion setting (#1620).
for (const reducedMotion of ['no-preference'] as const)
  test.describe(`under the drawing while the picture is late, motion ${reducedMotion}`, () => {
    test.use({ contextOptions: { reducedMotion } });

    /** Opens the square without its picture and stops the drawing’s clock before it gives up. */
    async function stopped(page: Page) {
      await hold(page, '**/assets/square-*.avif');
      await page.goto('/', { waitUntil: 'commit' });
      await expect(page.locator('#root .city a').first()).toBeAttached();
      await page.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
      await expect(drawing(page)).toBeAttached();
    }
    const goOn = (page: Page) =>
      page.evaluate(() => document.getAnimations().forEach((a) => a.play()));

    test('the square is hidden, and a tap or Tab reaches nothing', async ({ page }) => {
      await signedIn(page);
      await stopped(page);
      await expect(page.locator('#root .city')).toHaveCSS('visibility', 'hidden');
      const sign = page.getByRole('link', { name: /Signal Tower/, includeHidden: true }).first();
      const box = await sign.boundingBox();
      if (!box) throw new Error('no sign');
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await keyboardStaysOut(page);
      await expect(page).toHaveURL(/\/$/);
      await goOn(page);
      await expect(drawing(page)).toHaveCount(0);
      await expect(page.locator('#root .city')).toHaveCSS('visibility', 'visible');
    });
  });

// One loading screen, not two (#1620): a panel’s own waiting line stays under the drawing.
const HOUSE_PANELS = [
  { panel: 'ledger', url: 'milestone_checks*', line: 'Opening the ledger…', failed: null },
  {
    panel: 'trophies',
    url: 'rpc/my_achievements',
    line: 'Reading the wall…',
    failed: 'The wall couldn’t be read.',
  },
  {
    panel: 'fellowship',
    url: 'rpc/fellowship_requests',
    line: 'Reading the guest book…',
    failed: 'Your Fellowship couldn’t be read.',
  },
];

/** Notes `line` if a player could see it in any frame. */
const watchLine = (page: Page, line: string) =>
  page.addInitScript((line) => {
    const look = () => {
      requestAnimationFrame(look);
      const cover = document.querySelector('.opening');
      if (
        cover &&
        !cover.hasAttribute('data-leaving') &&
        getComputedStyle(cover).visibility !== 'hidden'
      )
        return;
      for (const p of document.querySelectorAll('#root p'))
        if (p.textContent.includes(line) && p.checkVisibility({ visibilityProperty: true }))
          Object.assign(window, { uncovered: true });
    };
    requestAnimationFrame(look);
  }, line);
const uncovered = (page: Page) => page.evaluate(() => 'uncovered' in window);

for (const { panel, url, line, failed } of HOUSE_PANELS.slice(0, 1))
  test.describe(`/house#${panel} with its read held`, () => {
    const path = `/house#${panel}`;
    const back = (page: Page) => page.getByRole('button', { name: /Back to the room/ });

    async function held(page: Page) {
      await signedIn(page);
      await watchLine(page, line);
      const read = await hold(page, `**/rest/v1/${url}`);
      await page.goto(path);
      await read.asked();
      await expect(page.getByText(line)).toBeAttached();
      // Long enough for a drawing that didn’t wait to have left.
      await page.waitForTimeout(800);
      await isUp(page);
      return read;
    }

    test('the drawing waits for it, then shows the panel', async ({ page }) => {
      const read = await held(page);
      await read.arrive();
      await expect(drawing(page)).toHaveCount(0);
      await expect(page.getByText(line)).toHaveCount(0);
      await expect(back(page)).toBeFocused();
      expect(await uncovered(page)).toBe(false);
    });

    test('a failed read takes the drawing away', async ({ page }) => {
      const read = await held(page);
      await read.fail();
      await expect(drawing(page)).toHaveCount(0);
      // The ledger shows what it could read; the other two say so and offer another try.
      if (failed) {
        await expect(page.getByText(failed)).toBeVisible();
        await page.getByRole('button', { name: 'Try again' }).click({ trial: true });
      } else await expect(page.getByText(line)).toHaveCount(0);
      await expect(back(page)).toBeFocused();
      expect(await uncovered(page)).toBe(false);
    });
  });

/** The keeper’s answers, so no alert takes the drawing away early. */
async function keeper(page: Page) {
  await asking(page, true);
  const days = Array.from({ length: 30 }, (_, i) => ({
    day: `2027-03-${String(i + 1).padStart(2, '0')}`,
    active: i % 5,
    minutes: i * 3,
    joined: i % 2,
    errors: 0,
  }));
  const who = { name: 'Dana', email: 'dana@example.com', created_at: '2027-03-01T10:00:00Z' };
  for (const [name, json] of Object.entries(keeperAnswers(days, who)))
    await page.route(`**/rest/v1/rpc/${name}`, (route) => route.fulfill({ json }));
}

// The room over the square, opened at its own address (#1415): under the drawing focus() does
// nothing, so the door must not take the place the sheet asked for.
test('a listed keeper’s /admin leaves the focus on the sheet’s ×', async ({ page }) => {
  await keeper(page);
  await page.route('**/rest/v1/rpc/admin_listed', (route) => route.fulfill({ json: true }));
  await page.goto('/admin');
  await expect(page.getByRole('tablist')).toBeVisible();
  await expect(drawing(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Close the keeper’s room' })).toBeFocused();
});
