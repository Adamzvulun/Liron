import AxeBuilder from '@axe-core/playwright';
import type { Browser, Page } from '@playwright/test';
import { CORNER, floorPoint, GRIDS, HALF_H, HALF_W } from '../../src/core/home/corner/grid.ts';
import { ROOF_STARTER, STARTER, STARTER_PIECES, type Layout } from '../../src/core/home/layout.ts';
import { cellFeet, floorPoint as todaysFloorPoint } from '../../src/core/home/projection.ts';
import { expect, test } from './fixtures.ts';
import { at } from './decorating.ts';
import { wireRelay } from './fake-realtime.ts';
import { friendCard, signedIn } from './fake-supabase.ts';
import { overFigure, roundTheRoof, SMALL_PHONES, viewSet } from './over-figure.ts';

// Visiting together, live (task 9.1, #482; the-home.md §17). Two pages share one fake Realtime
// relay: Adam visits Basma's house, and Basma is at home. Who may join a `visit:` line is tested
// in the database (fellowship.test.ts, "the wire").
//
// Today's view keeps its two journeys, on `.room__stage`. The corner view (#1026, `?view=corner`)
// has the rest, and whoever sits is also seen across the two views. The roof's own walk is on
// today's; the corner roof's (#1027) are at the end.
//
// The corner view says who is where as today's room does: `data-host` and `data-guests` on
// `.corner__scene`. A friend's figure is a `g[data-friend="<name>"]` drawn like your own: its
// feet in `transform`, its side in `data-facing`.

const ADAM = '00000000-0000-0000-0000-000000000001';
const BASMA = '00000000-0000-0000-0000-0000000000b2';

async function pair(browser: Browser, layout?: Layout, roof: Layout = ROOF_STARTER) {
  const relay = wireRelay();
  const guest = await (await browser.newContext()).newPage();
  const host = await (await browser.newContext()).newPage();
  await relay.connect(guest);
  await relay.connect(host);
  await signedIn(guest, [], [], null, [], {
    fellowship: {
      friends: [friendCard(BASMA, 'Basma')],
      roofs: { [BASMA]: roof },
      ...(layout && { homes: { [BASMA]: layout } }),
    },
  });
  const asBasma = (page: Page) =>
    signedIn(page, [], [], null, [], {
      me: { id: BASMA, name: 'Basma' },
      fellowship: { friends: [friendCard(ADAM, 'Adam')] },
      roof,
      ...(layout && { home: layout }),
    });
  await asBasma(host);
  return { relay, guest, host, asBasma };
}

type View = 'today' | 'corner';
type Square = readonly [number, number];
const named = (view: View) => (view === 'today' ? 'today’s view' : 'the corner view');
const query = (view: View) => (view === 'corner' ? '?view=corner' : '');

/** A room with a chair by the door, turned away: a seat whose facing shows. */
const CHAIR: Layout = {
  ...STARTER,
  pieces: [...STARTER.pieces, { id: 'home-chair', at: [3, 4], facing: 'away' }],
};

const scene = (page: Page, view: View) =>
  page.locator(view === 'today' ? '.room__stage' : '.corner__scene');
/** The room is in, and can be walked in. */
async function inRoom(page: Page, view: View) {
  await expect(scene(page, view)).toBeVisible({ timeout: 10_000 });
  if (view === 'corner') await expect(page.locator('.corner__loading')).toHaveCount(0);
}
async function home(page: Page, view: View) {
  await page.goto(`/house${query(view)}`);
  await inRoom(page, view);
}
async function visit(page: Page, view: View) {
  await page.goto(`/house/visit/${BASMA}${query(view)}`);
  await inRoom(page, view);
}
const myRoom = (page: Page) => page.getByRole('group', { name: /^Your room/ });
const theirRoom = (page: Page) => page.getByRole('group', { name: /^Basma’s room/ });
async function press(group: ReturnType<typeof myRoom>, key: string, times = 1) {
  for (let i = 0; i < times; i++) await group.press(key);
}

const me = (page: Page, view: View) =>
  page.locator(
    view === 'today' ? '.room__avatar' : '.corner__scene g[data-facing]:not([data-friend])',
  );
/** The friend's figure: on today's view a guest sees their host, a host their guest. */
const friend = (page: Page, view: View, name: 'Basma' | 'Adam' | 'Carim') =>
  page.locator(
    view === 'corner'
      ? `.corner__scene g[data-friend="${name}"]`
      : name === 'Basma'
        ? '.room__host'
        : '.room__guest',
  );
/**
 * Where a figure is drawn, and which way it is turned (the corner view says). Whole px: a
 * friend's seat in today's view comes over the line rounded.
 */
const drawn = async (figure: ReturnType<typeof me>) => {
  const { at, facing } = await figure.evaluate((el) => ({
    at: el.getAttribute('transform') ?? (el as HTMLElement).style.transform,
    facing: el.getAttribute('data-facing'),
  }));
  return { at: at.replace(/-?[\d.]+(?=px)/g, (n) => String(Math.round(Number(n)))), facing };
};
/** The numbers of a `translate(x y)`, in either view's spelling. */
const numbers = async (figure: ReturnType<typeof me>) =>
  ((await drawn(figure)).at.match(/-?[\d.]+/g) ?? []).map(Number);

const middle = ([col, row]: Square) => floorPoint(col + 0.5, row + 0.5);

/** A tap on the floor square itself, as a finger does. */
async function tapSquare(page: Page, view: View, square: Square) {
  const [x, y] = view === 'corner' ? middle(square) : cellFeet(...square);
  await scene(page, view).scrollIntoViewIfNeeded();
  const [sx, sy] = await scene(page, view).evaluate(
    (el, [px, py]) => {
      if (el instanceof SVGSVGElement) {
        const p = new DOMPoint(px, py).matrixTransform(el.getScreenCTM() as DOMMatrix);
        return [p.x, p.y] as const;
      }
      // On a phone today's room pans: bring the square to the middle first, as a finger would.
      const at = () => {
        const box = el.getBoundingClientRect();
        return [box.x + (px * box.width) / 1920, box.y + (py * box.width) / 1920] as const;
      };
      const pane = el.parentElement as HTMLElement;
      const view = pane.getBoundingClientRect();
      pane.scrollBy({ left: at()[0] - (view.x + view.width / 2), behavior: 'instant' });
      return at();
    },
    [x, y] as const,
  );
  await page.mouse.click(sx, sy);
}

/** Picks a thing from "In this room", which the corner view keeps behind its button. */
async function pick(page: Page, view: View, name: string) {
  if (view === 'corner')
    await page.getByRole('button', { name: 'In this room', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'In this room' })
    .getByRole('button', { name, exact: true })
    .click();
}

/** Sits on the chair, and waits until you're seen to be on it. */
async function sit(page: Page, view: View) {
  await pick(page, view, 'Chair: sit down');
  await expect(scene(page, view)).toHaveAttribute('data-seated', 'true', { timeout: 10_000 });
}

