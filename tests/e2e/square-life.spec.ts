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

test.describe('the square on a computer (#1042)', () => {
  test.beforeEach(() =>
    test.skip(test.info().project.name === 'phone', 'a touch screen holds still: tested below'),
  );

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

  test(
    'nothing moves, the lit picture is there, and no layer or picture is added',
    { tag: '@phone' },
    async ({ page }) => {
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
    },
  );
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
