import type { Page } from '@playwright/test';
import { GUIDE_IDS } from '../../src/core/guide/seen.ts';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn } from './fake-supabase.ts';

// Small life on the square (#1042): on a computer the Tower's lamp and the lit windows breathe
// and smoke rises. A touch screen (the phone project) and reduced motion hold still.
//
// The spec relies on this: a glow is an animated <img> of the building's cut-out
// (square-lit-<place>.avif, #1040), each puff of smoke carries data-smoke, and each is hidden
// from readers and takes no pointer.

const LIT = ['caravanserai', 'house', 'market', 'tower'];
const FRIENDS = ['Basma', 'Chen', 'Dalia', 'Emil'];
const TOWER = 'Signal Tower: Morse code by sound and light';

/** The square with friends in it, everything there drawn. */
async function openSquare(page: Page, morse = { unlocked: 3, runs: 2 }) {
  await signedIn(page, [], [], morse, [], {
    // No "New" mark on a place: its own glow is not this.
    guideSeen: Object.values(GUIDE_IDS),
    fellowship: {
      friends: FRIENDS.map((name, i) =>
        friendCard(`00000000-0000-0000-0000-00000000001${i}`, name),
      ),
    },
  });
  await page.goto('/');
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  await expect(page.locator('.city__friend [data-part="head"]')).toHaveCount(FRIENDS.length);
}

/** Every animation on the square, as the browser holds it. */
const life = (page: Page) =>
  page.evaluate(() =>
    document.getAnimations().flatMap((a) => {
      const effect = a.effect as KeyframeEffect;
      const el = effect.target;
      // A one-off transition (the picture fading in, a step of the player's) is not the life.
      if (a instanceof CSSTransition || !el?.closest('.city__stage')) return [];
      const img = el.matches('img') ? el : el.querySelector('img');
      const { duration, iterations } = effect.getComputedTiming();
      return [
        {
          glow: /square-lit-([a-z]+)/.exec(img?.getAttribute('src') ?? '')?.[1],
          smoke: el.closest('[data-smoke]') !== null,
          props: [...new Set(effect.getKeyframes().flatMap((frame) => Object.keys(frame)))].filter(
            (k) => !['offset', 'computedOffset', 'easing', 'composite'].includes(k),
          ),
          forever: iterations === Infinity,
          ms: Number(duration),
          state: a.playState,
          tap: getComputedStyle(el).pointerEvents,
          read: !el.closest('[aria-hidden="true"]') && el.getAttribute('alt') !== '',
        },
      ];
    }),
  );

const running = async (page: Page) =>
  (await life(page)).filter((a) => a.state === 'running' && a.forever);
const glowing = async (page: Page) =>
  [...new Set((await running(page)).flatMap((a) => a.glow ?? []))].sort();

/** The tab goes to the back or comes to the front, as the page is told of it. */
const tab = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => state === 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  }, state);

