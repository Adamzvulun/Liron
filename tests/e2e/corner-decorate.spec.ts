import { friendCard } from './fake-supabase.ts';
import type { Locator, Page } from '@playwright/test';
import { COLS, floorPoint, ROWS } from '../../src/core/home/corner/grid.ts';
import {
  FURNITURE_PIECES,
  ROOF_STARTER,
  STARTER,
  type Layout,
  type Placed,
} from '../../src/core/home/layout.ts';
import {
  at,
  BARE,
  DEFS,
  hung,
  scene,
  piece,
  diamonds,
  lineInSight,
  button,
  region,
  said,
  holding,
  editing,
  saves,
  stands,
  hangs,
  show,
  tapCell,
  pointOn,
  lift,
  tabTo,
  keyTo,
  focusKept,
  focusSensible,
  axe,
  linesSaid,
  aMoment,
  steppedBack,
} from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { signedIn, type Extras } from './fake-supabase.ts';

// Decorating Your House from the corner (#1025): Decorate on a floor of diamonds,
// COLS × ROWS. Done saves (#1029), and nothing is sent before it. Each diamond is a
// <button data-cell="col,row"> (as the walk has data-at and data-piece); its words aren't pinned.

const OWNED = FURNITURE_PIECES.map((d) => d.id);

const plus = (...pieces: Placed[]): Layout => ({
  ...STARTER,
  pieces: [...STARTER.pieces, ...pieces],
});

const bare = (...pieces: Placed[]): Layout => ({ ...BARE, pieces: [...BARE.pieces, ...pieces] });
const CHAIR = bare(at('home-chair', 2, 6));

/** What each save sent, read back. */
const bodies = (sent: string[]) =>
  sent.map((s) => JSON.parse(s) as { p_room: string; p_layout: Layout });

/** The room is all in: every piece this build knows. */
async function furnished(page: Page, layout: Layout) {
  await expect(scene(page).locator('image[data-piece]')).toHaveCount(
    layout.pieces.filter((p) => DEFS.has(p.id)).length,
  );
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  for (const p of layout.pieces) await expect(piece(page, p.id)).toBeVisible();
}

async function open(page: Page, layout: Layout = STARTER, extras: Extras = {}) {
  await signedIn(page, [], [], null, [], { owned: OWNED, home: layout, ...extras });
  await page.goto('/house?view=corner');
  await furnished(page, layout);
}

async function enter(page: Page) {
  const start = button(page, 'Decorate');
  await expect(start).toBeVisible();
  await start.click();
  await expect(editing(page)).toBeVisible();
  await expect(diamonds(page)).toHaveCount(COLS * ROWS);
}

/** Straight in, where the way in isn't what's tested: then every picture must decode. */
async function decorate(page: Page, layout: Layout = STARTER, extras: Extras = {}) {
  await signedIn(page, [], [], null, [], { owned: OWNED, home: layout, ...extras });
  await page.goto('/house?view=corner');
  // It waits for the button, which comes once the room and the roof are read.
  await button(page, 'Decorate').click();
  await expect(diamonds(page)).toHaveCount(COLS * ROWS);
  const pictures = scene(page).locator('image[data-piece]');
  await expect(pictures).toHaveCount(layout.pieces.filter((p) => DEFS.has(p.id)).length);
  for (const p of layout.pieces) await expect(piece(page, p.id)).toBeVisible();
  await scene(page).evaluate((svg) =>
    Promise.all(
      [...svg.querySelectorAll('image')].map((el) => {
        const image = new Image();
        image.src = el.getAttribute('href') ?? '';
        return image.decode();
      }),
    ),
  );
}

