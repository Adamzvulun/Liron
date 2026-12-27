import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test, fadesDone } from './fixtures.ts';
import { FAKE_SUPABASE_URL, signedIn } from './fake-supabase.ts';
import { fromTheSquare } from './opening.ts';

// #1221: what a short screen or large text did to the first page and a chest's loot.

for (const [width, height] of [
  [640, 360],
  [844, 390],
] as const)
  test(`the first page opens on its title: ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await signedIn(page, [], [], null, [], { firstPage: true });
    await page.goto('/');
    const first = page.getByRole('dialog', { name: 'Waymark' });
    const main = first.getByRole('link', { name: 'Climb the Signal Tower' });
    await expect(main).toBeFocused();
    await expect(first.getByRole('heading', { name: 'Waymark' })).toBeInViewport({ ratio: 1 });
    await expect(main).toBeInViewport({ ratio: 1 });
    // #1209: axe can't read a drawn face, so the gold under the words says what they're on.
    if (width === 640) {
      await fadesDone(page);
      const { violations } = await new AxeBuilder({ page })
        .include('.firstpage__foot')
        .withRules(['color-contrast'])
        .analyze();
      expect(violations).toEqual([]);
    }
    // The rest is reached by Tab, whole.
    await page.keyboard.press('Tab');
    await expect(first.getByRole('link', { name: /Caravanserai/ })).toBeInViewport({ ratio: 1 });
  });

/** The longest a chest can hold: each line's coin, gem and shield beside words that wrap. */
async function openLongChest(page: Page) {
  await signedIn(page, [], [], null, [], {
    chests: [{ id: 'c1', kind: 'jeweled', source: 'streak', source_key: '2026-11-02:30' }],
  });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/open_chest`, (route) =>
    route.fulfill({
      json: {
        id: 'c1',
        kind: 'jeweled',
        gold: 150,
        gems: 2,
        item: 'gold-sirwal',
        item_gold: 450,
        shield: true,
        shield_gold: 40,
        already_open: false,
        wallet: { gold: 999, gems: 9, streak_shields: 2 },
      },
    }),
  );
  await page.goto('/notice-board');
  await page.getByRole('region', { name: 'Chests' }).getByRole('button', { name: 'Open' }).click();
  const dialog = page.getByRole('dialog', { name: 'Jeweled chest' });
  await expect(dialog.getByRole('button', { name: 'Collect' })).toBeFocused();
  return dialog;
}

async function largeText(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
}

test('a coin keeps its size when its line wraps, at 200% text', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await largeText(page);
  const dialog = await openLongChest(page);
  const pictures = dialog.getByRole('list', { name: 'Inside' }).locator('svg');
  await expect(pictures).toHaveCount(4);
  // Layout widths: a box on screen would be scaled while the card is still popping.
  await expect
    .poll(() => pictures.evaluateAll((all) => all.map((s) => getComputedStyle(s).width)))
    .toEqual(['24px', '24px', '24px', '24px']);
});

/** The stuck strip's edge: a shadow, or a line in high contrast. */
const edge = (foot: Locator) =>
  foot.evaluate((f) => {
    const s = getComputedStyle(f);
    return s.boxShadow.includes('0.55') || s.borderTopWidth === '2px';
  });

/** The card made to overflow by exactly this much, whatever its words came to. */
const overflowBy = (dialog: Locator, px: number) =>
  dialog.evaluate((d: HTMLElement, over: number) => {
    d.style.height = 'auto';
    d.style.maxHeight = `${d.scrollHeight + d.offsetHeight - d.clientHeight - over}px`;
    d.scrollTop = 0;
    return d.scrollHeight - d.clientHeight;
  }, px);

test('no edge when only blank space lies below', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const dialog = await openLongChest(page);
  const foot = dialog.locator('.dialog__foot');
  expect(await overflowBy(dialog, 8)).toBe(8);
  await expect.poll(() => edge(foot)).toBe(false);
  expect(await overflowBy(dialog, 40)).toBe(40);
  await expect.poll(() => edge(foot)).toBe(true);
});

test('high contrast draws the edge as a line', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 360, height: 800 });
  const dialog = await openLongChest(page);
  const foot = dialog.locator('.dialog__foot');
  const width = () => foot.evaluate((f) => getComputedStyle(f).borderTopWidth);
  const height = () => foot.evaluate((f: HTMLElement) => f.offsetHeight);
  await expect.poll(width).toBe('0px');
  const before = await height();
  await overflowBy(dialog, 40);
  await expect.poll(width).toBe('2px');
  // The line takes no room.
  expect(await height()).toBe(before);
  await dialog.evaluate((d) => (d.scrollTop = d.scrollHeight));
  await expect.poll(width).toBe('0px');
});

