import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { aMoment } from './decorating.ts';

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

// A phone pins the mirror, and it once lay over the way back (#1306). Large text pins neither
// mirror nor buttons; 568×320 and 740×360 are phones held sideways, which pin both (#1398).
for (const { width, height, text = 16, pinned = false, tabbed = false } of [
  { width: 320, height: 568, pinned: true, tabbed: true },
  { width: 390, height: 750, pinned: true },
  { width: 412, height: 839, pinned: true },
  { width: 568, height: 320, pinned: true, tabbed: true },
  { width: 740, height: 360, pinned: true },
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
    // A look that isn’t saved would be asked about first (#1398).
    await panel.getByRole('button', { name: 'Undo changes' }).click();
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

// Upright and sideways scroll different boxes, so turning the phone lost your place.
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

const UNSAVED =
  'Your new look isn’t saved. Press Save my look to keep it, or go back again to leave without it.';

async function openWardrobe(page: Page) {
  if (page.url().includes('#')) await page.goto('/'); // or the same address doesn’t load again
  await page.goto('/house#wardrobe');
  const panel = page.getByRole('dialog', { name: 'Wardrobe' });
  // A panel just opened takes no press.
  await expect(panel).toBeVisible();
  await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  return {
    panel,
    back: panel.getByRole('button', { name: '← Back to the room' }),
    save: panel.getByRole('button', { name: 'Save my look' }),
    undo: panel.getByRole('button', { name: 'Undo changes' }),
    line: panel.getByRole('status').filter({ hasText: UNSAVED }),
    pick: (name: string) => panel.locator('label', { hasText: name }).first().click(),
  };
}

for (const [width, height] of [
  [844, 390],
  [568, 320],
] as const) {
  test(`at ${width}×${height}, Save and Undo stay in sight from the first pick (#1398)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await signedIn(page);
    const { panel, save, undo, pick } = await openWardrobe(page);
    await pick('Curls');
    for (const button of [save, undo]) await expect.poll(() => button.evaluate(onTop)).toBe(true);
    // Whatever scrolls goes to its end.
    await panel.evaluate((e) => {
      for (const box of [e, ...e.querySelectorAll('*')]) box.scrollTop = box.scrollHeight;
    });
    await expect.poll(() => panel.locator('.wardrobe__tofind').last().evaluate(onTop)).toBe(true);
    for (const button of [save, undo]) expect(await button.evaluate(onTop)).toBe(true);
    expect(await panel.locator('.wardrobe__figure').evaluate(onTop)).toBe(true);
  });
}

test('at 320×568 the choices get at least 40% of the height (#1398)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await signedIn(page);
  const { panel, save, undo, pick } = await openWardrobe(page);
  await pick('Curls');
  const room = await panel.evaluate((e) => {
    const box = (s: string) => e.querySelector(s)?.getBoundingClientRect() ?? new DOMRect();
    return box('.wardrobe__actions').top - box('.wardrobe__mirror').bottom;
  });
  expect(room).toBeGreaterThanOrEqual(0.4 * 568);
  for (const button of [save, undo]) {
    expect(await button.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    await expect.poll(() => button.evaluate(onTop)).toBe(true);
  }
});

test.describe('closing with a look that isn’t saved (#1398)', () => {
  for (const [width, height, text = 16] of [
    [390, 844],
    [844, 390],
    [568, 320],
    [320, 568],
    [1280, 800],
    [320, 568, 32],
    [844, 390, 32],
  ] as const) {
    test(`at ${width}×${height}, ${text} px text, the first press says so, the second closes`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: text } });
      await signedIn(page);
      const { panel, back, line, pick } = await openWardrobe(page);
      await pick('Curls');
      await back.click();
      await expect(line).toBeInViewport({ ratio: 1 });
      await expect.poll(() => line.evaluate(onTop)).toBe(true);
      await aMoment(page);
      await back.click();
      await expect(panel).toBeHidden();
    });
  }

  test('a double tap is one press, and a held Escape too', async ({ page }) => {
    await signedIn(page);
    const { panel, back, line, pick } = await openWardrobe(page);
    await pick('Curls');
    await back.dblclick();
    await expect(line).toBeVisible();
    await expect(panel).toBeVisible();
    await pick('Long');
    await expect(line).toHaveCount(0);
    await page.keyboard.down('Escape');
    await expect(line).toBeVisible();
    await aMoment(page);
    // Down again with the key still held: a repeat.
    await page.keyboard.down('Escape');
    await page.keyboard.up('Escape');
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  });

  test('picking again asks again; the saved look, undone or saved, never asks', async ({
    page,
  }) => {
    await signedIn(page);
    let open = await openWardrobe(page);
    await open.pick('Curls');
    await page.keyboard.press('Escape');
    await expect(open.line).toBeVisible();
    await aMoment(page);
    await open.pick('Long');
    await expect(open.line).toHaveCount(0);
    await open.back.click();
    await expect(open.line).toBeVisible();
    await open.undo.click();
    await expect(open.line).toHaveCount(0);
    await open.back.click();
    await expect(open.panel).toBeHidden();

    open = await openWardrobe(page);
    await open.pick('Curls');
    await open.pick('Crop');
    await open.back.click();
    await expect(open.panel).toBeHidden();

    open = await openWardrobe(page);
    await open.pick('Curls');
    await open.save.click();
    await expect(open.panel.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    await open.back.click();
    await expect(open.panel).toBeHidden();
  });

  test('while a save is on its way, closing works and the save goes on', async ({ page }) => {
    const updates: unknown[] = [];
    await signedIn(page, updates);
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route('**/rest/v1/profiles**', async (route) => {
      if (route.request().method() === 'PATCH') await held;
      await route.fallback();
    });
    const { panel, back, save, pick } = await openWardrobe(page);
    await pick('Curls');
    await save.click();
    await back.click();
    await expect(panel).toBeHidden();
    release();
    await expect
      .poll(() => updates)
      .toContainEqual({ avatar: expect.objectContaining({ hair: 'curly' }) });
  });
});

// Large text makes the page an ordinary one, where the answer landed under the fold (#1398).
for (const [width, height] of [
  [390, 844],
  [320, 568],
] as const) {
  test(`at ${width}×${height}, 32 px text, a save that fails says so in sight`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
    await signedIn(page);
    await page.route('**/rest/v1/profiles**', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({ status: 500, json: { message: 'no' } })
        : route.fallback(),
    );
    const { panel, save, pick } = await openWardrobe(page);
    await pick('Curls');
    // Pressed where a thumb finds it: at the bottom edge.
    await save.evaluate((e) => e.scrollIntoView({ block: 'end' }));
    await save.click();
    const line = panel.getByRole('status').filter({ hasText: 'Couldn’t save your look' });
    await expect(line).toBeInViewport({ ratio: 1 });
  });
}

test('a save that fails after you have left is told in the room, each time (#1398)', async ({
  page,
}) => {
  await signedIn(page);
  let fail = () => {};
  await page.route('**/rest/v1/profiles**', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    await new Promise<void>((done) => (fail = done));
    await route.fulfill({ status: 500, json: { message: 'no' } });
  });
  const told = page.getByRole('status').filter({ hasText: 'Your new look couldn’t be saved.' });
  const open = await openWardrobe(page);
  for (const hair of ['Curls', 'Long']) {
    await open.pick(hair);
    await open.save.click();
    await expect(open.panel.getByRole('button', { name: 'Saving…' })).toBeVisible();
    await open.back.click();
    await expect(open.panel).toBeHidden();
    await expect(told).toHaveCount(0);
    fail();
    await expect(told).toBeInViewport({ ratio: 1 });
    // Back in the Wardrobe, by the room’s own way in: what was told is over.
    if (hair === 'Curls') {
      await page.getByRole('button', { name: 'In this room', exact: true }).click();
      await page.getByRole('button', { name: 'Cupboard: open the wardrobe' }).click();
      await expect(open.panel).toBeVisible();
      await expect(page.locator('.room-panel--opening')).toHaveCount(0);
      await expect(told).toHaveCount(0);
    }
  }
});

test('a look saved after all is not told as lost (#1398)', async ({ page }) => {
  await signedIn(page);
  let fail = () => {};
  let patches = 0;
  await page.route('**/rest/v1/profiles**', async (route) => {
    if (route.request().method() !== 'PATCH' || ++patches > 1) return route.fallback();
    await new Promise<void>((done) => (fail = done));
    await route.fulfill({ status: 500, json: { message: 'no' } });
  });
  const open = await openWardrobe(page);
  await open.pick('Curls');
  await open.save.click();
  await expect(open.panel.getByRole('button', { name: 'Saving…' })).toBeVisible();
  await open.back.click();
  await expect(open.panel).toBeHidden();
  await page.getByRole('button', { name: 'In this room', exact: true }).click();
  await page.getByRole('button', { name: 'Cupboard: open the wardrobe' }).click();
  await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  fail();
  // The first save’s failure puts the saved look back, so this one is there to save again.
  await expect(open.save).toBeEnabled();
  await open.save.click();
  await expect(open.panel.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
  await open.back.click();
  await expect(open.panel).toBeHidden();
  // Past the wait before the room says a line (useTold).
  await aMoment(page);
  await expect(
    page.getByRole('status').filter({ hasText: 'Your new look couldn’t be saved.' }),
  ).toHaveCount(0);
});

test('a lost look hides no line about the roof (#1398)', async ({ page }) => {
  await signedIn(page, [], [], null, [], { gems: 20 });
  await page.route('**/rest/v1/profiles**', (route) =>
    route.request().method() === 'PATCH'
      ? new Promise<void>((done) => (fail = done)).then(() =>
          route.fulfill({ status: 500, json: { message: 'no' } }),
        )
      : route.fallback(),
  );
  await page.route('**/rest/v1/rpc/open_roof', (route) =>
    route.fulfill({ status: 400, json: { message: 'too few gems' } }),
  );
  let fail = () => {};
  const open = await openWardrobe(page);
  await open.pick('Curls');
  await open.save.click();
  await expect(open.panel.getByRole('button', { name: 'Saving…' })).toBeVisible();
  await open.back.click();
  await expect(open.panel).toBeHidden();
  fail();
  const said = page.getByRole('status').filter({ hasText: 'Your new look couldn’t be saved.' });
  await expect(said).toBeVisible();
  await page.getByRole('button', { name: 'The roof…' }).click();
  await page.getByRole('button', { name: 'Open the roof for 15 gems' }).click();
  await expect(said).toContainText('Not enough gems yet.');
});

test('the Wardrobe opened from an unread room’s list still asks before it drops a look', async ({
  page,
}) => {
  await signedIn(page);
  await page.route('**/rest/v1/rpc/my_home**', (route) =>
    route.fulfill({ status: 500, json: { message: 'no' } }),
  );
  await page.goto('/house?view=corner');
  await expect(page.getByRole('alert')).toContainText('Your room couldn’t be loaded');
  await page.getByRole('button', { name: 'In this room', exact: true }).click();
  await page.getByRole('button', { name: 'Cupboard: open the wardrobe' }).click();
  const panel = page.getByRole('dialog', { name: 'Wardrobe' });
  await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  await panel.locator('label', { hasText: 'Curls' }).first().click();
  await panel.getByRole('button', { name: '← Back to the room' }).click();
  await expect(panel.getByRole('status').filter({ hasText: UNSAVED })).toBeVisible();
  await expect(panel).toBeVisible();
});

// A tap swallowed as doubled starts the half second again, so taps never add up to leaving.
test('taps in quick succession are one press, however many (#1398)', async ({ page }) => {
  await signedIn(page);
  const { panel, back, pick } = await openWardrobe(page);
  await pick('Curls');
  // Taps with their times set, so a slow machine changes nothing.
  const tapAt = (at: number) =>
    back.evaluate((button, t) => {
      const tap = new MouseEvent('click', { bubbles: true, detail: 1 });
      Object.defineProperty(tap, 'timeStamp', { value: t });
      button.dispatchEvent(tap);
    }, at);
  for (const at of [100_000, 100_300, 100_600]) await tapAt(at);
  await aMoment(page);
  await expect(panel).toBeVisible();
  await tapAt(101_200);
  await expect(panel).toBeHidden();
});

// At 200% text these are low in em only: they keep the column under the mirror.
test('a tall window with large text keeps Save under the mirror (#1398)', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
  await signedIn(page);
  const { panel, save } = await openWardrobe(page);
  const mirror = await panel.locator('.wardrobe__mirror').boundingBox();
  const options = await panel.locator('.wardrobe__options').boundingBox();
  const button = await save.boundingBox();
  if (!mirror || !options || !button) throw new Error('not drawn');
  expect(button.y).toBeGreaterThan(mirror.y + mirror.height);
  expect(button.x + button.width).toBeLessThanOrEqual(options.x);
  await expect(panel.locator('.wardrobe__side')).toHaveCSS('position', 'sticky');
});

// A column that stays while the page scrolls can't be taller than the window: what it says
// would never come into sight (#1398).
for (const [width, height, text = 16] of [
  [1280, 600],
  [1280, 800, 32],
] as const) {
  test(`at ${width}×${height}, ${text} px text, the unsaved line is all in sight (#1398)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: text } });
    await signedIn(page);
    const { back, save, undo, line, pick } = await openWardrobe(page);
    await pick('Curls');
    await back.click();
    for (const part of [line, save, undo]) await expect(part).toBeInViewport({ ratio: 1 });
  });
}

test('at 1280×600, a save that fails says so in sight (#1398)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await signedIn(page);
  await page.route('**/rest/v1/profiles**', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 500, json: { message: 'no' } })
      : route.fallback(),
  );
  const { panel, save, pick } = await openWardrobe(page);
  await pick('Curls');
  await save.click();
  const line = panel.getByRole('status').filter({ hasText: 'Couldn’t save your look' });
  await expect(line).toBeInViewport({ ratio: 1 });
});

