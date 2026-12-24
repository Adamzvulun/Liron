import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

test.describe('the avatar in Your House (#28, #29)', () => {
  test('choosing a look previews it, and saving stores it in the profile', async ({ page }) => {
    const updates: unknown[] = [];
    await signedIn(page, updates);
    await page.goto('/house#wardrobe');
    const save = page.getByRole('button', { name: 'Save my look' });
    await expect(save).toBeDisabled();

    // The labels are the tap targets; the radios inside them are hidden.
    await page.locator('label', { hasText: 'Curls' }).click();
    await page.locator('label[title="Umber"]').click();
    await page.locator('label', { hasText: 'Walking staff' }).click();
    await expect(page.getByRole('radio', { name: 'Curls' })).toBeChecked();
    await expect(save).toBeEnabled();

    await save.click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    expect(updates).toContainEqual({
      avatar: expect.objectContaining({
        hair: 'curly',
        skin: 'umber',
        gear: expect.objectContaining({ hand: 'staff' }),
      }),
    });
    await expect(save).toBeDisabled();
  });

  test('a headscarf can be chosen and saved, and taken off again', async ({ page }) => {
    const updates: unknown[] = [];
    await signedIn(page, updates);
    await page.goto('/house#wardrobe');
    await page.locator('label', { hasText: 'Rose' }).click();
    await expect(page.getByRole('radio', { name: 'Rose' })).toBeChecked();
    await page.getByRole('button', { name: 'Save my look' }).click();
    await expect
      .poll(() => updates)
      .toContainEqual({ avatar: expect.objectContaining({ scarf: 'rose' }) });
    await page
      .getByRole('group', { name: 'Headscarf' })
      .locator('label', { hasText: 'None' })
      .click();
    await expect(page.getByRole('radio', { name: 'Rose' })).not.toBeChecked();
  });

  test('the wardrobe stands in a painted room (roadmap A2)', async ({ page }) => {
    await signedIn(page);
    await page.goto('/house');
    const room = page.locator('.hall-backdrop[data-hall="house"]');
    await expect(room).toHaveAttribute('aria-hidden', 'true');
    await expect(room.locator('img')).toHaveJSProperty('complete', true);
    await expect(page.getByRole('group', { name: /^Your room/ })).toBeVisible();
  });

  test('locked gear says how to earn it and cannot be worn', async ({ page }) => {
    await signedIn(page);
    await page.goto('/house#wardrobe');
    // Locked pieces are folded under each slot, one line saying how many (report §4bk).
    const head = page.getByRole('group', { name: 'Head' });
    await expect(page.getByText('Signaler’s headset (locked)')).toBeHidden();
    await head.getByText(/^\d+ still to find$/).click();
    await expect(page.getByText('Signaler’s headset (locked)')).toBeVisible();
    await expect(page.getByText('Reach level 5 in the Signal Tower')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Signaler’s headset' })).toHaveCount(0);
  });

  test('gear, a companion and a dye you own can be worn and saved', async ({ page }) => {
    const updates: unknown[] = [];
    const owned = ['cloak', 'sand-cat', 'indigo-dye', 'coat'];
    await signedIn(page, updates, [], null, [], { owned });
    await page.goto('/house#wardrobe');
    await test.step('gear you own can be worn and saved (ADR 0033)', async () => {
      await page.locator('label', { hasText: 'Merchant cloak' }).click();
      await expect(page.getByRole('radio', { name: 'Merchant cloak' })).toBeChecked();
      await expect(page.getByText('Signaler’s headset (locked)')).toBeAttached();
      await page.getByRole('button', { name: 'Save my look' }).click();
      // The save is a request: wait for it rather than read the list at the click.
      await expect
        .poll(() => updates)
        .toContainEqual({
          avatar: expect.objectContaining({ gear: expect.objectContaining({ back: 'cloak' }) }),
        });
    });
    await test.step('a companion you own sits at your feet; the others say where they come from', async () => {
      const row = page.getByRole('group', { name: 'Companion' });
      await expect(row.getByRole('radio', { name: 'None' })).toBeChecked();
      await row.getByText(/still to find$/).click();
      await expect(row.getByText('Fennec fox (locked)')).toBeVisible();
      await row.locator('label', { hasText: 'Sand cat' }).click();
      await expect(row.getByRole('radio', { name: 'Sand cat' })).toBeChecked();
      await page.getByRole('button', { name: 'Save my look' }).click();
      await expect
        .poll(() => updates)
        .toContainEqual({
          avatar: expect.objectContaining({ gear: expect.objectContaining({ pet: 'sand-cat' }) }),
        });
    });
    await test.step('a dye you own colors the tunic; others are locked (#49)', async () => {
      await expect(page.getByText('Crimson dye (locked)')).toBeAttached();
      await page.locator('label[title="Indigo dye"]').click();
      await expect(page.getByRole('radio', { name: 'Indigo dye' })).toBeChecked();
      await expect(page.getByText('Guildmaster’s coat (locked)')).toHaveCount(0);
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
      await page.getByRole('button', { name: 'Save my look' }).click();
      await expect
        .poll(() => updates)
        .toContainEqual({ avatar: expect.objectContaining({ dye: 'indigo-dye' }) });
    });
  });

  test('undo puts the saved look back', async ({ page }) => {
    await signedIn(page);
    await page.goto('/house#wardrobe');
    await page.locator('label', { hasText: 'Long' }).click();
    await page.getByRole('button', { name: 'Undo changes' }).click();
    await expect(page.getByRole('radio', { name: 'Crop' })).toBeChecked();
  });
});

test('a wardrobe name is 15 px, and follows the player’s text size (#1216)', async ({ page }) => {
  await signedIn(page);
  await page.goto('/house#wardrobe');
  const name = page.locator('.wardrobe__label').first();
  await expect(name).toHaveCSS('font-size', '15px');
  // Twice the usual size (the app's root is 112.5%).
  await page.addStyleTag({ content: ':root { font-size: 225% }' });
  await expect(name).toHaveCSS('font-size', '30px');
});

// Is the middle of it the topmost thing there? Nothing is, off the screen.
const onTop = (e: Element) => {
  const r = e.getBoundingClientRect();
  return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
};

/** Tab (or Shift+Tab) once round the panel: the tiles and summaries that took the focus under
    something else, or with the tile or its ring past the window’s edge. */
async function walk(page: Page, key: string) {
  const under: string[] = [];
  const cut: string[] = [];
  let seen = 0;
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press(key);
    const at = await page.evaluate(() => {
      const a = document.activeElement;
      if (a?.classList.contains('room-panel__close')) return 'round';
      const tile = a?.closest('.wardrobe__options label, .wardrobe__options summary');
      if (!tile) return null;
      const r = tile.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      const look = getComputedStyle(tile);
      const ring = parseFloat(look.outlineWidth) + parseFloat(look.outlineOffset);
      const name = tile.textContent ?? '';
      return {
        under: tile.contains(top) ? null : name,
        cut: r.top - ring >= 0 && r.bottom + ring <= innerHeight ? null : name,
      };
    });
    if (at === 'round') return { seen, under, cut };
    if (!at) continue;
    seen++;
    if (at.under !== null) under.push(at.under);
    if (at.cut !== null) cut.push(at.cut);
  }
  throw new Error(`${key} never came round to the way back`);
}

