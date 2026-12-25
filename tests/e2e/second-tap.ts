import type { Locator, Page } from '@playwright/test';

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
 */
export async function doublePress(
  page: Page,
  on: Locator,
  touch: boolean,
  { times = 2, gap = 120 } = {},
) {
  await on.scrollIntoViewIfNeeded();
  const box = await on.boundingBox();
  if (!box) throw new Error('nothing to press');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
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
}

/** Enter held on `on` for about a second (21 repeats: 1.2 s), repeating as a real key does. */
export async function heldEnter(page: Page, on: Locator, repeats = 15) {
  await on.focus();
  await page.keyboard.down('Enter');
  await page.waitForTimeout(500);
  for (let i = 0; i < repeats; i++) {
    await page.keyboard.down('Enter');
    await page.waitForTimeout(33);
  }
  await page.keyboard.up('Enter');
  await page.waitForTimeout(600);
}
