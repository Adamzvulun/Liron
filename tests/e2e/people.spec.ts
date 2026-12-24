import type { Locator, Page } from '@playwright/test';
import { GEAR } from '../../src/core/avatar/looks.ts';
import { STARTER } from '../../src/core/home/layout.ts';
import { expect, removedByRelease, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, friendCard, signedIn, STALL, type Extras } from './fake-supabase.ts';

// The new people everywhere (#1039): every place that shows a person draws the new figure.
//
// What this spec expects of the app:
// - `[data-part="head"]` inside a drawn figure's <svg> (figure.ts writes it today);
// - to add in figure.ts: `data-wear="<gear id>"` on a <g> around each worn piece's shapes, in every
//   layer it is drawn in, the pet included (`paintFigure` and `paintPet`);
// - kept as they are: the classes wardrobe__figure, wardrobe__option,
//   fellowship__face, room__avatar, room__host, room__pet, corner__scene, guide__face, hud__face,
//   city__friend, and the accessible names of what wraps a person;
// - the shapes stay one file each, built as assets/<name>-<hash>.json.

const BASMA = '00000000-0000-0000-0000-00000000000b';
const CHEN = '00000000-0000-0000-0000-00000000000c';

/** A saved look with nothing left at its default; what isn't a starter is in OWNED. */
const SAVED = {
  build: 'broad',
  skin: 'umber',
  face: 'calm',
  hair: 'curly',
  hairColour: 'auburn',
  beard: 'full',
  gear: { torso: 'tunic', back: 'satchel', hand: 'lamp', feet: 'boots', pet: 'fennec' },
};
const OWNED = ['boots', 'fennec', 'lamp'];

const me = (more: Extras = {}): Extras => ({ avatar: SAVED, owned: OWNED, ...more });
const open = (page: Page, extras: Extras = me()) => signedIn(page, [], [], null, [], extras);

/** The built files of these shapes (shapes.ts), by name: `head|broad|staff`. */
const shapeFiles = (names: string) => new RegExp(`/assets/(${names})-[\\w-]{8}\\.json$`);

const head = (figure: Locator) => figure.locator('[data-part="head"]');
const wears = (figure: Locator, id: string) => figure.locator(`[data-wear="${id}"]`).first();

const you = (page: Page) => page.getByRole('img', { name: 'Your character' }).locator('svg');
const portrait = (page: Page) => page.getByRole('img', { name: 'Your portrait' }).locator('svg');
const mirror = (page: Page) => page.locator('.wardrobe__figure');
const radio = (page: Page, group: string, name: string) =>
  page.getByRole('group', { name: group, exact: true }).getByRole('radio', { name, exact: true });
/** The radios are hidden: their labels are what is tapped. */
const pick = (page: Page, group: string, name: string) =>
  page
    .getByRole('group', { name: group, exact: true })
    .locator('label')
    .filter({ has: page.getByRole('radio', { name, exact: true }) })
    .click();

function consoleErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => {
    // The fake database answers some calls with a 404 and has no live channel: not the app's.
    const fake = `${m.location().url} ${m.text()}`.includes(new URL(FAKE_SUPABASE_URL).host);
    if (m.type() === 'error' && !fake) errors.push(m.text());
  });
  return errors;
}

/** Nothing scrolls sideways, and every figure on the page is hidden from screen readers. */
async function tidy(page: Page) {
  const width = page.viewportSize()?.width ?? 0;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
  const heard = await page
    .locator('svg:has([data-part="head"])')
    .evaluateAll((all) => all.filter((s) => !s.closest('[aria-hidden="true"]')).length);
  expect(heard, 'figures a screen reader would hear').toBe(0);
}

/** From now on, counts every moment a figure that was whole had no head: a blink, however short. */
async function watchForBlinks(page: Page, figures: string) {
  await page.evaluate((selector) => {
    const w = window as unknown as { blinks: number };
    w.blinks = 0;
    const whole = [...document.querySelectorAll(selector)].filter((s) =>
      s.querySelector('[data-part="head"]'),
    );
    if (!whole.length) throw new Error(`no whole figure at ${selector}`);
    for (const svg of whole)
      new MutationObserver(() => {
        if (!svg.querySelector('[data-part="head"]')) w.blinks++;
      }).observe(svg, { childList: true, subtree: true });
  }, figures);
  return () => page.evaluate(() => (window as unknown as { blinks: number }).blinks);
}

/** Keeps these shapes' files on the way until let go, so no test waits out a delay. */
async function hold(page: Page, names: string) {
  let release = () => {};
  const gate = new Promise<void>((done) => (release = done));
  const asked: string[] = [];
  await page.route(shapeFiles(names), async (route) => {
    asked.push(route.request().url());
    await gate;
    await route.continue();
  });
  return { asked, release };
}

