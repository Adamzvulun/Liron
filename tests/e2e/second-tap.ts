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
 * Two presses 120 ms apart on one spot, as a player’s finger or mouse makes them: the second of a
 * mouse’s says it is the second (`detail` 2), which two `mouse.click`s don’t.
 */
export async function doublePress(page: Page, on: Locator, touch: boolean) {
  await on.scrollIntoViewIfNeeded();
  const box = await on.boundingBox();
  if (!box) throw new Error('nothing to press');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  for (const clickCount of [1, 2]) {
    if (clickCount === 2) await page.waitForTimeout(120);
    if (touch) await page.touchscreen.tap(x, y);
    else {
      await page.mouse.move(x, y);
      await page.mouse.down({ clickCount });
      await page.mouse.up({ clickCount });
    }
  }
  // Long enough for what a second press did to show, or to be sent.
  await page.waitForTimeout(600);
}

/** Enter held on `on` for about a second, repeating as a real key does. */
export async function heldEnter(page: Page, on: Locator) {
  await on.focus();
  await page.keyboard.down('Enter');
  await page.waitForTimeout(500);
  for (let i = 0; i < 15; i++) {
    await page.keyboard.down('Enter');
    await page.waitForTimeout(33);
  }
  await page.keyboard.up('Enter');
  await page.waitForTimeout(600);
}