test('the first page has an edge only while its button is stuck over words', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await signedIn(page, [], [], null, [], { firstPage: true });
  await page.goto('/');
  const first = page.getByRole('dialog', { name: 'Waymark' });
  await expect(first).toBeVisible();
  const screen = page.locator('.firstpage');
  const foot = page.locator('.firstpage__foot');
  await expect.poll(() => edge(foot)).toBe(true);
  await screen.evaluate((s) => (s.scrollTop = s.scrollHeight));
  await expect.poll(() => edge(foot)).toBe(false);
  // Tall enough that the button sits in its own place, while the two after it are still below.
  const full = await screen.evaluate((s) => s.scrollHeight);
  await screen.evaluate((s) => (s.scrollTop = 0));
  await page.setViewportSize({ width: 640, height: full - 60 });
  await expect.poll(() => screen.evaluate((s) => s.scrollHeight - s.clientHeight)).toBe(60);
  await expect.poll(() => edge(foot)).toBe(false);
});

// The room isn't there yet: the words have the screen under the way back, and scroll past that.
for (const [width, height] of [
  [320, 568],
  [568, 320],
] as const)
  test(`Your House holds its longest waiting words at 200% text: ${width} × ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await largeText(page);
    await signedIn(page);
    await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/my_home`, () => new Promise(() => {}));
    await page.clock.install();
    await fromTheSquare(page, '/house');
    const wait = page.locator('.corner > .place-wait');
    const line = wait.getByRole('status').filter({ hasText: 'Opening the doors…' });
    await expect(line).toBeAttached();
    await page.clock.runFor(11_000);
    await expect(line).toContainText('longer than it should');
    // The longest it gets: the sentence about unsaved progress, as after a press (PlaceWait).
    await line.evaluate((el) =>
      el.append(
        ' Your progress isn’t all saved yet, and reloading now would lose it. Go back to the square and finish a lesson in the Signal Tower and one in the Caravanserai to save it.',
      ),
    );
    const box = async (of: Locator) => {
      const found = await of.boundingBox();
      if (!found) throw new Error('nothing to measure');
      return found;
    };
    const button = page.getByRole('button', { name: 'Try again' });
    await expect(button).toBeAttached();
    // Under the way back, the first words in sight.
    const ways = await box(page.locator('.corner__ways'));
    expect((await box(wait)).y).toBeGreaterThanOrEqual(ways.y + ways.height);
    expect((await box(line)).y).toBeGreaterThanOrEqual((await box(wait)).y);
    expect(await wait.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    // And the rest a scroll away, “Try again” whole at its end.
    await wait.hover();
    await page.mouse.wheel(0, 2000);
    await expect(button).toBeInViewport({ ratio: 1 });
    await button.click({ trial: true });
  });

// #1601: with its subject in each button, the first page still holds on a short or small screen.
for (const [width, height, large] of [
  [640, 360, false],
  [844, 390, false],
  [320, 568, false],
  [320, 568, true],
  [375, 667, true],
] as const)
  test(`each first-page button holds its subject, whole: ${width} × ${height}${large ? ' at 200% text' : ''}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    if (large) await largeText(page);
    await signedIn(page, [], [], null, [], { firstPage: true });
    await page.goto('/');
    const first = page.getByRole('dialog', { name: 'Waymark' });
    const main = first.getByRole('link', { name: 'Climb the Signal Tower' });
    await expect(main).toBeFocused();
    await expect(main.getByText('Morse', { exact: true })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await fadesDone(page);
    if (!large) {
      await expect(first.getByRole('heading', { name: 'Waymark' })).toBeInViewport({ ratio: 1 });
      await expect(main).toBeInViewport({ ratio: 1 });
    }
    for (const [name, subject] of [
      ['Climb the Signal Tower', 'Morse'],
      ['Or sit down at the Caravanserai', 'Arabic'],
    ] as const) {
      const way = first.getByRole('link', { name });
      await way.scrollIntoViewIfNeeded();
      await expect(way).toBeInViewport({ ratio: 1 });
      await expect(way.getByText(subject, { exact: true })).toBeInViewport({ ratio: 1 });
      // Every line inside the button’s own box, and nothing lying over it.
      const spill = await way.evaluate((a) => {
        const edge = a.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(a);
        return [...range.getClientRects()].filter(
          (r) =>
            r.width > 1 &&
            (r.left < edge.left - 1 ||
              r.right > edge.right + 1 ||
              r.top < edge.top - 1 ||
              r.bottom > edge.bottom + 1),
        ).length;
      });
      expect(spill).toBe(0);
      await way.click({ trial: true });
    }
    expect(
      await page.locator('.firstpage').evaluate((e) => e.scrollWidth - e.clientWidth),
    ).toBeLessThanOrEqual(0);
  });
