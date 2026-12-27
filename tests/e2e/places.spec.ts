import { expect, expectCrash, test, removedByRelease } from './fixtures.ts';
import { fromTheSquare } from './opening.ts';
import { signedIn } from './fake-supabase.ts';

test.describe('places in the city (#25)', () => {
  test('a place opens its screen, and the back button returns to the square', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    await page.getByRole('heading', { name: 'Signal Tower' }).click();
    await expect(page).toHaveURL(/\/signal-tower$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Signal Tower' })).toBeFocused();
    await expect(page.getByText('Morse code by sound and light')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Caravanserai' })).toBeVisible();
  });

  test('every place has its own address that opens directly', async ({ page }) => {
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
  });

  test('you can walk out of each place back to the square, in the app (review, 2026-11-15)', async ({
    page,
  }) => {
    await signedIn(page);
    // Each place's view loads on its own (#137): wait for it before walking out.
    for (const [path, role, ready] of [
      ['/house', 'button', 'In this room'],
      ['/market', 'heading', 'Market'],
      ['/notice-board', 'heading', 'Chests'],
    ] as const) {
      await page.goto(path);
      await page.getByRole(role, { name: ready, exact: true }).first().waitFor();
      await page.getByRole('link', { name: 'Back to the square' }).click();
      await expect(page.getByRole('link', { name: /^Caravanserai: / })).toBeVisible();
      await expect(page.getByText('Something went wrong')).toHaveCount(0);
    }
  });

  test('places work from the keyboard', async ({ page }) => {
    test.skip(test.info().project.name === 'phone', 'no keyboard on the phone');
    await signedIn(page);
    await page.goto('/');
    const caravanserai = page.getByRole('link', { name: /^Caravanserai: / });
    await caravanserai.focus();
    await expect(caravanserai).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/caravanserai$/);
  });

  // The same step at two widths: 412 px takes it on one line, 320 px surely on two.
  for (const [width, lines] of [
    [412, 1],
    [320, 2],
  ] as const) {
    test(`the phone’s square holds still while a ${lines}-line step loads (#1127)`, async ({
      page,
    }) => {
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
    });
  }

  test('the Arena’s sign opens it; empty plots wait for new guilds', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    const arena = page.getByRole('link', { name: 'The Arena' });
    // The page's first load is not part of the 5 seconds below (#1110): on a busy machine it
    // took them all. The name is in the top bar, inside the square.
    await page.getByText('Adam', { exact: true }).waitFor();
    // The sign itself is thumb sized (#1011): 44 px each way around its middle is the Arena's.
    // The phone's square pans, and the Arena starts off-screen. The square can rescale as the
    // top bar fills in, so scroll again on each try until the layout has settled.
    await expect
      .poll(async () => {
        await arena.scrollIntoViewIfNeeded();
        return arena.evaluate((el) => {
          const sign = el.querySelector('h2') as HTMLElement;
          sign.scrollIntoView({ block: 'nearest', inline: 'center' });
          const r = sign.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          return (
            sign.checkVisibility({ visibilityProperty: true }) &&
            r.width >= 44 &&
            r.height >= 44 &&
            [
              [x, y - 21],
              [x, y + 21],
              [x - 21, y],
              [x + 21, y],
            ].every(([px = 0, py = 0]) => el.contains(document.elementFromPoint(px, py)))
          );
        });
      })
      .toBe(true);
    await expect(page.getByRole('img', { name: /empty plot/ })).toHaveCount(2);
    await arena.locator('h2').click();
    await expect(page).toHaveURL(/\/arena$/);
  });

  test('an unknown address says so and links home', async ({ page }) => {
    await signedIn(page);
    await page.goto('/nowhere');
    await expect(page.getByRole('heading', { name: 'Lost?' })).toBeVisible();
    await expect(page).toHaveTitle('Lost? – Waymark');
    await expect(page.locator('.place-picture img')).toBeAttached();
    const home = page.getByRole('link', { name: 'Back to the square' });
    expect((await home.boundingBox())?.height).toBeGreaterThanOrEqual(44); // #1001
    await home.click();
    await expect(page.getByRole('heading', { name: 'Signal Tower' })).toBeVisible();
  });
});

test("a place that can't load says so, can try again, and the top bar stays (review, 2026-11-15)", async ({
  page,
}) => {
  await signedIn(page);
  let down = true;
  const flaky = (path: string) =>
    page.route(`**/rest/v1/rpc/${path}`, (route) =>
      down ? route.fulfill({ status: 500, json: { message: 'down' } }) : route.fallback(),
    );
  await flaky('market_today');
  await flaky('my_achievements');
  const settings = page.getByRole('link', { name: 'Settings' });
  const back = page.getByRole('link', { name: 'Back to the square' });
  for (const [path, failed, loaded] of [
    [
      '/market',
      'The stall couldn’t be set out.',
      page.getByRole('heading', { name: 'Today’s wares' }),
    ],
    ['/house#trophies', 'The wall couldn’t be read.', page.getByText(/\d+ of \d+ earned/)],
  ] as const) {
    down = true;
    await page.goto(path);
    await expect(page.getByText(failed)).toBeVisible();
    // Back on the square, without a reload, the top bar is still there. (Your House's wall is
    // a panel over the room: close it first.)
    if (path.includes('#')) await page.keyboard.press('Escape');
    await back.click();
    await expect(settings).toBeVisible();
    await page.goBack();
    await expect(page.getByText(failed)).toBeVisible();
    down = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(loaded).toBeVisible();
  }
});