test.describe('the square on a computer (#1042)', () => {
  test.beforeEach(() =>
    test.skip(test.info().project.name === 'phone', 'a touch screen holds still: tested below'),
  );

  test('the lamp and windows glow gently and smoke rises, by opacity and transform only', async ({
    page,
  }) => {
    await openSquare(page);
    await expect.poll(() => glowing(page)).toEqual(LIT);
    const all = await life(page);
    for (const a of all) {
      expect(a.props.filter((p) => p !== 'opacity' && p !== 'transform')).toEqual([]);
      expect(a.forever, 'nothing but the life moves on a still square').toBe(true);
    }
    // Gently: no cycle of light shorter than two seconds.
    for (const a of all.filter((a) => a.glow)) expect(a.ms).toBeGreaterThanOrEqual(2000);
    expect(all.filter((a) => a.smoke).length).toBeGreaterThan(0);

    // Up: a puff stands higher late in its cycle than early in it.
    const tops = await page.evaluate(() => {
      const puff = document
        .getAnimations()
        .find(
          (a) =>
            (a.effect as KeyframeEffect).target?.closest('[data-smoke]') &&
            (a.effect as KeyframeEffect).getKeyframes().some((f) => 'transform' in f),
        );
      if (!puff?.effect) return [];
      const el = (puff.effect as KeyframeEffect).target as Element;
      const { delay, duration } = puff.effect.getComputedTiming();
      puff.pause();
      return [0.1, 0.8].map((at) => {
        puff.currentTime = Number(delay) + Number(duration) * at;
        return el.getBoundingClientRect().top;
      });
    });
    expect(tops).toHaveLength(2);
    expect(tops[1]).toBeLessThan(tops[0] as number);
  });

  test('nothing of it takes a tap from a sign or a friend, or is read out', async ({ page }) => {
    await openSquare(page);
    await expect.poll(() => glowing(page)).toEqual(LIT);
    for (const a of await life(page))
      expect({ tap: a.tap, read: a.read }).toEqual({ tap: 'none', read: false });
    const covered = await page.evaluate(() =>
      [...document.querySelectorAll('.city__plaque, .city__friend')].flatMap((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return hit?.closest('a') === el.closest('a') ? [] : [el.textContent];
      }),
    );
    expect(covered).toEqual([]);
    await expect(page.getByRole('link', { name: TOWER })).toBeVisible();
    await page.getByRole('link', { name: 'Basma, a friend: visit their house' }).click();
    await expect(page).toHaveURL(/\/house\/visit\//);
  });

  test('a hidden tab stops it all, and it goes on afterwards', async ({ page }) => {
    await openSquare(page);
    await expect.poll(() => glowing(page)).toEqual(LIT);
    for (let turn = 0; turn < 2; turn++) {
      await tab(page, 'hidden');
      await expect
        .poll(async () => (await life(page)).filter((a) => a.state === 'running'))
        .toEqual([]);
      await tab(page, 'visible');
      await expect.poll(() => glowing(page)).toEqual(LIT);
      await expect.poll(async () => (await running(page)).some((a) => a.smoke)).toBe(true);
    }
  });

  test('away and back again, it is there once, not twice', async ({ page }) => {
    await openSquare(page);
    await expect.poll(() => glowing(page)).toEqual(LIT);
    const before = (await running(page)).length;
    await page.getByRole('link', { name: TOWER }).click();
    // The loaded hall's way back; the loading screen's says other words.
    await page.getByRole('link', { name: '← Square', exact: true }).click();
    await expect.poll(async () => (await running(page)).length).toBe(before);
  });

  test('reduced motion: nothing animates, and the square is whole', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openSquare(page);
    // Long enough for anything that starts late: the cut-outs are small local files.
    await page.waitForLoadState('networkidle');
    expect(await life(page)).toEqual([]);
    await expect(page.locator('.square-life')).toHaveCount(0);
    await expect(page.locator('a.city__place h2')).toHaveCount(6);
    await expect(page.getByRole('img', { name: 'Your character' })).toBeVisible();
  });
});

test.describe('the square on a touch screen (#1042)', () => {
  test.beforeEach(() =>
    test.skip(test.info().project.name !== 'phone', 'a computer has the life: tested above'),
  );

  test('nothing moves, the lit picture is there, and no layer or picture is added', async ({
    page,
  }) => {
    const asked: string[] = [];
    page.on('request', (r) => asked.push(r.url()));
    await openSquare(page);
    await page.waitForLoadState('networkidle');
    expect(await life(page)).toEqual([]);
    const { layers, pictures } = await page.evaluate(() => {
      const stage = document.querySelector('.city__stage') as Element;
      return {
        // Counted as city-speed.spec.ts does: a layer is what asks for one.
        layers: [...stage.querySelectorAll('*')].flatMap((el) =>
          [null, '::before', '::after']
            .filter((pseudo) => getComputedStyle(el, pseudo).willChange !== 'auto')
            .map((pseudo) => `${el.getAttribute('class')}${pseudo ?? ''}`),
        ),
        pictures: stage.querySelectorAll('img').length,
      };
    });
    // One picture, already drawn lit (ADR 0071): the cut-outs wait for a road step.
    expect({ layers, pictures }).toEqual({ layers: [], pictures: 1 });
    expect(asked.filter((u) => u.includes('square-lit'))).toEqual([]);
  });
});

