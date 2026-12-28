import { expect, expectCrash, test, removedByRelease } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

test.describe('places in the city (#25)', () => {
  test(
    'every place has its own address that opens directly',
    { tag: '@phone' },
    async ({ page }) => {
      await signedIn(page);
      for (const [path, title] of [
        ['/signal-tower', 'Signal Tower'],
        ['/caravanserai', 'Caravanserai'],
        ['/notice-board', 'Notice Board'],
        ['/house', 'Your House'],
        ['/market', 'Market'],
      ]) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
        // The tab names the place too.
        await expect(page).toHaveTitle(`${title} – Waymark`);
      }
      await page.getByRole('link', { name: 'Back to the square' }).click();
      // Its sign may be out of an upright view, and then it hides (#1011): the place is there.
      await expect(page.getByRole('link', { name: /^Your House: / })).toBeVisible();
      await expect(page).toHaveTitle('Waymark');

      // By keyboard: a sign is focused and Enter walks in; the new heading takes the focus.
      const caravanserai = page.getByRole('link', { name: /^Caravanserai: / });
      await caravanserai.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/caravanserai$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Caravanserai' })).toBeFocused();

      // An unknown address says so and links home.
      await page.goto('/nowhere');
      await expect(page.getByRole('heading', { name: 'Lost?' })).toBeVisible();
      await page.getByRole('link', { name: 'Back to the square' }).click();
      await expect(page.getByRole('heading', { name: 'Signal Tower' })).toBeVisible();
    },
  );

  // 320 px takes the step on two lines, the tallest the line gets.
  for (const [width, lines] of [[320, 2]] as const) {
    test(
      `the phone’s square holds still while a ${lines}-line step loads (#1127)`,
      { tag: '@phone' },
      async ({ page }) => {
        test.skip(
          test.info().project.name !== 'phone',
          'a computer’s bar lies over the square, so it can’t move it',
        );
        await page.setViewportSize({ width, height: 839 });
        await signedIn(page);
        let load = () => {};
        const held = new Promise<void>((done) => (load = done));
        await page.route('**/rest/v1/subject_progress*', async (route) => {
          await held;
          await route.fallback();
        });
        await page.goto('/');
        await page.getByText('Adam', { exact: true }).waitFor();
        const square = page.locator('.city__view');
        const before = await square.boundingBox();
        const next = page.getByRole('navigation', { name: 'Next on your road' });
        await expect(next).toHaveCount(0);
        // Nour points at the line: nothing is ringed while there's no line to see. The ring's
        // styles come with her card, so they're added here.
        await page.addStyleTag({ path: 'src/core/guide/guide.css' });
        await page.evaluate(() => (document.documentElement.dataset.guidePoint = 'compass'));
        const room = page.locator('.square-next');
        await expect(room).toHaveCSS('outline-style', 'none');
        load();
        await expect(next).toBeVisible();
        await expect(room).toHaveCSS('outline-style', 'solid');
        const text = await next.locator('.hall-next__words').evaluate((words) => {
          const [heading, line] = words.children as unknown as [Element, Element];
          const range = document.createRange();
          range.selectNodeContents(line);
          const rects = [...range.getClientRects()];
          const box = words.getBoundingClientRect();
          return {
            rows: new Set(rects.map((r) => Math.round(r.top))).size,
            above: heading.getBoundingClientRect().top - box.top,
            below: box.bottom - line.getBoundingClientRect().bottom,
          };
        });
        expect(text.rows).toBe(lines);
        // Heading and step sit in the middle of the room kept for two lines of step.
        expect(Math.abs(text.above - text.below)).toBeLessThan(2);
        // A line that pushes the square down moves the signs from under a player’s thumb.
        expect(await square.boundingBox()).toEqual(before);
      },
    );
  }
});

test('a hall asked for while the line was down opens when it is back, without a reload (#1612)', async ({
  page,
}) => {
  await signedIn(page);
  // A file the hall imports, which the square has not loaded. Aborting it alone is the dropped line:
  // setOffline would also cut what the square loads ahead, between a part’s fetch and its import.
  const imported = /\/assets\/drill-[\w-]{8}\.js/;
  let down = true;
  await page.route(imported, (route) => (down ? route.abort() : route.fallback()));
  const pending = new Set<unknown>();
  let failed = 0;
  page.on('request', (r) => r.url().includes('/assets/') && pending.add(r));
  page.on('requestfinished', (r) => pending.delete(r));
  page.on('requestfailed', (r) => {
    pending.delete(r);
    if (imported.test(r.url())) failed++;
  });
  await page.goto('/');
  const sign = page.getByRole('link', { name: /^Signal Tower: / });
  await expect(sign).toBeVisible();
  await page.evaluate(() => Object.assign(window, { stayed: true }));
  // Heading for the door asks for its code ahead.
  await sign.focus();
  await expect.poll(() => failed > 0 && pending.size === 0).toBe(true);
  down = false;
  await sign.click();
  await expect(page.getByRole('button', { name: 'Chapter 1: Embers' })).toBeVisible();
  expect(await page.evaluate(() => 'stayed' in window)).toBe(true);
});

// Inside a place the place's boundary asks for the reload, on a page of its own the outer one.
for (const [path, file, role, shown] of [
  ['/signal-tower', 'TowerHall', 'button', 'Chapter 1: Embers'],
] as const) {
  test(`${path} opens after one reload when a release removed its script (#990)`, async ({
    page,
  }) => {
    expectCrash();
    await signedIn(page);
    const seen = await removedByRelease(page, `**/assets/${file}-*.js`);
    await page.goto(path);
    await expect(page.getByRole(role, { name: shown, exact: true })).toBeVisible();
    expect(seen.loads).toBe(2);
  });
}

test('a script that stays missing reloads the page once, then says so (#990)', async ({ page }) => {
  expectCrash();
  await signedIn(page);
  let loads = 0;
  page.on('request', (r) => {
    if (r.isNavigationRequest()) loads++;
  });
  await page.route('**/assets/TowerHall-*.js', (route) =>
    route.fulfill({ status: 404, body: 'Not found' }),
  );
  await page.goto('/signal-tower');
  await expect.poll(() => loads).toBe(2);
  await expect(page.getByRole('alert')).toContainText('This place couldn’t open');
  // Its own Reload button is the only way on now: the page doesn't go round again.
  await page.waitForTimeout(1000);
  expect(loads).toBe(2);
});
