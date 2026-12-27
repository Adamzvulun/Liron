import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { COLS, floorPoint, ROWS, HALF_H } from '../../src/core/home/corner/grid.ts';
import { wallPoint } from '../../src/core/home/corner/walls.ts';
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
  freePlaces,
  lineInSight,
  diamond,
  button,
  region,
  said,
  holding,
  editing,
  onWall,
  saves,
  stands,
  hangs,
  show,
  press,
  onScreen,
  tapCell,
  pointOn,
  lift,
  tabTo,
  keyTo,
  focusKept,
  focusSensible,
  axe,
  everyDiamond,
  linesSaid,
  aMoment,
  steppedBack,
} from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';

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
/** The clock on the first wall place, and the second one free. */
const HUNG: Layout = {
  ...BARE,
  pieces: [...BARE.pieces.filter((p) => p.id !== 'home:lantern'), hung('home-clock', 0)],
};

/** What each save sent, read back. */
const bodies = (sent: string[]) =>
  sent.map((s) => JSON.parse(s) as { p_room: string; p_layout: Layout });

// ---- What is on the screen ----

const ELSEWHERE =
  'The clock goes on the wall. Tap a marked place, or use the arrow keys and Enter.';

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

// ---- Where a piece is drawn ----

// ---- What a player does with a finger or a mouse ----

// ---- By keyboard alone ----

