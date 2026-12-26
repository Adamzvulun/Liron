import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { safari } from './engine.ts';
import { emailLinkFragment, fakeSupabase, signedIn } from './fake-supabase.ts';

// The gold drawing while Waymark opens (#1619, #1620, src/core/opening/).

/** Keeps the drawing in the page once it has left, so it can still be measured. */
const keepDrawing = (page: Page) =>
  page.addInitScript(() =>
    addEventListener('animationend', (e) => e.stopImmediatePropagation(), true),
  );

/** Notes every waiting line of the app that a player could see, frame by frame. */
const watchWaits = (page: Page) =>
  page.addInitScript(() => {
    const seen = new Set<string>();
    const shows = (el: Element) => getComputedStyle(el).visibility !== 'hidden';
    const look = () => {
      const drawing = document.querySelector('.opening');
      if (document.body && (!drawing || !shows(drawing)))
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
const holdApp = (page: Page) => page.route(/\/assets\/main-[\w-]+\.js$/, () => {});

const SIZES: [width: number, height: number][] = [
  [320, 568],
  [412, 915],
  [915, 412],
  [768, 1024],
  [1024, 768],
  [1024, 1366],
  [1440, 900],
  [2560, 1080],
];

async function liesOnTheSquare(page: Page) {
  await keepDrawing(page);
  await signedIn(page);
  await page.goto('/');
  await expect(page.locator('.city .place-picture--in')).toBeAttached();
  await expect(drawing(page)).toBeHidden();
  const box = (selector: string) =>
    page.locator(selector).evaluate((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return [x, y, width, height];
    });
  await expect(async () => {
    const [drawn, real] = [await box('.opening .stage:not(.lamps)'), await box('.city__stage')];
    drawn.forEach((value, i) => {
      expect(Math.abs(value - (real[i] ?? 0)), `${drawn} on ${real}`).toBeLessThanOrEqual(1);
    });
  }).toPass({ timeout: 5000 });
}

for (const [width, height] of SIZES)
  test(`the drawing lies on the square at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await liesOnTheSquare(page);
  });

test('the drawing lies on the square with 200% text on a phone', async ({ page }) => {
  test.skip(safari, 'the browser’s text size is set through Chromium');
  await page.setViewportSize({ width: 412, height: 915 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
  await liesOnTheSquare(page);
});

const FIRST_PAGES = [
  '/',
  '/signal-tower',
  '/caravanserai',
  '/signal-tower?open=beacon&run=short',
  '/caravanserai?open=words&run=short',
  '/market',
  '/house',
  '/house/visit/00000000-0000-0000-0000-000000000002',
  '/arena',
  '/notice-board',
  '/guidebook',
  '/settings',
  '/whats-new',
  '/admin',
  '/nowhere',
];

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

for (const path of ['/login', '/join#abcdefgh', `/${emailLinkFragment('recovery')}`])
  test(`signed out, ${path.slice(0, 14)} shows the drawing, then its screen`, async ({ page }) => {
    await fakeSupabase(page);
    await opensOnce(page, path);
    await expect(page.getByRole('heading').first()).toBeVisible();
  });

test('an answer that fails shows its error, not the drawing', async ({ page }) => {
  await signedIn(page);
  await page.route('**/rest/v1/rpc/market_today', (route) =>
    route.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.goto('/market');
  await expect(page.getByRole('alert')).toContainText('The stall couldn’t be set out.');
  await expect(drawing(page)).toHaveCount(0);
});

test('a signed-out visitor goes to /welcome with no drawing', async ({ page }) => {
  await fakeSupabase(page);
  await page.addInitScript(() => {
    // Every frame of the page that sends them on: was the drawing ever seen?
    if (location.pathname !== '/') return;
    const look = () => {
      const el = document.querySelector('.opening');
      if (el && getComputedStyle(el).display !== 'none') sessionStorage.setItem('drawn', '1');
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto('/');
  await page.waitForURL('**/welcome/');
  await expect(drawing(page)).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('drawn'))).toBeNull();
});

test('with no app script: the words after 10 seconds, and Try again keeps the code', async ({
  page,
}) => {
  await holdApp(page);
  await page.goto('/join#abcdefgh', { waitUntil: 'commit' });
  await expect(page.getByRole('status')).toContainText('Opening the gates…');
  await expect(page.locator('.opening__view')).toHaveAttribute('aria-hidden', 'true');
  const again = page.getByRole('button', { name: 'Try again' });
  await expect(again).toBeHidden();
  await expect(again).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('This is taking longer than it should.')).toBeVisible();
  const box = await again.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Tab');
  await expect(again).toBeFocused();
  const reloaded = page.waitForEvent('framenavigated');
  await page.keyboard.press('Enter');
  await reloaded;
  await expect(page).toHaveURL(/\/join#abcdefgh$/);
});

test('with the app script broken, the drawing still ends in words', async ({ page }) => {
  await page.route(/\/assets\/main-[\w-]+\.js$/, (route) => route.abort());
  await page.goto('/join#abcdefgh');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 15_000 });
});

test('it works where storage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
  });
  await holdApp(page);
  await page.goto('/settings', { waitUntil: 'commit' });
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 15_000 });
  const reloaded = page.waitForEvent('framenavigated');
  await page.getByRole('button', { name: 'Try again' }).click();
  await reloaded;
});

test('opened again today, the lines are there at once', async ({ page }) => {
  await holdApp(page);
  const line = page.locator('.opening .line--2');
  await page.goto('/settings', { waitUntil: 'commit' });
  await expect(line).not.toHaveCSS('animation-name', 'none');
  await page.reload({ waitUntil: 'commit' });
  await expect(line).toHaveCSS('animation-name', 'none');
});

test('with reduced motion it stands still and leaves at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signedIn(page);
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route(/\/assets\/main-[\w-]+\.js$/, async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/settings', { waitUntil: 'commit' });
  await expect(page.locator('.opening .line--2')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.opening__late').first()).toBeHidden();
  release();
  await expect(drawing(page)).toHaveCount(0);
});

test('under the drawing nothing can be reached, and the title takes the focus', async ({
  page,
}) => {
  await signedIn(page);
  await page.route(/\/assets\/(Caravanserai)-[\w-]+\.js$/, () => {});
  await page.goto('/caravanserai');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(drawing(page)).toBeVisible();
  await expect(page.getByRole('link', { name: /square/i })).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Opening the gates…');
});

test('the square without its picture: the signs can be used after a moment', async ({ page }) => {
  await signedIn(page);
  await page.route(/\/assets\/square[\w-]*\.avif$/, () => {});
  await page.goto('/', { waitUntil: 'commit' });
  await expect(drawing(page)).toHaveCount(0, { timeout: 8000 });
  await expect(page.getByRole('link', { name: /Market/ }).first()).toBeVisible();
});

test('from the square to a hall and back, no drawing', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await expect(drawing(page)).toHaveCount(0);
  await page
    .getByRole('link', { name: /Caravanserai/ })
    .first()
    .click();
  await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
  await page.getByRole('link', { name: '← Square' }).click();
  await expect(page.locator('.city')).toBeVisible();
  await expect(drawing(page)).toHaveCount(0);
});

test('a wait right after the first page does not bring the drawing back', async ({ page }) => {
  await signedIn(page);
  await page.goto('/settings');
  await expect(page.locator('.opening[data-leaving]')).toHaveAttribute('aria-hidden', 'true');
  await page.evaluate(() =>
    document.querySelector('#root')?.insertAdjacentHTML('beforeend', '<p class="x__loading">…</p>'),
  );
  await expect(page.locator('#root')).toHaveCSS('visibility', 'visible');
  await expect(drawing(page)).toHaveCount(0);
});

test('the app’s styles end up before those of code loaded later, which win', async ({ page }) => {
  await signedIn(page);
  await page.goto('/settings');
  await expect(drawing(page)).toHaveCount(0);
  await expect(page.locator('body > link[rel="stylesheet"]')).toHaveCount(0);
  const styles = await page
    .locator('head > link[rel="stylesheet"]')
    .evaluateAll((links) => links.map((l) => l.getAttribute('href')?.split(/\/assets\/|-/)[1]));
  expect(styles.slice(0, 2)).toEqual(['opening', 'main']);
});
