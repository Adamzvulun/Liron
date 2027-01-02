import type { Page } from '@playwright/test';
import { checkLayout, ROOF_STARTER, ROOMS, type Layout } from '../../src/core/home/layout.ts';
import {
  aMoment,
  at,
  BARE,
  button,
  DEFS,
  piece,
  press,
  pointOn,
  scene,
  tabTo,
} from './decorating.ts';
import { friendCard, signedIn } from './fake-supabase.ts';
import { expect, test } from './fixtures.ts';

// The rare things that change with the hours (#1958): sky clock, shadow theater, moonflower and
// telescope. Sunset is 7 pm and dawn 6 am on the device’s clock. Names assumed: a piece says its
// state in `data-state` on its picture ('lit', 'open'); the sky clock’s planets are
// `[data-planet="0"]` to "3"; the theater’s scene is `[data-shadow-scene="moving" | "still"]`.

test.use({ timezoneId: 'UTC' });

const CLOCK = 'home-sky-clock';
const THEATER = 'home-shadow-theater';
const FLOWER = 'home-moonflower';
const SCOPE = 'home-telescope';
const BASMA = '00000000-0000-0000-0000-0000000000b2';

const WATCH = 'Shadow theater: watch';
const LOOK = 'Telescope: look at the moon';
const BY_DAY = 'After sunset it lights up and plays.';
const PLAYS = 'The shadows play.';

const plus = (...pieces: Layout['pieces']): Layout => ({
  ...BARE,
  pieces: [...BARE.pieces, ...pieces],
});
const theater = at(THEATER, 7, 4);
const telescope = at(SCOPE, 14, 3);

const said = (page: Page) => page.locator('.corner__said');
const playing = (page: Page) => scene(page).locator('[data-shadow-scene]');
const moon = (page: Page) => page.getByRole('dialog', { name: 'Tonight’s moon' });
const listButton = (page: Page) => button(page, 'In this room');
const entry = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'In this room' }).getByRole('button', { name, exact: true });

async function use(page: Page, name: string) {
  await listButton(page).click();
  await expect(entry(page, name)).toBeVisible();
  await entry(page, name).click();
}

async function furnished(page: Page, layout: Layout) {
  for (const p of layout.pieces) await expect(piece(page, p.id)).toBeVisible();
  await expect(page.locator('.corner__loading')).toHaveCount(0);
}

/** Where a planet stands on its clock: the view may move, the two together. */
async function planet(page: Page, n: number) {
  const drawn = scene(page).locator(`[data-planet="${n}"]`);
  await expect(drawn).toBeVisible();
  return drawn.evaluate((el) => {
    const clock = el.ownerDocument.querySelector('image[data-piece="home-sky-clock"]') as Element;
    const [a, b] = [el.getBoundingClientRect(), clock.getBoundingClientRect()];
    return `${Math.round(a.x - b.x)},${Math.round(a.y - b.y)}`;
  });
}

test('the house left open over sunset changes by itself, the theater plays and the telescope shows tonight’s moon, until dawn (#1958)', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90_000);
  const layout = plus(at(CLOCK, 2, 2), theater, at(FLOWER, 12, 4), telescope);
  expect(checkLayout(layout, DEFS)).toBeNull();
  // The evening before a full moon (January 3, 2026, 10:03 UTC).
  await page.clock.install({ time: new Date('2026-01-02T18:55:00Z') });
  await signedIn(page, [], [], null, [], {
    owned: [CLOCK, THEATER, FLOWER, SCOPE],
    home: layout,
  });
  await page.goto('/house?view=corner');
  await furnished(page, layout);

  await test.step('by day the theater is dark and says when it plays', async () => {
    await expect(piece(page, THEATER)).not.toHaveAttribute('data-state', 'lit');
    await expect(piece(page, FLOWER)).not.toHaveAttribute('data-state', 'open');
    await use(page, WATCH);
    await expect(said(page)).toHaveText(BY_DAY, { timeout: 10_000 });
    await expect(playing(page)).toHaveCount(0);
  });

  const before = await planet(page, 0);
  await page.clock.fastForward('10:00');
  await test.step('past 7 pm, with nothing touched: lit, open, and the sky has turned', async () => {
    await expect(piece(page, THEATER)).toHaveAttribute('data-state', 'lit');
    await expect(piece(page, FLOWER)).toHaveAttribute('data-state', 'open');
    await expect.poll(() => planet(page, 0)).not.toBe(before);
    for (const n of [1, 2, 3]) {
      await expect(scene(page).locator(`[data-planet="${n}"]`)).toBeVisible();
    }
  });

  await test.step('the theater plays a short scene, then rests', async () => {
    await aMoment(page);
    await press(page, isMobile, await pointOn(page, isMobile, layout, THEATER));
    await expect(said(page)).toHaveText(PLAYS, { timeout: 10_000 });
    await expect(playing(page)).toHaveAttribute('data-shadow-scene', 'moving');
    await expect(playing(page)).toHaveCount(0, { timeout: 7000 });
    await expect(piece(page, THEATER)).toHaveAttribute('data-state', 'lit');
  });

  await test.step('the telescope shows the real moon of that night', async () => {
    await use(page, LOOK);
    await expect(moon(page)).toBeVisible({ timeout: 10_000 });
    await expect(moon(page)).toContainText('Full moon');
    await expect(moon(page)).toContainText('100% lit');
    await expect(moon(page)).toContainText(/Next full moon: \w+day, February \d/);
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    await moon(page).getByRole('button', { name: '← Back to the room' }).click();
    await expect(moon(page)).toBeHidden();
  });

  await test.step('after 6 am both are closed again', async () => {
    await page.clock.fastForward('11:00:00');
    await expect(piece(page, THEATER)).not.toHaveAttribute('data-state', 'lit');
    await expect(piece(page, FLOWER)).not.toHaveAttribute('data-state', 'open');
  });
});

