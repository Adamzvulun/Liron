import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { aMoment } from './decorating.ts';
import { drawing } from './opening.ts';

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
    // Undo puts the saved look back.
    await page.locator('label', { hasText: 'Long' }).click();
    await page.getByRole('button', { name: 'Undo changes' }).click();
    await expect(page.getByRole('radio', { name: 'Curls' })).toBeChecked();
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
    await test.step('locked gear says how to earn it and cannot be worn', async () => {
      const head = page.getByRole('group', { name: 'Head' });
      await expect(page.getByText('Signaler’s headset (locked)')).toBeHidden();
      await head.getByText(/^\d+ still to find$/).click();
      await expect(page.getByText('Signaler’s headset (locked)')).toBeVisible();
      await expect(page.getByText('Reach level 5 in the Signal Tower')).toBeVisible();
      await expect(page.getByRole('radio', { name: 'Signaler’s headset' })).toHaveCount(0);
    });
  });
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

test.describe('closing with a look that isn’t saved (#1398)', () => {
  test('a double tap is one press, and a held Escape too', { tag: '@phone' }, async ({ page }) => {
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

  test(
    'at 844×390, 32 px text, the first press says so, the second closes',
    { tag: '@phone' },
    async ({ page }) => {
      await page.setViewportSize({ width: 844, height: 390 });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
      await signedIn(page);
      const { panel, back, line, pick } = await openWardrobe(page);
      await pick('Curls');
      await back.click();
      await expect(line).toBeInViewport({ ratio: 1 });
      await expect.poll(() => line.evaluate(onTop)).toBe(true);
      await aMoment(page);
      await back.click();
      await expect(panel).toBeHidden();
    },
  );
});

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
  // A step in the room cleared it: it stays gone (#1441).
  await page.getByRole('button', { name: 'Decorate' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Decorate' })).toBeVisible();
  // Past the wait before the room says a line (useTold).
  await aMoment(page);
  await expect(told).toHaveCount(0);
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

test(
  'at 320×568 with the line up, no focused choice goes under the buttons (#1398)',
  { tag: '@phone' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await signedIn(page);
    const { back, line, pick } = await openWardrobe(page);
    await pick('Curls');
    // The choices keep 40% of the height, and both buttons are whole.
    const panel = page.getByRole('dialog', { name: 'Wardrobe' });
    const space = await panel.evaluate((e) => {
      const box = (s: string) => e.querySelector(s)?.getBoundingClientRect() ?? new DOMRect();
      return box('.wardrobe__actions').top - box('.wardrobe__mirror').bottom;
    });
    expect(space).toBeGreaterThanOrEqual(0.4 * 568);
    for (const name of ['Save my look', 'Undo changes']) {
      const button = panel.getByRole('button', { name });
      expect(await button.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      await expect.poll(() => button.evaluate(onTop)).toBe(true);
    }
    await back.click();
    await expect(line).toBeVisible();
    for (const key of ['Tab', 'Shift+Tab']) {
      await back.focus();
      const { seen, under, cut } = await walk(page, key);
      expect(seen).toBeGreaterThan(15);
      expect(under).toEqual([]);
      expect(cut).toEqual([]);
    }
  },
);

// Is any of it on top? Points down its whole height: a strip left clear counts, what lies under
// something else or off the screen doesn't.
const partly = (e: Element) => {
  const r = e.getBoundingClientRect();
  for (let y = r.top + 2; y < r.bottom - 1; y += 3)
    for (const at of [0.1, 0.5, 0.9])
      if (e.contains(document.elementFromPoint(r.left + r.width * at, y))) return true;
  return false;
};

/** Tab (or Shift+Tab) once round the panel, with two arrow keys among the skins: the groups of
    choices it went through, and the choices it was on that were hidden whole. */
async function hiddenOnTheWay(page: Page, key: string) {
  const groups = new Set<string>();
  const hidden: string[] = [];
  let arrows = 2;
  let press = key;
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press(press);
    const at = await page.evaluate(() => {
      const a = document.activeElement;
      if (a?.classList.contains('room-panel__close')) return 'round';
      const tile = a?.closest('.wardrobe__options label, .wardrobe__options summary');
      if (!tile) return null;
      const group = tile.closest('fieldset')?.querySelector('legend')?.textContent ?? '';
      return { group, name: `${group}: ${tile.getAttribute('title') || tile.textContent}` };
    });
    if (at === 'round') return { groups: [...groups], hidden };
    press = key;
    if (!at) continue;
    groups.add(at.group);
    const tile = page.locator('.wardrobe__options :is(label:has(input:focus), summary:focus)');
    if (!(await tile.evaluate(partly))) hidden.push(at.name);
    if (at.group === 'Skin' && arrows-- > 0) press = 'ArrowRight';
  }
  throw new Error(`${key} never came round to the way back`);
}

// The buttons, the line and “Try again” stuck to the screen covered a focused choice (WCAG 2.4.11).
// Text is enlarged by the browser’s own setting, which grows `em` in media queries too. Set on the
// page’s root instead, the block stays stuck at sizes where no player’s would.
test(
  'with large text and a piece lost, no choice the keyboard is on is hidden whole (#1418)',
  { tag: '@phone' },
  async ({ playwright, launchOptions, baseURL, browserName }) => {
    test.skip(browserName !== 'chromium', 'the text size is a Chromium launch switch');
    // Its own browser and screen: the desktop project would only run the same work again.
    test.skip(test.info().project.name !== 'phone', 'brings its own phone screen');
    test.setTimeout(150_000);
    // 100%, 130%, 150% and 200% of the usual 16px. At 200% on the small phone (the issue’s own
    // case) the block no longer sticks. `fails`: a save fails too, the tallest the block gets.
    for (const [text, width, height, fails] of [
      [16, 320, 568, true],
      [21, 390, 844, false],
      [24, 390, 844, true],
      [24, 412, 915, false],
      [32, 375, 667, false],
    ] as const) {
      const browser = await playwright.chromium.launch({
        ...launchOptions,
        // The first switch is every launch’s (tests/browser-switch.test.ts).
        args: ['--disable-best-effort-tasks', `--blink-settings=defaultFontSize=${text}`],
      });
      const page = await browser.newPage({
        baseURL,
        viewport: { width, height },
        isMobile: true,
        hasTouch: true,
      });
      await signedIn(page, [], [], null, [], {
        avatar: { build: 'average', gear: { head: 'kufi' } },
        owned: ['kufi'],
      });
      // The head cover’s file is held until `lose`, then fails every time it is asked for.
      let lose = () => {};
      const held = new Promise<void>((done) => (lose = done));
      await page.route('**/assets/kufi-*.json', async (route) => {
        await held;
        await route.abort();
      });
      const { panel, back, save, pick } = await openWardrobe(page);
      await expect(page.locator('html')).toHaveCSS('font-size', `${text * 1.125}px`);
      await expect(drawing(page)).toHaveCount(0);
      await pick('Curls');
      await expect(save).toBeEnabled();
      const line = panel.locator('.wardrobe__status');
      const again = panel.getByRole('button', { name: 'Try again' });
      await expect(again).toHaveCount(0);
      lose();
      await expect(line).toContainText('couldn’t be loaded');
      // As it is first said, it comes into sight.
      await expect.poll(() => line.evaluate(partly)).toBe(true);

      for (const key of ['Tab', 'Shift+Tab']) {
        await back.focus();
        const { groups, hidden } = await hiddenOnTheWay(page, key);
        expect(groups).toEqual(expect.arrayContaining(['Build', 'Skin', 'Hair color', 'Head']));
        expect.soft(hidden, `${key} at ${text}px, ${width}×${height}`).toEqual([]);
      }

      // And the keyboard still gets to “Try again”, with the line beside it.
      await back.focus();
      for (const name of [
        'Report a problem or send an idea',
        'Save my look',
        'Undo changes',
        'Try again',
      ]) {
        await page.keyboard.press('Tab');
        await expect(panel.getByRole('button', { name, exact: true })).toBeFocused();
      }
      await expect.poll(() => again.evaluate(partly)).toBe(true);
      await line.evaluate((e) => e.scrollIntoView({ block: 'nearest' }));
      await expect.poll(() => line.evaluate(partly)).toBe(true);

      if (fails) {
        await page.route('**/rest/v1/profiles**', (route) =>
          route.request().method() === 'PATCH' ? route.abort() : route.fallback(),
        );
        await save.click();
        await expect(line).toContainText('Couldn’t save');
        await back.focus();
        const { hidden } = await hiddenOnTheWay(page, 'Tab');
        expect.soft(hidden, `a failed save too, ${text}px, ${width}×${height}`).toEqual([]);
      }
      await browser.close();
    }
  },
);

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
  // Pressed again, the newer save lands; the old one failing late calls nothing unsaved (#1411).
  await page.unroute('**/rest/v1/profiles**');
  const answers: ((ok: boolean) => void)[] = [];
  await page.route('**/rest/v1/profiles**', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const ok = await new Promise<boolean>((done) => answers.push(done));
    await route.fulfill(ok ? { json: [] } : { status: 500, json: { message: 'no' } });
  });
  await save.click();
  await expect.poll(() => answers.length).toBe(1);
  await page.clock.fastForward(10_000);
  await save.click();
  await expect.poll(() => answers.length).toBe(2);
  answers[1]?.(true);
  await expect(panel.getByText(/^Saved\./)).toBeVisible();
  const late = page.waitForResponse((r) => r.request().method() === 'PATCH' && !r.ok());
  answers[0]?.(false);
  await (await late).finished();
  await page.clock.runFor(2_000);
  await expect(panel.getByText(/Couldn’t save your look/)).toHaveCount(0);
  await expect(panel.getByText(/^Saved\./)).toBeVisible();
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
  // The other way round: the older one failing after the newer landed says nothing.
  const again = await savesTwice(page);
  await again.saves.land(1);
  const answered = page.waitForResponse((r) => r.request().method() === 'PATCH' && !r.ok());
  again.saves.fail(0);
  await (await answered).finished();
  // Past the wait before the room says a line (useTold).
  await aMoment(page);
  await expect(again.told).toHaveCount(0);
});

// A phone pins the mirror, and it once lay over the way back (#1306). Large text pins neither
// mirror nor buttons; 568×320 and 740×360 are phones held sideways, which pin both (#1398).
for (const { width, height, text = 16, pinned = false, tabbed = false } of [
  { width: 390, height: 750, pinned: true },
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

test('at 844×390, Save and Undo stay in sight from the first pick (#1398)', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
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

// Large text makes the page an ordinary one, where the answer landed under the fold (#1398).
test('at 320×568, 32 px text, a save that fails says so in sight', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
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