test.describe('the way in and back', () => {
  test('Decorate’s Done and Cancel bring you back, again and again', async ({ page }) => {
    const sent = saves(page);
    await open(page);
    await expect(diamonds(page)).toHaveCount(0);
    for (const leave of ['Done', 'Cancel', 'Done']) {
      // Decorate lies where Done was, on a wide screen: pressed this soon it’s the same tap.
      await aMoment(page);
      await enter(page);
      await focusKept(page);
      await expect(region(page).getByRole('heading', { name: 'In the tray' })).toBeVisible();
      // While decorating the room is for moving things, not using them.
      await expect(button(page, 'In this room')).toBeHidden();
      await button(page, leave).click();
      await expect(diamonds(page)).toHaveCount(0);
      await expect(editing(page)).toHaveCount(0);
      await expect(region(page)).toHaveCount(0);
      await expect(button(page, 'Decorate')).toBeFocused();
      await expect(button(page, 'In this room')).toBeVisible();
    }
    // Each Done sends the room as it stands, here unchanged; Cancel sends nothing.
    const unchanged = { p_room: 'home', p_layout: STARTER };
    expect(bodies(sent)).toEqual([unchanged, unchanged]);
  });

  test('leaving by Cancel, the way back or a reload keeps the room as saved', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await decorate(page);
    const moveChest = async () => {
      await lift(page, isMobile, STARTER, 'home:chest');
      await tapCell(page, isMobile, [6, 7]);
      await expect(said(page, 'Set down the travel chest.')).toBeVisible();
      await stands(page, 'home:chest', [6, 6]);
    };
    await moveChest();
    await button(page, 'Cancel').click();
    await stands(page, 'home:chest', [9, 3]);
    await aMoment(page);
    await enter(page);
    await moveChest();
    const toSquare = page.getByRole('link', { name: '← Back to the square' });
    // With changes, the first press stays and says so (#1387); by key the second, as a click on
    // the same spot this soon is a double tap’s.
    await toSquare.click();
    await expect(page.locator('.deco__say')).toContainText('Your changes aren’t saved.');
    await toSquare.press('Enter');
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await furnished(page, STARTER);
    await expect(editing(page)).toHaveCount(0);
    await stands(page, 'home:chest', [9, 3]);
    await enter(page);
    await moveChest();
    await page.reload();
    await furnished(page, STARTER);
    await expect(editing(page)).toHaveCount(0);
    await stands(page, 'home:chest', [9, 3]);
    expect(sent).toEqual([]);
  });

  test('Done saves the changed room, which is there when you come back', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await decorate(page);
    await lift(page, isMobile, STARTER, 'home:chest');
    await tapCell(page, isMobile, [6, 7]);
    await button(page, 'Done').click();
    await expect(diamonds(page)).toHaveCount(0);
    await stands(page, 'home:chest', [6, 6]);
    // Still there on looking in again, and after a Cancel of that look.
    await enter(page);
    await button(page, 'Cancel').click();
    await stands(page, 'home:chest', [6, 6]);
    await page.getByRole('link', { name: '← Back to the square' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await furnished(page, STARTER);
    await stands(page, 'home:chest', [6, 6]);
    // The one Done: the Cancel after it sent nothing.
    expect(bodies(sent)).toHaveLength(1);
    expect(bodies(sent)[0]?.p_layout.pieces).toContainEqual(
      expect.objectContaining({ id: 'home:chest', at: [6, 6] }),
    );
  });

  test('a room that couldn’t be read isn’t offered for decorating, and says so', async ({
    page,
  }) => {
    await signedIn(page);
    await page.route('**/rest/v1/rpc/my_home', (route) => route.fulfill({ status: 500, json: {} }));
    await page.goto('/house?view=corner');
    await expect(page.getByRole('alert')).toContainText(
      'Your room couldn’t be loaded, so it can’t be decorated now. Try again later. Reload',
    );
    await expect(button(page, 'Decorate')).toHaveCount(0);
  });
});

// The larger house and roof (#1294).
test.describe('the larger floor', () => {
  // Rooms saved before are all a player has: 12 × 5, to its far squares and every wall.
  test('a room and a roof saved before open with each piece where it was, and save again', async ({
    page,
  }) => {
    // The starter's pieces already take all six wall places.
    const home = plus(at('home-chair', 11, 4, 'left'));
    const roof: Layout = {
      ...ROOF_STARTER,
      pieces: [
        at('home-plant', 11, 0),
        at('home-cushion', 11, 4),
        at('home-bench', 4, 0),
        hung('home-clock', 5),
      ],
    };
    const saved = [...home.pieces, ...roof.pieces];
    await signedIn(page, [], [], null, [], {
      owned: [...saved.map((p) => p.id), 'home-table', 'home-stove'],
      home,
      roof,
    });
    const sent = saves(page);
    const asSaved = async (pieces: Placed[]) => {
      for (const p of pieces)
        if ('at' in p) await stands(page, p.id, p.at);
        else await hangs(page, p.id, p.slot);
    };
    // The corner view first: nothing moved.
    await page.goto('/house?view=corner');
    await furnished(page, home);
    await asSaved(home.pieces);
    await button(page, 'Up to the roof').click();
    await furnished(page, roof);
    await asSaved(roof.pieces);
    // Decorate saves them again: what was there goes back as it was, with the new piece.
    for (const [where, layout, add] of [
      ['roof', roof, 'stove'],
      ['room', home, 'table'],
    ] as const) {
      await page.goto('/favicon.svg');
      await page.goto(where === 'roof' ? '/house#roof' : '/house');
      await furnished(page, layout);
      await button(page, 'Decorate').click();
      await button(page, `Pick up the ${add}`).click();
      // The first arrow puts it on the floor.
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
      await expect(said(page, `Set down the ${add}.`)).toBeVisible();
      const request = page.waitForRequest('**/rpc/save_home');
      await button(page, 'Done').click();
      const body = (await request).postDataJSON() as { p_room: string; p_layout: Layout };
      expect(body.p_room).toBe(where === 'roof' ? 'roof' : 'home');
      expect(body.p_layout.pieces).toHaveLength(layout.pieces.length + 1);
      expect(body.p_layout.pieces).toEqual(expect.arrayContaining(layout.pieces));
      // Closed, its step back is taken: leaving before that can abort the next page.
      await expect(button(page, 'Decorate')).toBeVisible();
    }
    expect(sent).toHaveLength(2);
  });
});

