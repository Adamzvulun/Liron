import type { Page } from '@playwright/test';
import { COLS, floorPoint, ROWS } from '../../src/core/home/corner/grid.ts';
import { ROOF_STARTER, STARTER, type Layout } from '../../src/core/home/layout.ts';
import type { Cell } from '../../src/core/home/path.ts';
import {
  at,
  button,
  diamond,
  diamonds,
  editing,
  hangs,
  keyTo,
  lift,
  onScreen,
  piece,
  region,
  said,
  saves,
  scene,
  stands,
  tapCell,
  wordsAsAdded,
  aMoment,
} from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { signedIn, type Extras } from './fake-supabase.ts';
const room = (page: Page) => page.getByRole('group', { name: /^Your room, seen from the corner/ });
const cozy = (page: Page) => page.locator('p', { hasText: /^Coziness:/ });
const backToSquare = (page: Page) => page.getByRole('link', { name: 'Back to the square' });

/** The room is in, seen from the corner. */
async function arrived(page: Page) {
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
  await expect(page.locator('.corner__loading')).toHaveCount(0);
}
async function openRoom(page: Page, extras: Extras = {}) {
  await signedIn(page, [], [], null, [], extras);
  await page.goto('/house');
  await arrived(page);
}
async function enter(page: Page, where: 'room' | 'roof' = 'room') {
  await button(page, 'Decorate').click();
  await expect(editing(page, where)).toBeVisible();
  await expect(diamonds(page)).toHaveCount(COLS * ROWS);
}
/** Done, and what it sent: Decorate is closed again. */
async function done(page: Page) {
  const request = page.waitForRequest('**/rpc/save_home');
  await button(page, 'Done').click();
  const body = (await request).postDataJSON() as { p_room: string; p_layout: Layout };
  await expect(button(page, 'Decorate')).toBeVisible();
  return body;
}
/** The next save waits to be answered, then gets that status; the server has it only on a 200. */
async function holdSave(page: Page, status = 200) {
  let answer = () => {};
  const held = new Promise<void>((go) => (answer = go));
  await page.route(
    '**/rest/v1/rpc/save_home',
    async (route) => {
      await held;
      if (status === 200) await route.fallback();
      else await route.fulfill({ status, json: { message: 'boom' } });
    },
    { times: 1 },
  );
  return () => answer();
}
/** Moves the travel chest from its starting place three squares left and three rows nearer. */
async function moveChest(page: Page, isMobile: boolean) {
  await lift(page, isMobile, STARTER, 'home:chest');
  await tapCell(page, isMobile, [6, 7]);
  await expect(said(page, 'Set down the travel chest.')).toBeVisible();
}
const MOVED = { id: 'home:chest', at: [6, 6], facing: 'right' };
const tapFloor = async (page: Page, [col, row]: Cell) =>
  page.mouse.click(...(await onScreen(page, floorPoint(col + 0.5, row + 0.5))));
/** A read of one of the two rooms that answers 500. */
const unreadable = (page: Page, which: 'home' | 'roof') =>
  page.route('**/rest/v1/rpc/my_home', (route) =>
    (route.request().postDataJSON() as { p_room?: string }).p_room === which
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fallback(),
  );

