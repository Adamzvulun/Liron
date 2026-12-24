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