/** Keeps every place the friend's figure is put from now on. */
const watch = (page: Page, name: string) =>
  scene(page, 'corner').evaluate((svg, name) => {
    const figure = () => svg.querySelector(`g[data-friend="${name}"]`);
    const seen = [figure()?.getAttribute('transform') ?? ''];
    (window as unknown as { seen: string[] }).seen = seen;
    new MutationObserver(() => {
      const at = figure()?.getAttribute('transform') ?? '';
      if (at !== seen.at(-1)) seen.push(at);
    }).observe(svg, { subtree: true, childList: true, attributeFilter: ['transform'] });
  }, name);
/** The places watched, as (fractional) column and row, a square's middle being whole numbers. */
const watched = async (page: Page) =>
  (await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).map((t) => {
    const [x = NaN, y = NaN] = (t.match(/-?[\d.]+/g) ?? []).map(Number);
    const across = (x - CORNER[0]) / HALF_W;
    const down = (y - CORNER[1]) / HALF_H;
    return [(down + across) / 2 - 0.5, (down - across) / 2 - 0.5] as const;
  });

test.describe('visiting together, live (#482)', () => {
  // #1303: with several tabs you're in one place, the tab you last did something in.
  test('a host with two tabs is seen where they last did something', async ({ browser }) => {
    test.setTimeout(60_000);
    const { relay, guest, host, asBasma } = await pair(browser);
    await host.goto('/house');
    await guest.goto(`/house/visit/${BASMA}`);
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    const second = await host.context().newPage();
    await relay.connect(second);
    await asBasma(second);
    await second.goto('/house');
    await inRoom(second, 'today');
    await second.getByRole('button', { name: 'Up to the roof' }).click();
    await expect(guest.getByText('Basma is home, up on the roof.')).toBeVisible();
    await host.getByRole('group', { name: /^Your room/ }).press('ArrowRight');
    await expect(guest.locator('.room__stage')).toHaveAttribute('data-host', 'live:1,4');
    await expect(guest.getByText('Basma is home.')).toBeVisible();
    // Two beats later (one is every 5 s) the tab on the roof has still said nothing.
    const said = (room: string) =>
      relay.sent.filter((m) => {
        const p = m.payload as { u?: string; r?: string };
        return p.u === BASMA && p.r === room;
      }).length;
    const [below, above] = [said('home'), said('roof')];
    await expect.poll(() => said('home'), { timeout: 15_000 }).toBeGreaterThanOrEqual(below + 2);
    expect(said('roof')).toBe(above);
    await expect(guest.locator('.room__stage')).toHaveAttribute('data-host', 'live:1,4');
    await expect(guest.getByText('Basma is home.')).toBeVisible();
    // Leaving the house in one tab leaves you there in the other.
    await host.getByRole('link', { name: 'Back to the square' }).click();
    await expect(guest.getByText('Basma is home, up on the roof.')).toBeVisible();
  });

  // The roof's journey: today's view only, until the corner view has a roof (#1027).
  test('a guest and a host at home see each other walk', async ({ browser }) => {
    test.setTimeout(60_000);
    const { relay, guest, host } = await pair(browser);
    await host.goto('/house');
    await guest.goto(`/house/visit/${BASMA}`);
    const guestStage = guest.locator('.room__stage');
    const hostStage = host.locator('.room__stage');

    // Each comes in through their door; each sees the other there.
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
    await expect(guestStage).toHaveAttribute('data-host', 'live:0,4');
    await expect(hostStage).toHaveAttribute('data-guests', 'Adam:0,4');

    // Adam walks a cell; Basma sees it. Basma walks too; Adam sees it.
    await guest.getByRole('group', { name: /^Basma’s room/ }).press('ArrowRight');
    await expect(hostStage).toHaveAttribute('data-guests', 'Adam:1,4');
    await host.getByRole('group', { name: /^Your room/ }).press('ArrowRight');
    await expect(guestStage).toHaveAttribute('data-host', 'live:1,4');

    // Only whose house, the room, the cell, a seat and who sent it and when go over the line.
    const moves = relay.sent.filter((m) => m.topic.endsWith(`visit:${ADAM}:${BASMA}`));
    expect(moves.length).toBeGreaterThan(0);
    for (const m of moves) {
      expect(Object.keys(m.payload as object).sort()).toEqual(
        (m.payload as { s?: unknown }).s
          ? ['c', 'h', 'r', 's', 't', 'u']
          : ['c', 'h', 'r', 't', 'u'],
      );
    }

    // Basma climbs to her roof: Adam is told, and she's no longer in his room.
    await host.getByRole('button', { name: 'Up to the roof' }).click();
    await expect(guest.getByText('Basma is home, up on the roof.')).toBeVisible();
    await expect(guestStage).not.toHaveAttribute('data-host', /.+/);
    await expect(host.getByText('Adam is down in your room.')).toBeVisible();
    // He follows her up.
    await guest.getByRole('button', { name: 'Up to their roof' }).click();
    await expect(guest.getByText('Basma is home.')).toBeVisible();
    await expect(host.getByText('Adam is here.')).toBeVisible();

    // Adam goes home: Basma sees him leave at once.
    await guest.getByRole('link', { name: '← Back to your house' }).click();
    await expect(host.getByText('Adam is here.')).toBeHidden();
    await expect(host.locator('.room__stage')).not.toHaveAttribute('data-guests', /.+/);
    await guest.context().close();
    await host.context().close();
  });

  // What the corner view's journeys check and nothing else does on today's view.
  test('a tap makes a friend wave, and one who leaves and comes back is there once', async ({
    browser,
    isMobile,
  }) => {
    test.setTimeout(45_000);
    const { guest, host } = await pair(browser);
    await home(host, 'today');
    await visit(guest, 'today');
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
    if (isMobile)
      for (const line of [guest.getByText('Basma is home.'), host.getByText('Adam is here.')]) {
        await line.scrollIntoViewIfNeeded();
        await expect(line).toBeInViewport({ ratio: 1 });
        // Nothing lies over it, and the screen doesn't scroll sideways.
        await line.click({ trial: true });
        expect(
          await line
            .page()
            .evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
      }

    await press(myRoom(host), 'ArrowRight', 2);
    await expect(scene(guest, 'today')).toHaveAttribute('data-host', 'live:2,4');
    await tapSquare(guest, 'today', [2, 4]);
    await expect(guest.getByText('Basma waves.')).toBeVisible();
    await expect(scene(guest, 'today')).toHaveAttribute('data-at', '0,4');

    await guest.getByRole('link', { name: '← Back to your house' }).click();
    await expect(host.getByText('Adam is here.')).toBeHidden();
    await expect(friend(host, 'today', 'Adam')).toHaveCount(0);
    await visit(guest, 'today');
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
    await expect(scene(host, 'today')).toHaveAttribute('data-guests', 'Adam:0,4');
    await expect(friend(host, 'today', 'Adam')).toHaveCount(1);
    await guest.context().close();
    await host.context().close();
  });

  test('a host who isn’t home stands by the window, as before', async ({ browser }) => {
    test.setTimeout(30_000);
    const { guest, host } = await pair(browser);
    await guest.goto(`/house/visit/${BASMA}`);
    await expect(guest.getByRole('group', { name: /^Basma’s room/ })).toBeVisible();
    await expect(guest.locator('.room__stage')).toHaveAttribute('data-host', /^still:/);
    await expect(guest.getByText('Basma is home.')).toBeHidden();
    await guest.context().close();
    await host.context().close();
  });
});

const CARIM = '00000000-0000-0000-0000-0000000000c3';

/** Basma at home, and two of her friends to come by: Adam (`guest`) and Carim (`other`). */
async function trio(browser: Browser, roof = ROOF_STARTER) {
  const { relay, guest, host } = await pair(browser);
  await signedIn(host, [], [], null, [], {
    roof,
    me: { id: BASMA, name: 'Basma' },
    fellowship: { friends: [friendCard(ADAM, 'Adam'), friendCard(CARIM, 'Carim')] },
  });
  const other = await (await browser.newContext()).newPage();
  await relay.connect(other);
  await signedIn(other, [], [], null, [], {
    me: { id: CARIM, name: 'Carim' },
    fellowship: { friends: [friendCard(BASMA, 'Basma')], roofs: { [BASMA]: roof } },
  });
  return { relay, guest, other, host };
}

test.describe('visiting on the corner view (#1026)', () => {
  const view = 'corner';
  test('a friend walks, leaves and comes back, and the lines say so', async ({
    browser,
    isMobile,
  }) => {
    test.setTimeout(45_000);
    const { relay, guest, host } = await pair(browser);
    await home(host, view);
    await visit(guest, view);

    await expect(guest.getByRole('heading', { name: 'Basma’s house' })).toBeVisible();
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
    await expect(scene(guest, view)).toHaveAttribute('data-host', 'live:0,4');
    await expect(scene(host, view)).toHaveAttribute('data-guests', 'Adam:0,4');
    await expect(friend(guest, view, 'Basma')).toBeVisible();
    await expect(friend(host, view, 'Adam')).toBeVisible();

    await press(theirRoom(guest), 'ArrowRight');
    await expect(scene(host, view)).toHaveAttribute('data-guests', 'Adam:1,4');
    await press(myRoom(host), 'ArrowRight', 2);
    await expect(scene(guest, view)).toHaveAttribute('data-host', 'live:2,4');
    for (const m of relay.sent.filter((m) => m.topic.endsWith(`visit:${ADAM}:${BASMA}`)))
      expect(Object.keys(m.payload as object).sort()).toEqual(['c', 'h', 'r', 't', 'u']);

    if (isMobile)
      for (const line of [guest.getByText('Basma is home.'), host.getByText('Adam is here.')]) {
        await line.scrollIntoViewIfNeeded();
        await expect(line).toBeInViewport({ ratio: 1 });
        // Nothing lies over it, and the screen doesn't scroll sideways.
        await line.click({ trial: true });
        expect(
          await line
            .page()
            .evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
      }

    // Adam goes home: Basma sees him leave at once. He comes back: there is one of him.
    await guest.getByRole('link', { name: '← Back to your house' }).click();
    await expect(host.getByText('Adam is here.')).toBeHidden();
    await expect(scene(host, view)).not.toHaveAttribute('data-guests', /.+/);
    await expect(friend(host, view, 'Adam')).toHaveCount(0);
    // The empty line stays in the page, so the next one is read out.
    await expect(host.locator('.corner__company')).toHaveCSS('display', 'block');
    await visit(guest, view);
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
    await expect(scene(host, view)).toHaveAttribute('data-guests', 'Adam:0,4');
    await expect(friend(host, view, 'Adam')).toHaveCount(1);
    await guest.context().close();
    await host.context().close();
  });

  test('a friend stands aside on your square, waves to a tap, and is never in the way', async ({
    browser,
  }) => {
    test.setTimeout(45_000);
    const { guest, host } = await pair(browser);
    await home(host, view);
    await visit(guest, view);
    await expect(scene(guest, view)).toHaveAttribute('data-host', 'live:0,4', {
      timeout: 10_000,
    });
    await expect(scene(host, view)).toHaveAttribute('data-guests', 'Adam:0,4');
    const aside = async (page: Page, name: 'Basma' | 'Adam') => {
      await expect
        .poll(async () => {
          const [x = 0, y = 0] = await numbers(me(page, view));
          const [fx = 0, fy = 0] = await numbers(friend(page, view, name));
          const apart = Math.hypot(fx - x, fy - y);
          return apart > 20 && apart < 150 ? 'aside' : `${Math.round(apart)} px apart`;
        })
        .toBe('aside');
    };
    // Both came in by the door.
    await aside(guest, 'Basma');
    await aside(host, 'Adam');
    // A tap on them: a wave, and you stay where you are.
    await press(myRoom(host), 'ArrowRight', 2);
    await expect(scene(guest, view)).toHaveAttribute('data-host', 'live:2,4');
    await tapSquare(guest, view, [2, 4]);
    await expect(guest.getByText('Basma waves.')).toBeVisible();
    await expect(scene(guest, view)).toHaveAttribute('data-at', '0,4');

    await expect(scene(host, view)).toHaveAttribute('data-guests', 'Adam:0,4');
    await tapSquare(host, view, [0, 4]);
    await expect(host.getByText('Adam waves.')).toBeVisible();
    await expect(scene(host, view)).toHaveAttribute('data-at', '2,4');
    // Walking onto their square is fine, and meeting again they're side by side.
    await press(theirRoom(guest), 'ArrowRight', 2);
    await expect(scene(guest, view)).toHaveAttribute('data-at', '2,4');
    await expect(scene(host, view)).toHaveAttribute('data-guests', 'Adam:2,4');
    await aside(guest, 'Basma');
    await aside(host, 'Adam');
    await guest.context().close();
    await host.context().close();
  });

  test('two friends come by: you see both, and each sees only you', async ({ browser }) => {
    test.setTimeout(60_000);
    const { guest, other, host } = await trio(browser);
    await home(host, view);
    await visit(guest, view);
    await visit(other, view);
    await expect(host.getByText(/^(Adam and Carim|Carim and Adam) are here\.$/)).toBeVisible({
      timeout: 10_000,
    });
    await press(theirRoom(guest), 'ArrowRight', 2);
    await press(theirRoom(other), 'ArrowRight');
    await expect(scene(host, view)).toHaveAttribute('data-guests', /Adam:2,4/);
    await expect(scene(host, view)).toHaveAttribute('data-guests', /Carim:1,4/);
    const guests = host.locator('.corner__scene g[data-friend]');
    await expect(guests).toHaveCount(2);
    // Said is not arrived: the corner view still walks them there, and the drawing order swaps
    // as one arrives, so `first` and `last` could both read the same one on the way.
    for (const [name, square] of [
      ['Adam', [2, 4]],
      ['Carim', [1, 4]],
    ] as const)
      await expect(host.locator(`.corner__scene g[data-friend="${name}"]`)).toHaveAttribute(
        'transform',
        `translate(${middle(square).join(' ')})`,
      );
    await expect.poll(async () => (await drawn(guests.first())).at).not.toBe('');
    expect((await drawn(guests.first())).at).not.toBe((await drawn(guests.last())).at);
    for (const page of [guest, other])
      await expect(page.locator('.corner__scene g[data-friend]')).toHaveCount(1);
    await Promise.all([guest, other, host].map((p) => p.context().close()));
  });

  test('in their house the shelf and letterbox are theirs, the rest says a line', async ({
    browser,
  }) => {
    test.setTimeout(45_000);
    const { guest, host } = await pair(browser);
    await visit(guest, view);
    for (const [thing, title] of [
      ['Shelf: see their trophies', 'Basma’s trophies'],
      ['Letterbox: leave a note', 'Basma’s letterbox'],
    ] as const) {
      await pick(guest, view, thing);
      const dialog = guest.getByRole('dialog', { name: title });
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await dialog.getByRole('button', { name: 'Back to the room' }).click();
      await expect(dialog).toHaveCount(0);
    }
    const cupboard = STARTER_PIECES.find((d) => d.id === 'home:cupboard');
    await pick(guest, view, 'Cupboard: look');
    await expect(guest.getByText(cupboard?.visit ?? cupboard?.line ?? '?')).toBeVisible({
      timeout: 10_000,
    });
    await expect(guest.getByRole('dialog')).toHaveCount(0);
    await guest.context().close();
    await host.context().close();
  });

  test('a tab from before, which says only the point, is still seen', async ({ browser }) => {
    test.setTimeout(45_000);
    const { relay, guest, host } = await pair(browser, CHAIR);
    const topic = `visit:${ADAM}:${BASMA}`;
    await visit(guest, view);
    // The guest's line is open once it has said where it is.
    await expect
      .poll(() => relay.sent.filter((m) => m.topic.endsWith(topic)).length)
      .toBeGreaterThan(0);
    const [x, y] = todaysFloorPoint(3.5, 4.7);
    relay.say(topic, 'here', {
      h: BASMA,
      r: 'home',
      c: [2, 4],
      s: [Math.round(x), Math.round(y), 4],
    });
    await expect(guest.getByText('Basma is home.')).toBeVisible();
    await expect(scene(guest, view)).toHaveAttribute('data-host', 'live:2,4');
    // The point means nothing in the corner room: they stand on the square they said.
    await expect
      .poll(() => numbers(friend(guest, view, 'Basma')), { timeout: 10_000 })
      .toEqual([...middle([2, 4])]);
    await guest.context().close();
    await host.context().close();
  });
});

// Both tabs on the corner view, and one tab on each: whoever sits, the other sees it.
for (const [hostView, guestView] of [
  ['corner', 'corner'],
  ['corner', 'today'],
  ['today', 'corner'],
] as const)
  test(`host on ${named(hostView)}, guest on ${named(guestView)}: each sees the other sit and get up (#1026)`, async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const { guest, host } = await pair(browser, CHAIR);
    await home(host, hostView);
    await visit(guest, guestView);
    await expect(scene(guest, guestView)).toHaveAttribute('data-host', 'live:0,4', {
      timeout: 10_000,
    });
    await expect(scene(host, hostView)).toHaveAttribute('data-guests', 'Adam:0,4');
    await sit(host, hostView);
    await sit(guest, guestView);
    // A friend in your chair is drawn just as you are in it, turned the same way.
    for (const [page, view, name] of [
      [guest, guestView, 'Basma'],
      [host, hostView, 'Adam'],
    ] as const) {
      const mine = await drawn(me(page, view));
      if (view === 'corner') expect(mine.facing).toBe('back true');
      await expect(friend(page, view, name)).toHaveCount(1);
      await expect.poll(() => drawn(friend(page, view, name)), { timeout: 10_000 }).toEqual(mine);
    }
    // She gets up and walks back toward the door.
    const seat = await drawn(friend(guest, guestView, 'Basma'));
    await press(myRoom(host), 'ArrowLeft');
    await expect
      .poll(async () => (await drawn(friend(guest, guestView, 'Basma'))).at)
      .not.toBe(seat.at);
    await expect(guest.getByText('Basma is home.')).toBeVisible();
    await guest.context().close();
    await host.context().close();
  });

// From the room, a friend up on a roof is said, not drawn.
test('the corner view says when a friend is up on the roof (#1026)', async ({ browser }) => {
  test.setTimeout(60_000);
  const first = await pair(browser);
  await home(first.host, 'today');
  await visit(first.guest, 'corner');
  await expect(first.guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
  await first.host.getByRole('button', { name: 'Up to the roof' }).click();
  await expect(first.guest.getByText('Basma is home, up on the roof.')).toBeVisible();
  await expect(scene(first.guest, 'corner')).not.toHaveAttribute('data-host', /.+/);
  await expect(friend(first.guest, 'corner', 'Basma')).toHaveCount(0);
  await first.guest.context().close();
  await first.host.context().close();

  const second = await pair(browser);
  await home(second.host, 'corner');
  await visit(second.guest, 'today');
  await expect(second.host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
  await second.guest.getByRole('button', { name: 'Up to their roof' }).click();
  await expect(second.host.getByText('Adam is up on your roof.')).toBeVisible();
  await expect(friend(second.host, 'corner', 'Adam')).toHaveCount(0);
  for (const p of [second.guest, second.host]) await p.context().close();
});

test.describe('a friend in the corner room (#1026)', () => {
  test('walks along the squares, to the new room’s own: no slide, no jump', async ({ browser }) => {
    test.setTimeout(60_000);
    const { guest, host } = await pair(browser);
    await home(host, 'corner');
    await visit(guest, 'corner');
    await expect(scene(guest, 'corner')).toHaveAttribute('data-host', 'live:0,4', {
      timeout: 10_000,
    });
    await expect(scene(host, 'corner')).toHaveAttribute('data-guests', 'Adam:0,4');
    // Three or four across and seven down: a straight slide would cut over the squares' corners.
    for (const [walker, watcher, name, to, said] of [
      [host, guest, 'Basma', [3, 11], 'data-host'],
      [guest, host, 'Adam', [4, 11], 'data-guests'],
    ] as const) {
      await watch(watcher, name);
      await tapSquare(walker, 'corner', to);
      await expect(scene(watcher, 'corner')).toHaveAttribute(
        said,
        new RegExp(`:${to.join(',')}$`),
        {
          timeout: 10_000,
        },
      );
      await expect
        .poll(() => numbers(friend(watcher, 'corner', name)), { timeout: 10_000 })
        .toEqual([...middle(to)]);
      const places = await watched(watcher);
      expect(places.length, 'places on the way').toBeGreaterThan(5);
      const off = (n: number) => Math.abs(n - Math.round(n));
      for (const [i, [col, row]] of places.entries()) {
        expect(
          Math.min(off(col), off(row)),
          `off the squares’ lines at ${col},${row}`,
        ).toBeLessThan(0.25);
        const [c, r] = places[i - 1] ?? [col, row];
        expect(Math.hypot(col - c, row - r), 'one step between frames').toBeLessThan(2);
      }
    }
    await guest.context().close();
    await host.context().close();
  });

  test('a friend sits on a square the smaller house didn’t have, seen both ways', async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const far: Layout = {
      ...STARTER,
      pieces: [...STARTER.pieces, { id: 'home-chair', at: [15, 11], facing: 'away' }],
    };
    const { guest, host } = await pair(browser, far);
    // The walk is the test before's: here they are there at once.
    for (const page of [guest, host]) await page.emulateMedia({ reducedMotion: 'reduce' });
    await home(host, 'corner');
    await visit(guest, 'corner');
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    for (const [sitter, watcher, name] of [
      [host, guest, 'Basma'],
      [guest, host, 'Adam'],
    ] as const) {
      await sit(sitter, 'corner');
      const [x = 0, y = 0] = await numbers(me(sitter, 'corner'));
      const [cx, cy] = middle([15, 11]);
      expect(Math.hypot(x - cx, y - cy), 'sat on the far chair').toBeLessThan(80);
      await expect
        .poll(() => drawn(friend(watcher, 'corner', name)), { timeout: 10_000 })
        .toEqual(await drawn(me(sitter, 'corner')));
    }
    await guest.context().close();
    await host.context().close();
  });

  test('with reduced motion is only ever on a square', async ({ browser }) => {
    test.setTimeout(45_000);
    const { guest, host } = await pair(browser);
    await guest.emulateMedia({ reducedMotion: 'reduce' });
    await home(host, 'corner');
    await visit(guest, 'corner');
    await expect(scene(guest, 'corner')).toHaveAttribute('data-host', 'live:0,4', {
      timeout: 10_000,
    });
    await watch(guest, 'Basma');
    await tapSquare(host, 'corner', [3, 7]);
    await expect
      .poll(() => numbers(friend(guest, 'corner', 'Basma')), { timeout: 10_000 })
      .toEqual([...middle([3, 7])]);
    for (const [col, row] of await watched(guest)) {
      expect(col).toBeCloseTo(Math.round(col), 2);
      expect(row).toBeCloseTo(Math.round(row), 2);
    }
    await guest.context().close();
    await host.context().close();
  });

  test('passes axe, with them sitting, the list open and their letterbox open', async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const { guest, host } = await pair(browser, CHAIR);
    await home(host, 'corner');
    await visit(guest, 'corner');
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    await sit(host, 'corner');
    await expect(friend(guest, 'corner', 'Basma')).toBeVisible();
    const check = async (what: string) => {
      const { violations } = await new AxeBuilder({ page: guest })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)),
        what,
      ).toEqual([]);
    };
    await check('their room');
    await guest.getByRole('button', { name: 'In this room', exact: true }).click();
    await check('with the list');
    await guest.getByRole('button', { name: 'Letterbox: leave a note', exact: true }).click();
    await expect(guest.getByRole('dialog', { name: 'Basma’s letterbox' })).toBeVisible({
      timeout: 10_000,
    });
    await check('their letterbox');
    await guest.context().close();
    await host.context().close();
  });

  test('pictures that don’t load are said, and they are still home', async ({ browser }) => {
    test.setTimeout(45_000);
    const { guest, host } = await pair(browser);
    await guest.route(/\.avif$/, (route) => route.abort());
    await home(host, 'corner');
    await visit(guest, 'corner');
    await expect(guest.getByRole('alert')).toContainText('The room’s pictures couldn’t be loaded.');
    await expect(guest.getByRole('button', { name: 'Reload' })).toBeVisible();
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    await guest.context().close();
    await host.context().close();
  });
});