test.describe('by tap', () => {
  test(
    'move: tap the drawing, then a diamond anywhere on the floor',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      const sent = saves(page);
      await decorate(page);
      await lift(page, isMobile, STARTER, 'home:chest');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await focusKept(page);
      await tapCell(page, isMobile, [6, 7]);
      await expect(said(page, 'Set down the travel chest.')).toBeVisible();
      await focusKept(page);
      await stands(page, 'home:chest', [6, 6]);
      // Again, to the front corner: the chest keeps on the floor.
      const moved = STARTER.pieces.map((p) => (p.id === 'home:chest' ? at(p.id, 6, 6) : p));
      await lift(page, isMobile, { ...STARTER, pieces: moved }, 'home:chest');
      await tapCell(page, isMobile, [COLS - 1, ROWS - 1]);
      await expect(said(page, 'Set down the travel chest.')).toBeVisible();
      await stands(page, 'home:chest', [COLS - 2, ROWS - 2]);
      await expect(piece(page, 'home:chest')).toHaveCount(1);
      expect(sent).toEqual([]);
    },
  );

  test('turn: four ways, kept when moved; a piece that can’t turn offers no Turn', async ({
    page,
    isMobile,
  }) => {
    await decorate(page, CHAIR);
    await lift(page, isMobile, CHAIR, 'home-chair');
    const turn = button(page, 'Turn the chair');
    for (const way of ['facing right', 'facing the wall', 'facing left', 'facing the room']) {
      await turn.click();
      await expect(said(page, `The chair, ${way}.`)).toBeVisible();
      await expect(turn).toBeFocused();
    }
    await turn.click();
    await tapCell(page, isMobile, [4, 7]);
    await expect(said(page, 'Set down the chair.')).toBeVisible();
    await stands(page, 'home-chair', [4, 7], 'to-right');
    await lift(page, isMobile, BARE, 'home:desk');
    await expect(page.getByRole('button', { name: /^Turn/ })).toHaveCount(0);
  });

  test('put away, and place again from the tray; a panel piece stays in the room', async ({
    page,
    isMobile,
  }) => {
    await decorate(page);
    await lift(page, isMobile, STARTER, 'home:chest');
    await button(page, 'Store the travel chest').click();
    await expect(said(page, 'Stored the travel chest in the tray.')).toBeVisible();
    await expect(piece(page, 'home:chest')).toHaveCount(0);
    await focusKept(page);
    await button(page, 'Pick up the travel chest').click();
    await expect(said(page, holding('travel chest'))).toBeVisible();
    await focusKept(page);
    // Changed their mind, then took it out again.
    await button(page, 'Put it back').click();
    await expect(said(page, 'The travel chest is back in the tray.')).toBeVisible();
    await focusKept(page);
    await button(page, 'Pick up the travel chest').click();
    await tapCell(page, isMobile, [3, 7]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await stands(page, 'home:chest', [3, 6]);
    await expect(button(page, 'Pick up the travel chest')).toHaveCount(0);
    await lift(page, isMobile, STARTER, 'home:cupboard');
    await expect(page.getByRole('button', { name: /^Store/ })).toHaveCount(0);
  });

  test('hang: a wall piece goes where the diamond under the wall place is tapped', async ({
    page,
    isMobile,
  }) => {
    await decorate(page);
    await lift(page, isMobile, STARTER, 'home:picture');
    await button(page, 'Store the picture').click();
    await lift(page, isMobile, STARTER, 'home:lantern');
    // Its button on the wall is gone from under the finger: the focus is still on something.
    await focusKept(page);
    // Out on the floor there is no wall above: it stays held.
    await tapCell(page, isMobile, [6, 7]);
    await expect(button(page, 'Put it back')).toBeVisible();
    await tapCell(page, isMobile, [0, 2]);
    await expect(said(page, 'Set down the lantern.')).toBeVisible();
    await hangs(page, 'home:lantern', 0);
  });

  test(
    'a double tap never loses or copies a piece',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      await decorate(page, CHAIR);
      const xy = await pointOn(page, isMobile, CHAIR, 'home-chair');
      if (isMobile) {
        await page.touchscreen.tap(...xy);
        await page.touchscreen.tap(...xy);
      } else await page.mouse.dblclick(...xy);
      await expect(said(page, 'chair')).toBeVisible();
      await expect(piece(page, 'home-chair')).toHaveCount(1);
      await stands(page, 'home-chair', [2, 6]);
      // Still in hand: the second tap didn’t set it down again.
      await button(page, 'Put it back').click();
      await lift(page, isMobile, CHAIR, 'home-chair');
      await button(page, 'Store the chair').dblclick();
      await expect(button(page, 'Pick up the chair')).toHaveCount(1);
      await button(page, 'Pick up the chair').dblclick();
      await tapCell(page, isMobile, [4, 7]);
      await expect(piece(page, 'home-chair')).toHaveCount(1);
      await expect(button(page, 'Pick up the chair')).toHaveCount(0);
    },
  );

  test('Done with a piece still in hand puts it back, and saves it where it stood', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await decorate(page, CHAIR);
    await lift(page, isMobile, CHAIR, 'home-chair');
    await button(page, 'Done').click();
    await expect(button(page, 'Decorate')).toBeVisible();
    await expect(piece(page, 'home-chair')).toHaveCount(1);
    await stands(page, 'home-chair', [2, 6]);
    expect(bodies(sent)).toEqual([{ p_room: 'home', p_layout: CHAIR }]);
  });

  test('a wallpaper you own shows, and Cancel takes it down again', async ({ page }) => {
    await decorate(page, STARTER, { owned: [...OWNED, 'wallpaper-zellige'] });
    const walls = (name: string) => scene(page).locator(`image[href*="walls-${name}"]`);
    await page.getByLabel('Wallpaper').selectOption({ label: 'Zellige tiles' });
    await expect(walls('zellige')).toBeVisible();
    await button(page, 'Cancel').click();
    await expect(walls('plaster')).toBeVisible();
    await expect(walls('zellige')).toHaveCount(0);
  });
});