// ---- The journeys ----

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

  test('a double tap on Decorate still opens it, once', async ({ page }) => {
    await open(page);
    await expect(button(page, 'Decorate')).toBeVisible();
    await button(page, 'Decorate').dblclick();
    await expect(editing(page)).toBeVisible();
    await expect(region(page)).toHaveCount(1);
    await expect(diamonds(page)).toHaveCount(COLS * ROWS);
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

  test('after Done you stand at the door: the gold button drops what you went to use', async ({
    page,
  }) => {
    const layout = { ...STARTER, pieces: STARTER.pieces.filter((p) => p.id !== 'home:bed') };
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, layout);
    await button(page, 'In this room').click();
    await page
      .getByRole('navigation', { name: 'In this room' })
      .getByRole('button', { name: /lantern/i })
      .click();
    const gold = page.locator('.corner .btn--main');
    await expect(gold).toHaveText(/lantern/i);
    await enter(page);
    await button(page, 'Done').click();
    await expect(button(page, 'Decorate')).toBeFocused();
    await expect(gold).toHaveCount(0);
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

  test('Done saves a piece set where only the larger room has a square', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await decorate(page);
    await lift(page, isMobile, STARTER, 'home:chest');
    await tapCell(page, isMobile, [COLS - 1, ROWS - 1]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await button(page, 'Done').click();
    await expect(button(page, 'Decorate')).toBeVisible();
    expect(sent).toHaveLength(1);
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
  for (const where of ['room', 'roof'] as const)
    test(`in the ${where}, a piece goes on a new square by tap and by keyboard, and stays after Done`, async ({
      page,
      isMobile,
    }) => {
      const sent = saves(page);
      await signedIn(page, [], [], null, [], { owned: ['home-chair'], roof: ROOF_STARTER });
      await page.goto(`/house?view=corner${where === 'roof' ? '#roof' : ''}`);
      await button(page, 'Decorate').click();
      await expect(editing(page, where)).toBeVisible();
      // 18 × 13, the plan's own numbers.
      await expect(diamonds(page)).toHaveCount(234);
      await button(page, 'Pick up the chair').click();
      await tapCell(page, isMobile, [15, 11]);
      await expect(said(page, 'Set down the chair.')).toBeVisible();
      await stands(page, 'home-chair', [15, 11]);
      await keyTo(page, [15, 11]);
      await page.keyboard.press('Enter');
      await expect(said(page, holding('chair'))).toBeVisible();
      await keyTo(page, [17, 12]);
      await page.keyboard.press('Enter');
      await expect(said(page, 'Set down the chair.')).toBeVisible();
      await button(page, 'Done').click();
      await expect(button(page, 'Decorate')).toBeFocused();
      await stands(page, 'home-chair', [17, 12]);
      expect(bodies(sent)).toEqual([
        expect.objectContaining({ p_room: where === 'roof' ? 'roof' : 'home' }),
      ]);
      expect(bodies(sent)[0]?.p_layout.pieces).toContainEqual(
        expect.objectContaining({ id: 'home-chair', at: [17, 12] }),
      );
    });

  // The roof's picture is mostly sky and city (#1294): the walls and the floor are what is fitted.
  for (const where of ['room', 'roof'] as const)
    test(`on a computer the ${where} opens on its walls and floor, as wide as the screen takes`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, 'a computer’s screens');
      const { top, behind } = JSON.parse(readFileSync('src/assets/corner/corner.json', 'utf8')) as {
        top: number;
        behind: number;
      };
      const highest = floorPoint(0, 0)[1] - behind * HALF_H - top;
      const middle = (highest + floorPoint(COLS, ROWS)[1]) / 2;
      await signedIn(page, [], [], null, [], { roof: ROOF_STARTER });
      for (const [width, height] of [
        [1280, 800],
        [1920, 1080],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.goto('/');
        await page.goto(`/house?view=corner${where === 'roof' ? '#roof' : ''}`);
        await button(page, 'Decorate').click();
        await expect(diamonds(page)).toHaveCount(COLS * ROWS);
        const seen = await page.locator('.corner__room').evaluate((pane) => {
          const cells = [...pane.querySelectorAll('.deco__cell')].map((c) =>
            c.getBoundingClientRect(),
          );
          const floor =
            Math.max(...cells.map((c) => c.right)) - Math.min(...cells.map((c) => c.left));
          const svg = pane.querySelector('svg') as SVGSVGElement;
          const box = pane.getBoundingClientRect();
          const centre = new DOMPoint(box.x + pane.clientWidth / 2, box.y + pane.clientHeight / 2);
          const on = centre.matrixTransform((svg.getScreenCTM() as DOMMatrix).inverse());
          const over = [pane.scrollWidth - pane.clientWidth, pane.scrollHeight - pane.clientHeight];
          const foot = new DOMPoint(box.x, box.y + pane.clientHeight).matrixTransform(
            (svg.getScreenCTM() as DOMMatrix).inverse(),
          );
          return { share: floor / pane.clientWidth, y: on.y, foot: foot.y, over };
        });
        expect(seen.share, `${width}: of the screen’s width`).toBeGreaterThan(0.9);
        expect(seen.share, `${width}: wider than the screen`).toBeLessThanOrEqual(1);
        // The room's picture fits whole; the roof's goes on to the city and the sky.
        if (where === 'room') expect(seen.over, `${width}: to scroll`).toEqual([0, 0]);
        // The front corner's edge is in view too: the slab indoors, the slabs' margin on the roof.
        expect(seen.foot - floorPoint(COLS, ROWS)[1], `${width}: under the floor`).toBeGreaterThan(
          30,
        );
        expect(Math.abs(seen.y - middle), `${width}: off the middle`).toBeLessThan(30);
      }
    });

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
  test('move: tap the drawing, then a diamond anywhere on the floor', async ({
    page,
    isMobile,
  }) => {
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
  });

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

  test('a wall piece fresh from the tray, tapped out on the floor, says to move it first', async ({
    page,
    isMobile,
  }) => {
    await decorate(page, BARE);
    await button(page, 'Pick up the clock').click();
    await tapCell(page, isMobile, [6, 7]);
    await expect(said(page, ELSEWHERE)).toBeVisible();
    await expect(button(page, 'Put it back')).toBeVisible();
  });

  test('picks up by the drawing, the front one first, and a rug by its square', async ({
    page,
    isMobile,
  }) => {
    const layout = bare(at('home-bookcase', 3, 6), at('home-chair', 4, 7), at('home-kilim', 3, 7));
    await decorate(page, layout);
    const tap = async (id: string, how: { over?: string; above?: boolean }, name: string) => {
      await press(page, isMobile, await pointOn(page, isMobile, layout, id, how));
      await expect(said(page, holding(name))).toBeVisible();
      await button(page, 'Put it back').click();
      await expect(said(page, `Put the ${name} back.`)).toBeVisible();
    };
    await tap('home-chair', { over: 'home-bookcase' }, 'chair');
    await tap('home-bookcase', {}, 'bookcase');
    // High on the drawing, over squares that aren't its own.
    await tap('home:cupboard', { above: true }, 'cupboard');
    await tapCell(page, isMobile, [3, 8]);
    await expect(said(page, holding('kilim'))).toBeVisible();
  });

  test('a double tap never loses or copies a piece', async ({ page, isMobile }) => {
    await decorate(page, CHAIR);
    const xy = await pointOn(page, isMobile, CHAIR, 'home-chair');
    if (isMobile) {
      await page.touchscreen.tap(...xy);
      await page.touchscreen.tap(...xy);
    } else await page.mouse.dblclick(...xy);
    await expect(said(page, 'chair')).toBeVisible();
    await expect(piece(page, 'home-chair')).toHaveCount(1);
    await stands(page, 'home-chair', [2, 6]);
    if (await button(page, 'Put it back').isVisible()) await button(page, 'Put it back').click();
    await lift(page, isMobile, CHAIR, 'home-chair');
    await button(page, 'Store the chair').dblclick();
    await expect(button(page, 'Pick up the chair')).toHaveCount(1);
    await button(page, 'Pick up the chair').dblclick();
    await tapCell(page, isMobile, [4, 7]);
    await expect(piece(page, 'home-chair')).toHaveCount(1);
    await expect(button(page, 'Pick up the chair')).toHaveCount(0);
  });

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

  test('turn with R or the button, and Escape puts it back', async ({ page }) => {
    await decorate(page, CHAIR);
    await keyTo(page, [2, 6]);
    await page.keyboard.press('Enter');
    await expect(said(page, holding('chair'))).toBeVisible();
    await page.keyboard.press('r');
    await expect(said(page, 'The chair, facing right.')).toBeVisible();
    await tabTo(page, button(page, 'Turn the chair'));
    await page.keyboard.press('Enter');
    await expect(said(page, 'The chair, facing the wall.')).toBeVisible();
    await expect(button(page, 'Turn the chair')).toBeFocused();
    await keyTo(page, [2, 6]);
    await page.keyboard.press('Escape');
    await expect(said(page, 'Put the chair back.')).toBeVisible();
    await focusKept(page);
    await stands(page, 'home-chair', [2, 6]);
  });

  test('put away, and place from the tray on the far corner; Cancel undoes it', async ({
    page,
  }) => {
    await decorate(page, CHAIR);
    await keyTo(page, [2, 6]);
    await page.keyboard.press('Enter');
    await tabTo(page, button(page, 'Store the chair'));
    await page.keyboard.press('Enter');
    await expect(said(page, 'Stored the chair in the tray.')).toBeVisible();
    await focusKept(page);
    await tabTo(page, button(page, 'Pick up the chair'));
    await page.keyboard.press('Enter');
    await expect(said(page, holding('chair'))).toBeVisible();
    await focusKept(page);
    await keyTo(page, [COLS - 1, ROWS - 1]);
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the chair.')).toBeVisible();
    await stands(page, 'home-chair', [COLS - 1, ROWS - 1]);
    await tabTo(page, button(page, 'Cancel'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Decorate')).toBeFocused();
    await stands(page, 'home-chair', [2, 6]);
  });

  test('a wall piece from the tray hangs by keyboard', async ({ page }) => {
    await decorate(page, BARE);
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(said(page, holding('clock'))).toBeVisible();
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await hangs(page, 'home-clock', 0);
  });

  test('a hanging piece is taken down and hung on another wall place', async ({ page }) => {
    const sent = saves(page);
    await decorate(page, HUNG);
    for (const name of ['clock', 'letterbox', 'shelf'])
      await expect(onWall(page, name)).toHaveCount(1);
    await tabTo(page, onWall(page, 'clock'));
    await expect(onWall(page, 'clock')).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(said(page, holding('clock'))).toBeVisible();
    await focusSensible(page);
    // One step along, to the second wall place.
    await page.keyboard.press('ArrowRight');
    await expect(button(page, 'Left wall, place 2')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await focusSensible(page);
    await hangs(page, 'home-clock', 1);
    await expect(piece(page, 'home-clock')).toHaveCount(1);
    // It is a button where it hangs now, too.
    await tabTo(page, onWall(page, 'clock'));
    await page.keyboard.press('Enter');
    await expect(said(page, holding('clock'))).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(said(page, 'Put the clock back.')).toBeVisible();
    await focusSensible(page);
    await hangs(page, 'home-clock', 1);
    expect(sent).toEqual([]);
  });

  test('a hanging piece is taken down and put away in the tray', async ({ page }) => {
    const sent = saves(page);
    await decorate(page, HUNG);
    await tabTo(page, onWall(page, 'clock'));
    await page.keyboard.press('Enter');
    await expect(said(page, holding('clock'))).toBeVisible();
    await tabTo(page, button(page, 'Store the clock'));
    await page.keyboard.press('Enter');
    await expect(said(page, 'Stored the clock in the tray.')).toBeVisible();
    await expect(piece(page, 'home-clock')).toHaveCount(0);
    await expect(onWall(page, 'clock')).toHaveCount(0);
    await focusSensible(page);
    // And out of the tray again, onto the wall.
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(said(page, holding('clock'))).toBeVisible();
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(button(page, 'Left wall, place 2')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await focusSensible(page);
    await hangs(page, 'home-clock', 1);
    await expect(onWall(page, 'clock')).toHaveCount(1);
    expect(sent).toEqual([]);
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

test.describe('the tray with nothing in it', () => {
  test('says everything you own is in the room', async ({ page }) => {
    await decorate(page, STARTER, { owned: [] });
    await expect(region(page).getByText('Everything you own is in the room.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Pick up/ })).toHaveCount(0);
  });

  test('says the rest is on the roof, and doesn’t offer what stands there', async ({ page }) => {
    await decorate(page, STARTER, {
      owned: ['home-chair'],
      roof: { ...ROOF_STARTER, pieces: [at('home-chair', 6, 2, 'left')] },
    });
    await expect(
      region(page).getByText('Everything else you own is up on the roof.'),
    ).toBeVisible();
    await expect(button(page, 'Pick up the chair')).toHaveCount(0);
  });

  test('with the roof unread, doesn’t say where the rest is', async ({ page }) => {
    await signedIn(page, [], [], null, [], { owned: ['home-chair'], home: STARTER });
    await page.route('**/rest/v1/rpc/my_home', (route) =>
      (route.request().postDataJSON() as { p_room?: string }).p_room === 'roof'
        ? route.fulfill({ status: 500, json: {} })
        : route.fallback(),
    );
    await page.goto('/house');
    await button(page, 'Decorate').click();
    await expect(
      region(page).getByText('Your roof couldn’t be read, so what may be up there isn’t offered.'),
    ).toBeVisible();
    await expect(button(page, 'Pick up the chair')).toHaveCount(0);
  });
});

test.describe('the diamonds', () => {
  test(`${COLS * ROWS} named buttons, each 24 px or more at 360 px wide, each brought into view`, async ({
    page,
  }, info) => {
    test.slow();
    if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 640 });
    await decorate(page, BARE);
    await everyDiamond(page, COLS, ROWS);
  });

  test('on a phone, a finger moves the view to every corner, and keeps what it holds', async ({
    page,
    isMobile,
  }) => {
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
  });

  for (const [width, height] of [
    [360, 640],
    [640, 360],
  ] as const) {
    test(`at ${width} × ${height} the tray and buttons are in reach, and floor is left to tap`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, 'a phone’s screens');
      await page.setViewportSize({ width, height });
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
        width,
      );
      await tapCell(page, true, [4, 7]);
      await expect(said(page, 'Set down the chair.')).toBeVisible();
    });
  }

  test('passes axe, with nothing held and with a piece in hand', async ({ page, isMobile }) => {
    await decorate(page, CHAIR);
    await axe(page);
    await lift(page, isMobile, CHAIR, 'home-chair');
    await axe(page);
  });
});

test.describe('what the review found', () => {
  test('after a refused spot, the square it was picked up by takes it again', async ({
    page,
    isMobile,
  }) => {
    await decorate(page);
    await tapCell(page, isMobile, [9, 4]);
    await expect(said(page, holding('travel chest'))).toBeVisible();
    await tapCell(page, isMobile, [1, 3]);
    await expect(said(page, 'The travel chest would stand on the bed.')).toBeVisible();
    await tapCell(page, isMobile, [9, 4]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await stands(page, 'home:chest', [9, 3]);
  });

  // Each held by a back square: the chest is 2 × 2 at [9, 3], the bed 3 × 4 at [0, 0].
  for (const [id, back, steps] of [
    [
      'home:chest',
      [9, 3],
      [
        ['ArrowDown', [9, 4], [9, 4]],
        ['ArrowUp', [9, 3], [9, 3]],
        ['ArrowLeft', [8, 3], [8, 3]],
        ['ArrowRight', [9, 3], [9, 3]],
      ],
    ],
    [
      'home:bed',
      [0, 0],
      [
        ['ArrowDown', [0, 1], [0, 1]],
        ['ArrowRight', [1, 1], [1, 1]],
        ['ArrowUp', [1, 0], [1, 0]],
        ['ArrowLeft', [0, 0], [0, 0]],
      ],
    ],
  ] as const) {
    test(`each arrow moves the held ${DEFS.get(id)?.name} one square that way`, async ({
      page,
    }) => {
      await decorate(page);
      await keyTo(page, [...back]);
      await page.keyboard.press('Enter');
      await expect(said(page, holding(DEFS.get(id)?.name ?? id))).toBeVisible();
      for (const [key, at, focus] of steps) {
        await page.keyboard.press(key);
        await stands(page, id, [...at]);
        await expect(diamond(page, [...focus])).toBeFocused();
      }
    });
  }

  test('an arrow into the edge says why the piece stays', async ({ page }) => {
    await decorate(page);
    await keyTo(page, [0, 0]);
    await page.keyboard.press('Enter');
    await expect(said(page, holding('bed'))).toBeVisible();
    for (const key of ['ArrowUp', 'ArrowLeft']) {
      await page.keyboard.press(key);
      await expect(said(page, 'The bed can’t go any farther that way.')).toBeVisible();
      await stands(page, 'home:bed', [0, 0]);
      await expect(diamond(page, [0, 0])).toBeFocused();
    }
    // Off the edge again, the line is the holding one.
    await page.keyboard.press('ArrowDown');
    await expect(said(page, holding('bed'))).toBeVisible();
    await stands(page, 'home:bed', [0, 1]);
  });

  test('a held wall piece says it goes on the wall, wherever else it is tried', async ({
    page,
    isMobile,
  }) => {
    await decorate(page, BARE);
    await button(page, 'Pick up the clock').click();
    await expect(said(page, holding('clock'))).toBeVisible();
    // The window, between the two walls’ places: a part of the wall that takes nothing.
    // (The window starts left of the fourth place.)
    const [x, y] = wallPoint(3) as [number, number];
    await press(page, isMobile, await show(page, isMobile, [x - 150, y]));
    await expect(said(page, ELSEWHERE)).toBeVisible();
    await button(page, 'Put it back').click();
    await button(page, 'Pick up the clock').click();
    await editing(page).focus();
    await page.keyboard.press('Enter');
    await expect(said(page, ELSEWHERE)).toBeVisible();
    // After a place under a diamond, out on the floor still says so.
    await tapCell(page, isMobile, [0, 2]);
    await expect(said(page, 'Set down the clock.')).toBeVisible();
  });

  test('a tap on a wall place itself hangs it there; a double tap leaves it hung', async ({
    page,
    isMobile,
  }) => {
    await decorate(page, BARE);
    await button(page, 'Pick up the clock').click();
    const anchor = wallPoint(0) as [number, number];
    const xy = await show(page, isMobile, anchor);
    if (isMobile) {
      await page.touchscreen.tap(...xy);
      await page.touchscreen.tap(...xy);
    } else await page.mouse.dblclick(...xy);
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await hangs(page, 'home-clock', 0);
    await focusSensible(page);
  });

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

  const LOST =
    'The room’s pictures couldn’t be loaded. Check your connection. Reloading loses your changes.';
  for (const [what, file, owned, choose] of [
    [
      'a wallpaper',
      'walls-zellige*',
      ['wallpaper-zellige'],
      (page: Page) => page.getByLabel('Wallpaper').selectOption({ label: 'Zellige tiles' }),
    ],
    [
      'a piece from the tray',
      'home-chair*',
      [],
      async (page: Page) => {
        await button(page, 'Pick up the chair').click();
        await page.keyboard.press('ArrowDown');
      },
    ],
  ] as const) {
    test(`${what} whose picture fails to load is hidden and said`, async ({ page }) => {
      await page.route(`**/assets/${file}.avif`, (route) => route.abort());
      await decorate(page, BARE, { owned: [...OWNED, ...owned] });
      await expect(page.getByRole('alert')).toHaveCount(0);
      await choose(page);
      await expect(page.getByRole('alert')).toContainText(LOST);
      await expect(page.getByRole('alert').getByRole('button', { name: 'Reload' })).toBeVisible();
      await expect(scene(page).locator('image[visibility="hidden"]')).toHaveCount(1);
      // Still decorating: nothing was thrown away, and Cancel is the way out.
      await button(page, 'Cancel').click();
      await expect(button(page, 'In this room')).toBeVisible();
    });
  }

  test('a floor piece tapped over a hanging one keeps the focus in the room', async ({
    page,
    isMobile,
  }) => {
    // The cupboard stands against the left wall, over the clock.
    const layout: Layout = {
      ...HUNG,
      pieces: HUNG.pieces.map((p) =>
        p.id === 'home:cupboard' ? at('home:cupboard', 0, 2, 'right') : p,
      ),
    };
    await decorate(page, layout);
    const box = await onWall(page, 'clock').boundingBox();
    if (!box) throw new Error('no clock');
    await press(page, isMobile, [box.x + box.width / 2, box.y + box.height / 2]);
    await expect(said(page, holding('cupboard'))).toBeVisible();
    await focusKept(page);
    await page.keyboard.press('Escape');
    await expect(said(page, 'Put the cupboard back.')).toBeVisible();
  });

  test('the arrows step a held wall piece along the places, a wide one to where it fits', async ({
    page,
  }) => {
    await decorate(page, BARE);
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(said(page, 'The clock can’t go any farther that way.')).toBeVisible();
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await expect(button(page, 'Right wall, place 1: the shelf hangs here')).toBeFocused();
    await expect(said(page, holding('clock'))).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(said(page, 'The clock is back in the tray.')).toBeVisible();
    // Three places wide, the shelf has one spot on each side of the window.
    await tabTo(page, onWall(page, 'shelf'));
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowLeft');
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(button(page, 'Right wall, place 1')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(said(page, 'The shelf can’t go any farther that way.')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect(said(page, 'The lantern already hangs there.')).toBeVisible();
  });

  // Held by a back square, a press on the focused diamond would put the piece's front row there.
  for (const [id, back, keys, refused, stays, on] of [
    ['home:bed', [0, 0], ['ArrowDown'], 'That would block the door.', [0, 1], [1, 1]],
    [
      'home:chest',
      [9, 3],
      Array<string>(7).fill('ArrowLeft'),
      'The travel chest would stand on the bed.',
      [2, 3],
      [3, 3],
    ],
  ] as const) {
    test(`Enter twice on a refused spot leaves the ${DEFS.get(id)?.name} where it is`, async ({
      page,
    }) => {
      await decorate(page);
      await keyTo(page, [...back]);
      await page.keyboard.press('Enter');
      await expect(said(page, holding(DEFS.get(id)?.name ?? id))).toBeVisible();
      for (const key of keys) await page.keyboard.press(key);
      const heard = await linesSaid(page, '.deco__say');
      for (let i = 0; i < 2; i++) {
        await page.keyboard.press('Enter');
        await expect(said(page, refused)).toBeVisible();
        // Put in afresh each time, or a screen reader says nothing the second time (#1387).
        await expect
          .poll(async () => (await heard()).filter((l) => l.includes(refused)))
          .toHaveLength(i + 1);
        await expect(button(page, 'Put it back')).toBeVisible();
        await stands(page, id, [...stays]);
      }
      await page.keyboard.press('ArrowRight');
      await stands(page, id, [...on]);
    });
  }

  test('a wall piece hangs by Enter on the diamond under its place', async ({ page }) => {
    await decorate(page, BARE);
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await tabTo(page, diamond(page, [0, 2]));
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await hangs(page, 'home-clock', 0);
  });
});

test.describe('what the line says is in view', () => {
  for (const [width, height, text, name] of [
    [360, 740, 100, 'clock'],
    [320, 568, 100, 'clock'],
    [360, 740, 200, 'clock'],
    [1280, 800, 100, 'Crossing banner'],
  ] as const) {
    test(`${name} from low in the tray, ${width} × ${height}, text at ${text}%`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await decorate(page, BARE);
      if (text > 100)
        await page.addStyleTag({ content: `:root { font-size: ${text * 1.125}% !important }` });
      await button(page, `Pick up the ${name}`).click();
      await lineInSight(page, `Holding the ${name}.`);
      if (text === 100) await expect(button(page, 'Put it back')).toBeInViewport({ ratio: 1 });
      await expect.poll(() => freePlaces(page)).toBeGreaterThan(0);
      // The ring is on a free place, and the arrows go on from it.
      await expect(page.locator('[data-slot]:focus')).toHaveAttribute('aria-label', /place \d$/);
    });
  }

  const toEnd = (page: Page) => region(page).evaluate((el) => el.scrollTo(0, el.scrollHeight));

  test('a refusal in the room, with the controls scrolled down', async ({ page, isMobile }) => {
    await decorate(page);
    await lift(page, isMobile, STARTER, 'home:chest');
    await toEnd(page);
    await tapCell(page, isMobile, [1, 3]);
    await lineInSight(page, 'The travel chest would stand on the bed.');
    // The same again: the same words, and in view again.
    await toEnd(page);
    await tapCell(page, isMobile, [1, 3]);
    await lineInSight(page, 'The travel chest would stand on the bed.');
  });

  test('a stored piece says so where it can be seen', async ({ page, isMobile }) => {
    const layout = plus(at('home-stove', 6, 7));
    await page.setViewportSize({ width: 360, height: 640 });
    await decorate(page, layout);
    await lift(page, isMobile, layout, 'home-stove');
    await button(page, 'Store the stove').click();
    await lineInSight(page, 'Stored the stove in the tray.');
    await focusSensible(page);
  });

  test('Done with a picture missing leaves the focus on Reload', async ({ page }) => {
    await page.route('**/assets/home-table*.avif', (route) => route.abort());
    await decorate(page, BARE);
    await button(page, 'Pick up the table').click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toBeVisible();
    await button(page, 'Done').press('Enter');
    await expect(button(page, 'Reload')).toBeFocused();
    await expect(button(page, 'Decorate')).toHaveCount(0);
  });
});

// Ready to save (#1331).

/** Two presses on one spot, as fast as a player's double tap. */
async function twice(page: Page, mobile: boolean, [x, y]: readonly [number, number]) {
  if (mobile) {
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
  } else await page.mouse.dblclick(x, y);
}

/** Scrolls the room until the middle of `name`'s button on the wall is in its top right corner. */
async function toCorner(page: Page, name: string) {
  await onWall(page, name).evaluate((el) => {
    const room = el.closest('.corner__room') as HTMLElement;
    const [a, b] = [el.getBoundingClientRect(), room.getBoundingClientRect()];
    room.scrollBy(a.x + a.width / 2 - (b.right - 8), a.y + a.height / 2 - (b.top + 8));
  });
  const box = await onWall(page, name).boundingBox();
  if (!box) throw new Error('no button');
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
}

const viewAt = (page: Page) => editing(page).evaluate((el) => [el.scrollLeft, el.scrollTop]);

/** The lantern on the first wall place, the second one free. */
const LANTERN: Layout = {
  ...BARE,
  pieces: [...BARE.pieces.filter((p) => p.id !== 'home:lantern'), hung('home:lantern', 0)],
};
/** Every wall place taken: the clock on the first, beside BARE's lantern, letterbox and shelf. */
const FULL: Layout = { ...BARE, pieces: [...BARE.pieces, hung('home-clock', 0)] };
const TAKEN = 'Every wall place is taken. Put it back, then store one from the wall.';

test.describe('a tap takes or places one piece, and no more', () => {
  test('a finger takes a piece off the wall, and the view stays where it is', async ({
    page,
    isMobile,
  }) => {
    await page.setViewportSize({ width: 412, height: 839 });
    await decorate(page, LANTERN);
    const xy = await toCorner(page, 'lantern');
    const was = await viewAt(page);
    await press(page, isMobile, xy);
    await expect(said(page, holding('lantern'))).toBeVisible();
    expect(await viewAt(page)).toEqual(was);
  });

  // The helper’s own: Chrome takes a steep drag as up and down only, which the floor stops here.
  test('a finger finds its way back from the far end of the floor', async ({ page, isMobile }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await decorate(page);
    await editing(page).evaluate((room) => room.scrollTo(room.scrollWidth, 80));
    await lift(page, isMobile, STARTER, 'home:lantern');
  });

  test('a finger stores a piece off the wall, and the view stays where it is', async ({
    page,
    isMobile,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await decorate(page);
    const view = editing(page);
    await view.evaluate((room) => (room.scrollLeft = 0));
    await lift(page, isMobile, STARTER, 'home:lantern');
    const where = () => view.evaluate((room) => [room.scrollLeft, room.scrollTop]);
    // Scrolled to the tray’s end, where the lantern doesn’t come back in sight.
    await region(page).evaluate((side) =>
      [...side.querySelectorAll('*')].forEach((el) => (el.scrollTop = el.scrollHeight)),
    );
    const before = await where();
    await button(page, 'Store the lantern').click();
    await expect(said(page, 'Stored the lantern in the tray.')).toBeVisible();
    await focusKept(page);
    expect(await where()).toEqual(before);
  });

  test('a double tap on a hung piece at the edge of the view leaves it on its place', async ({
    page,
    isMobile,
  }) => {
    await page.setViewportSize({ width: 412, height: 839 });
    await decorate(page, LANTERN);
    await twice(page, isMobile, await toCorner(page, 'lantern'));
    await expect(said(page, holding('lantern'))).toBeVisible();
    await button(page, 'Put it back').click();
    await hangs(page, 'home:lantern', 0);
  });

  // A tablet upright: the room is centered and shrinks as the piece’s buttons come, so it moves.
  test('a double tap on a piece, where the room moves under it, leaves it where it stood', async ({
    page,
    isMobile,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    // A short tray, so the controls grow when a piece is held.
    await decorate(page, CHAIR, { owned: ['home-chair'] });
    const cell = await onScreen(page, floorPoint(2.5, 6.9));
    await twice(page, isMobile, cell);
    await stands(page, 'home-chair', [2, 6]);
    await expect(said(page, holding('chair'))).toBeVisible();
  });

  test('a double tap that sets a piece down doesn’t pick it up again', async ({
    page,
    isMobile,
  }) => {
    await decorate(page, BARE);
    await button(page, 'Pick up the plant').click();
    await twice(page, isMobile, await show(page, isMobile, floorPoint(6.5, 7.5)));
    await expect(said(page, 'Set down the plant.')).toBeVisible();
    await expect(button(page, 'Put it back')).toHaveCount(0);
  });
});

test.describe('only the second press of a double tap', () => {
  test('a third tap picks up what the first set down', async ({ page, isMobile }) => {
    await decorate(page, BARE);
    await button(page, 'Pick up the plant').click();
    const xy = await show(page, isMobile, floorPoint(6.5, 7.5));
    if (isMobile) for (let i = 0; i < 3; i++) await page.touchscreen.tap(...xy);
    else await page.mouse.click(...xy, { clickCount: 3 });
    await expect(said(page, holding('plant'))).toBeVisible();
  });
});

test.describe('the lines', () => {
  test('before a piece is held, a line says to tap one', async ({ page }) => {
    await decorate(page, BARE);
    await expect(region(page).getByText('Tap a piece to pick it up.')).toBeVisible();
  });

  test('a wall piece with every place taken says so, and can be put back', async ({ page }) => {
    await decorate(page, FULL);
    await tabTo(page, button(page, 'Pick up the picture'));
    await page.keyboard.press('Enter');
    await lineInSight(page, TAKEN);
    await focusSensible(page);
    // The arrows still step, and nothing hangs.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    // A press on a taken place still answers.
    await page.keyboard.press('Enter');
    await expect(said(page, 'The lantern already hangs there.')).toBeVisible();
    await expect(piece(page, 'home:picture')).toHaveCount(1);
    // Out on the floor too: no place is marked to tap.
    await diamond(page, [6, 7]).click();
    await expect(said(page, TAKEN)).toBeVisible();
    await tabTo(page, button(page, 'Put it back'));
    await page.keyboard.press('Enter');
    await expect(said(page, 'The picture is back in the tray.')).toBeVisible();
    await expect(piece(page, 'home:picture')).toHaveCount(0);
  });

  test('a place refused for another reason isn’t called taken', async ({ page }) => {
    const walledIn = [
      at('home-chair', 1, 2),
      at('home-plant', 0, 2),
      at('home-stove', 1, 3),
      at('home-bookcase', 0, 1),
      at('home-table', 2, 1),
    ];
    await decorate(page, { ...BARE, pieces: [...BARE.pieces, ...walledIn] });
    await button(page, 'Pick up the clock').click();
    await expect(said(page, holding('clock'))).toBeVisible();
    await expect(said(page, TAKEN)).toHaveCount(0);
  });

  test('a wall piece held, the arrows from a floor square go to the wall places', async ({
    page,
  }) => {
    await decorate(page, BARE);
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    // Back to the floor: Shift+Tab from the places reaches the one square in the Tab order.
    const toFloor = () =>
      expect(async () => {
        await page.keyboard.press('Shift+Tab');
        await expect(page.locator('[data-cell]:focus')).toHaveCount(1, { timeout: 100 });
      }).toPass();
    // Not on a place yet: the first one, whichever the arrow.
    await toFloor();
    await page.keyboard.press('ArrowDown');
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(button(page, 'Left wall, place 2: the lantern hangs here')).toBeFocused();
    // From a square again: a step on from where the piece is.
    await toFloor();
    await page.keyboard.press('ArrowLeft');
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await hangs(page, 'home-clock', 0);
  });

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

test.describe('refused behind a bigger piece', () => {
  test('the refusal is drawn over every piece, and goes with it', async ({ page, isMobile }) => {
    await decorate(page);
    await lift(page, isMobile, STARTER, 'home:chest');
    const mark = scene(page).locator('[data-refused]');
    await expect(mark).toHaveCount(0);
    await tapCell(page, isMobile, [1, 1]);
    await expect(said(page, 'The travel chest would stand on the bed.')).toBeVisible();
    await expect(mark).toBeVisible();
    expect(
      await mark.evaluate((el) =>
        [...(el.closest('svg') as SVGSVGElement).querySelectorAll('image[data-piece]')].every(
          (image) => image.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      ),
    ).toBe(true);
    await tapCell(page, isMobile, [6, 7]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await expect(mark).toHaveCount(0);
  });

  test('a wall piece refused is crossed out on the wall, on its place', async ({ page }) => {
    await decorate(page, BARE);
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(said(page, 'The lantern already hangs there.')).toBeVisible();
    // Both at one moment: the view may still move.
    const [crossed, panel] = await scene(page).evaluate((svg) =>
      ['[data-refused] path', '[data-panel="1"]'].map((mark) => {
        const b = svg.querySelector(mark)?.getBoundingClientRect();
        return b ? [b.x, b.y, b.width, b.height] : [];
      }),
    );
    expect(crossed).toHaveLength(4);
    crossed?.forEach((side, i) => expect(side).toBeCloseTo(panel?.[i] ?? NaN, 0));
  });
});

test.describe('the tray keeps its place', () => {
  test('after a pick from low in it', async ({ page, isMobile }) => {
    test.skip(isMobile, 'a column the whole height of a computer’s screen');
    await page.setViewportSize({ width: 1280, height: 800 });
    await decorate(page, BARE);
    const picks = region(page).getByRole('button', { name: /^Pick up/ });
    const names = await picks.allInnerTexts();
    const [above = '', picked = ''] = [names.at(-4), names.at(-1)];
    await button(page, picked).scrollIntoViewIfNeeded();
    await expect(button(page, above)).toBeInViewport();
    await button(page, picked).click();
    await expect(button(page, 'Put it back')).toBeInViewport({ ratio: 1 });
    await expect(button(page, above)).toBeInViewport();
  });

  // On a phone the tray scrolls by itself, inside the controls.
  test('after a pick from low in it, 390 × 844', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone’s screen');
    await page.setViewportSize({ width: 390, height: 844 });
    await decorate(page, BARE);
    const picks = region(page).getByRole('button', { name: /^Pick up/ });
    // Not the last: with rows below, a shorter list has nothing to pull the view up for.
    const picked = (await picks.allInnerTexts()).at(-4) ?? '';
    await button(page, picked).scrollIntoViewIfNeeded();
    const scrolled = () =>
      region(page)
        .locator('.deco__more')
        .evaluate((el) => el.scrollTop);
    const was = await scrolled();
    expect(was).toBeGreaterThan(0);
    await button(page, picked).tap();
    await expect(button(page, 'Put it back')).toBeInViewport({ ratio: 1 });
    expect(await scrolled()).toBe(was);
  });

  test('a piece stored with its tray button out of sight keeps the focus in sight', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a column the whole height of a computer’s screen');
    await page.setViewportSize({ width: 1280, height: 800 });
    await decorate(page, CHAIR);
    // To the tray's end: the chair, listed first, comes back above what is seen.
    await button(page, 'Pick up the Crossing banner').scrollIntoViewIfNeeded();
    await lift(page, false, CHAIR, 'home-chair');
    await region(page).evaluate((side) =>
      [side, ...side.querySelectorAll('*')].forEach((el) => (el.scrollTop = el.scrollHeight)),
    );
    await button(page, 'Store the chair').evaluate((el: HTMLButtonElement) => el.click());
    await expect(said(page, 'Stored the chair in the tray.')).toBeVisible();
    await focusSensible(page);
  });
});

/** How much of what is seen of the room is floor, with the view dragged to each corner. */
const floorAtCorners = (page: Page, word: 'room' | 'roof') =>
  editing(page, word).evaluate(async (room) => {
    const shares: number[] = [];
    for (const [left = 0, top = 0] of [
      [0, 0],
      [1e6, 0],
      [0, 1e6],
      [1e6, 1e6],
    ]) {
      room.scrollTo(left, top);
      // What a scroll sets off has run by the second frame.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const b = room.getBoundingClientRect();
      let [all, floor] = [0, 0];
      for (let y = b.top + 4; y < Math.min(b.bottom, innerHeight); y += 8)
        for (let x = b.left + 4; x < Math.min(b.right, innerWidth); x += 8, all++)
          if (document.elementFromPoint(x, y)?.closest('[data-cell]')) floor++;
      shares.push(floor / all);
    }
    return shares;
  });

test.describe('the view keeps the floor in sight', () => {
  for (const where of ['room', 'roof'] as const)
    for (const [width, height, text] of [
      [320, 568, 100],
      [390, 844, 100],
      [320, 568, 200],
    ] as const)
      test(`${where}, ${width} × ${height}, text at ${text}%: floor in every corner of the view, every corner of the floor in reach`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await signedIn(page, [], [], null, [], { home: BARE, roof: ROOF_STARTER });
        await page.goto(`/house?view=corner${where === 'roof' ? '#roof' : ''}`);
        await button(page, 'Decorate').click();
        await expect(diamonds(page)).toHaveCount(COLS * ROWS);
        if (text > 100)
          await page.addStyleTag({ content: `:root { font-size: ${text * 1.125}% !important }` });
        for (const share of await floorAtCorners(page, where)) expect(share).toBeGreaterThan(0.05);
        for (const corner of [
          [0, 0],
          [COLS - 1, 0],
          [0, ROWS - 1],
          [COLS - 1, ROWS - 1],
        ] as const) {
          await diamond(page, [...corner]).focus();
          await expect(diamond(page, [...corner])).toBeInViewport({ ratio: 0.99 });
          await diamond(page, [...corner]).click({ trial: true });
        }
      });
});

test.describe('the line that says every place is taken', () => {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
  ] as const)
    test(`is never cut in half, every wall place taken, ${width} × ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await decorate(page, FULL);
      // The click scrolls the tray to the piece, and the line above it with it.
      await button(page, 'Pick up the picture').click();
      await lineInSight(page, TAKEN);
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

  test('an arrow along the wall says whether the piece fits that place', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'no keyboard on the phone');
    await decorate(page, BARE);
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    const heard = await linesSaid(page, '.deco__say');
    await page.keyboard.press('ArrowRight');
    await expect.poll(times(heard, 'The lantern already hangs there.')).toBe(1);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(times(heard, 'It fits here.')).toBe(1);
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

  test('with nothing changed, Back shows the room and the next leaves the house', async ({
    page,
  }) => {
    await fromSquare(page);
    await page.goBack();
    await closed(page);
    await focusKept(page);
    // A piece picked up and put back is no change.
    await enter(page);
    await lift(page, true, STARTER, 'home:chest');
    await button(page, 'Put it back').click();
    await page.goBack();
    await closed(page);
    // Done and Cancel leave no step behind them.
    for (const leave of ['Done', 'Cancel']) {
      await enter(page);
      await button(page, leave).click();
      await closed(page);
    }
    await page.goBack();
    await expect(page).toHaveURL(SQUARE);
  });

  test('with changes, Back stays and says so, asks again after another, then leaves them', async ({
    page,
  }) => {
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
  });

  for (const leave of ['Done', 'Cancel']) {
    test(`after the warning, ${leave} works as ever and one Back leaves the house`, async ({
      page,
    }) => {
      const sent = saves(page);
      await fromSquare(page);
      await moveChest(page);
      await warned(page);
      await button(page, leave).click();
      await closed(page);
      await stands(page, 'home:chest', leave === 'Done' ? [6, 6] : [9, 3]);
      expect(sent).toHaveLength(leave === 'Done' ? 1 : 0);
      await page.goBack();
      await expect(page).toHaveURL(SQUARE);
    });
  }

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

  test('Back while “Saving…” keeps you in the house, saved, with no step too many', async ({
    page,
  }) => {
    const sent = saves(page);
    await fromSquare(page);
    await moveChest(page);
    const answer = await holdSave(page);
    await button(page, 'Done').click();
    await expect(button(page, 'Saving…')).toBeVisible();
    await page.goBack();
    await expect(page.locator('.deco__say')).toHaveText(
      'Your room is still being saved. Go back again to leave.',
    );
    await expect(page).toHaveURL(HOUSE);
    await answer(true);
    await closed(page);
    await stands(page, 'home:chest', [6, 6]);
    expect(sent).toHaveLength(1);
    await page.goBack();
    await expect(page).toHaveURL(SQUARE);
  });

  test('a save that fails after Back from Decorate is still told', async ({ page }) => {
    await fromSquare(page);
    await moveChest(page);
    const answer = await holdSave(page);
    await button(page, 'Done').click();
    await expect(button(page, 'Saving…')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(HOUSE);
    await answer(false);
    // In the room, or still in Decorate if Back waited for the answer.
    await expect(said(page, LOST('room')).or(said(page, 'Couldn’t save your room.'))).toBeVisible();
  });

  for (const ok of [true, false])
    test(`a second Back while “Saving…” shows the room, and the save goes on, ${ok ? 'landing' : 'failing'}`, async ({
      page,
    }) => {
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
      await answer(ok);
      if (ok) await stands(page, 'home:chest', [6, 6]);
      // With the room on screen already, at once.
      else await expect(said(page, LOST('room'))).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(SQUARE);
    });

  const toSquare = (page: Page) => page.getByRole('link', { name: '← Back to the square' });
  /** The second press by key: a click on the same spot this soon is a double tap’s. */
  const again = (page: Page) => toSquare(page).press('Enter');

  test('the way to the square asks once, like Back, and a double click is one press', async ({
    page,
  }) => {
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
  });

  test('with nothing changed, the way to the square leaves at once and adds no step', async ({
    page,
  }) => {
    await fromSquare(page);
    await toSquare(page).click();
    await expect(page).toHaveURL(SQUARE);
    await page.goBack();
    await closed(page);
    await page.goBack();
    await expect(page).toHaveURL(SQUARE);
  });

  test('the way to the square says the room is still being saved, then leaves', async ({
    page,
  }) => {
    await fromSquare(page);
    await moveChest(page);
    const answer = await holdSave(page);
    await button(page, 'Done').click();
    await toSquare(page).click();
    await expect(page.locator('.deco__say')).toHaveText(
      'Your room is still being saved. Go back again to leave.',
    );
    await again(page);
    await expect(page).toHaveURL(SQUARE);
    await answer(true);
  });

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

  test('no answer doesn’t pull the focus from the way to the square', async ({ page }) => {
    await page.clock.install();
    await fromSquare(page);
    await moveChest(page);
    const answer = await holdSave(page);
    await button(page, 'Done').click();
    await expect(button(page, 'Saving…')).toBeVisible();
    await toSquare(page).focus();
    await page.clock.runFor(10_000);
    await expect(page.locator('.deco__say')).toHaveText(UNSURE);
    await expect(toSquare(page)).toBeFocused();
    await answer(true);
  });

  for (const name of ['Done', 'Cancel']) {
    test(`a double tap on ${name} closes Decorate and does nothing in the room`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await fromSquare(page);
      await moveChest(page);
      const box = await button(page, name).boundingBox();
      if (!box) throw new Error('no button');
      // Two clicks that each count as one, as WebKit sends a touch double tap (#981).
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.click(x, y);
      await closed(page);
      await page.mouse.click(x, y);
      await expect(scene(page)).not.toHaveAttribute('data-walking', /.*/, { timeout: 0 });
      await expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
      await expect(scene(page)).toHaveAttribute('data-at', '0,4');
    });

    test(`a held Enter on ${name} doesn’t open Decorate again`, async ({ page }) => {
      await fromSquare(page);
      await moveChest(page);
      await button(page, name).focus();
      await page.keyboard.down('Enter');
      await expect(button(page, 'Decorate')).toBeFocused();
      // Held down: the key repeats.
      await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');
      await expect(editing(page)).toHaveCount(0);
    });
  }

  test('a save with no answer gives the buttons back; answered late, it closes if nothing was done since', async ({
    page,
  }) => {
    const { answer } = await unanswered(page);
    await answer(true);
    await closed(page);
    await stands(page, 'home:chest', [6, 6]);
  });

  test('a late answer closes nothing done since, and a second Done is sent after the first', async ({
    page,
  }) => {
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
  });

  test('a late answer while you go on decorating leaves you there', async ({ page }) => {
    const { answer } = await unanswered(page);
    await setOutChair(page);
    await answer(true);
    await expect(diamonds(page)).toHaveCount(COLS * ROWS);
    await expect(piece(page, 'home-chair')).toHaveCount(1);
    // The chest is saved now; the chair isn’t.
    await button(page, 'Cancel').click();
    await closed(page);
    await stands(page, 'home:chest', [6, 6]);
    await expect(piece(page, 'home-chair')).toHaveCount(0);
  });

  test('a reload in Decorate leaves no step behind, and Back works after it', async ({ page }) => {
    await fromSquare(page);
    await moveChest(page);
    await page.reload();
    await closed(page);
    await enter(page);
    await page.goBack();
    await closed(page);
    await page.goBack();
    await expect(page).toHaveURL(SQUARE);
  });

  for (const word of ['room', 'roof']) {
    test(`a save that fails after you left the ${word} is said when it next shows, once`, async ({
      page,
    }) => {
      const hash = word === 'roof' ? '#roof' : '';
      const show = async () => {
        await expect(button(page, 'Decorate')).toBeVisible();
        if (word === 'room') await furnished(page, STARTER);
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
      await page.goto(`/house?view=corner${hash}`);
      await goIn();
      const answer = await holdSave(page);
      await button(page, 'Done').click();
      await expect(button(page, 'Saving…')).toBeVisible();
      await leaveSaving();
      await answer(false);
      await page.goBack();
      await show();
      await expect(said(page, LOST(word))).toBeVisible();
      // Once: not the next time.
      await leaveHouse();
      await page.goBack();
      await show();
      await page.clock.runFor(2_000);
      await expect(page.getByText(LOST(word))).toHaveCount(0);
      // A failure seen in Decorate isn’t told again, and one that saves tells nothing.
      await page.unroute('**/rest/v1/rpc/save_home');
      await page.route('**/rest/v1/rpc/save_home', (route) =>
        route.fulfill({ status: 500, json: { message: 'boom' } }),
      );
      await goIn();
      await button(page, 'Done').click();
      await expect(said(page, `Couldn’t save your ${word}.`)).toBeVisible();
      await button(page, 'Cancel').click();
      await show();
      await page.clock.runFor(2_000);
      await expect(page.getByText(LOST(word))).toHaveCount(0);
      await page.unroute('**/rest/v1/rpc/save_home');
      await goIn();
      const saved = await holdSave(page);
      await button(page, 'Done').click();
      await leaveSaving();
      await saved(true);
      await page.goBack();
      await expect(button(page, 'Decorate')).toBeVisible();
      await page.clock.runFor(2_000);
      await expect(page.getByText(LOST(word))).toHaveCount(0);
    });
  }
});

// What the review of #1387 found.
test.describe('a save that outlasts its Decorate', () => {
  const BASMA = '00000000-0000-0000-0000-0000000000b2';
  const toSquare = (page: Page) => page.getByRole('link', { name: '← Back to the square' });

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

  test('after a climb the room waits for it, then stands as it was saved', async ({ page }) => {
    const answer = await sendChest(page, { roof: ROOF_STARTER });
    await leaveDecorate(page);
    await button(page, 'Up to the roof').click();
    await button(page, 'Down to your room').click();
    await furnished(page, STARTER);
    await button(page, 'Decorate').click();
    await expect(page.getByText('Your room is still being saved.')).toBeVisible();
    await expect(diamonds(page)).toHaveCount(0);
    await answer(true);
    await stands(page, 'home:chest', [6, 6]);
    await enter(page);
    await stands(page, 'home:chest', [6, 6]);
  });

  test('with no answer in 10 seconds, Decorate starts from what was sent', async ({ page }) => {
    await page.clock.install();
    await sendChest(page);
    await page.clock.runFor(10_000);
    await expect(button(page, 'Done')).toBeEnabled();
    await button(page, 'Cancel').click();
    await enter(page);
    await stands(page, 'home:chest', [6, 6]);
  });

  test('a late answer closes nothing while a piece is in your hand', async ({ page }) => {
    await page.clock.install();
    const answer = await sendChest(page);
    await page.clock.runFor(10_000);
    await expect(button(page, 'Done')).toBeEnabled();
    await button(page, 'Pick up the chair').click();
    await answer(true);
    await expect(diamonds(page)).toHaveCount(COLS * ROWS);
    await expect(button(page, 'Put it back')).toBeVisible();
  });

  test('a lost save is told in your own room, never in a friend’s', async ({ page }) => {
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
  });

  const LOOK = 'Your new look couldn’t be saved.';
  for (const first of ['look', 'room'] as const)
    test(`a lost look and a lost room are each told once, the ${first} first`, async ({ page }) => {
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
      const second = first === 'look' ? 'room' : 'look';
      await fail[first]();
      await expect(line).toContainText(words[first]);
      await fail[second]();
      await expect(line).toContainText(words[second]);
      await expect(line).toContainText(words[first]);
      // Each is added once: a line put back is read again.
      for (const word of Object.values(words))
        expect((await lines()).filter((l) => l.includes(word))).toHaveLength(1);
      // Whole on a small phone.
      await expect(line).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: `test-results/lost-both-${first}.png` });
    });

  test('a save that lands while you are at a friend’s leaves their room as it is', async ({
    page,
  }) => {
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
  });

  test('a save that fails and moves your seat back gets you up, at the door', async ({ page }) => {
    await signedIn(page, [], [], null, [], { owned: OWNED, home: CHAIR });
    await page.goto('/');
    await page.goto('/house?view=corner');
    await furnished(page, CHAIR);
    await enter(page);
    await lift(page, true, CHAIR, 'home-chair');
    await tapCell(page, true, [6, 7]);
    await expect(said(page, 'Set down the chair.')).toBeVisible();
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route('**/rest/v1/rpc/save_home', async (route) => {
      await held;
      await route.fulfill({ status: 500, json: {} });
    });
    await button(page, 'Done').click();
    await leaveDecorate(page);
    await stands(page, 'home-chair', [6, 7]);
    const news = await linesSaid(page, '.corner__news');
    await button(page, 'In this room').click();
    await button(page, 'Chair: sit down').click();
    await expect(scene(page)).toHaveAttribute('data-seated', 'true', { timeout: 10_000 });
    answer();
    await stands(page, 'home-chair', [2, 6]);
    await expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
    await expect(scene(page)).toHaveAttribute('data-at', '0,4');
    await expect.poll(news).toEqual(['You sit down on the chair.', 'You get up.']);
  });

  test('a save that fails and moves the seat you walk to stops you sitting there', async ({
    page,
  }) => {
    await page.clock.install();
    await signedIn(page, [], [], null, [], { owned: OWNED, home: CHAIR });
    await page.goto('/');
    await page.goto('/house?view=corner');
    await furnished(page, CHAIR);
    await enter(page);
    await lift(page, true, CHAIR, 'home-chair');
    await tapCell(page, true, [6, 7]);
    await expect(said(page, 'Set down the chair.')).toBeVisible();
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route('**/rest/v1/rpc/save_home', async (route) => {
      await held;
      await route.fulfill({ status: 500, json: {} });
    });
    await button(page, 'Done').click();
    await leaveDecorate(page);
    await stands(page, 'home-chair', [6, 7]);
    // The clock stands still, and the walk with it.
    await page.clock.pauseAt(Date.now() + 60_000);
    await button(page, 'In this room').click();
    await button(page, 'Chair: sit down').click();
    await expect(scene(page)).toHaveAttribute('data-walking', /.*/);
    answer();
    await stands(page, 'home-chair', [2, 6]);
    await page.clock.runFor(10_000);
    await expect(scene(page)).not.toHaveAttribute('data-walking', /.*/);
    await expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
    await expect(scene(page)).toHaveAttribute('data-at', '0,4');
  });

  test('a double tap on the way to the square, with nothing changed, is one press', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], { owned: OWNED, home: STARTER });
    await page.goto('/');
    await page.goto('/house?view=corner');
    await furnished(page, STARTER);
    await enter(page);
    // Both clicks before the step back has arrived, each counting as one, as WebKit sends them.
    await toSquare(page).evaluate((link) => {
      const r = link.getBoundingClientRect();
      for (let i = 0; i < 2; i++)
        link.dispatchEvent(
          new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            detail: 1,
            clientX: r.x + r.width / 2,
            clientY: r.y + r.height / 2,
          }),
        );
    });
    await expect(page).toHaveURL(/\/$/);
    // One step back, not two: the house is still behind the square.
    await page.goBack();
    await expect(page).toHaveURL(/\/house\?view=corner$/);
  });

  test('an arrow with a piece held says only whether it fits', async ({ page }) => {
    await decorate(page);
    const lines = await linesSaid(page, '.deco__say');
    await button(page, 'Pick up the chair').click();
    await expect.poll(async () => (await lines()).join(' ')).toContain('Holding the chair.');
    const before = (await lines()).length;
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await lines()).length).toBeGreaterThan(before);
    const after = (await lines()).slice(before);
    expect(after.join(' ')).not.toContain('Holding the chair.');
    await expect(page.locator('.deco__say')).toHaveAttribute('aria-atomic', 'false');
  });
});