// Both kinds of screen: the light of a step just done is not the idle glow.
test('a road step still flares the tower’s windows, once', async ({ page }, info) => {
  const morse = { unlocked: 3, runs: 2 };
  await openSquare(page, morse);
  await page.getByRole('link', { name: TOWER }).focus();
  await page.clock.install();
  await page.keyboard.press('Enter');
  // The loaded hall's way back; the loading screen's says other words.
  const back = page.getByRole('link', { name: '← Square', exact: true });
  await expect(async () => {
    await page.clock.runFor(100);
    await expect(back).toBeVisible({ timeout: 500 });
  }).toPass();
  morse.unlocked = 4;
  await page.clock.pauseAt(Date.now() + 60_000);
  await back.click();

  const flare = page.locator('a.city__place--tower .city__lit--in');
  await expect(async () => {
    await page.clock.runFor(100);
    await expect(flare).toBeVisible({ timeout: 100 });
  }).toPass();
  const once = (await life(page)).filter((a) => !a.forever);
  if (info.project.name === 'phone') expect(once).toEqual([]);
  else expect(once.map((a) => [a.glow, a.props])).toEqual([['tower', ['opacity']]]);
  await expect(async () => {
    await page.clock.runFor(500);
    await expect(flare).not.toBeAttached({ timeout: 100 });
  }).toPass({ timeout: 10_000 });
});

test('a cut-out that fails to load leaves nothing behind', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'a touch screen asks for none');
  await page.route('**/square-lit-house*', (route) => route.abort());
  await openSquare(page);
  await expect.poll(() => glowing(page)).toEqual(LIT.filter((id) => id !== 'house'));
  await expect(page.locator('img[src*="square-lit-house"]')).toHaveCount(0);
});

test('the life starts and stops with the player’s motion setting', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'a touch screen holds still');
  await openSquare(page);
  await expect.poll(() => glowing(page)).toEqual(LIT);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.square-life')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(() => glowing(page)).toEqual(LIT);
});

test('no cut-out is asked for before the square’s picture is there', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'a touch screen asks for none');
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await page.route(/square-(1920|2560)[^/]*\.avif/, async (route) => {
    await held;
    await route.continue();
  });
  await signedIn(page);
  await page.goto('/');
  await expect(page.locator('a.city__place')).toHaveCount(6);
  await page.waitForTimeout(1000);
  expect(asked.filter((u) => u.includes('square-lit'))).toEqual([]);
  arrive();
  await expect.poll(() => asked.filter((u) => u.includes('square-lit')).length).toBe(4);
});

test('the switch in Settings stills the square, after a reload too, and starts it again', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'phone', 'a touch screen has no switch: tested above');
  await openSquare(page);
  await expect.poll(() => glowing(page)).toEqual(LIT);
  const press = async () => {
    await page.getByRole('link', { name: 'Settings' }).click();
    const row = page.getByRole('switch', { name: 'Movement on the square' });
    await row.focus();
    await page.keyboard.press('Space');
    await expect(row).toBeFocused();
    await page.getByRole('link', { name: 'Back to the square' }).click();
    await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  };
  await press();
  await expect(page.locator('.square-life')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  await expect(page.locator('.square-life')).toHaveCount(0);
  await press();
  await expect.poll(() => glowing(page)).toEqual(LIT);
});

test('there is no switch where nothing can move', async ({ page }, info) => {
  if (info.project.name !== 'phone') await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSquare(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('slider', { name: 'Sounds of each place' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Movement on the square' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Sound', exact: true })).toBeVisible();
});

test('a picture being swapped for its larger file does not blink the life off', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'phone', 'a touch screen holds still');
  await openSquare(page);
  await expect.poll(() => glowing(page)).toEqual(LIT);
  await page.evaluate(() => {
    const img = document.querySelector('.city__stage .place-picture img');
    Object.defineProperty(img, 'complete', { get: () => false });
  });
  await tab(page, 'hidden'); // draws the life again while the picture says it isn't there
  await expect(page.locator('.square-life--paused')).toHaveCount(1);
});