test.describe('by keyboard alone', () => {
  test('in, move with the arrows and Enter, and out with Done', async ({ page }) => {
    const sent = saves(page);
    await open(page, CHAIR);
    await tabTo(page, button(page, 'Decorate'));
    await page.keyboard.press('Enter');
    await expect(editing(page)).toBeVisible();
    await focusKept(page);
    await keyTo(page, [2, 6]);
    await page.keyboard.press('Enter');
    await expect(said(page, holding('chair'))).toBeVisible();
    await focusKept(page);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the chair.')).toBeVisible();
    await focusKept(page);
    await stands(page, 'home-chair', [4, 6]);
    await tabTo(page, button(page, 'Done'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Decorate')).toBeFocused();
    expect(bodies(sent)).toHaveLength(1);
    expect(bodies(sent)[0]?.p_layout.pieces).toContainEqual(
      expect.objectContaining({ id: 'home-chair', at: [4, 6] }),
    );
  });
});

test.describe('refused, and why', () => {
  /** The cushion in the front corner has one free neighbor left, the square behind it. */
  const layout = plus(
    at('home-cushion', COLS - 1, ROWS - 1),
    at('home-chair', COLS - 2, ROWS - 1, 'left'),
  );

  test('on a piece, on the door, on a rug, on the wall, and cutting a piece off', async ({
    page,
    isMobile,
  }) => {
    await decorate(page, layout);
    const stillHeld = () => expect(button(page, 'Put it back')).toBeVisible();

    await lift(page, isMobile, layout, 'home:chest');
    await tapCell(page, isMobile, [1, 3]);
    await expect(said(page, 'The travel chest would stand on the bed.')).toBeVisible();
    await stillHeld();
    // Twice over: the same answer, and still in hand.
    await tapCell(page, isMobile, [1, 3]);
    await expect(said(page, 'The travel chest would stand on the bed.')).toBeVisible();
    await button(page, 'Put it back').click();
    await expect(said(page, 'Put the travel chest back.')).toBeVisible();
    await stands(page, 'home:chest', [9, 3]);

    await button(page, 'Pick up the plant').click();
    await tapCell(page, isMobile, [0, 4]);
    await expect(said(page, 'That would block the door.')).toBeVisible();
    await stillHeld();
    await tapCell(page, isMobile, [COLS - 1, ROWS - 2]);
    await expect(said(page, 'That would block the way to the cushion.')).toBeVisible();
    await stillHeld();
    await tapCell(page, isMobile, [6, 7]);
    await expect(said(page, 'Set down the plant.')).toBeVisible();

    await button(page, 'Pick up the kilim').click();
    await tapCell(page, isMobile, [5, 3]);
    await expect(said(page, 'The kilim would stand on the rug.')).toBeVisible();
    await button(page, 'Put it back').click();

    await lift(page, isMobile, layout, 'home:lantern');
    await tapCell(page, isMobile, [10, 0]);
    await expect(said(page, 'The shelf already hangs there.')).toBeVisible();
    await stillHeld();
    await axe(page);
  });
});

test.describe('the diamonds', () => {
  test(
    'on a phone, a finger moves the view to every corner, and keeps what it holds',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      test.skip(!isMobile, 'a touch screen only');
      await page.setViewportSize({ width: 360, height: 640 });
      await decorate(page, BARE);
      await button(page, 'Pick up the plant').tap();
      for (const corner of [
        [COLS - 1, ROWS - 1],
        [COLS - 1, 0],
        [0, ROWS - 1],
        [0, 0],
      ] as const) {
        await show(page, true, floorPoint(corner[0] + 0.5, corner[1] + 0.5));
        // Looking round is not setting down.
        await expect(button(page, 'Put it back')).toBeVisible();
        await expect(said(page, 'Set down')).toHaveCount(0);
      }
      await tapCell(page, true, [0, ROWS - 1]);
      await expect(said(page, 'Set down the plant.')).toBeVisible();
      await stands(page, 'home-plant', [0, ROWS - 1]);
    },
  );

  test(
    'at 640 × 360 the tray and buttons are in reach, and floor is left to tap',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      test.skip(!isMobile, 'a phone’s screens');
      await page.setViewportSize({ width: 640, height: 360 });
      await decorate(page, CHAIR);
      await lift(page, true, CHAIR, 'home-chair');
      for (const name of [
        'Turn the chair',
        'Store the chair',
        'Put it back',
        'Done',
        'Cancel',
        'Pick up the plant',
      ]) {
        const b = button(page, name);
        await b.scrollIntoViewIfNeeded();
        await expect(b).toBeInViewport({ ratio: 1 });
        const box = await b.boundingBox();
        expect(box?.height, name).toBeGreaterThanOrEqual(24);
        await b.click({ trial: true });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        640,
      );
      await tapCell(page, true, [4, 7]);
      await expect(said(page, 'Set down the chair.')).toBeVisible();
    },
  );

  test('passes axe, with nothing held and with a piece in hand', async ({ page, isMobile }) => {
    await decorate(page, CHAIR);
    await axe(page);
    await lift(page, isMobile, CHAIR, 'home-chair');
    await axe(page);
  });
});

