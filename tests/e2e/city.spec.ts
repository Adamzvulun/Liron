import AxeBuilder from '@axe-core/playwright';
import places from '../../src/assets/places/places.json' with { type: 'json' };
import type { Page } from '@playwright/test';
import { expect, expectCrash, removedByRelease, test, fadesDone } from './fixtures.ts';
import { CONTRACTS, fakeSupabase, signedIn, TODAY } from './fake-supabase.ts';
import { drawing } from './opening.ts';

const PLACES = [
  ['arena', '/arena'],
  ['tower', '/signal-tower'],
  ['caravanserai', '/caravanserai'],
  ['board', '/notice-board'],
  ['house', '/house'],
  ['market', '/market'],
] as const;

test.describe('the city square (#24)', () => {
  test('shows every place with its plaque, and your character', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    await expect(page).toHaveTitle('Waymark');
    await expect(page.getByRole('heading', { level: 1, name: 'Waymark' })).toBeVisible();
    for (const name of ['Signal Tower', 'Caravanserai', 'Notice Board', 'Your House', 'Market']) {
      // An upright view hides a sign that isn't wholly in it (#1011): bring it in first.
      await page
        .locator('.city__plaque', { hasText: name })
        .evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
      await expect(page.getByRole('heading', { name })).toBeVisible();
    }
    await expect(
      page.getByRole('link', { name: 'Signal Tower: Morse code by sound and light' }),
    ).toBeAttached();
    await expect(page.getByRole('img', { name: 'Your character' })).toBeAttached();
    await expect(page.getByRole('link', { name: 'The Arena' })).toBeVisible();
  });

  test('on a wide screen, fills the window without distortion, with no dock', async ({ page }) => {
    test.skip(test.info().project.name === 'phone', 'sets its own wide sizes; one run is enough');
    await signedIn(page);
    for (const size of [
      { width: 1366, height: 768 },
      { width: 1866, height: 935 },
      { width: 1600, height: 1000 },
    ]) {
      await page.setViewportSize(size);
      await page.goto('/');
      const box = await page.locator('.city__stage').boundingBox();
      expect(box).not.toBeNull();
      if (!box) return;
      expect(box.width / box.height).toBeCloseTo(1920 / 1080, 2);
      // The camera stands back (#1472): the wider picture, not the stage, covers the window.
      const picture = await page.locator('.city__stage .place-picture').boundingBox();
      expect(picture).not.toBeNull();
      if (!picture) return;
      expect(picture.width / picture.height).toBeCloseTo(2560 / 1800, 2);
      expect(picture.x).toBeLessThanOrEqual(0.5);
      expect(picture.y).toBeLessThanOrEqual(0.5);
      expect(picture.x + picture.width).toBeGreaterThanOrEqual(size.width - 0.5);
      expect(picture.y + picture.height).toBeGreaterThanOrEqual(size.height - 0.5);
      // Wide screens have no dock (the square is loaded once the name shows).
      await page.getByText('Adam', { exact: true }).waitFor();
      await expect(
        page.getByRole('navigation', { name: 'Places' }),
        `a dock at ${size.width}×${size.height}`,
      ).toHaveCount(0);
    }
  });

  // Signs, names and places must not depend on the picture arriving (ADR 0071).
  for (const picture of ['there', 'blocked'] as const) {
    test(`every place opens, by tap or click and by keyboard, with the picture ${picture}`, async ({
      page,
    }, info) => {
      test.slow();
      await signedIn(page);
      if (picture === 'blocked') await page.route('**/*.avif', (route) => route.abort());
      await page.emulateMedia({ reducedMotion: 'reduce' }); // no walk to the door
      await page.goto('/');
      const touch = info.project.name === 'phone';
      for (const [id, path] of PLACES) {
        await page.getByText('Adam', { exact: true }).waitFor();
        const place = page.locator(`a.city__place--${id}`);
        // On its building, not on its sign: where the outline says it is.
        const at = await place.evaluate((link) => {
          link.scrollIntoView({ block: 'nearest', inline: 'center' });
          const r = link.getBoundingClientRect();
          for (let row = 1; row < 20; row++)
            for (let col = 1; col < 20; col++) {
              // Whole pixels, as a click has them: a fraction on the edge can round off the building.
              const x = Math.round(r.left + (r.width * col) / 20);
              const y = Math.round(r.top + (r.height * row) / 20);
              // Well inside it: a finger a pixel from a neighbor's sign goes to the sign.
              const inside = [-8, 0, 8].every((dx) =>
                [-8, 0, 8].every((dy) => {
                  const hit = document.elementFromPoint(x + dx, y + dy);
                  return hit?.tagName === 'polygon' && link.contains(hit);
                }),
              );
              if (inside) return { x, y };
            }
          return null;
        });
        if (!at) throw new Error(`no building to press for ${id}`);
        if (touch) await page.touchscreen.tap(at.x, at.y);
        else await page.mouse.click(at.x, at.y);
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await page.goBack();
        await place.focus();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await page.goBack();
      }
    });
  }

  // Outlines overlap signs (the Tower's covers the Arena's right edge): the sign must win. The
  // corners are the board's: the air beside the badge and the post takes no press (#1594).
  test('every sign opens its own place, out to its corners', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    await page.getByText('Adam', { exact: true }).waitFor();
    for (const [id] of PLACES) {
      // An upright view shows a sign once it is wholly in view (#1011): bring it, then wait.
      const plaque = page.locator(`a.city__place--${id} h2`);
      await plaque.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
      await expect(plaque).toBeVisible();
      const wrong = await page.locator(`a.city__place--${id}`).evaluate((link) => {
        const sign = link.querySelector('.city__board') as HTMLElement;
        const r = sign.getBoundingClientRect();
        const at = [
          [r.left + 3, r.top + 3],
          [r.right - 3, r.top + 3],
          [r.left + 3, r.bottom - 3],
          [r.right - 3, r.bottom - 3],
        ];
        return at.filter(([x = 0, y = 0]) => !link.contains(document.elementFromPoint(x, y)));
      });
      expect(wrong, id).toEqual([]);
    }
  });

  test('Tab visits the places in the dock’s order, after the Arena', async ({ page }, info) => {
    test.skip(info.project.name === 'phone', 'no keyboard on the phone');
    await signedIn(page);
    await page.goto('/');
    await page.getByText('Adam', { exact: true }).waitFor();
    await page.locator('a.city__place--arena').focus();
    const visited = ['/arena'];
    for (let i = 1; i < PLACES.length; i++) {
      await page.keyboard.press('Tab');
      visited.push((await page.evaluate(() => document.activeElement?.getAttribute('href'))) ?? '');
    }
    expect(visited).toEqual(PLACES.map(([, path]) => path));
  });

  // After a step the guild's windows light (task 4.6), with a fade only where one is wanted.
  for (const motion of ['no-preference', 'reduce'] as const) {
    test(`a road step lights the tower’s windows, motion ${motion}`, async ({ page }, info) => {
      await page.emulateMedia({ reducedMotion: motion });
      // The fake answers from this object each time it is asked.
      const morse = { unlocked: 3, runs: 2 };
      await signedIn(page, [], [], morse, [], {
        guideSeen: ['welcome', 'intro:board', 'intro:tower', 'intro:house', 'intro:market'],
      });
      // A slow line: the cut-out arrives when the test says.
      let arrive = () => {};
      const held = new Promise<void>((done) => (arrive = done));
      await page.route('**/square-lit-tower*.avif', async (route) => {
        await held;
        await route.fallback();
      });
      // The lamps go out after 2 s: the clock is held so a slow runner can look at them.
      await page.clock.install();
      // Not 'load': the square may ask for the held cut-out before it, which then never comes.
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await expect(drawing(page)).toHaveCount(0);
      const nextStep = page.getByRole('navigation', {
        name: 'Next on your road',
        includeHidden: true,
      });
      await expect(nextStep).toBeAttached();
      await page.locator('a.city__place--tower').focus();
      await page.keyboard.press('Enter');
      const back = page.getByRole('link', { name: '← Square', exact: true });
      await back.waitFor();
      morse.unlocked = 4;
      await page.clock.pauseAt(Date.now() + 60_000);
      await back.click();

      const lit = page.locator('a.city__place--tower .city__lit');
      await expect(async () => {
        await page.clock.runFor(100);
        await expect(lit).toBeAttached({ timeout: 100 });
      }).toPass();
      // Nothing to fade yet, so the fade hasn't started.
      await expect(lit).not.toHaveClass(/city__lit--in/);
      await expect(lit).toHaveCSS('animation-name', 'none');
      arrive();
      const fades = motion === 'no-preference' && info.project.name !== 'phone';
      await expect(lit).toHaveClass(/city__lit--in/);
      await expect(lit).toHaveCSS('animation-name', fades ? 'city-lit' : 'none');
      await expect(lit).toBeVisible();
      const stage = await page.locator('.city__stage').boundingBox();
      const box = await lit.boundingBox();
      if (!stage || !box) throw new Error('no lit window');
      const k = stage.width / 1920;
      const { x, y, width, height } = places.square.stage.places.tower.lit;
      for (const [got, want] of [
        [box.x, stage.x + x * k],
        [box.y, stage.y + y * k],
        [box.width, width * k],
        [box.height, height * k],
      ] as const)
        expect(Math.abs(got - want)).toBeLessThan(1);
    });
  }

  // Back from the tower with a step done, the clock held. `readAgain` then has the roads read once
  // more, as when a contract is paid: a read the test can see, because Morse drops out of it.
  async function backAfterAStep(page: Page) {
    const morse = { unlocked: 3, runs: 2 };
    await signedIn(page, [], [], morse);
    let pay = () => {};
    const paid = new Promise<void>((done) => (pay = done));
    let after = false;
    let lost = false;
    await page.route('**/rest/v1/rpc/todays_contracts', async (route) => {
      if (!after) return route.fallback();
      await paid;
      const contracts = CONTRACTS.map((c) => ({
        ...c,
        kind: undefined,
        progress: c.subject === 'morse' ? c.target : 0,
        paid: c.subject === 'morse',
      }));
      await route.fulfill({ json: { day: TODAY.day, contracts, paid_now: [], gold: 0 } });
    });
    await page.route('**/rest/v1/subject_progress?*subject_id=eq.morse*', (route) =>
      lost ? route.fulfill({ status: 400, json: {} }) : route.fallback(),
    );
    await page.clock.install();
    await page.goto('/');
    const roads = page.getByRole('navigation', { name: 'Next on your road', includeHidden: true });
    await expect(roads).toContainText('Signal Tower');
    const before = (await roads.textContent()) ?? '';
    await page.locator('a.city__place--tower').focus();
    await page.keyboard.press('Enter');
    const back = page.getByRole('link', { name: '← Square', exact: true });
    await back.waitFor();
    morse.unlocked = 4;
    await page.clock.pauseAt(Date.now() + 60_000);
    after = true;
    await back.click();
    await expect(roads).not.toHaveText(before); // the step is in: Morse invites to the next one
    return {
      lit: page.locator('a.city__place--tower .city__lit'),
      readAgain: async () => {
        lost = true;
        pay();
        await expect(roads).not.toContainText('Signal Tower');
      },
    };
  }

  // The lamps' timers are on the held clock: step it until they have done their work.
  const tick = (page: Page, check: () => Promise<void>) =>
    expect(async () => {
      await page.clock.runFor(500);
      await check();
    }).toPass({ timeout: 10_000 });

  test('the windows light even if the roads are read again first, and leaving puts them out', async ({
    page,
  }) => {
    const { lit, readAgain } = await backAfterAStep(page);
    await readAgain();
    await tick(page, () => expect(lit).toBeAttached({ timeout: 100 }));
    // Out and back well within their 2 s: it is leaving that puts them out.
    await page.locator('a.city__place--tower').focus();
    await page.keyboard.press('Enter');
    // Morse can't be read by now, so the tower shows its error page and that page's way back.
    const back = page.getByRole('link', { name: 'Back to the square' });
    // The hall needs the clock to move too, a little at a time.
    await expect(async () => {
      await page.clock.runFor(100);
      await expect(back).toBeVisible({ timeout: 500 });
    }).toPass();
    await page.clock.runFor(100); // the lamps go out a moment after the hall is up
    await back.click();
    await expect(page.locator('a.city__place--tower')).toBeAttached();
    await expect(lit).not.toBeAttached();
  });

  test('lit windows still go out after the roads are read again', async ({ page }) => {
    const { lit, readAgain } = await backAfterAStep(page);
    await tick(page, () => expect(lit).toBeAttached({ timeout: 100 }));
    await readAgain();
    await tick(page, () => expect(lit).not.toBeAttached({ timeout: 100 }));
  });

  test('a place under the mouse or in focus shows it on its sign, and stays still', async ({
    page,
  }, info) => {
    test.skip(info.project.name === 'phone', 'no mouse or keyboard on the phone');
    await signedIn(page);
    await page.goto('/');
    const tower = page.locator('a.city__place--tower');
    // The ring is on the sign’s board (#1011).
    const sign = tower.locator('.city__board');
    await expect(sign).toHaveCSS('outline-style', 'none');
    await sign.hover();
    await expect(sign).toHaveCSS('outline-style', 'solid');
    await expect(tower).toHaveCSS('transform', 'none');
    await page.mouse.move(2, 2);
    await tower.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(sign).toHaveCSS('outline-style', 'solid');

    // Nour stands on the light plaza: lamplight alone can’t be seen there, so the sign’s ring.
    const ring = (el: Element) => {
      const { outlineColor, outlineWidth, boxShadow } = getComputedStyle(el);
      return { outlineColor, outlineWidth, boxShadow };
    };
    const want = await sign.evaluate(ring);
    const nour = page.locator('button.city__nour');
    await nour.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(nour).toBeFocused();
    expect(await nour.evaluate(ring)).toEqual(want);
  });

  test('the square’s picture is asked for once, and shows', async ({ page }) => {
    await signedIn(page);
    const asked: string[] = [];
    page.on('request', (r) => {
      if (/square-(tall|1700|1920|2560)[^/]*\.avif/.test(r.url())) asked.push(r.url());
    });
    await page.goto('/');
    await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
    await page.getByText('Adam', { exact: true }).waitFor();
    expect(asked).toHaveLength(1);
  });

  test('an upright phone sees the square from further back, pans it, and has a dock', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own phone size; one run is enough');
    await signedIn(page);
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto('/');
    await page.getByText('Adam', { exact: true }).waitFor();
    const view = page.locator('.city__view');
    // 1400 stage px across (#1472), opening with x = 1085 of 1920 in the middle.
    await expect
      .poll(() => view.evaluate((el) => (el.clientWidth / el.scrollWidth) * 1920))
      .toBeCloseTo(1400, -1);
    const centre = await view.evaluate(
      (el) => (el.scrollLeft + el.clientWidth / 2) / (el.scrollWidth / 1920),
    );
    expect(Math.abs(centre - 1085)).toBeLessThan(5);
    // No sideways page scroll: only the view pans.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      412,
    );
    const dock = page.getByRole('navigation', { name: 'Places' });
    for (const name of [/^Tower\b/, /^Khan\b/, /^Quests\b/, /^House\b/, /^Market\b/]) {
      const link = dock.getByRole('link', { name });
      await expect(link).toBeVisible();
      const b = await link.boundingBox();
      expect(b?.height ?? 0).toBeGreaterThanOrEqual(48); // thumb-sized
    }
    await dock.getByRole('link', { name: /^Quests\b/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Notice Board' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Hear your first two sounds/ })).toBeVisible();
  });
});