test.describe('your house, seen from the corner (#1029)', () => {
  test(
    'a new player finds the starter pieces, the cupboard at column 13, and walks where they tap',
    { tag: '@phone' },
    async ({ page }) => {
      await openRoom(page);
      for (const [id, cell] of [
        ['home:bed', [0, 0]],
        ['home:rug', [4, 2]],
        ['home:desk', [8, 0]],
        ['home:chest', [9, 3]],
        ['home:cupboard', [13, 0]],
      ] as const)
        await stands(page, id, cell);
      for (const [slot, id] of ['picture', 'lantern', 'letterbox', 'shelf'].entries())
        await hangs(page, `home:${id}`, slot);
      for (const href of await scene(page)
        .locator('image')
        .evaluateAll((all) => all.map((i) => i.getAttribute('href') ?? '')))
        expect(
          await page.evaluate(async (src) => {
            const image = new Image();
            image.src = src;
            await image.decode();
            return image.naturalWidth;
          }, href),
        ).toBeGreaterThan(0);
      await tapFloor(page, [3, 5]);
      await expect(scene(page)).toHaveAttribute('data-at', '3,5');
      // A new room has nothing of its own yet (#470).
      await expect(cozy(page)).toHaveText(
        'Coziness: Just moved in · 1 more new thing to set out for Settling in',
      );
    },
  );

  test('a room that can’t be read isn’t shown as the starter’s nor decorated, so the real one is kept', async ({
    page,
  }) => {
    await signedIn(page);
    await unreadable(page, 'home');
    await page.goto('/house');
    await expect(page.getByRole('alert')).toContainText(
      'Your room couldn’t be loaded, so it can’t be decorated now. Try again later.',
    );
    await expect(scene(page).locator('image[data-piece]')).toHaveCount(0);
    await room(page).press('ArrowRight');
    await expect(scene(page)).toHaveAttribute('data-at', '1,4');
    await expect(button(page, 'Decorate')).toHaveCount(0);
  });
});

/** While saving, the first press stays and says so (#1387); the second, by key, leaves. */
async function leaveWhileSaving(page: Page) {
  await backToSquare(page).click();
  await expect(page.getByText('is still being saved')).toBeVisible();
  await backToSquare(page).press('Enter');
  await expect(page).toHaveURL(/\/$/);
}

