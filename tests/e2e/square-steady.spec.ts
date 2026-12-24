import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { openQuests } from './quests.ts';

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
  for (const size of ['375x548', '360x560', '390x600', '412x620', '375x600', '540x720']) {
    test(`holds still at ${size}`, async ({ page }) => {
      await openSquare(page, size);
      await loaded(page);
      await holdsStill(page);
    });
  }

  test('holds still under a long-time player’s taller top bar, 412x660', async ({ page }) => {
    await openSquare(page, '412x660', {
      gold: 99999,
      today: { streak: 365, streak_shields: 2, minutes: 120, goal_minutes: 60, goal_reached: true },
    });
    await expect(page.getByLabel('Gold: 99999')).toBeAttached();
    await loaded(page);
    await holdsStill(page);
  });
});

test.describe('the square in a computer window', () => {
  test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });
  for (const size of ['700x900', '884x1104']) {
    test(`holds still at ${size}`, async ({ page }) => {
      await openSquare(page, size);
      await loaded(page);
      await holdsStill(page);
    });
  }
});

test.describe('the square while the next step is missing', () => {
  const PROGRESS = '**/rest/v1/subject_progress*';
  const hudIsIn = async (page: Page) => {
    await expect(page.getByText('Adam', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Gold: 31')).toBeAttached();
  };

  test('holds still before a late line arrives, and as it does', async ({ page }) => {
    await setUp(page, '375x600');
    let arrive = () => {};
    const held = new Promise<void>((done) => (arrive = done));
    await page.route(PROGRESS, async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto('/');
    await hudIsIn(page);
    await expect(nextStep(page)).toHaveCount(0);
    await holdsStill(page);
    const before = await changes(page);
    arrive();
    await loaded(page);
    expect(await changesOver(page), 'layout changes as the line arrives').toBe(0);
    expect(await changes(page)).toBe(before);
  });

  test('holds still when the line never arrives', async ({ page }) => {
    await setUp(page, '390x600');
    await page.route(PROGRESS, () => new Promise<void>(() => {}));
    await page.goto('/');
    await hudIsIn(page);
    await expect(nextStep(page)).toHaveCount(0);
    await holdsStill(page);
  });

  test('holds still when the line fails to load', async ({ page }) => {
    await setUp(page, '412x620');
    await page.route(PROGRESS, (route) =>
      route.fulfill({ status: 500, json: { message: 'down' } }),
    );
    const failed = page.waitForResponse((r) => r.status() === 500);
    await page.goto('/');
    await failed;
    await hudIsIn(page);
    await holdsStill(page);
  });
});

test.describe('the square after a look at the quests', () => {
  const opened = async (page: Page) => {
    await loaded(page);
    await holdsStill(page);
    await openQuests(page);
    const quests = page.getByRole('region', { name: 'Quests' });
    await expect(quests.getByRole('link', { name: /Caravanserai/ }).first()).toBeVisible();
    await page.goBack();
    await loaded(page);
    const before = await changes(page);
    await page.waitForTimeout(1500);
    expect((await changes(page)) - before, 'layout changes back from the quests').toBe(0);
  };

  for (const size of ['390x664', '360x640', '320x568']) {
    test(`holds still at ${size}`, async ({ page }) => {
      await openSquare(page, size);
      await opened(page);
    });
  }

  // Browser zoom at 150% leaves a 412x839 phone two thirds of the CSS pixels, each drawn with
  // one and a half times as many dots.
  test.describe('at 150% zoom on a 412x839 phone', () => {
    test.use({ deviceScaleFactor: 2.625 * 1.5 });
    test('holds still just opened, and after the quests', async ({ page }) => {
      await openSquare(page, '275x559');
      await opened(page);
    });
  });
});

test('coming back from the Signal Tower, the square holds still', async ({ page }) => {
  await setUp(page, '375x548');
  await page.goto('/signal-tower');
  await page.getByRole('link', { name: '← Square', exact: true }).click();
  await loaded(page);
  await holdsStill(page);
});

test('turned on its side and back, the square changes at most once each way', async ({ page }) => {
  await openSquare(page, '375x548');
  await loaded(page);
  for (const size of ['548x375', '375x548']) {
    const before = await changes(page);
    await resize(page, size);
    await page.waitForTimeout(500);
    expect
      .soft((await changes(page)) - before, `changes turning to ${size}`)
      .toBeLessThanOrEqual(1);
    expect(await changesOver(page), `changes held at ${size}`).toBe(0);
  }
});

test('ten taps on the Signal Tower’s sign open the Signal Tower ten times', async ({ page }) => {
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
});

/**
 * The sizes that held still, and the layout each place had there, measured before the fix
 * (a182039). Three letters: the square, the old courtyard (gone, #1008), your room.
 * p = pans sideways, w = holds wide, - = the square flickered there, so it had none to keep.
 */
const HELD: Record<string, string> = {
  // Phones upright.
  '320x640': 'ppp',
  '360x640': 'ppp',
  '360x780': 'ppp',
  '375x667': 'ppp',
  '390x844': 'ppp',
  '412x839': 'ppp',
  '412x915': 'ppp',
  '430x932': 'ppp',
  // Phones on their side.
  '640x360': 'www',
  '667x375': 'www',
  '844x390': 'www',
  '915x412': 'www',
  // Tablets.
  '768x1024': 'pww',
  '810x1080': 'pww',
  '800x1280': 'pww',
  '820x1180': 'pww',
  '834x1194': 'pww',
  '1024x768': 'www',
  '1024x1366': 'www',
  // Computers.
  '1280x720': 'www',
  '1366x768': 'www',
  '1440x900': 'www',
  '1920x1080': 'www',
  // Next to the sizes where the square flickered.
  '320x548': 'ppp',
  '360x628': 'ppp',
  '375x603': 'pwp',
  '390x618': 'pwp',
  '412x640': 'pwp',
  '700x928': 'pww',
  '884x1112': 'pww',
  '899x1127': 'pww',
  '900x1000': 'www',
  '900x1200': 'www',
  '412x412': 'www',
  '600x600': 'www',
  '700x700': 'www',
  // Where a place changes its own layout.
  '390x620': 'pwp',
  '390x640': 'ppp',
  '412x660': 'pwp',
  '412x680': 'ppp',
  '600x800': '-ww',
  '768x1000': 'pww',
  '899x1000': '-ww',
};

const PLACES = [
  { name: 'the square', url: '/', view: '.city__view', column: 0 },
  { name: 'your room', url: '/house', view: '.room', column: 2 },
];

for (const { column, ...place } of PLACES) {
  test(`${place.name} keeps the layout it had at sizes that held still`, async ({ page }) => {
    test.slow();
    await signedIn(page);
    await watch(page, place.view);
    await page.goto(place.url);
    await expect(page.locator(place.view)).toBeVisible();

    const had: Record<string, string> = {};
    const has: Record<string, string> = {};
    for (const [size, layouts] of Object.entries(HELD)) {
      const layout = layouts[column] as string;
      if (layout === '-') continue;
      await resize(page, size);
      // Two frames for the view to take the new size, one more to draw it.
      await page.evaluate(
        () =>
          new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 100))),
          ),
      );
      const moved = await changesOver(page, 300);
      const pans = await page
        .locator(place.view)
        .evaluate(
          (el) =>
            /auto|scroll/.test(getComputedStyle(el).overflowX) &&
            el.scrollWidth > el.clientWidth + 1,
        );
      had[size] = layout;
      has[size] = moved ? 'flickers' : pans ? 'p' : 'w';
    }
    expect(has).toEqual(had);
  });
}

// The halls are two rooms in a shared frame (#1005, #1008): they never pan, so what they have to
// hold is that nothing runs off a side, nothing flickers, and a size looks the same however you got
// there.
for (const [hall, url] of [
  ['the Signal Tower', '/signal-tower'],
  ['the Caravanserai', '/caravanserai'],
]) {
  test(`${hall} holds still at every size, and nothing runs off a side`, async ({ page }) => {
    test.slow();
    await signedIn(page);
    await page.goto(url as string);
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

    const wrong: Record<string, unknown> = {};
    for (const size of Object.keys(HELD)) {
      await resize(page, size);
      await settle();
      const first = await looks(300);
      const sides = await off();
      // Away to a size laid out the other way, and back.
      await resize(page, size === '640x360' ? '360x640' : '640x360');
      await settle();
      await resize(page, size);
      await settle();
      const again = await looks(0);
      if (first.length > 1) wrong[`${size} flickers`] = first;
      if (sides.length) wrong[`${size} sides`] = sides;
      if (again[0] !== first[0]) wrong[`${size} came back different`] = { first, again };
    }
    expect(wrong).toEqual({});
  });
}
