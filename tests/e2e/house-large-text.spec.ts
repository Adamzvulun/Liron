import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn } from './fake-supabase.ts';
import { doublePress, heldEnter } from './second-tap.ts';
import { drawing } from './opening.ts';

// The Ledger and the Fellowship on a small phone with large text (#1459).

/**
 * 200% text: the root is 112.5% of the browser's size, so twice that is 225%. Set once the opening
 * drawing has gone, so what is measured is the page alone.
 */
const doubled = async (page: Page) => {
  await expect(drawing(page)).toHaveCount(0);
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
};

/** What slides or is cut: the page, any scrolling box in it, and any words past their board. */
const faults = (page: Page, board: string) =>
  page.getByRole('region', { name: board, exact: true }).evaluate(async (el) => {
    await document.fonts.ready;
    const found: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth)
      found.push(`page slides ${root.scrollWidth - root.clientWidth}`);
    for (const box of document.querySelectorAll<HTMLElement>('body *')) {
      const over = box.scrollWidth - box.clientWidth;
      // A one-pixel box hides words meant only for a screen reader.
      if (box.clientWidth > 1 && over > 1 && getComputedStyle(box).overflowX !== 'visible')
        found.push(`${box.tagName}.${box.className} slides ${over}`);
    }
    const inside = el.getBoundingClientRect();
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = text.nextNode(); n; n = text.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width > 1 && (r.left < inside.left - 0.5 || r.right > inside.right + 0.5))
          found.push(`cut: ${n.textContent}`);
      }
    }
    return found;
  });

test('a friend’s house that failed to load opens on “Try again” (#1417)', async ({
  page,
  hasTouch,
}) => {
  const id = '00000000-0000-0000-0000-0000000000b2';
  await signedIn(page, [], [], undefined, [], {
    fellowship: { friends: [friendCard(id, 'Basma')] },
  });
  let down = true;
  let reads = 0;
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route('**/rest/v1/rpc/fellowship', async (route) => {
    reads += 1;
    if (down) return route.fulfill({ status: 500, json: {} });
    await held;
    return route.fallback();
  });
  await page.goto(`/house/visit/${id}`);
  const again = page.getByRole('button', { name: 'Try again' });
  const line = page.getByRole('status').filter({ hasText: 'Couldn’t reach this house' });
  await expect(line).toBeVisible();
  // A key in the one frame before the drawing starts to leave keeps it up while the retry reads.
  await expect(drawing(page)).toHaveCount(0);
  // The first failure leaves the keyboard on the title.
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  // Failed again: the same words, and the keyboard back on the button.
  await again.press('Enter');
  await expect.poll(() => reads).toBe(2);
  await expect(again).toBeFocused();
  // One read each, though the button is back under the finger or key at once.
  await doublePress(page, again, hasTouch);
  expect(reads).toBe(3);
  await heldEnter(page, again);
  expect(reads).toBe(4);
  down = false;
  await again.press('Enter');
  await expect(page.getByText('Knocking at the door…')).toBeVisible();
  await expect(again).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  release();
  await expect(page.getByRole('group', { name: /^Basma’s room/ })).toBeVisible();
  await expect(page.locator('body:focus')).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
  expect(reads).toBe(5);
});

const morse = {
  unlocked: 24,
  effWpm: 14,
  sending: { drills: 3, ditMs: 90, fastest: 80 },
  recognition: { best: 31, rounds: 9, avgMs: {} },
};

for (const width of [320, 390]) {
  test(`the widest code breaks at its hyphen only, ${width} px (#1459)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await signedIn(page, [], [], undefined, [], { fellowship: {} });
    await page.route('**/rest/v1/rpc/my_friend_code', (r) => r.fulfill({ json: 'WWWWMMMM' }));
    await page.goto('/house#fellowship');
    const plate = page.locator('.fellowship__plate');
    await expect(plate).toHaveText('WWWW-MMMM');
    await doubled(page);
    expect(await faults(page, 'Fellowship')).toEqual([]);
    const read = await plate.evaluate((el) => {
      getSelection()?.selectAllChildren(el);
      return {
        copied: getSelection()?.toString(),
        halves: [...el.querySelectorAll('span')].map((s) => s.getClientRects().length),
      };
    });
    expect(read).toEqual({ copied: 'WWWW-MMMM', halves: [1, 1] });
    if (process.env.SHOT) await plate.screenshot({ path: `${process.env.SHOT}-wide-${width}.png` });
  });

  test(`the Ledger’s words are whole at 200% text, ${width} px (#1459)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await signedIn(page, [], [], morse);
    await page.goto('/house#ledger');
    await expect(page.getByRole('region', { name: 'Signal Tower' })).toContainText('24 of 41');
    await doubled(page);
    expect(await faults(page, 'Ledger')).toEqual([]);
    if (process.env.SHOT)
      await page.screenshot({ path: `${process.env.SHOT}-ledger-${width}.png`, fullPage: true });
  });

  test(`the friend code is whole at 200% text, ${width} px (#1459)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await signedIn(page, [], [], undefined, [], {
      fellowship: {
        friends: [friendCard('00000000-0000-0000-0000-0000000000b2', 'Basma', { streak: 12 })],
      },
    });
    await page.goto('/house#fellowship');
    const code = page.getByLabel('Your friend code: K 7 Q M 4 R X A');
    await expect(code).toHaveText('K7QM-4RXA');
    await doubled(page);
    expect(await faults(page, 'Fellowship')).toEqual([]);
    // Still one code to a copy, however it breaks.
    await expect(code).toHaveText('K7QM-4RXA', { useInnerText: true });
    if (process.env.SHOT)
      await page.screenshot({
        path: `${process.env.SHOT}-fellowship-${width}.png`,
        fullPage: true,
      });
  });
}