test.describe('Decorate saves (#442, #1029)', () => {
  test(
    'tap a piece, then a square, to move it; Done saves the room, kept after a reload',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      await openRoom(page);
      await enter(page);
      await moveChest(page, isMobile);
      const body = await done(page);
      expect(body.p_room).toBe('home');
      expect(body.p_layout.pieces).toContainEqual(MOVED);
      await page.reload();
      await arrived(page);
      await stands(page, 'home:chest', [6, 6]);
      // And back again: the second Done is taken like the first.
      await enter(page);
      const moved = {
        ...STARTER,
        pieces: STARTER.pieces.map((p) => (p.id === 'home:chest' ? at(p.id, 6, 6, 'right') : p)),
      };
      await lift(page, isMobile, moved, 'home:chest');
      await tapCell(page, isMobile, [9, 4]);
      await done(page);
      await page.reload();
      await arrived(page);
      await stands(page, 'home:chest', [9, 3]);
    },
  );

  test('without a style of your own there is nothing to choose, and Cancel saves nothing', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await openRoom(page);
    await enter(page);
    await expect(page.getByLabel('Wallpaper'), 'nothing to choose').toHaveCount(0);
    await moveChest(page, isMobile);
    await button(page, 'Cancel').click();
    await stands(page, 'home:chest', [9, 3]);
    await page.reload();
    await arrived(page);
    await stands(page, 'home:chest', [9, 3]);
    expect(sent).toEqual([]);
  });

  test('by keyboard: a piece from the tray, turned, and another stored, are saved as left', async ({
    page,
  }) => {
    await openRoom(page, { owned: ['home-chair'] });
    await enter(page);
    await button(page, 'Pick up the chair').press('Enter');
    await keyTo(page, [7, 7]);
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the chair.')).toBeVisible();
    await page.keyboard.press('Enter');
    for (const way of ['facing right', 'facing the wall', 'facing left']) {
      await button(page, 'Turn the chair').press('Enter');
      await expect(said(page, `The chair, ${way}.`)).toBeVisible();
    }
    await keyTo(page, [7, 7]);
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the chair.')).toBeVisible();
    await keyTo(page, [9, 3]);
    await page.keyboard.press('Enter');
    await button(page, 'Store the travel chest').press('Enter');
    const { pieces } = (await done(page)).p_layout;
    expect(pieces).toContainEqual({ id: 'home-chair', at: [7, 7], facing: 'to-left' });
    expect(pieces).not.toContainEqual(expect.objectContaining({ id: 'home:chest' }));
    expect(pieces).toContainEqual(expect.objectContaining({ id: 'home:cupboard' }));
    await page.reload();
    await arrived(page);
    await stands(page, 'home-chair', [7, 7], 'to-left');
    await expect(piece(page, 'home:chest')).toHaveCount(0);
  });

  test('a save that fails says so and keeps your changes; Done again saves them', async ({
    page,
    isMobile,
  }) => {
    await openRoom(page);
    await enter(page);
    await moveChest(page, isMobile);
    const fail = await holdSave(page, 500);
    await button(page, 'Done').click();
    await expect(button(page, 'Saving…')).toBeDisabled();
    await expect(button(page, 'Cancel')).toBeDisabled();
    fail();
    await expect(said(page, 'Couldn’t save your room. Try again in a moment.')).toBeVisible();
    // Done was off while it saved: the keyboard is back on it.
    await expect(button(page, 'Done')).toBeFocused();
    await expect(editing(page)).toBeVisible();
    await stands(page, 'home:chest', [6, 6]);
    expect((await done(page)).p_layout.pieces).toContainEqual(MOVED);
    await page.reload();
    await arrived(page);
    await stands(page, 'home:chest', [6, 6]);
  });

  test('leaving while a save is on its way and coming back at once shows the saved room', async ({
    page,
    isMobile,
  }) => {
    await openRoom(page);
    await enter(page);
    await moveChest(page, isMobile);
    const answer = await holdSave(page);
    await button(page, 'Done').click();
    await expect(button(page, 'Saving…')).toBeVisible();
    await leaveWhileSaving(page);
    // Answered beside the room’s own read, which by then has gone out, if it doesn’t wait.
    const beside = page.waitForResponse('**/rpc/my_home_held');
    await page.goBack();
    await beside;
    answer();
    await arrived(page);
    await stands(page, 'home:chest', [6, 6]);
  });

  test('a save that hangs doesn’t hold the doors for good: it says to reload, and lands later (#1283)', async ({
    page,
    isMobile,
  }) => {
    await page.clock.install();
    await openRoom(page);
    await enter(page);
    await moveChest(page, isMobile);
    const answer = await holdSave(page);
    await button(page, 'Done').click();
    await expect(button(page, 'Saving…')).toBeVisible();
    await leaveWhileSaving(page);
    await page.goBack();
    await expect(page.getByText('Opening the doors…')).toBeVisible();
    await page.clock.runFor(10_000);
    const stuck = page.getByRole('alert').filter({ hasText: 'may not be saved yet' });
    await expect(stuck).toContainText('Check your connection, then reload to see what was saved.');
    await expect(button(page, 'Decorate')).toHaveCount(0);
    const landed = page.waitForResponse('**/rpc/save_home');
    answer();
    await landed;
    await stuck.getByRole('button', { name: 'Reload' }).click();
    await arrived(page);
    await stands(page, 'home:chest', [6, 6]);
  });

  test('a room saved before, that the new rule wouldn’t take, opens and says what to move', async ({
    page,
    isMobile,
  }) => {
    // The chair, cushion and plant close in the one square the lantern is now used from: the
    // first free one of its row, out from the left wall (the-home.md §3).
    const walled: Layout = {
      ...STARTER,
      pieces: [
        ...STARTER.pieces.map((p) => (p.id === 'home:cupboard' ? at(p.id, 11, 0, 'left') : p)),
        at('home-chair', 3, 0),
        at('home-cushion', 4, 1),
        at('home-plant', 3, 2),
      ],
    };
    const sent = saves(page);
    await openRoom(page, { home: walled, owned: ['home-chair', 'home-cushion', 'home-plant'] });
    await stands(page, 'home:cupboard', [11, 0]);
    await stands(page, 'home-cushion', [4, 1]);
    await hangs(page, 'home:lantern', 1);
    await enter(page);
    const noWay = 'There’s no way to the lantern now. Move it, or what stands in front of it.';
    await expect(said(page, noWay)).toBeVisible();
    await button(page, 'Done').click();
    await expect(said(page, 'That would block the way to the lantern.')).toBeVisible();
    await expect(editing(page)).toBeVisible();
    expect(sent).toEqual([]);
    // Another piece still moves meanwhile, or two blocked spots would hold each other shut.
    await lift(page, isMobile, walled, 'home:cupboard');
    // Nothing is crossed out where it may be set down.
    await keyTo(page, [15, 10]);
    await page.keyboard.press('ArrowDown');
    await expect(scene(page).locator('[data-refused]')).toHaveCount(0);
    await tapCell(page, isMobile, [15, 11]);
    await expect(said(page, `Set down the cupboard. ${noWay}`)).toBeVisible();
    await lift(page, isMobile, walled, 'home-plant');
    await button(page, 'Put it back').click();
    await diamond(page, [4, 1]).press('Enter');
    await button(page, 'Store the cushion').click();
    const { pieces } = (await done(page)).p_layout;
    expect(pieces).not.toContainEqual(expect.objectContaining({ id: 'home-cushion' }));
    expect(pieces).toContainEqual(expect.objectContaining({ id: 'home:cupboard', facing: 'left' }));
  });

  test('after a save, on its way or landed, up and down show the new room and roof', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await openRoom(page, { roof: ROOF_STARTER, owned: ['home-plant'] });
    const climb = async (name: string, to: 'home' | 'roof') => {
      await button(page, name).click();
      await expect(scene(page)).toHaveAttribute('data-room', to);
      await expect(page.locator('.corner__loading')).toHaveCount(0);
      // Pressed again this soon, the stairs would take it for a double tap’s second.
      await aMoment(page);
    };
    await enter(page);
    await moveChest(page, isMobile);
    let answer = await holdSave(page);
    await button(page, 'Done').click();
    // Decorate stays open until the server has it: no stairs to leave by.
    await expect(button(page, 'Saving…')).toBeVisible();
    await expect(button(page, 'Up to the roof')).toBeHidden();
    answer();
    await expect(button(page, 'Decorate')).toBeVisible();
    await climb('Up to the roof', 'roof');
    await climb('Down to your room', 'home');
    await stands(page, 'home:chest', [6, 6]);

    await climb('Up to the roof', 'roof');
    await enter(page, 'roof');
    await button(page, 'Pick up the plant').click();
    await tapCell(page, isMobile, [6, 2]);
    await expect(said(page, 'Set down the plant.')).toBeVisible();
    answer = await holdSave(page);
    await button(page, 'Done').click();
    await expect(button(page, 'Saving…')).toBeVisible();
    await expect(button(page, 'Down to your room')).toBeHidden();
    answer();
    await expect(button(page, 'Decorate')).toBeVisible();
    await climb('Down to your room', 'home');
    await climb('Up to the roof', 'roof');
    await stands(page, 'home-plant', [6, 2]);
    const roofSave = JSON.parse(sent.at(-1) ?? '{}') as { p_room: string; p_layout: Layout };
    expect(roofSave.p_room).toBe('roof');
    expect(roofSave.p_layout.pieces).toEqual([
      expect.objectContaining({ id: 'home-plant', at: [6, 2] }),
    ]);
    await page.goto('/house#roof');
    await expect(scene(page)).toHaveAttribute('data-room', 'roof');
    await stands(page, 'home-plant', [6, 2]);
  });

  test('Decorate waits for the roof to be read, then saves the room', async ({ page }) => {
    await signedIn(page, [], [], null, [], { roof: ROOF_STARTER });
    let answer = () => {};
    const held = new Promise<void>((go) => (answer = go));
    await page.route('**/rest/v1/rpc/my_home', async (route) => {
      if (route.request().postData()?.includes('roof')) await held;
      await route.fallback();
    });
    await page.goto('/house');
    await arrived(page);
    await expect(button(page, 'Decorate')).toHaveCount(0);
    answer();
    await enter(page);
    await diamond(page, [9, 3]).press('Enter');
    await button(page, 'Store the travel chest').click();
    expect((await done(page)).p_room).toBe('home');
    await expect(scene(page)).toHaveAttribute('data-room', 'home');
  });

  test('while the roof can’t be read, what may stand up there isn’t offered downstairs', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], {
      owned: ['home-chair'],
      roof: { ...ROOF_STARTER, pieces: [at('home-chair', 6, 2)] },
    });
    await unreadable(page, 'roof');
    await page.goto('/house');
    await arrived(page);
    await enter(page);
    await expect(region(page).getByRole('heading', { name: 'In the tray' })).toBeVisible();
    await expect(button(page, 'Pick up the chair')).toHaveCount(0);
    // A starter piece never goes up, so it is still offered.
    await diamond(page, [9, 3]).press('Enter');
    await button(page, 'Store the travel chest').click();
    await expect(button(page, 'Pick up the travel chest')).toBeVisible();
    const { pieces } = (await done(page)).p_layout;
    expect(pieces).not.toContainEqual(expect.objectContaining({ id: 'home-chair' }));
    expect(pieces).not.toContainEqual(expect.objectContaining({ id: 'home:chest' }));
  });

  // Done would save the new, bare roof in place of the room's changes.
  test('a roof that opens while you decorate: Done saves the room, and says so once', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], {
      gems: 20,
      owned: ['wallpaper-zellige', 'floor-dark-oak'],
    });
    let answer = () => {};
    const held = new Promise<void>((go) => (answer = go));
    await page.route('**/rest/v1/rpc/open_roof', async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto('/house');
    await arrived(page);
    await button(page, 'The roof…').click();
    await button(page, 'Open the roof for 15 gems').click();
    await enter(page);
    await diamond(page, [9, 3]).press('Enter');
    await button(page, 'Store the travel chest').click();
    await page.getByLabel('Wallpaper').selectOption({ label: 'Zellige tiles' });
    await page.getByLabel('Floor').selectOption({ label: 'Dark oak floor' });
    const read = page.waitForResponse('**/rest/v1/rpc/my_home');
    answer();
    await (await read).finished();
    const added = await wordsAsAdded(page, '.corner__said');
    const body = await done(page);
    expect(body.p_room).toBe('home');
    expect([body.p_layout.wallpaper, body.p_layout.floor]).toEqual(['zellige', 'dark-oak']);
    expect(body.p_layout.pieces).not.toContainEqual(expect.objectContaining({ id: 'home:chest' }));
    await expect(button(page, 'Up to the roof')).toBeVisible();
    // What came during the round is said after it, beside what Done has to say.
    const line = said(page, 'Your room is cozier');
    await expect(line).toHaveText(
      'Your room is cozier: Settling in. The roof is yours. Decorate it with anything you own.',
    );
    await expect(line).toHaveCount(1);
    // Put in once the line is on the page, or a screen reader doesn't say it.
    expect(await added()).toEqual(['']);
    await button(page, 'Up to the roof').click();
    await expect(scene(page)).toHaveAttribute('data-room', 'roof');
    await aMoment(page);
    await button(page, 'Down to your room').click();
    await expect(scene(page)).toHaveAttribute('data-room', 'home');
    await expect(line).toHaveCount(0);
  });

  test('setting out something new makes the room cozier, for good (#470)', async ({ page }) => {
    await signedIn(page, [], [], null, [], { owned: ['wallpaper-zellige', 'floor-dark-oak'] });
    // A roof that can’t be read is still so after a round, and is said after what Done says.
    await unreadable(page, 'roof');
    await page.goto('/house');
    await arrived(page);
    await expect(said(page, 'Couldn’t read your roof.')).toBeVisible();
    await enter(page);
    await page.getByLabel('Wallpaper').selectOption({ label: 'Zellige tiles' });
    await page.getByLabel('Floor').selectOption({ label: 'Dark oak floor' });
    await done(page);
    await expect(said(page, 'Your room is cozier')).toHaveText(
      'Your room is cozier: Settling in. Couldn’t read your roof. Try again in a moment.',
    );
    await expect(cozy(page)).toHaveText(
      'Coziness: Settling in · 1 more new thing to set out for Lived in',
    );
    // Back to the room's own walls and floor: the coziness stays.
    await enter(page);
    await page.getByLabel('Wallpaper').selectOption({ index: 0 });
    await page.getByLabel('Floor').selectOption({ index: 0 });
    await done(page);
    await page.reload();
    await arrived(page);
    await expect(cozy(page)).toHaveText(/^Coziness: Settling in/);
  });
});
