import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

/**
 * The square picks one layout for a window and keeps it (#1132): the phone's, which pans
 * sideways, or the computer's, which holds wide. Every size is set here, so one project will do.
 */
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'phone', 'the sizes are set here; one run is enough');
});

declare global {
  interface Window {
    /** How often the view has changed layout; -1 until the view is first seen. */
    layoutChanges: number;
  }
}

/** From before the page loads: counts each time the view starts or stops panning sideways. */
const watch = (page: Page, view = '.city__view') =>
  page.addInitScript((selector) => {
    window.layoutChanges = -1;
    let was = false;
    new MutationObserver(() => {
      const el = document.querySelector(selector);
      if (!el) return;
      const pans =
        /auto|scroll/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1;
      if (window.layoutChanges < 0 || pans !== was) window.layoutChanges++;
      was = pans;
    }).observe(document, { subtree: true, childList: true, attributes: true });
  }, view);

const changes = (page: Page) => page.evaluate(() => window.layoutChanges);

/** Layout changes in a measured window from now. A flicker makes several a second. */
async function changesOver(page: Page, ms = 1500) {
  const before = await changes(page);
  await page.waitForTimeout(ms);
  return (await changes(page)) - before;
}

/** At most one change while it loaded, and none after. */
async function holdsStill(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const loading = await changes(page);
  expect(loading, 'the square was never seen').toBeGreaterThanOrEqual(0);
  expect.soft(loading, 'layout changes while loading').toBeLessThanOrEqual(1);
  expect(await changesOver(page), 'layout changes after loading').toBe(0);
}

// The bar's landmark, there on either layout once it has a step.
const nextStep = (page: Page) =>
  page.getByRole('navigation', { name: 'Next on your road', includeHidden: true });
const loaded = (page: Page) => expect(nextStep(page)).toBeAttached();

const resize = (page: Page, size: string) => {
  const [width, height] = size.split('x').map(Number) as [number, number];
  return page.setViewportSize({ width, height });
};

/** A signed-in player at this size, watched, with the square not yet asked for. */
async function setUp(page: Page, size: string, extras = {}) {
  await resize(page, size);
  await signedIn(page, [], [], null, [], extras);
  await watch(page);
}

async function openSquare(page: Page, size: string, extras = {}) {
  await setUp(page, size, extras);
  await page.goto('/');
}

test.describe('the square, just opened', () => {
  for (const size of ['360x560']) {
    test(`holds still at ${size}`, { tag: '@phone' }, async ({ page }) => {
      await openSquare(page, size);
      await loaded(page);
      await holdsStill(page);
    });
  }
});

test(
  'ten taps on the Signal Tower’s sign open the Signal Tower ten times',
  { tag: '@phone' },
  async ({ page }) => {
    test.slow();
    await openSquare(page, '375x548');
    const landed: string[] = [];
    for (let i = 0; i < 10; i++) {
      await loaded(page);
      const name = page
        .getByRole('link', { name: /^Signal Tower: Morse code/ })
        .getByRole('heading', { name: 'Signal Tower' });
      const sign = await name.boundingBox();
      if (!sign) throw new Error('the Signal Tower’s sign is not on screen');
      // A thumb lands a moment after the eye has found the sign, never after the same moment.
      await page.waitForTimeout(150 + ((i * 37) % 100));
      await page.touchscreen.tap(sign.x + sign.width / 2, sign.y + sign.height / 2);
      await page.waitForURL((url) => url.pathname !== '/', { timeout: 3000 }).catch(() => {});
      landed.push(new URL(page.url()).pathname);
      if (landed.at(-1) !== '/') {
        await page.getByRole('link', { name: '← Square', exact: true }).click();
      }
    }
    expect(landed).toEqual(Array<string>(10).fill('/signal-tower'));
  },
);

// The halls are two rooms in a shared frame (#1005, #1008): they never pan, so what one has to
// hold is that nothing runs off a side, nothing flickers, and a size looks the same however you got
// there.
test(
  'the Signal Tower holds still on a small phone, and nothing runs off a side',
  { tag: '@phone' },
  async ({ page }) => {
    test.slow();
    await signedIn(page);
    await page.goto('/signal-tower');
    await expect(page.locator('[role="tabpanel"]')).toBeVisible();

    const settle = () =>
      page.evaluate(
        () =>
          new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 100))),
          ),
      );
    // Where everything stands, on every frame for `ms`: each different arrangement once.
    const looks = (ms: number) =>
      page.evaluate(
        (ms) =>
          new Promise<string[]>((done) => {
            const seen = new Set<string>();
            const until = performance.now() + ms;
            const frame = () => {
              const all = document.querySelectorAll(
                '.hall-frame, .hall-switch, .hall-sign, .hall-next',
              );
              seen.add(
                [...all]
                  .map((e) => {
                    const r = e.getBoundingClientRect();
                    return `${e.className}: ${[r.x, r.y, r.width, r.height].map(Math.round).join(' ')}`;
                  })
                  .join('; '),
              );
              if (performance.now() < until) requestAnimationFrame(frame);
              else done([...seen]);
            };
            requestAnimationFrame(frame);
          }),
        ms,
      );
    const off = () =>
      page.evaluate(() => [
        ...(document.documentElement.scrollWidth > document.documentElement.clientWidth
          ? ['the page scrolls sideways']
          : []),
        ...[...document.querySelectorAll('.hall-sign, .hall-switch, .hall-next')]
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return r.left < -0.5 || r.right > document.documentElement.clientWidth + 0.5;
          })
          .map((e) => `off a side: ${e.textContent}`),
      ]);

    await resize(page, '320x568');
    await settle();
    const first = await looks(300);
    expect(first, 'flickers').toHaveLength(1);
    expect(await off()).toEqual([]);
    // Away to a size laid out the other way, and back.
    await resize(page, '640x360');
    await settle();
    await resize(page, '320x568');
    await settle();
    expect(await looks(0), 'came back different').toEqual(first);
  },
);