for (const [width, height] of [
  [320, 568],
  [360, 640],
] as const) {
  test(`at ${width}×${height} with the line up, no focused choice goes under the buttons (#1398)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await signedIn(page);
    const { back, line, pick } = await openWardrobe(page);
    await pick('Curls');
    await back.click();
    await expect(line).toBeVisible();
    for (const key of ['Tab', 'Shift+Tab']) {
      await back.focus();
      const { seen, under, cut } = await walk(page, key);
      expect(seen).toBeGreaterThan(15);
      expect(under).toEqual([]);
      expect(cut).toEqual([]);
    }
  });
}

// A computer with large text: the column can’t hold you, the buttons and the line, so it scrolls.
for (const height of [600, 650]) {
  test(`at 1280×${height}, 32 px text, the line leaves you in the mirror (#1398)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
    await signedIn(page);
    const { panel, back, line, pick } = await openWardrobe(page);
    await pick('Curls');
    const figure = () => panel.locator('.wardrobe__figure').boundingBox();
    expect((await figure())?.height).toBeGreaterThanOrEqual(80);
    await back.click();
    await expect(line).toBeInViewport({ ratio: 1 });
    expect((await figure())?.height).toBeGreaterThanOrEqual(80);
  });
}

for (const [width, height, figureAtLeast] of [
  [568, 320, 70],
  [640, 290, 45],
] as const) {
  test(`at ${width}×${height} the line leaves you and a whole choice (#1398)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await signedIn(page);
    const { panel, back, line, pick } = await openWardrobe(page);
    await pick('Curls');
    await back.click();
    await expect(line).toBeInViewport({ ratio: 1 });
    const figure = await panel.locator('.wardrobe__figure').boundingBox();
    expect(figure?.height).toBeGreaterThanOrEqual(figureAtLeast);
    const room = await panel.locator('.wardrobe__options').evaluate((e) => e.clientHeight);
    const tile = await panel.locator('label', { hasText: 'Curls' }).boundingBox();
    expect(room).toBeGreaterThanOrEqual(tile?.height ?? Infinity);
  });
}

test('at 844×390 the buttons’ row has a ground of its own (#1398)', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await signedIn(page);
  const { panel } = await openWardrobe(page);
  await expect(panel.locator('.wardrobe__actions')).not.toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  );
});

test('a save that gets no answer says so, and can be pressed again (#1418)', async ({ page }) => {
  await page.clock.install();
  await signedIn(page);
  await page.route('**/rest/v1/profiles**', (route) =>
    route.request().method() === 'PATCH' ? undefined : route.fallback(),
  );
  const { panel, save, pick } = await openWardrobe(page);
  await pick('Curls');
  await save.click();
  await page.clock.fastForward(10_000);
  await expect(panel.getByText(/No answer came/)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Save my look' })).toBeEnabled();
});

test('a second save that fails while the first is out can be tried again (#1418)', async ({
  page,
}) => {
  await page.clock.install();
  await signedIn(page);
  let saves = 0;
  await page.route('**/rest/v1/profiles**', (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    // The first is never answered.
    return saves++ ? route.fulfill({ status: 500, json: { message: 'no' } }) : undefined;
  });
  const { panel, save, pick } = await openWardrobe(page);
  await pick('Curls');
  await save.click();
  await page.clock.fastForward(10_000);
  await panel.getByRole('button', { name: 'Save my look' }).click();
  await expect(panel.getByText('Couldn’t save your look. Try again.')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Save my look' })).toBeEnabled();
});

/** Saves wait to be answered by hand, in the order they were sent. */
async function heldSaves(page: Page) {
  const sent: ((ok: boolean) => void)[] = [];
  await page.route('**/rest/v1/profiles**', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const ok = await new Promise<boolean>((done) => sent.push(done));
    if (ok) return route.fallback();
    await route.fulfill({ status: 500, json: { message: 'no' } });
  });
  return {
    count: () => sent.length,
    fail: (i: number) => sent[i]?.(false),
    /** Answers, and waits until the app has had the answer. */
    async land(i: number) {
      const answered = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.ok());
      sent[i]?.(true);
      await (await answered).finished();
      await aMoment(page);
    },
  };
}

/** Saves one look and leaves, then does it again with another: both saves are still out. */
async function savesTwice(page: Page) {
  await signedIn(page);
  const saves = await heldSaves(page);
  const open = await openWardrobe(page);
  for (const hair of ['Curls', 'Long']) {
    if (hair === 'Long') {
      await page.getByRole('button', { name: 'In this room', exact: true }).click();
      await page
        .getByRole('navigation', { name: 'In this room' })
        .getByRole('button', { name: 'Cupboard: open the wardrobe' })
        .click();
      await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    }
    await open.pick(hair);
    await open.save.click();
    await expect(open.panel.getByRole('button', { name: 'Saving…' })).toBeVisible();
    await open.back.click();
    await expect(open.panel).toBeHidden();
  }
  await expect.poll(saves.count).toBe(2);
  const told = page.getByRole('status').filter({ hasText: 'Your new look couldn’t be saved.' });
  return { saves, told };
}

test('a newer look that wasn’t saved is still told when the older one lands (#1439)', async ({
  page,
}) => {
  const { saves, told } = await savesTwice(page);
  saves.fail(1);
  await expect(told).toBeInViewport({ ratio: 1 });
  await saves.land(0);
  await expect(told).toBeInViewport({ ratio: 1 });
});

test('an older save that fails after the newer one landed is not told (#1439)', async ({
  page,
}) => {
  const { saves, told } = await savesTwice(page);
  await saves.land(1);
  const answered = page.waitForResponse((r) => r.request().method() === 'PATCH' && !r.ok());
  saves.fail(0);
  await (await answered).finished();
  // Past the wait before the room says a line (useTold).
  await aMoment(page);
  await expect(told).toHaveCount(0);
});

// All of it is in the window with nothing over it: the middle alone misses a partly covered button.
const allOnTop = (e: Element) => {
  const r = e.getBoundingClientRect();
  return [0.05, 0.5, 0.95].every((x) =>
    [0.05, 0.5, 0.95].every((y) =>
      e.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)),
    ),
  );
};

/** The Wardrobe at a size and the player’s own text size, with a new look picked. */
async function pickedAt(page: Page, width: number, height: number, text: number) {
  await page.setViewportSize({ width, height });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: text } });
  await signedIn(page);
  const open = await openWardrobe(page);
  await open.pick('Curls');
  return open;
}

for (const { from, to, text, fails = false, pick = '' } of [
  { from: [390, 844], to: [844, 390], text: 32 },
  { from: [390, 844], to: [844, 390], text: 32, fails: true },
  { from: [768, 1024], to: [1280, 597], text: 24 },
  // The turn also changes what scrolls, which brings the chosen piece back first: Slim is high up.
  { from: [390, 844], to: [844, 390], text: 24, pick: 'Slim' },
] as const) {
  const what = fails ? 'a save that failed' : 'the unsaved line';
  test(`${what} stays in sight from ${from.join('×')} to ${to.join('×')} and back, ${text} px text (#1439)`, async ({
    page,
  }) => {
    const { panel, back, save, line, ...open } = await pickedAt(page, from[0], from[1], text);
    if (pick) await open.pick(pick);
    if (fails)
      await page.route('**/rest/v1/profiles**', (route) =>
        route.request().method() === 'PATCH'
          ? route.fulfill({ status: 500, json: { message: 'no' } })
          : route.fallback(),
      );
    await (fails ? save : back).click();
    const said = fails
      ? panel.getByRole('status').filter({ hasText: 'Couldn’t save your look' })
      : line;
    await expect(said).toBeInViewport({ ratio: 1 });
    for (const [width, height] of [to, from]) {
      await page.setViewportSize({ width, height });
      await expect(said).toBeInViewport({ ratio: 1 });
      await expect.poll(() => said.evaluate(allOnTop)).toBe(true);
    }
  });
}

