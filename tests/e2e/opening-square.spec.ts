import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { safari } from './engine.ts';
import { FAKE_SUPABASE_URL, signedIn, type Extras } from './fake-supabase.ts';
import {
  again,
  APP_SCRIPT,
  APP_STYLES,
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

test('the drawing is painted before the app’s own styles come', async ({ page }) => {
  // WebKit paints nothing while a stylesheet is on its way, wherever it stands (#1780: with it held
  // 4 s, the first paint came at 4.1 s).
  test.skip(safari, 'WebKit waits for every stylesheet before its first paint');
  await signedIn(page);
  const styles = await hold(page, APP_STYLES);
  await page.goto('/', { waitUntil: 'commit' });
  await styles.asked();
  await isUp(page);
  await expect
    .poll(() => page.evaluate(() => performance.getEntriesByName('first-contentful-paint').length))
    .toBe(1);
  await styles.arrive();
  await expect(drawing(page)).toHaveCount(0);
  await expect(signs(page)).toBeVisible();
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
  const SIZES = [
    ['a phone', 412, 839],
    ['a small phone', 360, 640],
    ['a phone on its side', 839, 412],
    ['a small phone on its side', 640, 360],
    ['a tablet', 768, 1024],
    ['a tall tablet', 820, 1180],
    ['a tablet on its side', 1024, 768],
    // From 900 px wide the app shows more of the square upright than a phone does (useStage.ts).
    ['a large tablet', 1024, 1366],
    ['a computer', 1280, 720],
    ['a wide computer', 1920, 1080],
    ['a computer’s window, taller than wide', 900, 1100],
  ] as const;
  for (const [name, width, height] of SIZES) {
    test(`on ${name}, ${width}×${height}`, async ({ page, isMobile }) => {
      test.skip(
        isMobile !== name.includes('phone'),
        'phones on the phone, the rest on the desktop',
      );
      await page.setViewportSize({ width, height });
      await opensOnItsPlace(page);
    });
  }

  // `standard` is the browser's own text size (16 px is usual); the app's root is 1.125 times it.
  for (const [name, width, height, standard] of [
    ['upright', 412, 839, 24],
    ['on its side', 839, 412, 24],
    ['on a computer', 1280, 720, 24],
    ['on a tablet', 768, 1024, 24],
    // Upright phones, where the view slides down to the highest sign under taller boards (#1651).
    ['on a small phone', 320, 640, 24],
    ['on a phone 360 wide', 360, 640, 28],
    ['on a small phone', 320, 640, 32],
    ['on a phone 375 wide', 375, 620, 32],
    ['on a phone 390 wide', 390, 664, 32],
  ] as const) {
    test(`with large text, ${name}, ${standard} px`, async ({ page, isMobile }) => {
      test.skip(safari, 'the text size is set through Chromium');
      test.skip(
        isMobile !== Math.min(width, height) < 500,
        'phones on the phone, the rest on the desktop',
      );
      await page.setViewportSize({ width, height });
      // The reader's own text size, as the browser's settings give it.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.enable');
      await cdp.send('Page.setFontSizes', { fontSizes: { standard } });
      await opensOnItsPlace(page);
      await expect(page.locator('html')).toHaveCSS('font-size', `${standard * 1.125}px`);
    });
  }

  test('for a new player, whose first page covers the square', async ({ page }) => {
    await opensOnItsPlace(page, { firstPage: true });
  });

  // The dock and the bar take from the view as the layout is picked: the square must not wait for
  // the observer's note to make room for them (a frame painted too low, #1780). Here none comes.
  test('before any note of a new size', async ({ page }) => {
    await page.addInitScript(() => {
      window.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    });
    await opensOnItsPlace(page);
  });

  test('for a player with every story off', async ({ page }) => {
    await opensOnItsPlace(page, { subjectsOff: ['morse', 'arabic'] });
  });

  /**
   * How much of each place's outline (places.json, measured on the painting) has a drawn line
   * within 1.5 stage px. A place that moves by a few px in the painting and not in the drawing
   * loses much of that: the floors are a little under what the chosen sample covers.
   */
  test('each place is drawn where places.json puts it', async ({ page }) => {
    const places = (
      JSON.parse(readFileSync('src/assets/places/places.json', 'utf8')) as {
        square: { stage: { places: Record<string, { outline: [number, number][] }> } };
      }
    ).square.stage.places;
    const app = await drawnOnly(page);
    const covered = await page.evaluate((places) => {
      const near = 1.5;
      const cells = new Map<string, [number, number][]>();
      const key = (x: number, y: number) => `${Math.floor(x / near)},${Math.floor(y / near)}`;
      // The strokes of the places: the compass's are in a group of their own, the lamps in another.
      for (const path of document.querySelectorAll<SVGPathElement>(
        '.opening .stage:not(.lamps) > path',
      )) {
        const scale = 1920 / (path.ownerSVGElement?.viewBox.baseVal.width ?? 1920);
        for (let at = 0, length = path.getTotalLength(); at <= length; at += 1) {
          const p = path.getPointAtLength(at);
          const point: [number, number] = [p.x * scale, p.y * scale];
          const cell = key(...point);
          cells.set(cell, [...(cells.get(cell) ?? []), point]);
        }
      }
      const drawnAt = (x: number, y: number) =>
        [-near, 0, near].some((dx) =>
          [-near, 0, near].some((dy) =>
            cells.get(key(x + dx, y + dy))?.some(([px, py]) => Math.hypot(px - x, py - y) <= near),
          ),
        );
      return Object.fromEntries(
        Object.entries(places).map(([id, { outline }]) => {
          let samples = 0;
          let drawn = 0;
          outline.forEach(([x, y], i) => {
            const [nx, ny] = outline[(i + 1) % outline.length] ?? [x, y];
            const steps = Math.max(1, Math.round(Math.hypot(nx - x, ny - y) / 4));
            for (let s = 0; s < steps; s++) {
              samples++;
              if (drawnAt(x + ((nx - x) * s) / steps, y + ((ny - y) * s) / steps)) drawn++;
            }
          });
          return [id, Math.round((drawn / samples) * 100) / 100];
        }),
      );
    }, places);
    // The sample: arena .38, board .30, caravanserai .23, house .26, market .40, tower .17. Moved
    // 6 px, its lines cover .23 at most for the arena and less than the floor for every place.
    const AT_LEAST = {
      arena: 0.34,
      board: 0.26,
      caravanserai: 0.2,
      house: 0.23,
      market: 0.35,
      tower: 0.155,
    };
    expect(Object.keys(covered).sort()).toEqual(Object.keys(AT_LEAST).sort());
    for (const [id, share] of Object.entries(AT_LEAST))
      expect(covered[id], `the ${id}’s lines`).toBeGreaterThanOrEqual(share);
    app.open();
  });
});

test('a second opening the same day has the drawing there at once; the next day draws it again', async ({
  page,
}) => {
  await signedIn(page);
  await page.clock.install({ time: new Date('2026-11-02T09:00:00') });
  const app = await hold(page, APP_SCRIPT);
  // How many of the drawing's strokes are being drawn or faded in.
  const drawingItself = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll('.opening .stage:not(.lamps) *')].filter(
          (el) => getComputedStyle(el).animationName !== 'none',
        ).length,
    );
  const open = async () => {
    await page.goto('/', { waitUntil: 'commit' });
    await isUp(page);
  };
  await open();
  await expect(page.locator('html')).not.toHaveAttribute('data-again');
  expect(await drawingItself()).toBeGreaterThan(0);
  expect(await page.evaluate(() => localStorage.getItem('waymark:opened'))).not.toBeNull();
  await open();
  await expect(page.locator('html')).toHaveAttribute('data-again');
  expect(await drawingItself()).toBe(0);
  await page.clock.setSystemTime(new Date('2026-11-03T09:00:00'));
  await open();
  await expect(page.locator('html')).not.toHaveAttribute('data-again');
  expect(await drawingItself()).toBeGreaterThan(0);
  app.open();
});

