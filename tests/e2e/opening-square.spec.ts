import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { safari } from './engine.ts';
import { FAKE_SUPABASE_URL, signedIn, type Extras } from './fake-supabase.ts';
import {
  again,
  APP_SCRIPT,
  drawing,
  GATES,
  hasLeft,
  hold,
  isUp,
  LATE,
  openBehindIt,
  readOut,
  seen,
  turnsLate,
  watch,
  type Seen,
} from './opening.ts';

// The gold drawing of the square while Waymark opens (#1619, ask #1599).

const signs = (page: Page) => page.getByRole('link', { name: /Signal Tower/ }).first();
const picture = (page: Page) => page.locator('.city .place-picture img');

/** Signed in at the square, with the app's script held back: the drawing alone. */
async function drawnOnly(page: Page, extras: Extras = {}) {
  await signedIn(page, [], [], null, [], extras);
  await watch(page);
  const app = await hold(page, APP_SCRIPT);
  // The page's own load waits for the held script.
  await page.goto('/', { waitUntil: 'commit' });
  await app.asked();
  await isUp(page);
  return app;
}

test('opening Waymark draws the square, then shows it, and the drawing is gone for good', async ({
  page,
}) => {
  const app = await drawnOnly(page);
  await expect(page.locator('#root + .opening')).toHaveCount(1);
  await expect(page.locator('html')).toHaveAttribute('data-opening', 'square');
  await expect(page.locator('.opening__view[aria-hidden="true"] svg.stage').first()).toBeVisible();
  await expect(page.locator('.opening__wood')).toBeVisible();
  await expect(page.locator('.opening__name')).toBeVisible();
  // The late words are in the same status, unseen until their time.
  await expect(page.getByRole('status')).toHaveText(GATES, { useInnerText: true });
  await expect(page.locator('.opening__board')).toBeInViewport({ ratio: 1 });
  await expect(page.getByText(LATE)).toBeHidden();
  // While it waits, the windows glow and the glint goes round, with no end.
  expect(
    await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter(
            (a) =>
              (a.effect as KeyframeEffect).target?.closest('.opening .stage') &&
              a.effect?.getComputedTiming().endTime === Infinity,
          ).length,
    ),
  ).toBeGreaterThan(0);
  await app.arrive();
  await hasLeft(page);
  await expect(picture(page)).toHaveClass('place-picture--in');
  await signs(page).click({ trial: true });
  expect((await seen(page)).waits).toEqual([]);
});

/** The drawing's two layers lie on the real square, to within 1 px. */
function liesOnIt(at: Seen['atLast']) {
  expect(at, 'no frame had both the drawing and the square').toBeDefined();
  expect(at?.drawn.length).toBeGreaterThan(0);
  for (const drawn of at?.drawn ?? [])
    for (const side of ['left', 'top', 'right', 'bottom'] as const)
      expect(
        Math.abs(drawn[side] - (at?.real[side] ?? NaN)),
        `${side} ${JSON.stringify(at)}`,
      ).toBeLessThanOrEqual(1);
}

async function opensOnItsPlace(page: Page, extras: Extras = {}) {
  await signedIn(page, [], [], null, [], extras);
  await watch(page);
  await openBehindIt(page, '/');
  await expect(picture(page)).toHaveClass('place-picture--in');
  await hasLeft(page);
  liesOnIt((await seen(page)).atLast);
}

test.describe('the drawing lies on the real square', () => {
  // The dock and the bar take from the view as the layout is picked: the square must not wait for
  // the observer's note to make room for them (a frame painted too low, #1780). Here none comes.
  test('before any note of a new size', { tag: '@phone' }, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'an upright phone has the dock');
    await page.addInitScript(() => {
      window.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    });
    await opensOnItsPlace(page);
  });

  test('on a computer, 1280×720', async ({ page, isMobile }) => {
    test.skip(isMobile, 'a computer’s size, on the desktop');
    await page.setViewportSize({ width: 1280, height: 720 });
    await opensOnItsPlace(page);
  });
});

test('a screen reader finds one plain status and no drawing, and the accessibility checks pass', async ({
  page,
}) => {
  const app = await drawnOnly(page);
  await expect(page.getByRole('status')).toHaveCount(1);
  await expect(page.getByRole('img')).toHaveCount(0);
  if (!safari) expect(await readOut(page)).toEqual(['status', `StaticText ${GATES}`]);
  const axe = () =>
    new AxeBuilder({ page })
      .include('.opening')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
      .then((r) => r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`));
  await turnsLate(page);
  expect(await axe()).toEqual([]);
  app.open();
});

// The live site's security headers, which `vite preview` doesn't send (headers.spec.ts).
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
  headers: { headers: { key: string; value: string }[] }[];
};
const HEADERS = Object.fromEntries(
  (vercel.headers[0]?.headers ?? []).map(({ key, value }) => [
    key,
    value
      .replaceAll('https://*.supabase.co', FAKE_SUPABASE_URL)
      .replaceAll('wss://*.supabase.co', FAKE_SUPABASE_URL.replace('http', 'ws')),
  ]),
);

test('the drawing, its late words and its button break nothing under the live security headers', async ({
  page,
}) => {
  await signedIn(page);
  const violations: string[] = [];
  await page.exposeFunction('reportViolation', (v: string) => violations.push(v));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) =>
      (window as unknown as { reportViolation: (v: string) => void }).reportViolation(
        `${e.violatedDirective} ${e.blockedURI} ${e.sample}`,
      ),
    );
  });
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...HEADERS } });
  });
  await watch(page);
  const app = await hold(page, APP_SCRIPT);
  await page.goto('/', { waitUntil: 'commit' });
  await isUp(page);
  await turnsLate(page);
  app.open();
  await again(page).click();
  await expect(picture(page)).toHaveClass('place-picture--in');
  await hasLeft(page, { reloaded: true });
  expect(violations).toEqual([]);
});

test.describe('the square’s picture is late', () => {
  test(
    '1.5 seconds after the app is there, the drawing goes and the signs can be used',
    { tag: '@timing' },
    async ({ page }) => {
      await signedIn(page);
      await watch(page);
      const late = await hold(page, '**/assets/square-*.avif');
      // The page's own load waits for the picture.
      await page.goto('/', { waitUntil: 'commit' });
      await hasLeft(page);
      const { appAt = NaN, goneAt = NaN } = await seen(page);
      expect(goneAt - appAt, 'from the app to no drawing, ms').toBeGreaterThanOrEqual(1_400);
      expect(goneAt - appAt, 'from the app to no drawing, ms').toBeLessThan(3_000);
      await signs(page).click({ trial: true, timeout: 2_000 });
      await late.arrive();
      await expect(picture(page)).toHaveClass('place-picture--in');
      await expect(drawing(page)).toHaveCount(0);
    },
  );
});