test.describe('what the review found', () => {
  test('by keyboard the wall places are named buttons, one with the focus from the start', async ({
    page,
  }) => {
    await decorate(page, BARE);
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(said(page, holding('clock'))).toBeVisible();
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await axe(page);
    // Taken: it says by what, and stays in hand.
    await expect(button(page, 'Left wall, place 2: the lantern hangs here')).toHaveCount(1);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(said(page, 'The lantern already hangs there.')).toBeVisible();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await focusSensible(page);
    await hangs(page, 'home-clock', 0);
    await expect(page.getByRole('button', { name: /^Left wall/ })).toHaveCount(0);
  });

  // Held by a back square, a press on the focused diamond would put the piece's front row there.
  test('Enter twice on a refused spot leaves the travel chest where it is', async ({ page }) => {
    const REFUSED = 'The travel chest would stand on the bed.';
    await decorate(page);
    await keyTo(page, [9, 3]);
    await page.keyboard.press('Enter');
    await expect(said(page, holding('travel chest'))).toBeVisible();
    for (const key of Array<string>(7).fill('ArrowLeft')) await page.keyboard.press(key);
    const heard = await linesSaid(page, '.deco__say');
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press('Enter');
      await expect(said(page, REFUSED)).toBeVisible();
      // Put in afresh each time, or a screen reader says nothing the second time (#1387).
      await expect
        .poll(async () => (await heard()).filter((l) => l.includes(REFUSED)))
        .toHaveLength(i + 1);
      await expect(button(page, 'Put it back')).toBeVisible();
      await stands(page, 'home:chest', [2, 3]);
    }
    await page.keyboard.press('ArrowRight');
    await stands(page, 'home:chest', [3, 3]);
  });
});

test.describe('the lines', () => {
  test('at 320 × 568 and 200% text, a held wall piece’s line is seen whole', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await decorate(page, BARE);
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await button(page, 'Pick up the Crossing banner').click();
    await lineInSight(page, 'Holding the Crossing banner.');
    for (const name of ['Done', 'Cancel', 'Store the Crossing banner', 'Put it back']) {
      await button(page, name).scrollIntoViewIfNeeded();
      await expect(button(page, name)).toBeInViewport({ ratio: 1 });
      await button(page, name).click({ trial: true });
    }
    // The room keeps its share of the screen.
    expect((await editing(page).boundingBox())?.height).toBeGreaterThan(568 * 0.3);
  });
});

// What a screen reader is told in Decorate (#1387). The lines in sight stay as they were.
test.describe('Decorate, heard', () => {
  /** Too small to be seen: it, or something that holds it. */
  const unseen = (of: Locator) =>
    of.evaluate((el) => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const { width, height } = e.getBoundingClientRect();
        if (width <= 1 && height <= 1) return true;
      }
      return false;
    });
  const times = (heard: () => Promise<string[]>, words: string) => async () =>
    (await heard()).filter((l) => l.includes(words)).length;

  test('an arrow with a piece in hand says whether it fits there, each square', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'no keyboard on the phone');
    await decorate(page, CHAIR);
    await keyTo(page, [2, 6]);
    await page.keyboard.press('Enter');
    await expect(said(page, holding('chair'))).toBeVisible();
    const heard = await linesSaid(page, '.deco__say');
    const fits = times(heard, 'It fits here.');
    await page.keyboard.press('ArrowRight');
    await expect.poll(fits).toBe(1);
    await page.keyboard.press('ArrowRight');
    await expect.poll(fits).toBe(2);
    // Heard, not seen: the line in sight is the holding one.
    await expect(said(page, holding('chair'))).toBeVisible();
    expect(await unseen(page.locator('.deco__say').getByText('It fits here.'))).toBe(true);
    // Round to the door: the last step is the one that doesn’t fit.
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await stands(page, 'home-chair', [0, 4]);
    await expect.poll(async () => (await heard()).at(-1)).toContain('That would block the door.');
    const before = await fits();
    await page.keyboard.press('ArrowDown');
    await expect.poll(fits).toBe(before + 1);
  });

  test('a piece set down is followed by where it went, out of sight', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'the same on both');
    await decorate(page, CHAIR);
    const line = page.locator('.deco__say');
    await keyTo(page, [2, 6]);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(line).toHaveText(/^Set down the chair\.\s*Column 4, row 7/);
    expect(await unseen(line.getByText(/Column 4, row 7/))).toBe(true);
    await expect(line.getByText('Set down the chair.')).toBeVisible();
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(line).toHaveText(/^Set down the clock\.\s*Left wall, place 1/);
  });
});

