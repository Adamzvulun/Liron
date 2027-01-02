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

test(
  `the Ledger’s words are whole at 200% text, 320 px (#1459)`,
  { tag: '@phone' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await signedIn(page, [], [], morse);
    await page.goto('/house#ledger');
    await expect(page.getByRole('region', { name: 'Signal Tower' })).toContainText('24 of 41');
    await doubled(page);
    expect(await faults(page, 'Ledger')).toEqual([]);
    if (process.env.SHOT)
      await page.screenshot({ path: `${process.env.SHOT}-ledger-320.png`, fullPage: true });
  },
);

test(
  `the friend code is whole at 200% text, 320 px (#1459)`,
  { tag: '@phone' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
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
        path: `${process.env.SHOT}-fellowship-320.png`,
        fullPage: true,
      });
  },
);

// The leftovers of a look that didn’t come (#1694), with its line up.
test(
  'a lost look’s “Try again” keeps its ring off the words, the keyboard’s place and the report button clear',
  { tag: '@phone' },
  async ({ page, hasTouch }) => {
    // Three steps wait for the app’s own next try, each up to 30 s away.
    test.setTimeout(90_000);
    // A piece’s file fails until `mend`, then waits to be let through.
    const broken = async (piece: string) => {
      let down = true;
      let release = () => {};
      let held = Promise.resolve();
      await page.route(`**/assets/${piece}-*.json`, async (route) => {
        if (down) return route.abort();
        await held;
        await route.fallback();
      });
      return {
        fail: () => (down = true),
        mend: () => {
          held = new Promise<void>((done) => (release = done));
          down = false;
        },
        release: () => release(),
      };
    };
    const kufi = await broken('kufi');
    const staff = await broken('staff');
    await signedIn(page, [], [], undefined, [], {
      avatar: { build: 'average', gear: { head: 'kufi' } },
      owned: ['kufi'],
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/house');
    const line = page.getByRole('alert').filter({ hasText: 'Part of your look' });
    await expect(line).toBeVisible();

    // How far the words end from the button: along their line, or above it. The ring reaches 6px.
    const gap = await line.evaluate((p) => {
      const words = p.firstChild as Text;
      const end = document.createRange();
      const at = words.data.trimEnd().length;
      end.setStart(words, at - 1);
      end.setEnd(words, at);
      const dot = end.getBoundingClientRect();
      const button = (p.querySelector('button') as HTMLElement).getBoundingClientRect();
      return Math.max(button.left - dot.right, button.top - dot.bottom);
    });
    expect(gap).toBeGreaterThanOrEqual(6);

    await page.setViewportSize({ width: 320, height: 568 });
    await doubled(page);
    const edges = async (role: 'link' | 'button', name: string) => {
      const box = await page.getByRole(role, { name }).boundingBox();
      return { left: box?.x ?? NaN, right: (box?.x ?? NaN) + (box?.width ?? NaN) };
    };
    const back = await edges('link', '← Back to the square');
    const report = await edges('button', 'Report a problem or send an idea');
    expect(back.right).toBeLessThanOrEqual(report.left);

    await page.setViewportSize({ width: 390, height: 844 });
    const panel = page.getByRole('dialog', { name: 'Wardrobe' });
    const again = panel.getByRole('button', { name: 'Try again' });
    const said = panel.locator('.wardrobe__status');
    // The address opens the Wardrobe on arrival only, and presses are not taken while it opens.
    const arrive = async () => {
      await page.goto('/house#wardrobe');
      await page.reload();
      await expect(again).toBeVisible();
      await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    };
    const press = () => (hasTouch ? again.tap() : again.click());
    const bags = panel.getByRole('group', { name: 'Back', exact: true });
    const scrolled = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('*')].reduce((sum, el) => sum + el.scrollTop, 0),
      );

    // By pointer: you scroll on while it loads, and stay where you are.
    await arrive();
    kufi.mend();
    await press();
    await expect(said).toContainText('Trying again…');
    await bags.scrollIntoViewIfNeeded();
    const there = await scrolled();
    expect(there).toBeGreaterThan(0);
    kufi.release();
    await expect(again).toHaveCount(0);
    expect(await scrolled()).toBe(there);
    await expect(panel.getByRole('radio', { name: 'Average' })).not.toBeFocused();

    // Another piece picked while one is being tried: the line stays, and the new one can be tried.
    kufi.fail();
    await arrive();
    kufi.mend();
    await press();
    await panel.locator('label', { hasText: 'Courier satchel' }).click();
    await expect(said).toContainText('Trying again…');
    await panel.locator('label', { hasText: 'Walking staff' }).click();
    await expect(said).toContainText('couldn’t be loaded');
    await expect(again).not.toHaveAttribute('aria-busy', 'true');
    kufi.release();

    // By keyboard: it keeps its place, and a scroll made meanwhile stays.
    kufi.fail();
    await arrive();
    // The app notes the scroll a frame after the button is reached.
    const frame = () => page.evaluate(() => new Promise(requestAnimationFrame));
    const tryByKeyboard = async (
      file: typeof kufi,
      meanwhile?: () => Promise<void>,
      before?: () => Promise<void>,
    ) => {
      await again.focus();
      await frame();
      await before?.();
      file.mend();
      await page.keyboard.press('Enter');
      await expect(panel).toContainText('Trying again…');
      await meanwhile?.();
      const at = await scrolled();
      file.release();
      await expect(again).toHaveCount(0);
      return at;
    };
    const at = await tryByKeyboard(kufi, () => bags.scrollIntoViewIfNeeded());
    await expect(panel.getByRole('radio', { name: 'Average' })).toBeFocused();
    // The app scrolls a frame after the focus: that frame has its turn first.
    await page.evaluate(() => new Promise(requestAnimationFrame));
    expect(await scrolled()).toBe(at);
    // With no scroll meanwhile, the choice it lands on is in sight, clear of the mirror: from
    // among the gear, and from the very bottom, where the shorter line moves the scroll itself.
    const toEnd = () =>
      page.evaluate(() => {
        for (const el of document.querySelectorAll('.room-panel, .room-panel *'))
          el.scrollTop = el.scrollHeight;
      });
    const choice = panel.getByRole('radio', { name: 'Average' });
    const inSight = () =>
      choice.evaluate((radio) => {
        const r = radio.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!radio.closest('label')?.contains(hit);
      });
    for (const to of [() => bags.scrollIntoViewIfNeeded(), toEnd]) {
      kufi.fail();
      await arrive();
      await to();
      await tryByKeyboard(kufi);
      await expect(choice).toBeFocused();
      await expect.poll(inSight).toBe(true);
    }
    // Scrolled between reaching the button and pressing it: that isn’t a scroll made meanwhile.
    kufi.fail();
    await arrive();
    await tryByKeyboard(kufi, undefined, () => bags.scrollIntoViewIfNeeded());
    await expect(choice).toBeFocused();
    await expect.poll(inSight).toBe(true);
    // It fails once more, then arrives by itself: the keyboard still lands on the choice (#1907).
    kufi.fail();
    await arrive();
    await toEnd();
    await again.focus();
    await page.keyboard.press('Enter');
    await expect(said).toContainText('couldn’t be loaded');
    await expect(again).not.toHaveAttribute('aria-busy', 'true');
    await expect(again).toBeFocused();
    kufi.mend();
    kufi.release();
    await expect(again).toHaveCount(0, { timeout: 35_000 });
    await expect(choice).toBeFocused();
    await expect.poll(inSight).toBe(true);
    // With a change to save, the keyboard lands on Save.
    await panel.locator('label', { hasText: 'Walking staff' }).click();
    await tryByKeyboard(staff);
    await expect(panel.getByRole('button', { name: 'Save my look' })).toBeFocused();

    // It arrives by itself and nothing was pressed (#1418). By pointer, with the focus on a
    // choice: it stays there.
    kufi.fail();
    await arrive();
    const curls = panel.getByRole('radio', { name: 'Curls' });
    await panel.locator('label', { hasText: 'Curls' }).click();
    await expect(curls).toBeFocused();
    kufi.mend();
    kufi.release();
    await expect(again).toHaveCount(0, { timeout: 35_000 });
    await expect(curls).toBeFocused();
    // By keyboard, waiting on “Try again” with nothing to save: on to a choice, never left on the
    // whole Wardrobe, and what you scrolled to meanwhile stays.
    kufi.fail();
    await arrive();
    await again.focus();
    await frame();
    await bags.scrollIntoViewIfNeeded();
    const kept = await scrolled();
    kufi.mend();
    kufi.release();
    await expect(again).toHaveCount(0, { timeout: 35_000 });
    await expect(choice).toBeFocused();
    await frame();
    expect(await scrolled()).toBe(kept);
    // A low screen is one ordinary page: reaching the button scrolls to it, which isn’t yours
    // either. The choice comes into sight.
    await page.setViewportSize({ width: 390, height: 500 });
    kufi.fail();
    await arrive();
    await toEnd();
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('.room-panel, .room-panel *')) el.scrollTop = 0;
    });
    await tryByKeyboard(kufi);
    await expect(choice).toBeFocused();
    await expect.poll(inSight).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });

    // With a save on its way, “Save” can’t be pressed: the keyboard goes to the choice, and
    // stays there when the save lands. Back on the tab on a new day, the profile is read again
    // and still holds the old look, so the button is busy without being `disabled`.
    kufi.fail();
    // Opened “yesterday”: a clock set ahead instead would end the session.
    await page.clock.setFixedTime(Date.now() - 24 * 60 * 60 * 1000);
    await arrive();
    let land = () => {};
    const saving = new Promise<void>((done) => (land = done));
    await page.route('**/rest/v1/profiles**', async (route) => {
      // The look’s own save alone: the new day’s read sends the time zone here too.
      if (route.request().postData()?.includes('"avatar"')) await saving;
      await route.fallback();
    });
    await panel.locator('label', { hasText: 'Curls' }).click();
    await panel.getByRole('button', { name: 'Save my look' }).focus();
    await page.keyboard.press('Enter');
    await expect(panel.getByRole('button', { name: 'Saving…' })).toBeVisible();
    await page.clock.setFixedTime(Date.now());
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(panel.getByRole('button', { name: 'Saving…' })).not.toHaveAttribute('disabled');
    await tryByKeyboard(kufi);
    await expect(choice).toBeFocused();
    land();
    await expect(said).toContainText('Saved.');
    await expect(choice).toBeFocused();
  },
);
