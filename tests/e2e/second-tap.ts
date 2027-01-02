import type { Locator, Page } from '@playwright/test';
import { expect, pastDoubleTap } from './fixtures.ts';

/** A double tap whose first press is on a button that goes, with `answer` under it, as after
 * “Next” (#1217). The button is a throwaway one, so the spot doesn't hang on the screen's layout. */
export async function secondTap(page: Page, answer: Locator) {
  await answer.scrollIntoViewIfNeeded();
  const at = await answer.boundingBox();
  if (!at) throw new Error('no answer to tap');
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  await page.evaluate(
    ([x, y]) => {
      const gone = document.createElement('button');
      gone.style.cssText = `position:fixed;left:${x - 8}px;top:${y - 8}px;width:16px;height:16px;z-index:99999`;
      gone.onclick = () => gone.remove();
      document.body.append(gone);
    },
    [x, y] as const,
  );
  await page.mouse.dblclick(x, y);
  // The spot is held back for half a second: the next real tap waits that out.
  await page.waitForTimeout(600);
}

/**
 * Presses on one spot, two 120 ms apart unless told otherwise, as a player’s finger or mouse makes
 * them: a mouse’s later ones say which they are (`detail` 2, 3), which `mouse.click`s don’t.
 * `down` is where on the button, from 0 (its top) to 1; `across`, from 0 (its left) to 1.
 */
export async function doublePress(
  page: Page,
  on: Locator,
  touch: boolean,
  { times = 2, gap = 120, down = 0.5, across = 0.5 } = {},
) {
  await on.scrollIntoViewIfNeeded();
  const box = await on.boundingBox();
  if (!box) throw new Error('nothing to press');
  const [x, y] = [box.x + box.width * across, box.y + box.height * down];
  if (!touch) await page.mouse.move(x, y);
  // Each press is sent at its time, its answer awaited at the end: the answer waits for the page,
  // and a slow one (drawing what the first press opened) would stretch the gap past a double tap.
  const sent: Promise<unknown>[] = [];
  for (let clickCount = 1; clickCount <= times; clickCount++) {
    if (clickCount > 1) await page.waitForTimeout(gap);
    if (touch) sent.push(page.touchscreen.tap(x, y));
    else sent.push(page.mouse.down({ clickCount }), page.mouse.up({ clickCount }));
  }
  await Promise.all(sent);
  // Long enough for what a later press did to show, or to be sent.
  await page.waitForTimeout(600);
  return { x, y };
}

export type Tap = { on: string; at: number };
type Tapped = Window & { tapped: Tap[] };

/**
 * Before the page is opened: notes the button each press lands on (a lamp run's letter as “key M”)
 * and when, before the app can hold it back.
 */
export const watchTaps = (page: Page) =>
  page.addInitScript(() => {
    const tapped: Tap[] = [];
    (window as unknown as Tapped).tapped = tapped;
    addEventListener(
      'pointerdown',
      (e) => {
        const button = (e.target as Element).closest('button');
        const key = button?.classList.contains('lesson__key') ? 'key ' : '';
        tapped.push({
          on: button ? key + button.textContent.trim() : 'no button',
          at: e.timeStamp,
        });
      },
      true,
    );
  });

export const taps = (page: Page) => page.evaluate(() => (window as unknown as Tapped).tapped);

/** What the last two presses landed on: a double press’s, to prove where its second one went. */
export const lastTwoTaps = async (page: Page) => (await taps(page)).slice(-2).map((t) => t.on);

/**
 * A double press on `last`, what ends an activity (#1412): the player stays on the result, with
 * the road’s button under the spot pressed. A later press there then takes that button.
 */
export async function doubleOntoResult(
  page: Page,
  last: Locator,
  done: Locator,
  touch: boolean,
  down = 0.5,
) {
  // Not sooner: the road’s button comes up to 0.2 s after the result, and must be there.
  const { x, y } = await doublePress(page, last, touch, { down, gap: 250 });
  await expect(done, 'the double press left the result').toBeInViewport();
  const on = page.locator('.road-next__go');
  await expect(on).toBeInViewport();
  // Or the double press proved nothing: a changed layout needs a spot of its own.
  const under = await page.evaluate(
    ([x, y]) => !!document.elementFromPoint(x, y)?.closest('.road-next__go'),
    [x, y] as const,
  );
  expect(under, 'the road’s button lies under the spot').toBe(true);
  // A save that brought the button just now holds taps back for 400 ms (#1412).
  await pastDoubleTap(page);
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

/** Enter held on `on` for about a second (21 repeats: 1.2 s), repeating as a real key does. */
export async function heldEnter(page: Page, on: Locator, { repeats = 15, after = 600 } = {}) {
  await on.focus();
  await page.keyboard.down('Enter');
  await page.waitForTimeout(500);
  for (let i = 0; i < repeats; i++) {
    await page.keyboard.down('Enter');
    await page.waitForTimeout(33);
  }
  await page.keyboard.up('Enter');
  // `after: 0` for a test that presses again at once, inside the guard’s 400 ms.
  await page.waitForTimeout(after);
}