// The browser’s Back in Decorate, and a save that fails once you have left (#1387).
test.describe('Back from Decorate', () => {
  const toSquare = (page: Page) => page.getByRole('link', { name: '← Back to the square' });

  const UNSAVED =
    'Your changes aren’t saved. Press Done to keep them, or go back again to leave without them.';
  const LOST = (word: string) => `Your last changes to the ${word} couldn’t be saved.`;
  const SQUARE = /\/$/;
  const HOUSE = /\/house\?view=corner$/;

  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'the same on both');
  });

  /** From the square into the house, so there is a page before it, then into Decorate. */
  async function fromSquare(page: Page) {
    await signedIn(page, [], [], null, [], { owned: OWNED, home: STARTER });
    await page.goto('/');
    await page.goto('/house?view=corner');
    await furnished(page, STARTER);
    await enter(page);
  }
  async function closed(page: Page) {
    await expect(button(page, 'Decorate')).toBeVisible();
    await expect(region(page)).toHaveCount(0);
    await expect(diamonds(page)).toHaveCount(0);
    await expect(page).toHaveURL(HOUSE);
  }
  async function moveChest(page: Page) {
    await lift(page, true, STARTER, 'home:chest');
    await tapCell(page, true, [6, 7]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
  }
  async function setOutChair(page: Page) {
    await button(page, 'Pick up the chair').click();
    await tapCell(page, true, [3, 7]);
    await expect(said(page, 'Set down the chair.')).toBeVisible();
  }
  async function warned(page: Page) {
    await page.goBack();
    await expect(page.locator('.deco__say')).toHaveText(UNSAVED);
    await steppedBack(page);
    await lineInSight(page, UNSAVED);
    await expect(diamonds(page)).toHaveCount(COLS * ROWS);
    await expect(page).toHaveURL(HOUSE);
  }

  test(
    'with changes, Back stays and says so, asks again after another, then leaves them',
    { tag: '@phone' },
    async ({ page }) => {
      const sent = saves(page);
      await fromSquare(page);
      await moveChest(page);
      await warned(page);
      await stands(page, 'home:chest', [6, 6]);
      await setOutChair(page);
      await warned(page);
      await page.goBack();
      await closed(page);
      await stands(page, 'home:chest', [9, 3]);
      await expect(piece(page, 'home-chair')).toHaveCount(0);
      expect(sent).toEqual([]);
      await page.goBack();
      await expect(page).toHaveURL(SQUARE);
    },
  );

  /** Holds the save until the returned function answers it. */
  async function holdSave(page: Page) {
    let answer: (ok: boolean) => void = () => {};
    const held = new Promise<boolean>((done) => (answer = done));
    await page.route('**/rest/v1/rpc/save_home', async (route) => {
      if (await held) await route.fallback();
      else await route.fulfill({ status: 500, json: { message: 'boom' } });
    });
    return async (ok: boolean) => {
      const done = page.waitForResponse('**/rest/v1/rpc/save_home');
      answer(ok);
      await (await done).finished();
    };
  }

  test(
    'a second Back while “Saving…” shows the room, and the save goes on, failing',
    { tag: '@phone' },
    async ({ page }) => {
      await fromSquare(page);
      await moveChest(page);
      const answer = await holdSave(page);
      await button(page, 'Done').click();
      await page.goBack();
      await expect(page.locator('.deco__say')).toContainText('is still being saved');
      await steppedBack(page);
      await page.goBack();
      await closed(page);
      // Not over a room about to change.
      await button(page, 'Decorate').click();
      await expect(said(page, 'Your room is still being saved.')).toBeVisible();
      await expect(diamonds(page)).toHaveCount(0);
      await answer(false);
      // With the room on screen already, at once.
      await expect(said(page, LOST('room'))).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(SQUARE);
    },
  );

  /** The second press by key: a click on the same spot this soon is a double tap’s. */
  const again = (page: Page) => toSquare(page).press('Enter');

  test(
    'the way to the square asks once, like Back, and a double click is one press',
    { tag: '@phone' },
    async ({ page }) => {
      const sent = saves(page);
      await fromSquare(page);
      await moveChest(page);
      // Two clicks that each count as one, as WebKit sends a touch double tap (#981).
      const box = await toSquare(page).boundingBox();
      if (!box) throw new Error('no link');
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.click(x, y);
      await page.mouse.click(x, y);
      await expect(page.locator('.deco__say')).toHaveText(UNSAVED);
      await expect(diamonds(page)).toHaveCount(COLS * ROWS);
      await expect(page).toHaveURL(HOUSE);
      await again(page);
      await expect(page).toHaveURL(SQUARE);
      expect(sent).toEqual([]);
    },
  );

  const UNSURE = 'Your room may not be saved yet. Check your connection.';

  /** Done, and no answer for as long as the app waits. */
  async function unanswered(page: Page) {
    await page.clock.install();
    await fromSquare(page);
    await moveChest(page);
    const answer = await holdSave(page);
    const asked: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/rpc/save_home')) asked.push(r.postData() ?? '');
    });
    await button(page, 'Done').click();
    await expect(button(page, 'Saving…')).toBeVisible();
    await page.clock.runFor(10_000);
    await expect(page.locator('.deco__say')).toHaveText(UNSURE);
    await expect(button(page, 'Done')).toBeEnabled();
    await expect(button(page, 'Cancel')).toBeEnabled();
    return { answer, asked };
  }

  test(
    'a late answer closes nothing done since, and a second Done is sent after the first',
    { tag: '@phone' },
    async ({ page }) => {
      const { answer, asked } = await unanswered(page);
      await setOutChair(page);
      await button(page, 'Done').click();
      await expect(button(page, 'Saving…')).toBeVisible();
      expect(asked).toHaveLength(1);
      await answer(true);
      await closed(page);
      await expect.poll(() => asked.length).toBe(2);
      expect(asked[1]).toContain('home-chair');
      await expect(piece(page, 'home-chair')).toHaveCount(1);
    },
  );

  test(
    'a save that fails after you left the room is said when it next shows, once',
    { tag: '@phone' },
    async ({ page }) => {
      const show = async () => {
        await expect(button(page, 'Decorate')).toBeVisible();
        await furnished(page, STARTER);
      };
      const leaveHouse = async () => {
        await toSquare(page).click();
        await expect(page).toHaveURL(SQUARE);
      };
      // From Decorate with the save under way: the first press says so, the second leaves.
      const leaveSaving = async () => {
        await toSquare(page).click();
        await expect(page.locator('.deco__say')).toContainText('is still being saved');
        await again(page);
        await expect(page).toHaveURL(SQUARE);
      };
      const goIn = async () => {
        await show();
        await button(page, 'Decorate').click();
        await expect(diamonds(page)).toHaveCount(COLS * ROWS);
        await button(page, 'Pick up the chair').click();
        await tapCell(page, true, [6, 7]);
        await expect(said(page, 'Set down the chair.')).toBeVisible();
      };
      await page.clock.install();
      await signedIn(page, [], [], null, [], {
        owned: OWNED,
        home: STARTER,
        roof: ROOF_STARTER,
      });
      await page.goto('/house?view=corner');
      await goIn();
      const answer = await holdSave(page);
      await button(page, 'Done').click();
      await expect(button(page, 'Saving…')).toBeVisible();
      await leaveSaving();
      await answer(false);
      await page.goBack();
      await show();
      await expect(said(page, LOST('room'))).toBeVisible();
      // Once: not the next time.
      await leaveHouse();
      await page.goBack();
      await show();
      await page.clock.runFor(2_000);
      await expect(page.getByText(LOST('room'))).toHaveCount(0);
      // A failure seen in Decorate isn’t told again, and one that saves tells nothing.
      await page.unroute('**/rest/v1/rpc/save_home');
      await page.route('**/rest/v1/rpc/save_home', (route) =>
        route.fulfill({ status: 500, json: { message: 'boom' } }),
      );
      await goIn();
      await button(page, 'Done').click();
      await expect(said(page, 'Couldn’t save your room.')).toBeVisible();
      await button(page, 'Cancel').click();
      await show();
      await page.clock.runFor(2_000);
      await expect(page.getByText(LOST('room'))).toHaveCount(0);
      await page.unroute('**/rest/v1/rpc/save_home');
      await goIn();
      const saved = await holdSave(page);
      await button(page, 'Done').click();
      await leaveSaving();
      await saved(true);
      await page.goBack();
      await expect(button(page, 'Decorate')).toBeVisible();
      await page.clock.runFor(2_000);
      await expect(page.getByText(LOST('room'))).toHaveCount(0);
    },
  );
});