// A phone pins the mirror, and it once lay over the way back (#1306). A short screen, or large
// text, pins neither mirror nor buttons: 568×320 and 740×360 are phones held sideways.
for (const { width, height, text = 16, pinned = false, tabbed = false } of [
  { width: 320, height: 568, pinned: true, tabbed: true },
  { width: 390, height: 750, pinned: true },
  { width: 412, height: 839, pinned: true },
  { width: 568, height: 320, tabbed: true },
  { width: 740, height: 360 },
  { width: 390, height: 750, text: 32 },
  { width: 1280, height: 800, pinned: true, tabbed: true },
]) {
  test(`at ${width}×${height}, ${text} px text, the wardrobe and its way back work (#1306)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    // The text size a player sets in the browser, which `em` in a media query follows.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: text } });
    await signedIn(page);
    await page.goto('/house#wardrobe');
    const panel = page.getByRole('dialog', { name: 'Wardrobe' });
    const mirror = panel.locator('.wardrobe__mirror');
    const figure = panel.locator('.wardrobe__figure');
    const save = panel.getByRole('button', { name: 'Save my look' });
    // The mirror holds all of you, and at the start covers none of the options.
    const boxes = await panel.evaluate((e) => {
      const box = (s: string) => e.querySelector(s)?.getBoundingClientRect() ?? new DOMRect();
      const m = box('.wardrobe__mirror');
      const you = box('.wardrobe__figure');
      return {
        holds: you.height > 0 && you.top >= m.top && you.bottom <= m.bottom,
        covers:
          m.bottom > box('.wardrobe__options').top && m.right > box('.wardrobe__options').left,
      };
    });
    expect(boxes).toEqual({ holds: true, covers: false });
    const back = panel.getByRole('button', { name: '← Back to the room' });
    // Polled, and the way back first: a panel just opened takes no press, so nothing is on top yet.
    await expect.poll(() => back.evaluate(onTop)).toBe(true);
    // Before any scroll, the buttons are in sight only where they are pinned.
    await expect.poll(() => save.evaluate(onTop)).toBe(pinned);
    if (pinned) {
      // The way back keeps its own width in the column.
      const [way, column] = await back.evaluate((e) => [
        e.getBoundingClientRect().width,
        e.parentElement?.getBoundingClientRect().width ?? 0,
      ]);
      expect(way).toBeLessThan(column);
    }
    const curls = panel.locator('label', { hasText: 'Curls' });
    await curls.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    // Polled: a panel just opened takes no press.
    await expect.poll(() => curls.evaluate(onTop)).toBe(true);
    await curls.click();
    await expect(panel.getByRole('radio', { name: 'Curls' })).toBeChecked();
    // The ring of each button, 6 px outside it, is inside every box that clips.
    await page.keyboard.press('Shift');
    for (const button of [save, panel.getByRole('button', { name: 'Undo changes' })]) {
      await button.focus();
      const cut = await button.evaluate((e) => {
        const look = getComputedStyle(e);
        const ring = parseFloat(look.outlineWidth) + parseFloat(look.outlineOffset);
        const r = e.getBoundingClientRect();
        let worst = ring === 6 ? 0 : NaN;
        for (let box = e.parentElement; box; box = box.parentElement) {
          if (getComputedStyle(box).overflowX === 'visible') continue;
          const b = box.getBoundingClientRect();
          worst = Math.max(worst, b.left - (r.left - ring), r.right + ring - b.right);
        }
        return worst;
      });
      expect(cut).toBeLessThanOrEqual(0);
    }
    if (tabbed) {
      for (const key of ['Tab', 'Shift+Tab']) {
        await back.focus();
        const { seen, under, cut } = await walk(page, key);
        expect(under).toEqual([]);
        expect(cut).toEqual([]);
        expect(seen).toBeGreaterThan(15);
      }
    }
    // Whatever scrolls, the panel or the wardrobe in it, goes to its end.
    await panel.locator('.wardrobe').evaluate((e) => {
      for (const box of [e, e.closest('.room-panel')]) box?.scrollTo(0, box.scrollHeight);
    });
    await expect.poll(() => back.evaluate(onTop)).toBe(true);
    if (pinned) {
      // You and the buttons stay, under the way back.
      expect(await figure.evaluate(onTop)).toBe(true);
      expect(await save.evaluate(onTop)).toBe(true);
    } else {
      expect(await mirror.evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(0);
    }
    // Clear of one another: the figure starts below the button, or beside it, or has scrolled by.
    const overlap = await panel.evaluate((e) => {
      const box = (s: string) => e.querySelector(s)?.getBoundingClientRect() ?? new DOMRect();
      const way = box('.room-panel__close');
      const you = box('.wardrobe__figure');
      return (
        way.bottom > you.top && way.top < you.bottom && way.right > you.left && way.left < you.right
      );
    });
    expect(overlap).toBe(false);
    await back.click();
    await expect(panel).toBeHidden();
  });
}

// Words said only to screen readers once stretched the panel behind the wardrobe by screens.
test('with every list open, only the wardrobe scrolls, not the panel behind it (#1306)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page);
  await page.goto('/house#wardrobe');
  const panel = page.getByRole('dialog', { name: 'Wardrobe' });
  const lists = panel.locator('.wardrobe__tofind');
  await expect(lists.first()).toBeAttached();
  await lists.evaluateAll((all) => all.forEach((d) => d.setAttribute('open', '')));
  await expect(panel.getByText('Signaler’s headset (locked)')).toBeAttached();
  expect(await panel.evaluate((e) => e.scrollHeight - e.clientHeight)).toBe(0);
});

// Upright the wardrobe scrolls and sideways the panel does, so turning the phone lost your place.
const turnAndBack = async (page: Page, tile: Locator) => {
  for (const [width, height] of [
    [844, 390],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => tile.evaluate(onTop)).toBe(true);
  }
};

test('turning the phone and back keeps the piece you chose in sight (#1306)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page);
  await page.goto('/house#wardrobe');
  const staff = page.locator('label', { hasText: 'Walking staff' });
  await staff.click();
  await expect(page.getByRole('radio', { name: 'Walking staff' })).toBeChecked();
  // Saving takes the focus off the options; then a tap on bare board, far up, chooses no other
  // place to come back to.
  await page.getByRole('button', { name: 'Save my look' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
  await page.getByRole('dialog').getByText('Build', { exact: true }).click();
  await turnAndBack(page, staff);
});

test('turning the phone keeps the piece reached by Tab in sight (#1306)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page);
  await page.goto('/house#wardrobe');
  await expect(page.getByRole('button', { name: '← Back to the room' })).toBeFocused();
  const radio = page.getByRole('radio', { name: 'Courier satchel' });
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    if (await radio.evaluate((e) => e === document.activeElement)) break;
  }
  await expect(radio).toBeFocused();
  await turnAndBack(page, page.locator('label', { hasText: 'Courier satchel' }));
});

// The last thing in the wardrobe is a fold, and Tab jumped over it (#1333).
test('Tab and Shift+Tab reach the last “still to find”, and go round from it', async ({ page }) => {
  await signedIn(page);
  await page.goto('/house#wardrobe');
  const panel = page.getByRole('dialog', { name: 'Wardrobe' });
  const back = panel.getByRole('button', { name: '← Back to the room' });
  const fold = panel.locator('.wardrobe__tofind').last();
  const last = fold.locator('summary');
  await expect(last).toHaveText(/still to find$/);
  await expect(page.locator('.room-panel--opening')).toHaveCount(0);

  await back.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(fold).toHaveAttribute('open', '');
  await page.keyboard.press('Tab');
  await expect(back).toBeFocused();

  // Folded again, a control inside it is not the end of the round.
  await fold.evaluate((d) => {
    d.removeAttribute('open');
    d.lastElementChild?.append(document.createElement('button'));
  });
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(back).toBeFocused();

  // Forward too, from the way back, every stop in turn.
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    if (await last.evaluate((e) => e === document.activeElement)) break;
  }
  await expect(last).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(fold).toHaveAttribute('open', '');
});
