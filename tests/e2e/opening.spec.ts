import type { Page } from '@playwright/test';
import { safari } from './engine.ts';
import { expect, test } from './fixtures.ts';
import { fakeSupabase, signedIn } from './fake-supabase.ts';
import {
  again,
  APP_SCRIPT,
  fromTheSquare,
  hasLeft,
  hold,
  isUp,
  keyboardStaysOut,
  seen,
  skipTo,
  turnsLate,
  watch,
} from './opening.ts';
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
const FIRST_PAGES = ['/settings', '/whats-new', '/admin', '/nowhere'];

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

// The journeys ask where the focus lands on the square’s places; the house names its own title.
test('the house’s title has the focus when the drawing has left', async ({ page }) => {
  await signedIn(page);
  await page.goto('/house');
  await expect(drawing(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Your House' })).toBeFocused();
});

// Its station would take the focus, finding the title’s own refused under the drawing.
test('a lesson link leaves the focus on the hall’s title', async ({ page, isMobile }) => {
  test.skip(isMobile, 'on a phone the lesson takes it, as it did before the drawing');
  await signedIn(page);
  await page.goto('/signal-tower?open=beacon&run=short');
  await expect(drawing(page)).toHaveCount(0);
  await expect(page.locator('h2.lesson__title')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('a wait right after the first page does not bring the drawing back', async ({ page }) => {
  await signedIn(page);
  // The way out takes 0.4 s. As it starts (public/first.js marks it) a waiting line comes, and
  // what the player has is noted then and at each frame until the drawing is gone.
  await page.addInitScript(() => {
    const frames: string[] = [];
    Object.assign(window, { wayOut: frames });
    new MutationObserver((_, observer) => {
      const root = document.getElementById('root');
      if (!root || !document.querySelector('.opening[data-leaving]')) return;
      observer.disconnect();
      root.insertAdjacentHTML('beforeend', '<p class="x__loading">…</p>');
      const note = () => {
        const opening = document.querySelector('.opening');
        if (!opening) return;
        frames.push(
          `page ${getComputedStyle(root).visibility}, drawing ${getComputedStyle(opening).animationName}`,
        );
        requestAnimationFrame(note);
      };
      note();
    }).observe(document, { subtree: true, attributeFilter: ['data-leaving'] });
  });
  await page.goto('/settings');
  await expect(drawing(page)).toHaveCount(0);
  const frames = await page.evaluate(() => (window as unknown as { wayOut: string[] }).wayOut);
  // WebKit on CI can paint one frame in the whole 0.4 s: the one noted as it starts.
  expect(frames.length, 'frames noted on the way out').toBeGreaterThan(safari ? 0 : 1);
  expect([...new Set(frames)]).toEqual(['page visible, drawing opening-gone']);
});

// Its `#root:has()` rules, left in the page, would have the browser check #root again at every
// change under it for the rest of the visit.
for (const [path, reducedMotion] of [
  ['/', 'no-preference'],
  ['/signal-tower', 'no-preference'],
  ['/', 'reduce'],
] as const)
  test(`the drawing takes its styles with it: ${path}, motion ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await signedIn(page);
    const app = await hold(page, APP_SCRIPT);
    await page.goto(path, { waitUntil: 'commit' });
    await isUp(page);
    const sheets = () =>
      page.evaluate(() =>
        [...document.styleSheets].map((s) => s.href).filter((href) => href?.includes('/opening')),
      );
    expect(await sheets(), 'the drawing’s own sheet, by its name').toHaveLength(1);
    await app.arrive();
    await expect(drawing(page)).toHaveCount(0);
    expect(await sheets()).toEqual([]);
  });

test('the app’s styles end up before those of code loaded later, which win', async ({ page }) => {
  await signedIn(page);
  await page.goto('/settings');
  await expect(drawing(page)).toHaveCount(0);
  await expect(page.locator('body > link[rel="stylesheet"]')).toHaveCount(0);
  const styles = await page
    .locator('head > link[rel="stylesheet"]')
    .evaluateAll((links) => links.map((l) => l.getAttribute('href')?.split(/\/assets\/|-/)[1]));
  expect(styles[0]).toBe('main');
});

// The app’s stylesheet sits after the drawing, and public/first.js copies it into the head.
const SHEET = /\/assets\/main-[\w-]+\.css$/;

/** Frames in which the app had drawn something and its styles (no margin on the body) weren’t on. */
const countBare = (page: Page) =>
  page.addInitScript(() => {
    let bare = 0;
    const look = () => {
      const drawn = document.getElementById('root')?.firstElementChild;
      if (drawn && getComputedStyle(document.body).marginTop !== '0px') bare++;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    Object.assign(window, { bare: () => bare });
  });

for (const trouble of ['is slow', 'fails to load the first time'])
  test(`no frame without the app’s styles when their file ${trouble}`, async ({ page }) => {
    // WebKit doesn't ask again for a file that just failed (#1780: one request, the page left
    // bare until it is loaded again), as with any stylesheet there.
    test.skip(safari && trouble !== 'is slow', 'WebKit gives the copy the first failure');
    await signedIn(page);
    await countBare(page);
    let asked = 0;
    await page.route(SHEET, async (route) => {
      if (trouble !== 'is slow' && ++asked === 1) return route.abort();
      await new Promise((r) => setTimeout(r, 1000));
      await route.fallback();
    });
    await page.goto('/settings');
    await expect(drawing(page)).toHaveCount(0);
    await expect(page.locator('body')).toHaveCSS('margin-top', '0px');
    // A failed file leaves the page bare until the copy has fetched it again (without the copy,
    // for good): only a slow one can be asked for no bare frame at all.
    const bare = await page.evaluate(() => (window as unknown as { bare: () => number }).bare());
    if (trouble === 'is slow') expect(bare).toBe(0);
  });

test('the page is still styled when public/first.js never arrives', async ({ page }) => {
  await signedIn(page);
  await page.route(/\/assets\/first-[\w-]+\.js$/, (route) => route.abort());
  await page.goto('/settings');
  await expect(page.locator('#root h1')).toBeVisible();
  await expect(drawing(page)).toBeHidden();
  await expect(page.locator('body')).toHaveCSS('margin-top', '0px');
});

// The early styles get theme.css’s text size from the build (vite.config.ts).
test('before the app’s styles come, the words have the page’s text size and corners', async ({
  page,
}) => {
  // Nothing is painted there until they have come (opening-square.spec.ts).
  test.skip(safari, 'WebKit waits for every stylesheet before its first paint');
  await page.route(SHEET, () => {});
  await page.goto('/login', { waitUntil: 'commit' });
  const words = page.getByRole('status').getByText('Opening the gates…');
  await expect(words).toHaveCSS('font-size', '18px');
  // theme.css's --radius-small, on the board and on the button.
  for (const part of ['.opening__board', '.opening button'])
    await expect(page.locator(part)).toHaveCSS('border-radius', '8px');
  await expect(words).toHaveCSS('line-height', '24.3px');
});

test('the focus left on Try again goes to the place’s title when the drawing leaves', async ({
  page,
}) => {
  await signedIn(page);
  const app = await hold(page, APP_SCRIPT);
  await page.goto('/house', { waitUntil: 'commit' });
  await isUp(page);
  await skipTo(page, 10_500);
  await page.keyboard.press('Tab');
  await expect(again(page)).toBeFocused();
  await app.arrive();
  await expect(drawing(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Your House' })).toBeFocused();
});

// Reduced motion takes the movement away, not the wait for the square’s picture.
test.describe('the square’s picture is late, with reduced motion', () => {
  const PICTURE = '**/assets/square-*.avif';
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('a picture within 1.5 seconds is waited for', async ({ page }) => {
    await signedIn(page);
    const late = await hold(page, PICTURE);
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('#root .city')).toBeAttached();
    await page.waitForTimeout(500);
    await expect(drawing(page)).toBeVisible();
    await late.arrive();
    await expect(drawing(page)).toHaveCount(0);
  });

  test(
    'held for good, the drawing goes after 1.5 seconds',
    { tag: '@timing' },
    async ({ page }) => {
      await signedIn(page);
      await watch(page);
      await hold(page, PICTURE);
      await page.goto('/', { waitUntil: 'commit' });
      await hasLeft(page);
      const { appAt = NaN, goneAt = NaN } = await seen(page);
      expect(goneAt - appAt, 'from the app to no drawing, ms').toBeGreaterThanOrEqual(1_200);
      expect(goneAt - appAt, 'from the app to no drawing, ms').toBeLessThan(3_000);
    },
  );
});

// What waits under the drawing is neither seen nor reached, with either motion setting (#1620).
for (const reducedMotion of ['no-preference', 'reduce'] as const)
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

    test('a first page is hidden too, and has the focus once shown', async ({ page }) => {
      await signedIn(page, [], [], null, [], { firstPage: true });
      await stopped(page);
      const dialog = page.locator('#root [role="dialog"]');
      await expect(dialog).toBeAttached();
      await expect(dialog).toHaveCSS('visibility', 'hidden');
      await keyboardStaysOut(page);
      await goOn(page);
      await expect(drawing(page)).toHaveCount(0);
      const main = page.getByRole('link', { name: 'Climb the Signal Tower' });
      await expect(main).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(dialog.locator(':focus')).toHaveCount(1);
    });
  });

test('without :has(), focus() is left as the browser’s own', async ({ page }) => {
  await page.addInitScript(() => {
    CSS.supports = () => false;
  });
  // Held, so the drawing never leaves: leaving puts the browser’s own focus() back anyway.
  await hold(page, APP_SCRIPT);
  await page.goto('/login', { waitUntil: 'commit' });
  await isUp(page);
  expect(await page.evaluate(() => String(HTMLElement.prototype.focus))).toContain('[native code]');
});

// A return visit (any opening after this browser’s first) doesn’t wait for the drawing to leave
// (Adam, on #1620). Times are the page’s own, from data-leaving to the drawing’s removal.
test.describe('how the drawing leaves', () => {
  interface Left {
    at?: number;
    gone?: number;
    /** What the way out was given, ms. */
    given?: unknown;
    wrong: string[];
  }

  /** Notes, frame by frame from data-leaving on, what stands between the drawing and the page. */
  const watchLeaving = (page: Page, opened: 'never' | 'today' | 'before') =>
    page.addInitScript((opened) => {
      if (opened !== 'never')
        localStorage.setItem(
          'waymark:opened',
          opened === 'today' ? new Date().toDateString() : 'Mon Jan 01 2024',
        );
      const left: Left = { wrong: [] };
      Object.assign(window, { left });
      new MutationObserver(() => {
        const drawing = document.querySelector('.opening');
        if (drawing?.hasAttribute('data-leaving')) {
          // From when the way out began: its event can come a frame or more later.
          const out = drawing
            .getAnimations()
            .find((a) => (a as CSSAnimation).animationName === 'opening-gone');
          left.given ??= out?.effect?.getTiming().duration;
          left.at ??= performance.now() - Number(out?.currentTime ?? 0);
        } else if (!drawing && left.at !== undefined) left.gone ??= performance.now();
      }).observe(document, { subtree: true, childList: true, attributes: true });
      const style = (selector: string) => {
        const el = document.querySelector(selector);
        return el && getComputedStyle(el);
      };
      const look = () => {
        requestAnimationFrame(look);
        if (left.at === undefined) return;
        const drawing = style('.opening');
        if (drawing && drawing.visibility !== 'hidden') {
          if (style('.opening__view')?.opacity !== '1') left.wrong.push('plain wood');
          for (const a of document.getAnimations()) {
            const name = (a as CSSAnimation).animationName;
            if (
              (name === 'opening-out' || name === 'opening-paint-runs') &&
              a.playState === 'running'
            )
              left.wrong.push(name);
          }
        } else {
          if (style('#root')?.visibility !== 'visible') left.wrong.push('no page');
          const picture = style('#root .city .place-picture img');
          if (picture && picture.opacity !== '1') left.wrong.push('unpainted square');
        }
      };
      requestAnimationFrame(look);
    }, opened);

  /** Opens `path` behind the app’s script, so the drawing has fully come when the page is ready. */
  async function open(page: Page, path: string) {
    const app = await hold(page, APP_SCRIPT);
    await page.goto(path, { waitUntil: 'commit' });
    await app.asked();
    await isUp(page);
    await expect(page.locator('.opening__view')).toHaveCSS('opacity', '1');
    await app.arrive();
    await expect(drawing(page)).toHaveCount(0);
    return page.evaluate(() => (window as unknown as { left: Left }).left);
  }

  const took = ({ at = NaN, gone = NaN }: Left) => gone - at;
  const title = (page: Page, name?: string) => page.getByRole('heading', { level: 1, name });

  for (const opened of ['today', 'before'] as const)
    for (const path of ['/', '/house', '/signal-tower?open=beacon&run=short'])
      test(`opened ${opened}: ${path} has it gone at once`, async ({ page, isMobile }) => {
        const square = path === '/';
        await signedIn(page, [], [], null, [], { firstPage: square });
        await watchLeaving(page, opened);
        const left = await open(page, path);
        expect(left.given, 'the way out, ms').toBe(1);
        expect(left.wrong).toEqual([]);
        await expect(page.locator('html[data-back]')).toHaveCount(1);
        await expect(page.locator('html[data-again]')).toHaveCount(opened === 'today' ? 1 : 0);
        if (square)
          await expect(page.getByRole('link', { name: 'Climb the Signal Tower' })).toBeFocused();
        else if (path === '/house') await expect(title(page, 'Your House')).toBeFocused();
        // On a phone the lesson takes it.
        else if (!isMobile) await expect(title(page)).toBeFocused();
      });

  // The clock is asked apart: beside other tests a slow machine reads as a slow way out.
  for (const opened of ['today', 'before'] as const)
    test(
      `opened ${opened}: from leaving to gone takes no time`,
      { tag: '@timing' },
      async ({ page }) => {
        await signedIn(page);
        await watchLeaving(page, opened);
        const left = await open(page, '/');
        expect(took(left), 'from leaving to gone, ms').toBeLessThan(250);
      },
    );

  test('a first visit still takes its 0.4 seconds', async ({ page }) => {
    await signedIn(page);
    await watchLeaving(page, 'never');
    const left = await open(page, '/');
    await expect(page.locator('html[data-back]')).toHaveCount(0);
    expect(left.given, 'the way out, ms').toBe(400);
    expect(took(left), 'from leaving to gone, ms').toBeGreaterThanOrEqual(300);
  });
});

/** What the page threw and nothing caught. */
function uncaught(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

// A dialog’s focus trap answers a focus by calling focus() at once, inside the one being given back.
test('a focus() made while the kept one is given back breaks nothing', async ({ page }) => {
  await signedIn(page);
  const errors = uncaught(page);
  await page.addInitScript(() => {
    document.addEventListener('focusin', (e) => {
      if (!(e.target instanceof HTMLHeadingElement) || document.getElementById('other')) return;
      const other = document.createElement('button');
      other.id = 'other';
      document.body.append(other);
      other.focus();
    });
  });
  await page.goto('/house');
  await expect(drawing(page)).toHaveCount(0);
  await expect(page.locator('#other')).toBeFocused();
  expect(errors).toEqual([]);
});

for (const panel of ['ledger', 'trophies'])
  test(`a direct link to /house#${panel} has the focus where a walk in does`, async ({ page }) => {
    await signedIn(page);
    const errors = uncaught(page);
    const back = page.getByRole('button', { name: /Back to the room/ });
    await page.goto(`/house#${panel}`);
    await expect(drawing(page)).toHaveCount(0);
    await expect(back).toBeFocused();
    await fromTheSquare(page, `/house#${panel}`);
    await expect(back).toBeFocused();
    expect(errors).toEqual([]);
  });

// A visit that only passes through to /welcome/ shows no drawing, so it isn’t “opened”.
test('after a signed-out visit to /, the next opening is still the first', async ({ page }) => {
  await page.goto('/');
  await page.waitForURL('**/welcome/');
  await signedIn(page);
  await page.addInitScript(() => {
    addEventListener('animationstart', (e) => {
      if (e.animationName !== 'opening-gone') return;
      const [out] = (e.target as Element).getAnimations();
      Object.assign(window, { wayOut: out?.effect?.getTiming().duration });
    });
  });
  const open = async () => {
    await page.goto('/');
    await expect(drawing(page)).toHaveCount(0);
    return page.evaluate(() => (window as unknown as { wayOut: number }).wayOut);
  };
  expect(await open()).toBe(400);
  await expect(page.locator('html[data-back]')).toHaveCount(0);
  expect(await open()).toBe(1);
  await expect(page.locator('html[data-back]')).toHaveCount(1);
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

for (const { panel, url, line, failed } of HOUSE_PANELS)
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

    test('after 10 seconds the drawing says it is late', async ({ page }) => {
      await held(page);
      await turnsLate(page);
    });

    test('walking in from the square shows the panel’s own line', async ({ page }) => {
      await signedIn(page);
      await hold(page, `**/rest/v1/${url}`);
      await fromTheSquare(page, path);
      await expect(page.getByText(line)).toBeVisible();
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

test('/admin keeps the drawing up for what its Home tab still reads', async ({ page }) => {
  await keeper(page);
  const read = await hold(page, '**/rest/v1/rpc/admin_progress');
  await page.goto('/admin');
  await read.asked();
  await expect(page.getByText('Counting the roads…')).toBeAttached();
  await page.waitForTimeout(800);
  await isUp(page);
  await read.arrive();
  await expect(drawing(page)).toHaveCount(0);
});

test('/admin doesn’t wait for a tab nobody sees', async ({ page }) => {
  await keeper(page);
  // Health’s own reads: Home asks for the errors of one day, Health for seven.
  await page.route('**/rest/v1/rpc/admin_errors', async (route) => {
    if ((route.request().postDataJSON() as { p_days?: number }).p_days === 1)
      await route.fallback();
  });
  await page.goto('/admin');
  await expect(page.getByRole('tablist')).toBeVisible();
  await expect(drawing(page)).toHaveCount(0);
  await expect(page.locator('#admin-panel-Health .admin__loading').first()).toBeAttached();
});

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

test('/admin’s door that fails to open takes the drawing away, with its Try again', async ({
  page,
}) => {
  await keeper(page);
  await page.route('**/rest/v1/rpc/is_admin', (route) => route.fulfill({ status: 500 }));
  await page.goto('/admin');
  await expect(page.getByText('Couldn’t open this door.')).toBeVisible();
  await expect(drawing(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click({ trial: true });
});

// The square lies under the keeper’s sheet, and first.js asks for its picture early on / only: a
// missing picture takes the drawing away only once no waiting line is left (#1620).
test.describe('/admin with the square’s picture late', () => {
  const LINES = ['Knocking at the door…', 'Counting the roads…'];

  async function held(page: Page) {
    await keeper(page);
    // A listed keeper gets the room as a sheet over the square.
    await page.route('**/rest/v1/rpc/admin_listed', (route) => route.fulfill({ json: true }));
    for (const line of LINES) await watchLine(page, line);
    await hold(page, '**/assets/square-*.avif');
    const read = await hold(page, '**/rest/v1/rpc/admin_progress');
    // The page’s own load waits for the picture.
    await page.goto('/admin', { waitUntil: 'commit' });
    await read.asked();
    await expect(page.getByText('Counting the roads…')).toBeAttached();
    await expect(page.locator('#root .city')).toBeAttached();
    // Longer than the 1.5 seconds a missing picture gets, and the fade after them.
    await page.waitForTimeout(2_500);
    return read;
  }

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`the drawing stays for a read, motion: ${reducedMotion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      const read = await held(page);
      await isUp(page);
      await turnsLate(page);
      await read.arrive();
      await expect(drawing(page)).toHaveCount(0);
      expect(await uncovered(page)).toBe(false);
    });
  }

  test('an alert takes it away all the same', async ({ page }) => {
    await held(page);
    await page.evaluate(() => {
      const alert = document.createElement('p');
      alert.setAttribute('role', 'alert');
      alert.textContent = 'Something failed.';
      document.getElementById('root')?.append(alert);
    });
    await expect(drawing(page)).toHaveCount(0);
    await expect(page.getByText('Something failed.')).toBeVisible();
  });
});

// The other specs run this way (fixtures.ts): nothing of the drawing is painted, all else stands.
for (const paintOpening of [false, true])
  test.describe(paintOpening ? 'painted' : 'unpainted', () => {
    test.use({ paintOpening });
    test('the drawing covers the page, takes a tap and leaves', async ({ page, browser }) => {
      // A second context, as two-player tests make: it is painted the same.
      const other = await browser.newPage();
      for (const at of [page, other]) {
        await fakeSupabase(at);
        const app = await hold(at, APP_SCRIPT);
        await at.goto('/login', { waitUntil: 'commit' });
        await app.asked();
        await isUp(at);
        for (const part of ['view', 'wood', 'name']) {
          await expect(at.locator(`.opening__${part}`)).toHaveCount(1);
          await expect(at.locator(`.opening__${part}`)).toBeVisible({ visible: paintOpening });
        }
        await at.evaluate(() =>
          document.addEventListener('click', (e) => {
            const taken = !!(e.target as Element).closest('.opening');
            document.documentElement.dataset.tap = String(taken);
          }),
        );
        await at.mouse.click(100, 100);
        await expect(at.locator('html')).toHaveAttribute('data-tap', 'true');
        await app.arrive();
        await expect(at.getByRole('heading', { name: 'Sign in' })).toBeVisible();
        await expect(drawing(at)).toHaveCount(0);
      }
      await other.close();
    });
  });