test.describe('in the front half of the corner room (#1026)', () => {
  const FRONT: Layout = {
    ...STARTER,
    pieces: [...STARTER.pieces, { id: 'home-chair', at: [3, 8], facing: 'right' }],
  };

  test('a friend sits down and gets up where the chair is, never at the back', async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const { guest, host } = await pair(browser, FRONT);
    await home(host, 'corner');
    await visit(guest, 'corner');
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    await press(myRoom(host), 'ArrowRight', 2);
    await press(myRoom(host), 'ArrowDown', 4);
    const basma = friend(guest, 'corner', 'Basma');
    await expect.poll(() => numbers(basma), { timeout: 10_000 }).toEqual([...middle([2, 8])]);
    await watch(guest, 'Basma');

    await sit(host, 'corner');
    const seat = await numbers(me(host, 'corner'));
    await expect.poll(() => numbers(basma), { timeout: 10_000 }).toEqual(seat);
    // The square an older tab is told, at the back of the chair's column, is empty floor.
    await tapSquare(guest, 'corner', [2, 4]);
    await expect.soft(scene(guest, 'corner')).toHaveAttribute('data-at', '2,4');
    await expect.soft(guest.getByText('Basma waves.')).toHaveCount(0);
    // Where she walked to is empty floor while she sits (the walk to it, not her square).
    await tapSquare(guest, 'corner', [2, 8]);
    await expect.soft(scene(guest, 'corner')).toHaveAttribute('data-at', '2,8');
    await expect.soft(guest.getByText('Basma waves.')).toHaveCount(0);

    await press(myRoom(host), 'ArrowLeft');
    await expect.poll(() => numbers(basma), { timeout: 10_000 }).toEqual([...middle([1, 8])]);
    const seen = await watched(guest);
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.filter(([, row]) => row < 7)).toEqual([]);
    await guest.context().close();
    await host.context().close();
  });

  test('a host who isn’t home is glad you came, and a visitor on their square walks on', async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const { relay, guest, host } = await pair(browser);
    await visit(guest, 'corner');
    const stage = scene(guest, 'corner');
    await expect(stage).toHaveAttribute('data-host', /^still:\d+,\d+$/);
    await expect(friend(guest, 'corner', 'Basma')).toBeVisible();
    await expect(guest.getByText('Basma is home.')).toBeHidden();
    // The window didn’t move when the house grew (#1294), so neither does a host under it.
    await expect(stage).toHaveAttribute('data-host', 'still:6,0');
    const at = (await stage.getAttribute('data-host')) ?? '';
    const [col = 0, row = 0] = at.replace('still:', '').split(',').map(Number);
    // The corner room is wider than a phone: walk up close first.
    let [x, y] = [col, 4 - Math.max(0, 3 - row)];
    await press(theirRoom(guest), 'ArrowRight', col);
    await press(theirRoom(guest), 'ArrowUp', Math.max(0, 3 - row));
    await expect(stage).not.toHaveAttribute('data-walking', /.*/, { timeout: 10_000 });
    await tapSquare(guest, 'corner', [col, row]);
    await expect(guest.getByText('Basma is glad you came by.')).toBeVisible();
    const onto = async () => {
      await home(host, 'corner');
      await expect(stage).toHaveAttribute('data-host', /^live:/, { timeout: 10_000 });
      // Back along the door’s row first: the way up from the window square’s column is clear.
      await press(theirRoom(guest), y > row ? 'ArrowUp' : 'ArrowDown', Math.abs(y - row));
      await press(theirRoom(guest), x > col ? 'ArrowLeft' : 'ArrowRight', Math.abs(x - col));
      await expect(stage).toHaveAttribute('data-at', `${col},${row}`);
      await expect(stage).not.toHaveAttribute('data-walking', /.*/, { timeout: 10_000 });
      // Gone as a closed tab goes, and the goodbye said for it.
      await host.goto('/');
      relay.say(`visit:${ADAM}:${BASMA}`, 'bye', {});
      await expect(stage).toHaveAttribute('data-host', at, { timeout: 10_000 });
    };
    await onto();
    await press(theirRoom(guest), 'ArrowDown');
    await expect(stage).toHaveAttribute('data-at', `${col},${row + 1}`);
    [x, y] = [col, row + 1];
    await onto();
    await tapSquare(guest, 'corner', [col, row + 2]);
    await expect(stage).toHaveAttribute('data-at', `${col},${row + 2}`);
    await guest.context().close();
    await host.context().close();
  });

  test('a visitor has stairs and no Decorate, and at 200% text the way back stays uncovered', async ({
    browser,
  }) => {
    const { guest, host } = await pair(browser);
    await visit(guest, 'corner');
    await expect(theirRoom(guest)).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Decorate' })).toHaveCount(0);
    await guest.getByRole('button', { name: 'Up to their roof' }).click();
    await guest.getByRole('button', { name: 'Down to their room' }).click();
    await inRoom(guest, 'corner');
    await expect(guest.getByRole('button', { name: 'Up to their roof' })).toBeVisible();
    await guest.setViewportSize({ width: 360, height: 640 });
    await guest.addStyleTag({ content: ':root { font-size: 200% !important; }' });
    const back = guest.getByRole('link', { name: 'Back to your house' });
    const up = guest.getByRole('button', { name: 'Up to their roof' });
    await expect(up).toBeVisible();
    const [a, b] = [await back.boundingBox(), await up.boundingBox()];
    if (!a || !b) throw new Error('not drawn');
    const apart =
      a.x + a.width <= b.x ||
      b.x + b.width <= a.x ||
      a.y + a.height <= b.y ||
      b.y + b.height <= a.y;
    expect(apart).toBe(true);
    await back.click({ trial: true });
    await guest.context().close();
    await host.context().close();
  });
});