test.describe('the message to all players (#853)', () => {
  test('shows as a card, stays closed once closed, and axe is clean', async ({ page }) => {
    await signedIn(page);
    await page.route('**/rest/v1/announcements*', (route) =>
      route.fulfill({ json: [{ id: 7, text: 'Maintenance tonight <b>at nine</b>' }] }),
    );
    await page.goto('/');
    const card = page.getByRole('complementary', { name: 'A message from Waymark' });
    await expect(card).toContainText('Maintenance tonight <b>at nine</b>');
    await page.screenshot({ path: process.env.ANNOUNCE_SHOT ?? 'test-results/announce.png' });
    await fadesDone(page);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await card.getByRole('button', { name: 'Close message' }).click();
    await expect(card).toHaveCount(0);
    await expect(page.locator('body')).not.toBeFocused();
    await page.reload();
    await expect(page.getByRole('img', { name: 'Your character' })).toBeAttached();
    await expect(card).toHaveCount(0);
  });

  test('a failed load shows nothing and the square still works', async ({ page }) => {
    await signedIn(page);
    await page.route('**/rest/v1/announcements*', (route) =>
      route.fulfill({ status: 500, json: { message: 'boom' } }),
    );
    await page.goto('/');
    await expect(page.getByRole('img', { name: 'Your character' })).toBeAttached();
    await expect(page.getByRole('complementary', { name: 'A message from Waymark' })).toHaveCount(
      0,
    );
  });
});