test(
  'in a friend’s house at night, by keyboard on a small phone with less motion: a still scene, the moon closed by Escape and Back, and a picture that fails leaves the first (#1958)',
  { tag: '@phone' },
  async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const house = plus(theater, telescope);
    const roof: Layout = {
      ...ROOF_STARTER,
      pieces: [...ROOF_STARTER.pieces, at(FLOWER, 2, 5), at(CLOCK, 5, 5)],
    };
    expect(checkLayout(house, DEFS)).toBeNull();
    expect(checkLayout(roof, DEFS, ROOMS.roof)).toBeNull();
    await page.clock.install({ time: new Date('2026-01-02T21:00:00Z') });
    await signedIn(page, [], [], null, [], {
      fellowship: {
        friends: [friendCard(BASMA, 'Basma')],
        homes: { [BASMA]: house },
        roofs: { [BASMA]: roof },
      },
    });
    await page.route('**/home-moonflower.room.open-*.avif', (route) => route.abort());
    await page.goto(`/house/visit/${BASMA}?view=corner`);
    await furnished(page, house);
    // It is night on your own clock: their theater is lit as you come in.
    await expect(piece(page, THEATER)).toHaveAttribute('data-state', 'lit');

    const pick = async (name: string) => {
      await tabTo(page, listButton(page));
      await page.keyboard.press('Enter');
      await tabTo(page, entry(page, name));
      await page.keyboard.press('Enter');
    };
    await pick(WATCH);
    await expect(said(page)).toHaveText(PLAYS);
    await expect(playing(page)).toHaveAttribute('data-shadow-scene', 'still');
    await expect(playing(page)).toHaveCount(0, { timeout: 7000 });

    await aMoment(page);
    await pick(LOOK);
    await expect(moon(page)).toContainText('Full moon');
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    await page.keyboard.press('Escape');
    await expect(moon(page)).toBeHidden();
    await expect(listButton(page)).toBeFocused();

    // From the gold button, and out by the browser’s Back.
    const gold = page.locator('.corner .btn--main');
    await expect(gold).toHaveText(LOOK);
    await aMoment(page);
    await tabTo(page, gold);
    await page.keyboard.press('Enter');
    await expect(moon(page)).toBeVisible();
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    await page.goBack();
    await expect(moon(page)).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/house/visit/${BASMA}`));
    await expect(gold).toBeFocused();

    await aMoment(page);
    await button(page, 'Up to their roof').click();
    await expect(scene(page)).toHaveAttribute('data-room', 'roof');
    // Their moonflower’s open picture didn’t come: the closed one stays, and it is said.
    await expect(said(page)).toContainText(/picture couldn’t be loaded/i);
    await expect(piece(page, FLOWER)).toBeVisible();
    await expect(piece(page, FLOWER)).toHaveAttribute('href', /home-moonflower\.room-/);
    await expect(page.locator('.corner__failed')).toHaveCount(0);
    await expect(scene(page).locator('[data-planet="0"]')).toBeVisible();
  },
);