test('a wallpaper whose picture fails to load is hidden and said', async ({ page }) => {
  await page.route('**/assets/walls-zellige*.avif', (route) => route.abort());
  await decorate(page, BARE, { owned: [...OWNED, 'wallpaper-zellige'] });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByLabel('Wallpaper').selectOption({ label: 'Zellige tiles' });
  await expect(page.getByRole('alert')).toContainText(
    'The room’s pictures couldn’t be loaded. Check your connection. Reloading loses your changes.',
  );
  await expect(page.getByRole('alert').getByRole('button', { name: 'Reload' })).toBeVisible();
  await expect(scene(page).locator('image[visibility="hidden"]')).toHaveCount(1);
  // Still decorating: nothing was thrown away, and Cancel is the way out.
  await button(page, 'Cancel').click();
  await expect(button(page, 'In this room')).toBeVisible();
});

// What the review of #1387 found.
test.describe('a save that outlasts its Decorate', () => {
  const toSquare = (page: Page) => page.getByRole('link', { name: '← Back to the square' });

  const BASMA = '00000000-0000-0000-0000-0000000000b2';

  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'the same on both');
  });

  /** Into Decorate by the square, the chest moved, and Done with no answer yet. */
  async function sendChest(page: Page, extras: Extras = {}) {
    await signedIn(page, [], [], null, [], { owned: OWNED, home: STARTER, ...extras });
    await page.goto('/');
    await page.goto('/house?view=corner');
    await furnished(page, STARTER);
    await enter(page);
    await lift(page, true, STARTER, 'home:chest');
    await tapCell(page, true, [6, 7]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    let answer: (ok: boolean) => void = () => {};
    const held = new Promise<boolean>((done) => (answer = done));
    await page.route('**/rest/v1/rpc/save_home', async (route) => {
      if (await held) await route.fallback();
      else await route.fulfill({ status: 500, json: { message: 'boom' } });
    });
    await button(page, 'Done').click();
    await expect(button(page, 'Saving…')).toBeVisible();
    return async (ok: boolean) => {
      const done = page.waitForResponse('**/rest/v1/rpc/save_home');
      answer(ok);
      await (await done).finished();
    };
  }

  /** Back twice: the first says it is still saving. */
  async function leaveDecorate(page: Page) {
    await page.goBack();
    await expect(page.locator('.deco__say')).toContainText('is still being saved');
    await steppedBack(page);
    await page.goBack();
    await expect(button(page, 'Decorate')).toBeVisible();
  }

  test(
    'with no answer in 10 seconds, Decorate starts from what was sent',
    { tag: '@phone' },
    async ({ page }) => {
      await page.clock.install();
      await sendChest(page);
      await page.clock.runFor(10_000);
      await expect(button(page, 'Done')).toBeEnabled();
      await button(page, 'Cancel').click();
      await enter(page);
      await stands(page, 'home:chest', [6, 6]);
    },
  );

  const LOOK = 'Your new look couldn’t be saved.';
  test(
    'a lost look and a lost room are each told once, the look first',
    { tag: '@phone' },
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      const answer = await sendChest(page);
      // After signing in, or the stand-in answers first.
      let failLook = () => {};
      await page.route('**/rest/v1/profiles**', async (route) => {
        if (route.request().method() !== 'PATCH') return route.fallback();
        await new Promise<void>((done) => (failLook = done));
        await route.fulfill({ status: 500, json: { message: 'no' } });
      });
      await leaveDecorate(page);
      await button(page, 'In this room').click();
      await button(page, 'Cupboard: open the wardrobe').click();
      const panel = page.getByRole('dialog', { name: 'Wardrobe' });
      await expect(page.locator('.room-panel--opening')).toHaveCount(0);
      await panel.locator('label', { hasText: 'Curls' }).first().click();
      await panel.getByRole('button', { name: 'Save my look' }).click();
      await expect(panel.getByRole('button', { name: 'Saving…' })).toBeVisible();
      await panel.getByRole('button', { name: '← Back to the room' }).click();
      await expect(panel).toBeHidden();
      const lines = await linesSaid(page, '.corner__said');
      const line = page.locator('.corner__said');
      const fail = { look: async () => failLook(), room: () => answer(false) };
      const words = { look: LOOK, room: 'Your last changes to the room couldn’t be saved.' };
      await fail.look();
      await expect(line).toContainText(words.look);
      await fail.room();
      await expect(line).toContainText(words.room);
      await expect(line).toContainText(words.look);
      // Each is added once: a line put back is read again.
      for (const word of Object.values(words))
        expect((await lines()).filter((l) => l.includes(word))).toHaveLength(1);
      // Whole on a small phone.
      await expect(line).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: 'test-results/lost-both-look.png' });
    },
  );

  test(
    'a late answer closes nothing while a piece is in your hand',
    { tag: '@phone' },
    async ({ page }) => {
      await page.clock.install();
      const answer = await sendChest(page);
      await page.clock.runFor(10_000);
      await expect(button(page, 'Done')).toBeEnabled();
      await button(page, 'Pick up the chair').click();
      await answer(true);
      await expect(diamonds(page)).toHaveCount(COLS * ROWS);
      await expect(button(page, 'Put it back')).toBeVisible();
    },
  );

  test(
    'a lost save is told in your own room, never in a friend’s',
    { tag: '@phone' },
    async ({ page }) => {
      await page.clock.install();
      const lost = page.getByText('Your last changes to the room couldn’t be saved.');
      const answer = await sendChest(page, {
        fellowship: { friends: [friendCard(BASMA, 'Basma')] },
      });
      await toSquare(page).click();
      await expect(page.locator('.deco__say')).toContainText('is still being saved');
      await toSquare(page).press('Enter');
      await expect(page).toHaveURL(/\/$/);
      await answer(false);
      // Within the page, or the line would be forgotten.
      const go = (path: string) =>
        page.evaluate((path) => {
          history.pushState(null, '', path);
          dispatchEvent(new PopStateEvent('popstate'));
        }, path);
      await go(`/house/visit/${BASMA}`);
      await expect(page.getByRole('group', { name: /^Basma’s room/ })).toBeVisible();
      await page.clock.runFor(2_000);
      await expect(lost).toHaveCount(0);
      await go('/house?view=corner');
      await expect(button(page, 'Decorate')).toBeVisible();
      await page.clock.runFor(2_000);
      await expect(lost).toBeVisible();
    },
  );

  test(
    'a save that lands while you are at a friend’s leaves their room as it is',
    { tag: '@phone' },
    async ({ page }) => {
      const answer = await sendChest(page, {
        fellowship: { friends: [friendCard(BASMA, 'Basma')] },
      });
      await leaveDecorate(page);
      // Within the page, as the app's own links go.
      const go = (path: string) =>
        page.evaluate((path) => {
          history.pushState(null, '', path);
          dispatchEvent(new PopStateEvent('popstate'));
        }, path);
      await go(`/house/visit/${BASMA}`);
      await expect(page.getByRole('group', { name: /^Basma’s room/ })).toBeVisible();
      await stands(page, 'home:chest', [9, 3]);
      await answer(true);
      // A turn of the page after the answer, so what it would draw is drawn.
      await page.getByRole('button', { name: 'In this room', exact: true }).click();
      await stands(page, 'home:chest', [9, 3]);
      await go('/house?view=corner');
      await stands(page, 'home:chest', [6, 6]);
    },
  );
});