test.describe('what is asked for ahead (#137)', () => {
  /** The paths under /assets the page asks for, in order. */
  const assets = (page: Page) => {
    const asked: string[] = [];
    // Parts fetched ahead of their import() (#1612), whose one load then reads the cache.
    const ahead = new Set<string>();
    page.on('request', (r) => {
      const { pathname } = new URL(r.url());
      if (!pathname.startsWith('/assets/')) return;
      const file = pathname.slice('/assets/'.length);
      if (r.resourceType() !== 'fetch') {
        if (ahead.delete(file)) return;
      } else if (/\.(js|css)$/.test(file)) ahead.add(file);
      asked.push(file);
    });
    return asked;
  };
  const code = (asked: string[], name: string) =>
    asked.filter((f) => f.startsWith(`${name}-`) && f.endsWith('.js'));
  const bar = (page: Page) => page.getByRole('navigation', { name: 'Next on your road' });
  /** The hall the road points to, and the other one. */
  const halls = async (page: Page) => {
    const to = await bar(page).getByRole('link', { name: 'Go' }).getAttribute('href');
    const tower = { name: 'TowerHall', href: '/signal-tower' };
    const khan = { name: 'Caravanserai', href: '/caravanserai' };
    return to?.startsWith(tower.href)
      ? { pointed: tower, other: khan }
      : { pointed: khan, other: tower };
  };

  for (const [screen, size] of [
    ['a phone', { width: 390, height: 844 }],
    ['a tablet', { width: 820, height: 1180 }],
    ['a phone on its side', { width: 844, height: 390 }],
    ['a computer', { width: 1440, height: 900 }],
  ] as const) {
    test(`on ${screen}, the square’s picture is asked for before the app runs, and once`, async ({
      page,
    }) => {
      test.skip(test.info().project.name === 'phone', 'sets its own sizes; one run is enough');
      await page.setViewportSize(size);
      await signedIn(page);
      const asked = assets(page);
      let run = () => {};
      const held = new Promise<void>((done) => (run = done));
      await page.route(/\/assets\/main-.*\.js/, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto('/', { waitUntil: 'commit' });
      const pictures = () => asked.filter((f) => /^square-(?!lit).*\.avif$/.test(f));
      await expect.poll(() => pictures().length).toBe(1);
      run();
      await page.locator('.city__stage .place-picture--in').waitFor();
      await page.waitForLoadState('networkidle');
      expect(pictures()).toHaveLength(1);
      expect(asked.filter((f, i) => asked.indexOf(f) !== i)).toEqual([]);
    });
  }

  test('a hall’s code is asked for at the tap, before the walk ends', async ({ page }) => {
    await signedIn(page);
    await page.clock.install();
    const asked = assets(page);
    await page.goto('/');
    await expect(bar(page)).toBeVisible();
    const { other } = await halls(page);
    await page.clock.pauseAt(Date.now() + 60_000);
    expect(code(asked, other.name)).toEqual([]);
    // No pointer and no focus: the click alone.
    await page
      .locator(`a.city__place[href="${other.href}"]`)
      .evaluate((a: HTMLElement) => a.click());
    await expect.poll(() => code(asked, other.name).length).toBe(1);
    expect(new URL(page.url()).pathname).toBe('/');
  });

  test('once the square is quiet, the road’s hall is asked for, and no other', async ({ page }) => {
    await signedIn(page);
    const asked = assets(page);
    await page.goto('/');
    await expect(bar(page)).toBeVisible();
    const { pointed, other } = await halls(page);
    await expect.poll(() => code(asked, pointed.name).length, { timeout: 10_000 }).toBe(1);
    expect(code(asked, other.name)).toEqual([]);
  });

  test('with save data on, only the square’s picture comes ahead of a tap', async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } }),
    );
    await signedIn(page);
    const asked = assets(page);
    await page.goto('/');
    await expect(bar(page)).toBeVisible();
    await expect(page.locator('link[rel="preload"][as="image"]')).toHaveCount(1);
    const { other } = await halls(page);
    await page.locator(`a.city__place[href="${other.href}"]`).focus();
    await bar(page).getByRole('link', { name: 'Go' }).focus();
    await page.waitForTimeout(4000); // past the quiet moment
    expect(code(asked, 'TowerHall')).toEqual([]);
    expect(code(asked, 'Caravanserai')).toEqual([]);
  });

  test('signed out, no picture of the square is asked for ahead', async ({ page }) => {
    await fakeSupabase(page);
    // With the goodbye to show, a signed-out visit stays at `/`, where a signed-in one is asked.
    await page.addInitScript(() => sessionStorage.setItem('waymark:goodbye', '1'));
    await page.goto('/');
    await expect(page.locator('link[data-sign-in]').first()).toBeAttached();
    await expect(page.locator('link[rel="preload"][as="image"]')).toHaveCount(0);
  });

  for (const kind of ['css', 'js']) {
    test(`a release that took a hall’s ${kind} before it was asked for early still reloads once (#990)`, async ({
      page,
    }) => {
      expectCrash();
      await signedIn(page);
      await page.goto('/');
      await expect(bar(page)).toBeVisible();
      // Under a new address too, as a release takes the file whatever follows its name.
      const seen = await removedByRelease(page, new RegExp(`/assets/TowerHall-.*\\.${kind}`));
      seen.loads = 1; // the load above
      const door = page.locator('a.city__place[href="/signal-tower"]');
      await door.focus();
      await expect.poll(() => seen.missed).toBeGreaterThan(0);
      await page.waitForTimeout(500); // the second early try
      expect(seen.loads).toBe(1);
      await page.keyboard.press('Enter');
      await expect(page.getByText('Chapter 1: Embers', { exact: true })).toBeVisible();
      expect(seen.loads).toBe(2);
    });
  }

  test('an early fetch that failed leaves the hall opening later, with its styles', async ({
    page,
  }) => {
    await signedIn(page);
    await page.goto('/');
    await expect(bar(page)).toBeVisible();
    const { other } = await halls(page);
    const files = new RegExp(`/assets/${other.name}-.*\\.(js|css)$`);
    let failed = 0;
    await page.route(files, (route) => {
      failed += 1;
      return route.abort();
    });
    await page.locator(`a.city__place[href="${other.href}"]`).focus();
    await expect.poll(() => failed).toBeGreaterThan(0);
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    await page.unroute(files);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${other.href}$`));
    await expect(page.locator('.hall-next, .hall-sign').first()).toBeVisible();
    const bare = await page.evaluate(
      (name) =>
        [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].filter(
          (l) => l.href.includes(`/${name}-`) && !l.sheet,
        ).length,
      other.name,
    );
    expect(bare).toBe(0);
    expect(await page.evaluate(() => 'stayed' in window)).toBe(true);
  });
});