test.describe('with less movement asked for', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('the whole drawing stands still, and the 10-second words still come', async ({ page }) => {
    const app = await drawnOnly(page);
    const moving = await page.evaluate(() =>
      [...document.querySelectorAll('.opening, .opening *')]
        .filter((el) => !el.closest('.opening__late'))
        .filter((el) => getComputedStyle(el).animationName !== 'none')
        .map((el) => el.outerHTML.slice(0, 80)),
    );
    expect(moving).toEqual([]);
    await expect(page.locator('.opening .stage .line').last()).toHaveCSS(
      'stroke-dashoffset',
      '0px',
    );
    await turnsLate(page);
    app.open();
  });

  test('it leaves at once', { tag: '@timing' }, async ({ page }) => {
    await signedIn(page);
    await watch(page);
    await openBehindIt(page, '/');
    await hasLeft(page);
    const { pictureAt = NaN, goneAt = NaN } = await seen(page);
    expect(goneAt - pictureAt).toBeLessThan(300);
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

// The fade of a late picture, once begun, finishes: held halfway, then something makes the page ready.
test.describe('the picture’s 1.5 seconds are over and the drawing is fading', () => {
  /** Signed in at the square with its picture held. Notes how opaque the drawing is in every frame,
   * and stops the fade halfway until the test lets it go on. */
  async function fading(page: Page, { back = false } = {}) {
    await signedIn(page);
    await page.addInitScript(
      ({ back }) => {
        if (back) localStorage.setItem('waymark:opened', 'Mon Nov 02 2026');
        const shows: number[] = [];
        Object.assign(window, { shows });
        const look = () => {
          requestAnimationFrame(look);
          const o = document.querySelector('.opening');
          if (!o) {
            if (shows.length) shows.push(0);
            return;
          }
          const { visibility, opacity } = getComputedStyle(o);
          shows.push(visibility === 'hidden' ? 0 : Number(opacity));
        };
        requestAnimationFrame(look);
        // Stopped before it starts: a slow machine can tell of the start and the end of the 0.3 s
        // together (WebKit on CI), too late to stop it there.
        let fade: Animation | undefined;
        const soon = setInterval(() => {
          fade = document
            .getAnimations()
            .find((a) => (a as CSSAnimation).animationName === 'opening-fade');
          if (!fade) return;
          clearInterval(soon);
          fade.pause();
          fade.currentTime = 1650;
        }, 20);
        // This listener is told before public/first.js's, which marks the fade as begun:
        // waitForFunction reads `halfway` only after both have run.
        addEventListener('animationstart', (e) => {
          if (e.animationName === 'opening-fade') Object.assign(window, { halfway: fade });
        });
      },
      { back },
    );
    const late = await hold(page, '**/assets/square-*.avif');
    // The page's own load waits for the picture.
    await page.goto('/', { waitUntil: 'commit' });
    await page.waitForFunction(() => 'halfway' in window);
    return late;
  }

  /** A few frames as it stands, then on to the end: it only ever went down, and it is gone. */
  async function onlyGoes(page: Page) {
    const frames = () =>
      page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
    await frames();
    await page.evaluate(() => (window as unknown as { halfway?: Animation }).halfway?.play());
    await expect(drawing(page)).toHaveCount(0);
    await frames();
    const shows = await page.evaluate(() => (window as unknown as { shows: number[] }).shows);
    expect(
      shows.some((o) => o > 0 && o < 1),
      'no frame of the fade was seen',
    ).toBe(true);
    const rose = shows.filter((o, i) => i > 0 && o > (shows[i - 1] ?? 1));
    expect(rose, `the drawing came back up: ${shows.join(' ')}`).toEqual([]);
    expect(shows.at(-1)).toBe(0);
    await signs(page)
      .or(page.getByRole('tablist', { name: 'Rooms' }))
      .first()
      .click({ trial: true });
  }

  for (const [visit, back] of [
    ['a first visit', false],
    ['a return visit', true],
  ] as const) {
    test(`the picture comes during it, on ${visit}`, async ({ page }) => {
      const late = await fading(page, { back });
      await expect(page.locator('html[data-back]')).toHaveCount(back ? 1 : 0);
      await late.arrive();
      await expect(picture(page)).toHaveClass('place-picture--in');
      await onlyGoes(page);
    });
  }

  test('a waiting line comes during it', async ({ page }) => {
    await fading(page);
    await page.evaluate(() => {
      const line = document.createElement('p');
      line.className = 'e2e__loading';
      line.textContent = 'Waiting…';
      document.getElementById('root')?.append(line);
    });
    await expect(page.getByText('Waiting…')).toBeVisible();
    await onlyGoes(page);
  });

  test('the player walks into a hall during it', async ({ page }) => {
    await fading(page);
    await signs(page).click();
    await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
    await onlyGoes(page);
  });

  test('the picture comes after it: the drawing stays gone', async ({ page }) => {
    const late = await fading(page);
    await onlyGoes(page);
    await late.arrive();
    await expect(picture(page)).toHaveClass('place-picture--in');
    await onlyGoes(page);
  });
});

// The picture's own fade is off only while the drawing is there.
test('the square’s picture keeps its own fade once the drawing has left, and back from a hall', async ({
  page,
}) => {
  await signedIn(page);
  await page.goto('/');
  await expect(picture(page)).toHaveClass('place-picture--in');
  await expect(drawing(page)).toHaveCount(0);
  await expect(picture(page)).toHaveCSS('transition-duration', '0.4s');
  await signs(page).click();
  await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
  await page.goBack();
  await expect(picture(page)).toHaveCSS('transition-duration', '0.4s');
});

test('a signed-out visitor at the bare address is sent to the welcome page with no drawing seen', async ({
  page,
}) => {
  await page.addInitScript(() => {
    // A database that doesn't answer: the redirect takes its whole 300 ms, and frames are painted.
    indexedDB.deleteDatabase = () => ({}) as IDBOpenDBRequest;
    const look = () => {
      requestAnimationFrame(look);
      sessionStorage.setItem(`e2e-looked:${location.pathname}`, '1');
      const o = document.querySelector('.opening');
      if (o?.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
        sessionStorage.setItem(`e2e-drawn:${location.pathname}`, '1');
    };
    requestAnimationFrame(look);
  });
  // The page being left stays up while the next one is on its way.
  await page.route('**/welcome/', async (route) => {
    await new Promise((done) => setTimeout(done, 1_000));
    await route.fallback();
  });
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForURL(/\/welcome\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const kept = await page.evaluate(() => Object.keys(sessionStorage));
  expect(kept).toContain('e2e-looked:/');
  expect(kept.filter((k) => k.startsWith('e2e-drawn:'))).toEqual([]);
  await expect(drawing(page)).toHaveCount(0);
});

test('a browser without @property still sees the drawing leave', async ({ page }) => {
  await signedIn(page);
  await watch(page);
  // The same styles for a browser to which that rule means nothing.
  await page.route('**/*.css', async (route) => {
    const response = await route.fetch();
    const css = (await response.text()).replaceAll('@property', '@no-property');
    await route.fulfill({ response, body: css });
  });
  await openBehindIt(page, '/');
  await expect(picture(page)).toHaveClass('place-picture--in');
  await hasLeft(page);
  await signs(page).click({ trial: true });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('a browser without :has() gets the plain wood, never a drawing that can’t leave', async ({
  page,
}) => {
  // The page as one that doesn't have it reads it: no rule or question about it means anything.
  // From the first load on, as WebKit likely hands a reload the sheet it already has.
  await page.route('**/*.css', async (route) => {
    const response = await route.fetch();
    const css = (await response.text()).replaceAll(':has(', ':lacks-has(');
    await route.fulfill({ response, body: css });
  });
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS) as (...args: string[]) => boolean;
    CSS.supports = (...args: string[]) => !args.join().includes(':has(') && supports(...args);
  });
  await signedIn(page);
  const app = await hold(page, APP_SCRIPT);
  await page.goto('/', { waitUntil: 'commit' });
  await app.asked();
  await expect(page.locator('#root')).toBeAttached();
  // The changed styles are the ones in the page.
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.styleSheets]
          .filter((s) => s.href?.includes('/opening'))
          .flatMap((s) => [...s.cssRules].map((r) => r.cssText))
          .join(' '),
      ),
    )
    .toContain('lacks-has');
  await expect(drawing(page)).toHaveCount(1);
  await expect(drawing(page)).toBeHidden();
  await app.arrive();
  await expect(picture(page)).toHaveClass('place-picture--in');
  await signs(page).click({ trial: true });
  await expect(drawing(page)).toHaveCount(1);
  await expect(drawing(page)).toBeHidden();
  // A stylesheet may still be on its way through the route.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