// The roof seen from the corner (#1027): only who is on it is seen on it.
const roofOf = (page: Page, whose: 'Your' | 'Basma’s') =>
  page.getByRole('group', { name: new RegExp(`^${whose} roof, seen from the corner`) });
/** Up or down the stairs, and there: the room's picture is in. */
async function climb(page: Page, name: string, to: 'home' | 'roof') {
  await page.getByRole('button', { name, exact: true }).click();
  await expect(scene(page, 'corner')).toHaveAttribute('data-room', to, { timeout: 10_000 });
  await expect(page.locator('.corner__loading')).toHaveCount(0);
}
/** A roof with a chair on it, turned away: by the way in, unless said otherwise. */
const roofChair = (at: [number, number] = [3, 3]): Layout => ({
  ...ROOF_STARTER,
  pieces: [{ id: 'home-chair', at, facing: 'away' }],
});

test.describe('a friend on the corner view’s roof (#1027)', () => {
  test('is seen walking there, only by who is up there too', async ({ browser }) => {
    test.setTimeout(60_000);
    const { relay, guest, host } = await pair(browser);
    await home(host, 'corner');
    await visit(guest, 'corner');
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });

    await climb(host, 'Up to the roof', 'roof');
    await expect(guest.getByText('Basma is home, up on the roof.')).toBeVisible();
    await expect(scene(guest, 'corner')).not.toHaveAttribute('data-host', /.+/);
    await expect(friend(guest, 'corner', 'Basma')).toHaveCount(0);
    await expect(host.getByText('Adam is down in your room.')).toBeVisible();
    await expect(scene(host, 'corner')).not.toHaveAttribute('data-guests', /.+/);
    await expect(friend(host, 'corner', 'Adam')).toHaveCount(0);

    await climb(guest, 'Up to their roof', 'roof');
    await expect(guest.getByText('Basma is home.')).toBeVisible();
    await expect(host.getByText('Adam is here.')).toBeVisible();
    await expect(scene(guest, 'corner')).toHaveAttribute('data-host', 'live:0,4');
    await expect(scene(host, 'corner')).toHaveAttribute('data-guests', 'Adam:0,4');
    await press(roofOf(host, 'Your'), 'ArrowRight', 2);
    await expect(scene(guest, 'corner')).toHaveAttribute('data-host', 'live:2,4');
    await expect
      .poll(() => numbers(friend(guest, 'corner', 'Basma')), { timeout: 10_000 })
      .toEqual([...middle([2, 4])]);
    await press(roofOf(guest, 'Basma’s'), 'ArrowRight');
    await expect(scene(host, 'corner')).toHaveAttribute('data-guests', 'Adam:1,4');
    await expect
      .poll(() => numbers(friend(host, 'corner', 'Adam')), { timeout: 10_000 })
      .toEqual([...middle([1, 4])]);
    // On to squares the smaller roof didn't have (#1294), each seen by the other.
    await press(roofOf(host, 'Your'), 'ArrowDown', 8);
    await expect(scene(guest, 'corner')).toHaveAttribute('data-host', 'live:2,12');
    await expect
      .poll(() => numbers(friend(guest, 'corner', 'Basma')), { timeout: 10_000 })
      .toEqual([...middle([2, 12])]);
    await press(roofOf(guest, 'Basma’s'), 'ArrowDown', 8);
    await expect(scene(host, 'corner')).toHaveAttribute('data-guests', 'Adam:1,12');
    await expect
      .poll(() => numbers(friend(host, 'corner', 'Adam')), { timeout: 10_000 })
      .toEqual([...middle([1, 12])]);
    expect(relay.sent.some((m) => (m.payload as { r?: string }).r === 'roof')).toBe(true);

    await climb(guest, 'Down to their room', 'home');
    await expect(guest.getByText('Basma is home, up on the roof.')).toBeVisible();
    await expect(friend(guest, 'corner', 'Basma')).toHaveCount(0);
    await expect(host.getByText('Adam is down in your room.')).toBeVisible();
    await expect(friend(host, 'corner', 'Adam')).toHaveCount(0);
    await climb(host, 'Down to your room', 'home');
    await expect(guest.getByText('Basma is home.')).toBeVisible();
    await expect(host.getByText('Adam is here.')).toBeVisible();
    await expect(friend(host, 'corner', 'Adam')).toHaveCount(1);
    await guest.context().close();
    await host.context().close();
  });

  test('on small phones, with a friend up there, nothing hides your figure', async ({
    browser,
    isMobile,
  }) => {
    test.skip(!isMobile, 'a phone’s screens');
    test.setTimeout(90_000);
    const { guest, host } = await pair(browser);
    await host.emulateMedia({ reducedMotion: 'reduce' });
    await home(host, 'corner');
    await climb(host, 'Up to the roof', 'roof');
    await visit(guest, 'corner');
    await climb(guest, 'Up to their roof', 'roof');
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
    for (const size of SMALL_PHONES)
      await roundTheRoof(host, me(host, 'corner'), roofOf(host, 'Your'), size);
    await guest.context().close();
    await host.context().close();
  });

  // With very little height for the text, the gold button's place isn't kept (#1294).
  for (const [width, height] of [
    [320, 568],
    [375, 600],
  ] as const)
    test(`at ${width}x${height} and 200% text, the gold button coming and going doesn’t rescale the roof`, async ({
      browser,
      isMobile,
    }) => {
      test.skip(!isMobile, 'a phone’s screens');
      test.setTimeout(60_000);
      const { guest, host } = await pair(browser, undefined, roofChair());
      await host.emulateMedia({ reducedMotion: 'reduce' });
      await home(host, 'corner');
      await climb(host, 'Up to the roof', 'roof');
      await visit(guest, 'corner');
      await climb(guest, 'Up to their roof', 'roof');
      await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
      await host.setViewportSize({ width, height });
      await host.addStyleTag({ content: ':root { font-size: 225% !important }' });
      const gold = host.locator('.corner .btn--main');
      const shown = async () => {
        await viewSet(host);
        const view = await scene(host, 'corner').getAttribute('viewBox');
        return Number(view?.split(' ')[3]);
      };
      const own = roofOf(host, 'Your');
      await press(own, 'ArrowUp');
      await expect(gold).toHaveCount(0);
      const away = await shown();
      await press(own, 'ArrowRight', 2);
      await expect(gold).toBeVisible();
      const beside = await shown();
      expect(beside).toBeCloseTo(away, 0);
      // At 320 × 568 the two rows of buttons and lines leave no room for the figure, as before.
      if (height > 568) expect(await overFigure(me(host, 'corner'))).toEqual([]);
      await press(own, 'ArrowDown', 3);
      await expect(gold).toHaveCount(0);
      expect(await shown()).toBeCloseTo(away, 0);
      await guest.context().close();
      await host.context().close();
    });

  for (const hostView of ['today', 'corner'] as const)
    test(`host on ${named(hostView)}, guest on the corner view: each sees the other sit on the roof`, async ({
      browser,
    }) => {
      test.setTimeout(60_000);
      // Today's view has its 12 × 5 (#1029): the chair the corner shares with it stays there,
      // and between two corner views it stands where only the larger roof has floor.
      const chair = roofChair(hostView === 'corner' ? [15, 11] : [3, 3]);
      const { guest, host } = await pair(browser, undefined, chair);
      await home(host, hostView);
      await visit(guest, 'corner');
      if (hostView === 'corner') await climb(host, 'Up to the roof', 'roof');
      else await host.getByRole('button', { name: 'Up to the roof' }).click();
      await climb(guest, 'Up to their roof', 'roof');
      await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
      await sit(host, hostView);
      // The chair is in front of her on the guest’s screen before he takes it too.
      await expect(friend(guest, 'corner', 'Basma').locator('[data-part="legL"]')).toBeHidden({
        timeout: 10_000,
      });
      await sit(guest, 'corner');
      const mine = await drawn(me(guest, 'corner'));
      expect(mine.facing).toBe('back true');
      await expect
        .poll(() => drawn(friend(guest, 'corner', 'Basma')), { timeout: 10_000 })
        .toEqual(mine);
      if (hostView === 'corner')
        await expect
          .poll(() => drawn(friend(host, 'corner', 'Adam')), { timeout: 10_000 })
          .toEqual(await drawn(me(host, 'corner')));
      else await expect(friend(host, 'today', 'Adam')).toBeVisible();
      await guest.context().close();
      await host.context().close();
    });

  test('a seat said to be off the roof leaves them standing on their square', async ({
    browser,
  }) => {
    test.setTimeout(45_000);
    const { relay, guest, host } = await pair(browser, undefined, roofChair());
    const topic = `visit:${ADAM}:${BASMA}`;
    await visit(guest, 'corner');
    await climb(guest, 'Up to their roof', 'roof');
    await expect
      .poll(() => relay.sent.filter((m) => m.topic.endsWith(topic)).length)
      .toBeGreaterThan(0);
    const [x, y] = todaysFloorPoint(3.5, 2.7);
    // A row past the roof's last; past its columns is liveLink.test.ts's.
    const c = [2, 4] as [number, number];
    const q = [3, GRIDS.roof.rows];
    relay.say(topic, 'here', {
      h: BASMA,
      r: 'roof',
      c,
      s: [Math.round(x), Math.round(y), 2],
      q,
      f: [0, 1],
    });
    await expect(scene(guest, 'corner')).toHaveAttribute('data-host', `live:${c.join(',')}`);
    await expect
      .poll(() => numbers(friend(guest, 'corner', 'Basma')), { timeout: 10_000 })
      .toEqual([...middle(c)]);
    await expect(friend(guest, 'corner', 'Basma').locator('[data-part="legL"]')).toBeVisible();
    await guest.context().close();
    await host.context().close();
  });
});

