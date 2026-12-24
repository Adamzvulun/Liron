import type { Page } from '@playwright/test';
import { COLS, floorPoint, ROWS } from '../../src/core/home/corner/grid.ts';
import {
  FURNITURE_PIECES,
  ROOF_STARTER,
  STARTER,
  type Layout,
  type Placed,
} from '../../src/core/home/layout.ts';
import { cellFeet } from '../../src/core/home/projection.ts';
import {
  at,
  BARE,
  DEFS,
  hung,
  scene,
  piece,
  diamonds,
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
  tapCell,
  pointOn,
  lift,
  tabTo,
  keyTo,
  focusKept,
  focusSensible,
  axe,
  everyDiamond,
} from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { signedIn, type Extras } from './fake-supabase.ts';

// Decorating Your House from the corner (#1025), at /house?view=corner: today's Decorate on a
// 14 × 10 floor of diamonds. It is a preview and saves nothing until #1029. Each diamond is a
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

// ---- What is on the screen ----

const PREVIEW = /preview|nothing[^.]*saved|(\bnot\b|n[’']t)[^.]{0,20}\bsaved?\b/i;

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

async function decorate(page: Page, layout: Layout = STARTER, extras: Extras = {}) {
  await open(page, layout, extras);
  await enter(page);
}

// ---- The journeys ----

test.describe('the way in and back', () => {
  test('Decorate says it saves nothing; Done and Cancel bring you back, again and again', async ({
    page,
  }) => {
    const sent = saves(page);
    await open(page);
    await expect(diamonds(page)).toHaveCount(0);
    for (const leave of ['Done', 'Cancel', 'Done']) {
      await enter(page);
      await focusKept(page);
      await expect(page.getByText(PREVIEW).first()).toBeVisible();
      await expect(
        page.getByText('This is a preview: changes here aren’t saved yet.', { exact: true }),
      ).toBeVisible();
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
    expect(sent).toEqual([]);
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
    await enter(page);
    await moveChest();
    await page.getByRole('link', { name: '← Back to your house' }).click();
    await expect(page.locator('.room__stage')).toBeVisible();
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

  test('Done keeps the changed room on screen until you leave', async ({ page, isMobile }) => {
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
    await page.getByRole('link', { name: '← Back to your house' }).click();
    await expect(page.locator('.room__stage')).toBeVisible();
    await page.goBack();
    await furnished(page, STARTER);
    await stands(page, 'home:chest', [9, 3]);
    expect(sent).toEqual([]);
  });

  test('after a preview, today’s Decorate can still change the room and save it', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await decorate(page);
    // A square today's room of 12 × 5 hasn't got.
    await lift(page, isMobile, STARTER, 'home:chest');
    await tapCell(page, isMobile, [13, 9]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await button(page, 'Done').click();
    await expect(button(page, 'Decorate')).toBeVisible();
    expect(sent).toEqual([]);

    await page.getByRole('link', { name: '← Back to your house' }).click();
    const room = page.locator('.room:not(.room--loading)');
    const stage = page.locator('.room__stage');
    await expect(stage).toBeVisible();
    await page.getByRole('button', { name: 'Decorate' }).click();
    await expect(room).toHaveAttribute('aria-label', /decorating/);
    const tap = async (col: number, row: number) => {
      const [x, y] = cellFeet(col, row);
      await room.evaluate((el, x) => {
        const s = el.querySelector('.room__stage') as HTMLElement;
        el.scrollTo({ left: (x * s.getBoundingClientRect().width) / 1920 - el.clientWidth / 2 });
      }, x);
      await room.scrollIntoViewIfNeeded();
      const box = await stage.boundingBox();
      if (!box) throw new Error('no room');
      await page.mouse.click(box.x + (x * box.width) / 1920, box.y + (y * box.width) / 1920);
    };
    await tap(9, 4);
    await expect(said(page, holding('travel chest'))).toBeVisible();
    await tap(6, 4);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await button(page, 'Done').click();
    await expect(page.getByRole('button', { name: 'Decorate' })).toBeVisible();
    expect(sent).toHaveLength(1);
    expect((JSON.parse(sent[0] ?? '{}') as { p_layout: Layout }).p_layout.pieces).toContainEqual({
      id: 'home:chest',
      at: [6, 3],
      facing: 'left',
    });
  });

  test('a room that couldn’t be read isn’t offered for decorating, and says so', async ({
    page,
  }) => {
    await signedIn(page);
    await page.route('**/rest/v1/rpc/my_home', (route) => route.fulfill({ status: 500, json: {} }));
    await page.goto('/house?view=corner');
    await furnished(page, STARTER);
    await expect(page.getByText(/can’t be decorated/)).toBeVisible();
    await expect(button(page, 'Decorate')).toHaveCount(0);
  });
});

test.describe('by tap', () => {
  test('move: tap the drawing, then a diamond anywhere on the 14 × 10 floor', async ({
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
    await tapCell(page, isMobile, [13, 9]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await stands(page, 'home:chest', [12, 8]);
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
    await expect(
      said(page, 'Move the clock first: tap a cell, or use the arrow keys.'),
    ).toBeVisible();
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

  test('Done with a piece still in hand puts it back, and saves nothing', async ({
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
    expect(sent).toEqual([]);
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
    expect(sent).toEqual([]);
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
    await keyTo(page, [13, 9]);
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the chair.')).toBeVisible();
    await stands(page, 'home-chair', [13, 9]);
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
    await keyTo(page, [0, 2]);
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
    // The diamond at the foot of the second wall place.
    await keyTo(page, [0, 1]);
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
    await keyTo(page, [0, 1]);
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await focusSensible(page);
    await hangs(page, 'home-clock', 1);
    await expect(onWall(page, 'clock')).toHaveCount(1);
    expect(sent).toEqual([]);
  });
});

test.describe('refused, in today’s words', () => {
  /** The cushion in the front corner has one free neighbor left, [13, 8]. */
  const layout = plus(at('home-cushion', 13, 9), at('home-chair', 12, 9, 'left'));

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
    await tapCell(page, isMobile, [13, 8]);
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
});

test.describe('the diamonds', () => {
  test('140 named buttons, each 24 px or more at 360 px wide, each brought into view', async ({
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
      [13, 9],
      [13, 0],
      [0, 9],
      [0, 0],
    ] as const) {
      await show(page, true, floorPoint(corner[0] + 0.5, corner[1] + 0.5));
      // Looking round is not setting down.
      await expect(button(page, 'Put it back')).toBeVisible();
      await expect(said(page, 'Set down')).toHaveCount(0);
    }
    await tapCell(page, true, [0, 9]);
    await expect(said(page, 'Set down the plant.')).toBeVisible();
    await stands(page, 'home-plant', [0, 9]);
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
