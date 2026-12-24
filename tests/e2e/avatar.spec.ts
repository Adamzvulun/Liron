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

// A phone pins the mirror, and it once lay over the way back (#1306). A short screen, or large
// text, pins neither mirror nor buttons: 568×320 and 740×360 are phones held sideways.
for (const [width, height, text] of [
  [320, 640, 16],
  [390, 750, 16],
  [412, 839, 16],
  [568, 320, 16],
  [740, 360, 16],
  [390, 750, 32],
] as const) {
  test(`at ${width}×${height}, ${text} px text, an option and the way back can be pressed (#1306)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    // The text size a player sets in the browser, which `em` in a media query follows.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: text } });
    await signedIn(page);
    await page.goto('/house#wardrobe');
    const panel = page.getByRole('dialog', { name: 'Wardrobe' });
    const onTop = (e: Element) => {
      const r = e.getBoundingClientRect();
      return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    };
    // At the start the mirror covers none of the options.
    const covered = await panel.evaluate((e) => {
      const box = (s: string) => e.querySelector(s)?.getBoundingClientRect() ?? new DOMRect();
      return box('.wardrobe__mirror').bottom > box('.wardrobe__options').top;
    });
    expect(covered).toBe(false);
    const curls = panel.locator('label', { hasText: 'Curls' });
    await curls.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    // Polled: a panel just opened takes no press.
    await expect.poll(() => curls.evaluate(onTop)).toBe(true);
    await curls.click();
    await expect(panel.getByRole('radio', { name: 'Curls' })).toBeChecked();
    // Whatever scrolls, the panel or the wardrobe in it, goes to its end.
    await panel.locator('.wardrobe').evaluate((e) => {
      for (const box of [e, e.closest('.room-panel')]) box?.scrollTo(0, box.scrollHeight);
    });
    const back = panel.getByRole('button', { name: '← Back to the room' });
    await expect.poll(() => back.evaluate(onTop)).toBe(true);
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