/** What of the buttons at the top the lines and the gold button reach. */
const reached = (page: Page) =>
  page.evaluate(() => {
    const boxes = (of: string) =>
      [...document.querySelectorAll(of)].map((el) => [el, el.getBoundingClientRect()] as const);
    return boxes('.corner__bar p, .corner .btn--main').flatMap(([line, a]) =>
      boxes('.corner__ways > .btn, .corner__things > .btn').flatMap(([button, b]) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
          ? [`${line.textContent} reaches ${button.textContent}`]
          : [],
      ),
    );
  });

test.describe('the corner room before the switch (#1332)', () => {
  const view = 'corner';

  test('a friend’s house says whose it is while they’re away, on small screens', async ({
    browser,
  }) => {
    const { guest, host } = await pair(browser);
    await visit(guest, view);
    for (const [width, height, text] of [
      [390, 844, 100],
      [568, 320, 100],
      [320, 568, 200],
    ] as const) {
      await guest.setViewportSize({ width, height });
      await guest.addStyleTag({ content: `:root { font-size: ${text * 1.125}% !important }` });
      const whose = guest.locator('.corner__whose');
      await expect(whose).toHaveText('Basma’s house');
      await expect(whose).toBeInViewport({ ratio: 1 });
      // Nothing lies over it.
      await whose.click({ trial: true });
      await viewSet(guest);
      expect(await overFigure(me(guest, view)), `${width}x${height}`).toEqual([]);
    }
    await guest.context().close();
    await host.context().close();
  });

  test('two friends on one square are both seen, and both wave', async ({ browser }) => {
    test.setTimeout(60_000);
    const { guest, other, host } = await trio(browser);
    await home(host, view);
    await visit(guest, view);
    await visit(other, view);
    await expect(host.locator('.corner__scene g[data-friend]')).toHaveCount(2, {
      timeout: 10_000,
    });
    const apart = async () => {
      const at = await Promise.all(
        [me(host, view), friend(host, view, 'Adam'), friend(host, view, 'Carim')].map(numbers),
      );
      return at.every(([x = 0, y = 0], i) =>
        at.slice(i + 1).every(([a = 0, b = 0]) => Math.hypot(a - x, b - y) > 20),
      );
    };
    // All three came in by the door; then you step away, and they are still on one square.
    for (const step of [0, 3]) {
      await press(myRoom(host), 'ArrowRight', step);
      await expect(scene(host, view)).not.toHaveAttribute('data-walking', /.*/);
      await expect.poll(apart).toBe(true);
      for (const name of ['Adam', 'Carim'] as const) {
        const [x = 0, y = 0] = await numbers(friend(host, view, name));
        const on = await scene(host, view).evaluate(
          (el, [px, py]) => {
            const to = (el as SVGSVGElement).getScreenCTM() as DOMMatrix;
            const p = new DOMPoint(px, py).matrixTransform(to);
            return [p.x, p.y] as const;
          },
          // On their own middle, at the chest.
          [x, y - 60] as const,
        );
        await host.mouse.click(...on);
        await expect(host.getByText(`${name} waves.`)).toBeVisible();
      }
    }
    await Promise.all([guest, other, host].map((p) => p.context().close()));
  });

  test('a screen reader hears who comes and who goes, once each', async ({ browser }) => {
    test.setTimeout(60_000);
    const { relay, guest, host } = await pair(browser);
    await home(host, view);
    const heard = host.getByRole('log').locator('span');
    await visit(guest, view);
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
    // His line drops and comes back: nothing more is said.
    relay.say(`visit:${ADAM}:${BASMA}`, 'bye', {});
    await expect(host.getByText('Adam is here.')).toBeHidden();
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 15_000 });
    await expect(heard).toHaveText(['Adam is here now.']);
    // Your own climbs are not their moves, in your house or in theirs.
    const theirs = guest.getByRole('log').locator('span');
    await expect(theirs).toHaveText(['Basma is home now.']);
    await climb(host, 'Up to the roof', 'roof');
    await expect(host.getByText('Adam is down in your room.')).toBeVisible();
    await climb(host, 'Down to your room', 'home');
    await expect(heard).toHaveText(['Adam is here now.']);
    // Basma did go up and down, and he heard each.
    const hers = ['Basma is home now.', 'Basma is home, up on the roof now.', 'Basma is home now.'];
    await expect(theirs).toHaveText(hers);
    await climb(guest, 'Up to their roof', 'roof');
    await expect(guest.getByText('Basma is home, down in their room.')).toBeVisible();
    await expect(theirs).toHaveText(hers);
    // His is said, once.
    await expect(host.getByText('Adam is up on your roof.')).toBeVisible();
    await expect(heard).toHaveText(['Adam is here now.', 'Adam is up on your roof now.']);
    await climb(guest, 'Down to their room', 'home');
    await expect(heard).toHaveText([
      'Adam is here now.',
      'Adam is up on your roof now.',
      'Adam is here now.',
    ]);
    await expect(theirs).toHaveText(hers);
    // He goes home.
    await guest.getByRole('link', { name: '← Back to your house' }).click();
    // The last four are kept: said twice, “Adam has left.” would push the first out.
    await expect(heard).toHaveText(
      ['Adam is here now.', 'Adam is up on your roof now.', 'Adam is here now.', 'Adam has left.'],
      { timeout: 15_000 },
    );
    await guest.context().close();
    await host.context().close();
  });

  test('a friend whose shapes fail to load is said, with a way to try again', async ({
    browser,
  }) => {
    const { guest, other, host } = await trio(browser);
    await signedIn(host, [], [], null, [], {
      me: { id: BASMA, name: 'Basma' },
      fellowship: {
        friends: [
          friendCard(ADAM, 'Adam', { look: { build: 'broad' } }),
          friendCard(CARIM, 'Carim', { look: { build: 'slim' } }),
        ],
      },
    });
    await host.route(/\/assets\/broad-[\w-]{8}\.json$/, (route) => route.abort());
    await home(host, view);
    await visit(guest, view);
    await expect(host.getByRole('alert')).toContainText('The room’s pictures couldn’t be loaded.', {
      timeout: 10_000,
    });
    await expect(host.getByRole('button', { name: 'Reload' })).toBeVisible();
    // Another friend comes, whose shapes are slow: the failure stays said, not said again.
    await host.route(/\/assets\/slim-[\w-]{8}\.json$/, () => {});
    await visit(other, view);
    await expect(host.getByText('Adam and Carim are here.')).toBeVisible({ timeout: 10_000 });
    await viewSet(host);
    expect(await host.getByRole('alert').count()).toBe(1);
    // The one it was about goes home: it goes too, though the other’s shapes are still on their way.
    await guest.getByRole('link', { name: '← Back to your house' }).click();
    await expect(host.getByText('Carim is here.')).toBeVisible({ timeout: 10_000 });
    await expect(host.getByRole('alert')).toHaveCount(0);
    await guest.context().close();
    await host.context().close();
  });

  for (const [width, height] of [
    [320, 568],
    [320, 400],
  ] as const)
    test(`at ${width}x${height} and 200% text, two friends’ lines leave you in sight`, async ({
      browser,
    }) => {
      test.setTimeout(60_000);
      const { guest, other, host } = await trio(browser);
      await host.emulateMedia({ reducedMotion: 'reduce' });
      await home(host, view);
      await visit(guest, view);
      await host.setViewportSize({ width, height });
      await host.addStyleTag({ content: ':root { font-size: 225% !important }' });
      const gold = host.locator('.corner .btn--main');
      const clear = async (who: string) => {
        await viewSet(host);
        expect.soft(await overFigure(me(host, view)), `${who}, over you`).toEqual([]);
        expect.soft(await reached(host), `${who}, at the top`).toEqual([]);
      };
      await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
      // At the door the gold button shows.
      await expect(gold).toBeVisible();
      await clear('one friend');
      await visit(other, view);
      await expect(host.getByText(/ are here\.$/)).toBeVisible({ timeout: 10_000 });
      await clear('two friends');
      // Walked off the bed there is no gold button, and the names are written.
      await press(myRoom(host), 'ArrowDown', 6);
      await expect(scene(host, view)).not.toHaveAttribute('data-walking', /.*/);
      await expect(gold).toHaveCount(0);
      await clear('two friends, no gold button');
      await Promise.all([guest, other, host].map((p) => p.context().close()));
    });

  for (const height of [568, 400])
    test(`at 320x${height} and 200% text, two friends’ names on the roof leave you in sight, and the open list cuts no line`, async ({
      browser,
    }) => {
      test.setTimeout(60_000);
      // One thing to use, so the list is short and ends near the names.
      const { guest, other, host } = await trio(browser, {
        ...ROOF_STARTER,
        pieces: [at('home-chair', 2, 2)],
      });
      await host.emulateMedia({ reducedMotion: 'reduce' });
      await home(host, view);
      await climb(host, 'Up to the roof', 'roof');
      for (const page of [guest, other]) {
        await visit(page, view);
        await climb(page, 'Up to their roof', 'roof');
      }
      await host.setViewportSize({ width: 320, height });
      await host.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await expect(host.getByText(/ are here\.$/)).toBeVisible({ timeout: 10_000 });
      await viewSet(host);
      // The coziness line is heard only here: a pixel of it, which shows nothing.
      const over = await overFigure(me(host, view));
      expect(over.filter((line) => !/^Coziness:.*: [0-4]px²$/.test(line))).toEqual([]);
      expect(await reached(host)).toEqual([]);
      const list = host.getByRole('button', { name: 'In this room' });
      await list.click();
      await expect(host.getByRole('navigation', { name: 'In this room' })).toBeVisible();
      // Each line at the foot shows whole or not at all.
      const cut = await host.evaluate(() => {
        const a = (document.querySelector('.corner__list') as HTMLElement).getBoundingClientRect();
        return [...document.querySelectorAll('.corner__bar p')].flatMap((line) => {
          const b = line.getBoundingClientRect();
          const under = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          return getComputedStyle(line).opacity !== '0' && under > 1 && under < b.height - 1
            ? [line.textContent]
            : [];
        });
      });
      expect(cut).toEqual([]);
      await list.click();
      await expect(host.locator('.corner__company')).toHaveCSS('opacity', '1');
      await Promise.all([guest, other, host].map((p) => p.context().close()));
    });
});