test("a place whose code won't download says so inside the place (review, 2026-11-15)", async ({
  page,
}) => {
  expectCrash();
  await signedIn(page);
  await page.route('**/assets/placeViews-*.js', (route) => route.abort());
  await page.goto('/market');
  await expect(page.getByRole('alert')).toContainText('This place couldn’t open');
  await expect(page.getByText('Something went wrong')).toHaveCount(0);
  await page.getByRole('link', { name: 'Back to the square' }).click();
  await expect(page.getByRole('link', { name: /^Caravanserai: / })).toBeVisible();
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
  ['/guidebook', 'Guidebook', 'heading', 'Guidebook'],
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

test('the error page needs no download: it shows when every later script is missing (#991)', async ({
  page,
}) => {
  expectCrash();
  // What index.html itself loads; everything the app asks for after that is gone.
  const html = await (await page.request.get('/login')).text();
  const startup = [...html.matchAll(/ (?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  expect(startup.length).toBeGreaterThan(0);
  await page.route('**/assets/*.js', (route) =>
    startup.includes(new URL(route.request().url()).pathname)
      ? route.continue()
      : route.fulfill({ status: 404, body: 'Not found' }),
  );
  await page.goto('/login');
  await expect(
    page.getByRole('heading', { name: 'Something went wrong on this screen' }),
  ).toBeVisible();
  await expect(page.locator('.place-picture img')).toBeAttached();
});

test('the sign-in screens load beside the app when signed out, and not at all signed in (#991)', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  const early = page.locator('link[data-sign-in]');
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  expect(await early.count()).toBeGreaterThan(0);
  asked.length = 0;
  await signedIn(page);
  await page.goto('/');
  await expect(page.getByText('Adam', { exact: true })).toBeVisible();
  await expect(early).toHaveCount(0);
  expect(asked.filter((path) => path.includes('AuthScreens'))).toEqual([]);
});

test('sign-in shows the error page, not a bare form, when only its styles are missing (#991)', async ({
  page,
}) => {
  expectCrash();
  await page.route('**/assets/AuthScreens-*.css', (route) =>
    route.fulfill({ status: 404, body: 'Not found' }),
  );
  await page.goto('/login');
  await expect(
    page.getByRole('heading', { name: 'Something went wrong on this screen' }),
  ).toBeVisible();
});

// The Arena, the Notice Board and the Market stand before daylight pictures (#1046, #1045).
test.describe('words with no panel before a daylight picture (#1046)', () => {
  const BOARD = 'rgb(67, 40, 26)';

  test('the title stands on a board', async ({ page }) => {
    test.skip(test.info().project.name === 'phone', 'the title is hidden on a phone');
    await signedIn(page);
    for (const [path, name] of [
      ['/arena', 'The Arena'],
      ['/notice-board', 'Notice Board'],
    ] as const) {
      await page.goto(path);
      await expect(page.locator('.hall-backdrop picture img')).toHaveClass(/place-picture--in/);
      await expect(page.getByRole('heading', { level: 1, name })).toHaveCSS(
        'background-color',
        BOARD,
      );
    }
  });

  test('the Market’s title is for screen readers only: its board heads the screen', async ({
    page,
  }) => {
    await signedIn(page);
    await page.goto('/market');
    await expect(page.locator('.hall-backdrop picture img')).toHaveClass(/place-picture--in/);
    const title = page.getByRole('heading', { level: 1, name: 'Market' });
    await expect(title).toBeFocused();
    await expect(page.locator('.market__ware')).toHaveCount(5);
    const box = await title.boundingBox();
    expect(box?.width).toBeLessThanOrEqual(1);
    expect(box?.height).toBeLessThanOrEqual(1);
  });

  test('with no picture and no stall, the Market still shows its title', async ({ page }) => {
    await signedIn(page);
    await page.route(/\/assets\/market-\d+-[\w-]+\.\w+$/, (route) => route.abort());
    await page.route('**/rest/v1/rpc/market_today', (route) =>
      route.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await page.goto('/market');
    await expect(page.getByText('The stall couldn’t be set out.')).toBeVisible();
    await expect(page.locator('.hall-backdrop[data-hall="market"]')).toBeAttached();
    const box = await page.getByRole('heading', { level: 1, name: 'Market' }).boundingBox();
    expect(box?.height).toBeGreaterThan(20);
  });

  test('so does a failed line: the Arena’s and the Market’s', async ({ page }) => {
    await signedIn(page, [], [], null, [], { fellowship: { refuse: { my_challenges: 'x' } } });
    await page.goto('/arena');
    await expect(page.getByRole('alert')).toHaveCSS('background-color', BOARD);
    await page.route('**/rest/v1/rpc/market_today', (route) =>
      route.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await page.goto('/market');
    await expect(page.getByText('The stall couldn’t be set out.')).toHaveCSS(
      'background-color',
      BOARD,
    );
  });

  test('so does the line while the Arena or the Market opens', async ({ page }) => {
    await signedIn(page);
    await page.route('**/rest/v1/rpc/my_challenges', () => {});
    await fromTheSquare(page, '/arena');
    await expect(page.getByText('Opening the gates…')).toHaveCSS('background-color', BOARD);
    await page.route('**/rest/v1/rpc/market_today', () => {});
    await fromTheSquare(page, '/market');
    await expect(page.getByText('Setting out the wares…')).toHaveCSS('background-color', BOARD);
  });

  test('so do records that can’t be read', async ({ page }) => {
    test.setTimeout(60_000);
    await signedIn(page);
    await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 503, body: '' }));
    await page.goto('/notice-board');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Your records couldn’t be read.', { timeout: 30_000 });
    await expect(alert).toHaveCSS('background-color', BOARD);
  });
});