// A phone’s own bars change the height while you scroll, which mustn’t pull you back to the line.
test('a change of height alone leaves you where you scrolled (#1439)', async ({ page }) => {
  const { back, line } = await pickedAt(page, 844, 390, 32);
  await back.click();
  await expect(line).toBeInViewport({ ratio: 1 });
  await line.evaluate((e) => {
    for (let at = e.parentElement; at; at = at.parentElement) at.scrollTop = 0;
  });
  await expect(line).not.toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 844, height: 380 });
  await expect.poll(() => page.evaluate(() => innerHeight)).toBe(380);
  await aMoment(page);
  await expect(line).not.toBeInViewport({ ratio: 1 });
});

// Whatever is behind the panel, the line and the buttons look the same: the room is swapped for a
// white sheet, and not a pixel of theirs may change.
test('at 761×800, 32 px text, the room doesn’t show behind the line and the buttons (#1439)', async ({
  page,
}) => {
  const { panel, back, line } = await pickedAt(page, 761, 800, 32);
  await back.click();
  await expect(line).toBeInViewport({ ratio: 1 });
  const box = await panel.locator('.wardrobe__actions').boundingBox();
  if (!box) throw new Error('not drawn');
  // A pixel in from the edges, which a fraction of a pixel blends with what is beside them.
  const clip = { x: box.x + 1, y: box.y + 1, width: box.width - 2, height: box.height - 2 };
  const overRoom = await page.screenshot({ clip, animations: 'disabled' });
  await panel.evaluate((e) => {
    const sheet = document.createElement('div');
    sheet.style.cssText = 'position:fixed;inset:0;z-index:8;background:#fff';
    e.before(sheet);
  });
  const overWhite = await page.screenshot({ clip, animations: 'disabled' });
  expect(overWhite.equals(overRoom), 'what is behind shows through').toBe(true);
});