/** As if this tab had just reloaded itself (staleTab.ts): a missed file must not reload it again. */
const noReload = (page: Page) =>
  page.addInitScript(() => sessionStorage.setItem('waymark:reloaded-at', String(Date.now())));

test.describe('the new people everywhere (#1039)', () => {
  test('in the square you, your friends and Nour are the new figure, and so is the portrait', async ({
    page,
  }) => {
    const errors = consoleErrors(page);
    await open(
      page,
      me({
        fellowship: {
          friends: [
            friendCard(BASMA, 'Basma', { look: { ...SAVED, gear: { head: 'sunhat' } } }),
            friendCard(CHEN, 'Chen'),
          ],
        },
      }),
    );
    await page.goto('/');
    await expect(head(you(page))).toBeVisible();
    await expect(wears(you(page), 'lamp')).toBeAttached();
    await expect(head(portrait(page))).toBeVisible();
    const basma = page.getByRole('link', { name: 'Basma, a friend: visit their house' });
    await expect(head(basma.locator('svg'))).toBeVisible();
    await expect(wears(basma, 'sunhat')).toBeAttached();
    const chen = page.getByRole('link', { name: 'Chen, a friend: visit their house' });
    await expect(head(chen.locator('svg'))).toBeVisible();
    const nour = page.getByRole('button', {
      name: 'Nour, the lamplighter: hear what Nour has to say',
    });
    await expect(head(nour.locator('svg'))).toBeVisible();
    await expect(wears(nour, 'robe')).toBeAttached();
    await tidy(page);
    expect(errors).toEqual([]);
  });

  test('Nour’s card shows the new Nour', async ({ page }) => {
    const errors = consoleErrors(page);
    await signedIn(page, [], [], { unlocked: 3, runs: 2 }, [], { guideSeen: [] });
    await page.goto('/');
    const card = page.getByRole('region', { name: 'Nour, the lamplighter' });
    await expect(head(card.locator('.guide__face'))).toBeVisible();
    await expect(wears(card, 'robe')).toBeAttached();
    await tidy(page);
    await card.getByRole('button', { name: 'Skip' }).click();
    await expect(card).toHaveCount(0);
    await expect(head(you(page))).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('a saved look opens in the wardrobe with the same choices, on the new figure', async ({
    page,
  }) => {
    const errors = consoleErrors(page);
    await open(page);
    await page.goto('/house#wardrobe');
    for (const [group, name] of [
      ['Build', 'Broad'],
      ['Skin', 'Umber'],
      ['Face', 'Calm'],
      ['Hair', 'Curls'],
      ['Hair color', 'Auburn'],
      ['Beard', 'Beard'],
      ['Headscarf', 'None'],
      ['Torso', 'Traveler’s tunic'],
      ['Back', 'Courier satchel'],
    ] as const)
      await expect(radio(page, group, name)).toBeChecked();
    await expect(page.getByRole('button', { name: 'Save my look' })).toBeDisabled();
    await expect(head(mirror(page))).toBeVisible();
    for (const id of Object.values(SAVED.gear))
      await expect(wears(mirror(page), id)).toBeAttached();
    // Every small picture in the choices is the new figure too.
    const small = page.locator('.wardrobe__option svg:not([class])');
    await expect
      .poll(() =>
        small.evaluateAll((all) => [
          all.length > 0,
          all.filter((s) => !s.querySelector('[data-part="head"]')).length,
        ]),
      )
      .toEqual([true, 0]);
    await tidy(page);
    expect(errors).toEqual([]);
  });

  test('a new look, once saved, is what you wear back in the square and the portrait', async ({
    page,
  }) => {
    await open(page);
    await page.goto('/house#wardrobe');
    await expect(head(mirror(page))).toBeVisible();
    await pick(page, 'Hand', 'Walking staff');
    await expect(wears(mirror(page), 'staff')).toBeAttached();
    await expect(mirror(page).locator('[data-wear="lamp"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Save my look' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    // The way back, without loading the page again.
    await page.getByRole('button', { name: '← Back to the room' }).click();
    // The link lies under that button: a press within half a second is a double tap’s second.
    const closed = await page.evaluate(() => performance.now());
    await page.waitForFunction((t) => performance.now() - t > 500, closed);
    await page.getByRole('link', { name: '← Back to the square' }).click();
    await expect(wears(you(page), 'staff')).toBeAttached();
    await expect(wears(portrait(page), 'staff')).toBeAttached();
  });

  test('choosing a build keeps the old look until the new one is here', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    const broad = await hold(page, 'average');
    await page.goto('/house#wardrobe');
    await expect(head(mirror(page))).toBeVisible();
    const old = await mirror(page).innerHTML();
    const blinks = await watchForBlinks(page, '.wardrobe__figure');

    await pick(page, 'Build', 'Average');
    await expect(radio(page, 'Build', 'Average')).toBeChecked();
    await expect.poll(() => broad.asked.length).toBeGreaterThan(0);
    expect(await mirror(page).innerHTML()).toBe(old);

    broad.release();
    await expect.poll(() => mirror(page).innerHTML()).not.toBe(old);
    await expect(head(mirror(page))).toBeVisible();
    expect(await blinks()).toBe(0);
    expect(errors).toEqual([]);
  });

  test('choosing a piece never blanks you, and a choice taken back stays taken back', async ({
    page,
  }) => {
    await open(page);
    const staff = await hold(page, 'staff');
    await page.goto('/house#wardrobe');
    await expect(head(mirror(page))).toBeVisible();
    // The small pictures of the face, hair and beard wear your gear too.
    await expect(head(page.locator('.wardrobe__option svg').last())).toBeAttached();
    const old = await mirror(page).innerHTML();
    const blinks = await watchForBlinks(page, '.wardrobe__figure, .wardrobe__option svg');

    await pick(page, 'Hand', 'Walking staff');
    await expect.poll(() => staff.asked.length).toBeGreaterThan(0);
    expect(await mirror(page).innerHTML()).toBe(old);

    // In a hurry: back to plain hands before the staff has come.
    await pick(page, 'Hand', 'Plain');
    await expect(mirror(page).locator('[data-wear="lamp"]')).toHaveCount(0);
    const answered = page.waitForResponse(shapeFiles('staff'));
    staff.release();
    await (await answered).finished();
    await expect(mirror(page).locator('[data-wear="staff"]')).toHaveCount(0);

    // And again: it is here now.
    await pick(page, 'Hand', 'Walking staff');
    await expect(wears(mirror(page), 'staff')).toBeAttached();
    expect(await blinks()).toBe(0);
  });

  test('a piece that fails to load leaves you whole, and is asked for again', async ({ page }) => {
    await open(page);
    await noReload(page);
    let asks = 0;
    await page.route(shapeFiles('staff'), (route) =>
      ++asks === 1 ? route.abort() : route.continue(),
    );
    await page.goto('/house#wardrobe');
    await expect(head(mirror(page))).toBeVisible();
    const blinks = await watchForBlinks(page, '.wardrobe__figure');
    const failed = page.waitForEvent('requestfailed');
    await pick(page, 'Hand', 'Walking staff');
    await failed;
    await pick(page, 'Hand', 'Plain');
    await pick(page, 'Hand', 'Walking staff');
    await expect(wears(mirror(page), 'staff')).toBeAttached();
    expect(await blinks()).toBe(0);
  });

  test('a figure whose shapes fail to load is tried again while you look', async ({ page }) => {
    await page.clock.install();
    await open(page);
    await noReload(page);
    let asks = 0;
    await page.route(shapeFiles('head'), (route) =>
      ++asks <= 2 ? route.fulfill({ status: 404, body: 'Not found' }) : route.continue(),
    );
    await page.goto('/');
    await expect.poll(() => asks, 'the head’s file is asked for').toBeGreaterThan(0);
    // The page's clock is moved on, however long the app waits between tries.
    await expect
      .poll(async () => {
        await page.clock.runFor(10_000);
        return head(you(page)).count();
      })
      .toBe(1);
    await expect(head(portrait(page))).toBeVisible();
    expect(asks).toBeGreaterThanOrEqual(3);
  });

  // A face can be anywhere, an unsaved look in the wardrobe too, so it never reloads (staleTab.ts).
  test('a shape file gone with a release never reloads the page', async ({ page }) => {
    await page.clock.install();
    await open(page);
    const seen = await removedByRelease(page, shapeFiles('slim|average|broad|head'));
    await page.goto('/');
    await expect.poll(() => seen.missed).toBeGreaterThan(0);
    await page.clock.runFor(10_000);
    await expect(page.getByRole('img', { name: 'Your character' })).toBeAttached();
    expect(seen.loads).toBe(1);
  });

  test('a companion never covers what you hold', async ({ page }) => {
    const held = GEAR.filter((g) => g.slot === 'hand');
    await open(page, me({ owned: [...OWNED, ...held.map((g) => g.id)] }));
    await page.goto('/house#wardrobe');
    await expect(head(mirror(page))).toBeVisible();
    for (const item of held) {
      await pick(page, 'Hand', item.name);
      await expect(wears(mirror(page), item.id)).toBeAttached();
      await expect(wears(mirror(page), 'fennec')).toBeAttached();
      // The boxes drawn, not the pixels: how wide the two are where both are.
      const overlap = await mirror(page).evaluate((svg, id) => {
        const boxes = (wear: string) =>
          [...svg.querySelectorAll(`[data-wear="${wear}"]`)].map((g) => g.getBoundingClientRect());
        return Math.max(
          0,
          ...boxes(id).flatMap((a) =>
            boxes('fennec').map((b) =>
              Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)
                ? Math.min(a.right, b.right) - Math.max(a.left, b.left)
                : 0,
            ),
          ),
        );
      }, item.id);
      expect(overlap, `the fox over the ${item.name}`).toBeLessThanOrEqual(0);
    }
  });

  test('in the Market each thing to wear is drawn from the new figure’s pieces', async ({
    page,
  }) => {
    const errors = consoleErrors(page);
    await open(page);
    await page.goto('/market');
    for (const w of STALL.filter((w) => w.kind === 'gear'))
      await expect(
        page.locator(`.market__thing[data-ware="${w.id}"] [data-wear="${w.id}"]`),
      ).toBeAttached();
    await expect(page.locator('.market__ware [data-part="head"]')).toHaveCount(0);
    await tidy(page);
    expect(errors).toEqual([]);
  });

  test('friends’ cards and requests show the new figure beside each name', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(
      page,
      me({
        fellowship: {
          friends: [friendCard(BASMA, 'Basma', { look: SAVED })],
          requests: [friendCard(CHEN, 'Chen')],
        },
      }),
    );
    await page.goto('/house#fellowship');
    for (const [list, name] of [
      ['Your friends', 'Basma'],
      ['Requests for you', 'Chen'],
    ] as const) {
      const card = page.getByRole('list', { name: list }).getByRole('listitem').first();
      await expect(card).toContainText(name);
      await expect(head(card.locator('.fellowship__face'))).toBeVisible();
    }
    await tidy(page);
    expect(errors).toEqual([]);
  });

  test('in Your House you stand, sit on the bed and stand up again as the new figure', async ({
    page,
  }) => {
    const errors = consoleErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await page.goto('/house');
    const figure = page.locator('.corner__scene g[data-facing]:not([data-friend])');
    const seated = page.locator('[data-seated="true"]');
    await expect(head(figure)).toBeVisible();
    await expect(page.locator('.corner__scene [data-pet] [data-wear="fennec"]')).toBeAttached();
    // A walk leaves each limb turned by 0 degrees, the same pose as not turned at all.
    const drawn = async () =>
      (await figure.innerHTML()).replace(/matrix\(1 0 0 1 0 0\)|rotate\(0 [-\d. ]+\)/g, '');
    const standing = await drawn();
    await tidy(page);

    await page.getByRole('button', { name: 'In this room', exact: true }).click();
    await page
      .getByRole('navigation', { name: 'In this room' })
      .getByRole('button', { name: 'Bed: sit down' })
      .click();
    await expect(seated).toHaveCount(1);
    await expect.poll(drawn).not.toBe(standing);
    await expect(head(figure)).toBeVisible();
    await expect(wears(figure, 'tunic')).toBeAttached();

    await page.getByRole('group', { name: /^Your room/ }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(seated).toHaveCount(0);
    await expect.poll(drawn).toBe(standing);
    expect(errors).toEqual([]);
  });

  test('seen from the corner, you are the new figure', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    await page.goto('/house?view=corner');
    await expect(head(page.locator('.corner__scene'))).toBeVisible();
    await expect(wears(page.locator('.corner__scene'), 'tunic')).toBeAttached();
    await tidy(page);
    expect(errors).toEqual([]);
  });

  test('at a friend’s house they and you are both the new figure', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(
      page,
      me({
        fellowship: {
          friends: [friendCard(BASMA, 'Basma', { look: { gear: { torso: 'tunic' } } })],
          homes: { [BASMA]: STARTER },
        },
      }),
    );
    await page.goto(`/house/visit/${BASMA}`);
    const host = page.locator('.corner__scene g[data-friend="Basma"]');
    await expect(head(host)).toBeVisible();
    await expect(wears(host, 'tunic')).toBeAttached();
    await expect(
      head(page.locator('.corner__scene g[data-facing]:not([data-friend])')),
    ).toBeVisible();
    await tidy(page);
    expect(errors).toEqual([]);
  });
});
