import AxeBuilder from '@axe-core/playwright';
import type { Browser, Page } from '@playwright/test';
import { CORNER, floorPoint, GRIDS, HALF_H, HALF_W } from '../../src/core/home/corner/grid.ts';
import { ROOF_STARTER, STARTER, STARTER_PIECES, type Layout } from '../../src/core/home/layout.ts';
import { expect, test } from './fixtures.ts';
import { at, linesSaid } from './decorating.ts';
import { wireRelay } from './fake-realtime.ts';
import { friendCard, signedIn } from './fake-supabase.ts';
import { overFigure, roundTheRoof, SMALL_PHONES, viewSet } from './over-figure.ts';

// Visiting together, live (task 9.1, #482; the-home.md §17). Two pages share one fake Realtime
// relay: Adam visits Basma's house, and Basma is at home. Who may join a `visit:` line is tested
// in the database (fellowship.test.ts, "the wire").
//
// The roof's walk (#1027) is at the end.
//
// The room says who is where with `data-host` and `data-guests` on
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

type Square = readonly [number, number];
/** A room with a chair by the door, turned away: a seat whose facing shows. */
const CHAIR: Layout = {
  ...STARTER,
  pieces: [...STARTER.pieces, { id: 'home-chair', at: [3, 4], facing: 'away' }],
};

const scene = (page: Page) => page.locator('.corner__scene');
/** The room is in, and can be walked in. */
async function inRoom(page: Page) {
  await expect(scene(page)).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.corner__loading')).toHaveCount(0);
}
async function home(page: Page) {
  await page.goto('/house');
  await inRoom(page);
}
async function visit(page: Page) {
  await page.goto(`/house/visit/${BASMA}`);
  await inRoom(page);
}
const myRoom = (page: Page) => page.getByRole('group', { name: /^Your room/ });
const theirRoom = (page: Page) => page.getByRole('group', { name: /^Basma’s room/ });
async function press(group: ReturnType<typeof myRoom>, key: string, times = 1) {
  for (let i = 0; i < times; i++) await group.press(key);
}

const me = (page: Page) => page.locator('.corner__scene g[data-facing]:not([data-friend])');
const friend = (page: Page, name: 'Basma' | 'Adam' | 'Carim') =>
  page.locator(`.corner__scene g[data-friend="${name}"]`);
/** Where a figure is drawn, and which way it is turned. */
const drawn = async (figure: ReturnType<typeof me>) =>
  figure.evaluate((el) => ({
    at: el.getAttribute('transform') ?? '',
    facing: el.getAttribute('data-facing'),
  }));
/** The numbers of a `translate(x y)`. */
const numbers = async (figure: ReturnType<typeof me>) =>
  ((await drawn(figure)).at.match(/-?[\d.]+/g) ?? []).map(Number);

const middle = ([col, row]: Square) => floorPoint(col + 0.5, row + 0.5);

/** A tap on the floor square itself, as a finger does. */
async function tapSquare(page: Page, square: Square) {
  await scene(page).scrollIntoViewIfNeeded();
  const [sx, sy] = await scene(page).evaluate((el, [px, py]) => {
    const to = (el as SVGSVGElement).getScreenCTM() as DOMMatrix;
    const p = new DOMPoint(px, py).matrixTransform(to);
    return [p.x, p.y] as const;
  }, middle(square));
  await page.mouse.click(sx, sy);
}

/** Picks a thing from "In this room", kept behind its button. */
async function pick(page: Page, name: string) {
  await page.getByRole('button', { name: /^(In this room|On the roof)$/ }).click();
  await page
    .getByRole('navigation', { name: /^(In this room|On the roof)$/ })
    .getByRole('button', { name, exact: true })
    .click();
}

/** Sits on the chair, and waits until you're seen to be on it. */
async function sit(page: Page) {
  await pick(page, 'Chair: sit down');
  await expect(scene(page)).toHaveAttribute('data-seated', 'true', { timeout: 10_000 });
}

/** Keeps every place the friend's figure is put from now on. */
const watch = (page: Page, name: string) =>
  scene(page).evaluate((svg, name) => {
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
    await home(host);
    await guest.goto(`/house/visit/${BASMA}`);
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    const second = await host.context().newPage();
    await relay.connect(second);
    await asBasma(second);
    await home(second);
    await climb(second, 'Up to the roof', 'roof');
    await expect(guest.getByText('Basma is home, up on the roof.')).toBeVisible();
    await host.getByRole('group', { name: /^Your room/ }).press('ArrowRight');
    await expect(scene(guest)).toHaveAttribute('data-host', 'live:1,4');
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
    await expect(scene(guest)).toHaveAttribute('data-host', 'live:1,4');
    await expect(guest.getByText('Basma is home.')).toBeVisible();
    // Leaving the house in one tab leaves you there in the other.
    await host.getByRole('link', { name: 'Back to the square' }).click();
    await expect(guest.getByText('Basma is home, up on the roof.')).toBeVisible();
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
  test('a friend walks, leaves and comes back, and the lines say so', async ({
    browser,
    isMobile,
  }) => {
    test.setTimeout(45_000);
    const { relay, guest, host } = await pair(browser);
    await home(host);
    await visit(guest);

    await expect(guest.getByRole('heading', { name: 'Basma’s house' })).toBeVisible();
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
    await expect(scene(guest)).toHaveAttribute('data-host', 'live:0,4');
    await expect(scene(host)).toHaveAttribute('data-guests', 'Adam:0,4');
    await expect(friend(guest, 'Basma')).toBeVisible();
    await expect(friend(host, 'Adam')).toBeVisible();

    await press(theirRoom(guest), 'ArrowRight');
    await expect(scene(host)).toHaveAttribute('data-guests', 'Adam:1,4');
    await press(myRoom(host), 'ArrowRight', 2);
    await expect(scene(guest)).toHaveAttribute('data-host', 'live:2,4');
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
    await expect(scene(host)).not.toHaveAttribute('data-guests', /.+/);
    await expect(friend(host, 'Adam')).toHaveCount(0);
    // The empty line stays in the page, so the next one is read out.
    await expect(host.locator('.corner__company')).toHaveCSS('display', 'block');
    await visit(guest);
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
    await expect(scene(host)).toHaveAttribute('data-guests', 'Adam:0,4');
    await expect(friend(host, 'Adam')).toHaveCount(1);
    await guest.context().close();
    await host.context().close();
  });

  test('a friend stands aside on your square, waves to a tap, and is never in the way', async ({
    browser,
  }) => {
    test.setTimeout(45_000);
    const { guest, host } = await pair(browser);
    await home(host);
    await visit(guest);
    await expect(scene(guest)).toHaveAttribute('data-host', 'live:0,4', {
      timeout: 10_000,
    });
    await expect(scene(host)).toHaveAttribute('data-guests', 'Adam:0,4');
    const aside = async (page: Page, name: 'Basma' | 'Adam') => {
      await expect
        .poll(async () => {
          const [x = 0, y = 0] = await numbers(me(page));
          const [fx = 0, fy = 0] = await numbers(friend(page, name));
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
    await expect(scene(guest)).toHaveAttribute('data-host', 'live:2,4');
    await tapSquare(guest, [2, 4]);
    await expect(guest.getByText('Basma waves.')).toBeVisible();
    await expect(scene(guest)).toHaveAttribute('data-at', '0,4');

    await expect(scene(host)).toHaveAttribute('data-guests', 'Adam:0,4');
    await tapSquare(host, [0, 4]);
    await expect(host.getByText('Adam waves.')).toBeVisible();
    await expect(scene(host)).toHaveAttribute('data-at', '2,4');
    // Walking onto their square is fine, and meeting again they're side by side.
    await press(theirRoom(guest), 'ArrowRight', 2);
    await expect(scene(guest)).toHaveAttribute('data-at', '2,4');
    await expect(scene(host)).toHaveAttribute('data-guests', 'Adam:2,4');
    await aside(guest, 'Basma');
    await aside(host, 'Adam');
    await guest.context().close();
    await host.context().close();
  });

  test('two friends come by: you see both, and each sees only you', async ({ browser }) => {
    test.setTimeout(60_000);
    const { guest, other, host } = await trio(browser);
    await home(host);
    await visit(guest);
    await visit(other);
    await expect(host.getByText(/^(Adam and Carim|Carim and Adam) are here\.$/)).toBeVisible({
      timeout: 10_000,
    });
    await press(theirRoom(guest), 'ArrowRight', 2);
    await press(theirRoom(other), 'ArrowRight');
    await expect(scene(host)).toHaveAttribute('data-guests', /Adam:2,4/);
    await expect(scene(host)).toHaveAttribute('data-guests', /Carim:1,4/);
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
    await visit(guest);
    for (const [thing, title] of [
      ['Shelf: see their trophies', 'Basma’s trophies'],
      ['Letterbox: leave a note', 'Basma’s letterbox'],
    ] as const) {
      await pick(guest, thing);
      const dialog = guest.getByRole('dialog', { name: title });
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await dialog.getByRole('button', { name: 'Back to the room' }).click();
      await expect(dialog).toHaveCount(0);
    }
    const cupboard = STARTER_PIECES.find((d) => d.id === 'home:cupboard');
    await pick(guest, 'Cupboard: look');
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
    await visit(guest);
    // The guest's line is open once it has said where it is.
    await expect
      .poll(() => relay.sent.filter((m) => m.topic.endsWith(topic)).length)
      .toBeGreaterThan(0);
    // The point a tab of the view before #1029 said for a seat.
    relay.say(topic, 'here', {
      h: BASMA,
      r: 'home',
      c: [2, 4],
      s: [606, 977, 4],
    });
    await expect(guest.getByText('Basma is home.')).toBeVisible();
    await expect(scene(guest)).toHaveAttribute('data-host', 'live:2,4');
    // The point means nothing in the corner room: they stand on the square they said.
    await expect
      .poll(() => numbers(friend(guest, 'Basma')), { timeout: 10_000 })
      .toEqual([...middle([2, 4])]);
    await guest.context().close();
    await host.context().close();
  });
});

test('each sees the other sit and get up, and no seat’s point goes over the line (#1026, #1029)', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const { relay, guest, host } = await pair(browser, CHAIR);
  await home(host);
  await visit(guest);
  await expect(scene(guest)).toHaveAttribute('data-host', 'live:0,4', { timeout: 10_000 });
  await expect(scene(host)).toHaveAttribute('data-guests', 'Adam:0,4');
  const [hostNews, guestNews] = [
    await linesSaid(host, '.corner__news'),
    await linesSaid(guest, '.corner__news'),
  ];
  const about = async (heard: typeof hostNews, name: string) =>
    (await heard()).filter((line) => line.startsWith(name));
  await sit(host);
  await sit(guest);
  // Each is told the other sat down, by name.
  await expect.poll(() => about(guestNews, 'Basma')).toEqual(['Basma sits down.']);
  await expect.poll(() => about(hostNews, 'Adam')).toEqual(['Adam sits down.']);
  // A friend in your chair is turned as you are, beside you on it (#1387), and each screen has
  // them where the other has themself.
  for (const [page, name, theirs] of [
    [guest, 'Basma', host],
    [host, 'Adam', guest],
  ] as const) {
    const mine = await drawn(me(page));
    expect(mine.facing).toBe('back true');
    await expect(friend(page, name)).toHaveCount(1);
    await expect
      .poll(() => drawn(friend(page, name)), { timeout: 10_000 })
      .toEqual(await drawn(me(theirs)));
    expect((await drawn(friend(page, name))).at).not.toBe(mine.at);
  }
  // She gets up and walks back toward the door.
  const seat = await drawn(friend(guest, 'Basma'));
  await press(myRoom(host), 'ArrowLeft');
  await expect.poll(async () => (await drawn(friend(guest, 'Basma'))).at).not.toBe(seat.at);
  await expect(guest.getByText('Basma is home.')).toBeVisible();
  await expect.poll(() => about(guestNews, 'Basma')).toContain('Basma gets up.');
  // Said once: the next beat (one every 5 s) still finds her up, and adds nothing.
  const beats = () => relay.sent.filter((m) => (m.payload as { u?: string }).u === BASMA).length;
  const then = beats();
  await expect.poll(beats, { timeout: 15_000 }).toBeGreaterThanOrEqual(then + 2);
  expect(await about(guestNews, 'Basma')).toEqual(['Basma sits down.', 'Basma gets up.']);
  expect(await about(hostNews, 'Adam')).toEqual(['Adam sits down.']);
  // Whose house, the room, the square, who and when; on a seat its square and facing. No point.
  const keys = relay.sent
    .filter((m) => m.topic.endsWith(`visit:${ADAM}:${BASMA}`))
    .map((m) =>
      Object.keys(m.payload as object)
        .sort()
        .join(' '),
    );
  expect([...new Set(keys)].sort()).toEqual(['c f h q r t u', 'c h r t u']);
  await guest.context().close();
  await host.context().close();
});

test('a friend who sat before you came isn’t said to sit, only to get up (#1387)', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const { guest, host } = await pair(browser, CHAIR);
  await home(host);
  await sit(host);
  await visit(guest);
  await expect
    .poll(() => drawn(friend(guest, 'Basma')), { timeout: 10_000 })
    .toEqual(await drawn(me(host)));
  const heard = guest.getByRole('log').locator('span');
  await expect(heard).toHaveText(['Basma is home now.']);
  await press(myRoom(host), 'ArrowLeft');
  await expect(heard).toHaveText(['Basma is home now.', 'Basma gets up.']);
  await guest.context().close();
  await host.context().close();
});

// From the room, a friend up on a roof is said, not drawn.
test('a friend up on the roof is said, whichever of you climbed (#1026)', async ({ browser }) => {
  test.setTimeout(60_000);
  const first = await pair(browser);
  await home(first.host);
  await visit(first.guest);
  await expect(first.guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
  await climb(first.host, 'Up to the roof', 'roof');
  await expect(first.guest.getByText('Basma is home, up on the roof.')).toBeVisible();
  await expect(scene(first.guest)).not.toHaveAttribute('data-host', /.+/);
  await expect(friend(first.guest, 'Basma')).toHaveCount(0);
  await first.guest.context().close();
  await first.host.context().close();

  const second = await pair(browser);
  await home(second.host);
  await visit(second.guest);
  await expect(second.host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
  await climb(second.guest, 'Up to their roof', 'roof');
  await expect(second.host.getByText('Adam is up on your roof.')).toBeVisible();
  await expect(friend(second.host, 'Adam')).toHaveCount(0);
  for (const p of [second.guest, second.host]) await p.context().close();
});

// A visit reads the roof as it starts: one opened since, or unread, has no stairs.
test('a visitor with no way up reads only that their host is home (#1283)', async ({ browser }) => {
  const { guest, host } = await pair(browser);
  await guest.route('**/rest/v1/rpc/home_of', (route) =>
    (route.request().postDataJSON() as { p_room?: string }).p_room === 'roof'
      ? route.fulfill({ json: null })
      : route.fallback(),
  );
  await home(host);
  await visit(guest);
  await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
  await climb(host, 'Up to the roof', 'roof');
  // Gone from the room: the news of it has come.
  await expect(friend(guest, 'Basma')).toHaveCount(0);
  await expect(guest.getByText('Basma is home.')).toBeVisible();
  await expect(guest.getByText(/up on the roof/)).toHaveCount(0);
  await expect(guest.getByRole('button', { name: 'Up to their roof' })).toHaveCount(0);
  await guest.context().close();
  await host.context().close();
});

test.describe('a friend in the corner room (#1026)', () => {
  test('walks along the squares, to the new room’s own: no slide, no jump', async ({ browser }) => {
    test.setTimeout(60_000);
    const { guest, host } = await pair(browser);
    await home(host);
    await visit(guest);
    await expect(scene(guest)).toHaveAttribute('data-host', 'live:0,4', {
      timeout: 10_000,
    });
    await expect(scene(host)).toHaveAttribute('data-guests', 'Adam:0,4');
    // Three or four across and seven down: a straight slide would cut over the squares' corners.
    for (const [walker, watcher, name, to, said] of [
      [host, guest, 'Basma', [3, 11], 'data-host'],
      [guest, host, 'Adam', [4, 11], 'data-guests'],
    ] as const) {
      await watch(watcher, name);
      await tapSquare(walker, to);
      await expect(scene(watcher)).toHaveAttribute(said, new RegExp(`:${to.join(',')}$`), {
        timeout: 10_000,
      });
      await expect
        .poll(() => numbers(friend(watcher, name)), { timeout: 10_000 })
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
    await home(host);
    await visit(guest);
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    for (const [sitter, watcher, name] of [
      [host, guest, 'Basma'],
      [guest, host, 'Adam'],
    ] as const) {
      await sit(sitter);
      const [x = 0, y = 0] = await numbers(me(sitter));
      const [cx, cy] = middle([15, 11]);
      expect(Math.hypot(x - cx, y - cy), 'sat on the far chair').toBeLessThan(80);
      await expect
        .poll(() => drawn(friend(watcher, name)), { timeout: 10_000 })
        .toEqual(await drawn(me(sitter)));
    }
    await guest.context().close();
    await host.context().close();
  });

  test('with reduced motion is only ever on a square', async ({ browser }) => {
    test.setTimeout(45_000);
    const { guest, host } = await pair(browser);
    await guest.emulateMedia({ reducedMotion: 'reduce' });
    await home(host);
    await visit(guest);
    await expect(scene(guest)).toHaveAttribute('data-host', 'live:0,4', {
      timeout: 10_000,
    });
    await watch(guest, 'Basma');
    await tapSquare(host, [3, 7]);
    await expect
      .poll(() => numbers(friend(guest, 'Basma')), { timeout: 10_000 })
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
    await home(host);
    await visit(guest);
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    await sit(host);
    await expect(friend(guest, 'Basma')).toBeVisible();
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
    await guest.getByRole('button', { name: /^(In this room|On the roof)$/ }).click();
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
    await home(host);
    await visit(guest);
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
    await home(host);
    await visit(guest);
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    await press(myRoom(host), 'ArrowRight', 2);
    await press(myRoom(host), 'ArrowDown', 4);
    const basma = friend(guest, 'Basma');
    await expect.poll(() => numbers(basma), { timeout: 10_000 }).toEqual([...middle([2, 8])]);
    await watch(guest, 'Basma');

    await sit(host);
    const seat = await numbers(me(host));
    await expect.poll(() => numbers(basma), { timeout: 10_000 }).toEqual(seat);
    // The square an older tab is told, at the back of the chair's column, is empty floor.
    await tapSquare(guest, [2, 4]);
    await expect.soft(scene(guest)).toHaveAttribute('data-at', '2,4');
    await expect.soft(guest.getByText('Basma waves.')).toHaveCount(0);
    // Where she walked to is empty floor while she sits (the walk to it, not her square).
    await tapSquare(guest, [2, 8]);
    await expect.soft(scene(guest)).toHaveAttribute('data-at', '2,8');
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
    await visit(guest);
    const stage = scene(guest);
    await expect(stage).toHaveAttribute('data-host', /^still:\d+,\d+$/);
    await expect(friend(guest, 'Basma')).toBeVisible();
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
    await tapSquare(guest, [col, row]);
    await expect(guest.getByText('Basma is glad you came by.')).toBeVisible();
    const onto = async () => {
      await home(host);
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
    await tapSquare(guest, [col, row + 2]);
    await expect(stage).toHaveAttribute('data-at', `${col},${row + 2}`);
    await guest.context().close();
    await host.context().close();
  });

  test('a visitor has stairs and no Decorate, and at 200% text the way back stays uncovered', async ({
    browser,
  }) => {
    const { guest, host } = await pair(browser);
    await visit(guest);
    await expect(theirRoom(guest)).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Decorate' })).toHaveCount(0);
    await guest.getByRole('button', { name: 'Up to their roof' }).click();
    await guest.getByRole('button', { name: 'Down to their room' }).click();
    await inRoom(guest);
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
  await expect(scene(page)).toHaveAttribute('data-room', to, { timeout: 10_000 });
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
    await home(host);
    await visit(guest);
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });

    await climb(host, 'Up to the roof', 'roof');
    await expect(guest.getByText('Basma is home, up on the roof.')).toBeVisible();
    await expect(scene(guest)).not.toHaveAttribute('data-host', /.+/);
    await expect(friend(guest, 'Basma')).toHaveCount(0);
    await expect(host.getByText('Adam is down in your room.')).toBeVisible();
    await expect(scene(host)).not.toHaveAttribute('data-guests', /.+/);
    await expect(friend(host, 'Adam')).toHaveCount(0);

    await climb(guest, 'Up to their roof', 'roof');
    await expect(guest.getByText('Basma is home.')).toBeVisible();
    await expect(host.getByText('Adam is here.')).toBeVisible();
    await expect(scene(guest)).toHaveAttribute('data-host', 'live:0,4');
    await expect(scene(host)).toHaveAttribute('data-guests', 'Adam:0,4');
    await press(roofOf(host, 'Your'), 'ArrowRight', 2);
    await expect(scene(guest)).toHaveAttribute('data-host', 'live:2,4');
    await expect
      .poll(() => numbers(friend(guest, 'Basma')), { timeout: 10_000 })
      .toEqual([...middle([2, 4])]);
    await press(roofOf(guest, 'Basma’s'), 'ArrowRight');
    await expect(scene(host)).toHaveAttribute('data-guests', 'Adam:1,4');
    await expect
      .poll(() => numbers(friend(host, 'Adam')), { timeout: 10_000 })
      .toEqual([...middle([1, 4])]);
    // On to squares the smaller roof didn't have (#1294), each seen by the other.
    await press(roofOf(host, 'Your'), 'ArrowDown', 8);
    await expect(scene(guest)).toHaveAttribute('data-host', 'live:2,12');
    await expect
      .poll(() => numbers(friend(guest, 'Basma')), { timeout: 10_000 })
      .toEqual([...middle([2, 12])]);
    await press(roofOf(guest, 'Basma’s'), 'ArrowDown', 8);
    await expect(scene(host)).toHaveAttribute('data-guests', 'Adam:1,12');
    await expect
      .poll(() => numbers(friend(host, 'Adam')), { timeout: 10_000 })
      .toEqual([...middle([1, 12])]);
    expect(relay.sent.some((m) => (m.payload as { r?: string }).r === 'roof')).toBe(true);

    await climb(guest, 'Down to their room', 'home');
    await expect(guest.getByText('Basma is home, up on the roof.')).toBeVisible();
    await expect(friend(guest, 'Basma')).toHaveCount(0);
    await expect(host.getByText('Adam is down in your room.')).toBeVisible();
    await expect(friend(host, 'Adam')).toHaveCount(0);
    await climb(host, 'Down to your room', 'home');
    await expect(guest.getByText('Basma is home.')).toBeVisible();
    await expect(host.getByText('Adam is here.')).toBeVisible();
    await expect(friend(host, 'Adam')).toHaveCount(1);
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
    await home(host);
    await climb(host, 'Up to the roof', 'roof');
    await visit(guest);
    await climb(guest, 'Up to their roof', 'roof');
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
    for (const size of SMALL_PHONES) await roundTheRoof(host, me(host), roofOf(host, 'Your'), size);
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
      await home(host);
      await climb(host, 'Up to the roof', 'roof');
      await visit(guest);
      await climb(guest, 'Up to their roof', 'roof');
      await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
      await host.setViewportSize({ width, height });
      await host.addStyleTag({ content: ':root { font-size: 225% !important }' });
      const gold = host.locator('.corner .btn--main');
      const shown = async () => {
        await viewSet(host);
        const view = await scene(host).getAttribute('viewBox');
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
      if (height > 568) expect(await overFigure(me(host))).toEqual([]);
      await press(own, 'ArrowDown', 3);
      await expect(gold).toHaveCount(0);
      expect(await shown()).toBeCloseTo(away, 0);
      await guest.context().close();
      await host.context().close();
    });

  test('each sees the other sit on the roof', async ({ browser }) => {
    test.setTimeout(60_000);
    // Where only the larger roof has floor.
    const chair = roofChair([15, 11]);
    const { guest, host } = await pair(browser, undefined, chair);
    await home(host);
    await visit(guest);
    await climb(host, 'Up to the roof', 'roof');
    await climb(guest, 'Up to their roof', 'roof');
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 10_000 });
    await sit(host);
    // The chair is in front of her on the guest’s screen before he takes it too.
    await expect(friend(guest, 'Basma').locator('[data-part="legL"]')).toBeHidden({
      timeout: 10_000,
    });
    await sit(guest);
    const mine = await drawn(me(guest));
    expect(mine.facing).toBe('back true');
    // She sat first, so she is where she sees herself, and he is beside her on both screens.
    await expect
      .poll(() => drawn(friend(guest, 'Basma')), { timeout: 10_000 })
      .toEqual(await drawn(me(host)));
    await expect.poll(() => drawn(friend(host, 'Adam')), { timeout: 10_000 }).toEqual(mine);
    expect((await drawn(me(host))).at).not.toBe(mine.at);
    await guest.context().close();
    await host.context().close();
  });

  test('a seat said to be off the roof leaves them standing on their square', async ({
    browser,
  }) => {
    test.setTimeout(45_000);
    const { relay, guest, host } = await pair(browser, undefined, roofChair());
    const topic = `visit:${ADAM}:${BASMA}`;
    await visit(guest);
    await climb(guest, 'Up to their roof', 'roof');
    await expect
      .poll(() => relay.sent.filter((m) => m.topic.endsWith(topic)).length)
      .toBeGreaterThan(0);
    // A row past the roof's last; past its columns is liveLink.test.ts's.
    const c = [2, 4] as [number, number];
    const q = [3, GRIDS.roof.rows];
    relay.say(topic, 'here', {
      h: BASMA,
      r: 'roof',
      c,
      s: [703, 827, 2],
      q,
      f: [0, 1],
    });
    await expect(scene(guest)).toHaveAttribute('data-host', `live:${c.join(',')}`);
    await expect
      .poll(() => numbers(friend(guest, 'Basma')), { timeout: 10_000 })
      .toEqual([...middle(c)]);
    await expect(friend(guest, 'Basma').locator('[data-part="legL"]')).toBeVisible();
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
  test('a friend’s house says whose it is while they’re away, on small screens', async ({
    browser,
  }) => {
    const { guest, host } = await pair(browser);
    await visit(guest);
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
      expect(await overFigure(me(guest)), `${width}x${height}`).toEqual([]);
    }
    await guest.context().close();
    await host.context().close();
  });

  test('two friends on one square are both seen, and both wave', async ({ browser }) => {
    test.setTimeout(60_000);
    const { guest, other, host } = await trio(browser);
    await home(host);
    await visit(guest);
    await visit(other);
    await expect(host.locator('.corner__scene g[data-friend]')).toHaveCount(2, {
      timeout: 10_000,
    });
    const apart = async () => {
      const at = await Promise.all(
        [me(host), friend(host, 'Adam'), friend(host, 'Carim')].map(numbers),
      );
      return at.every(([x = 0, y = 0], i) =>
        at.slice(i + 1).every(([a = 0, b = 0]) => Math.hypot(a - x, b - y) > 20),
      );
    };
    // All three came in by the door; then you step away, and they are still on one square.
    for (const step of [0, 3]) {
      await press(myRoom(host), 'ArrowRight', step);
      await expect(scene(host)).not.toHaveAttribute('data-walking', /.*/);
      await expect.poll(apart).toBe(true);
      for (const name of ['Adam', 'Carim'] as const) {
        const [x = 0, y = 0] = await numbers(friend(host, name));
        const on = await scene(host).evaluate(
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

  // #1387, point 2.
  test('two friends on one seat are each seen, and each waves to their own tap', async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const { guest, other, host } = await trio(browser);
    await home(host);
    await visit(guest);
    await visit(other);
    for (const page of [guest, other]) {
      await pick(page, 'Bed: sit down');
      await expect(scene(page)).toHaveAttribute('data-seated', 'true', { timeout: 10_000 });
    }
    const boxes = () =>
      Promise.all((['Adam', 'Carim'] as const).map((name) => friend(host, name).boundingBox()));
    await expect
      .poll(async () => {
        const [a, b] = await boxes();
        return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
      })
      .toBeGreaterThan(10);
    for (const name of ['Adam', 'Carim'] as const) {
      // A point of their own drawing that nothing is drawn over.
      const on = await friend(host, name).evaluate((g) => {
        const r = g.getBoundingClientRect();
        for (let y = r.top + 2; y < r.bottom; y += 4)
          for (let x = r.left + 2; x < r.right; x += 4)
            if (document.elementFromPoint(x, y)?.closest('[data-friend]') === g)
              return [x, y] as const;
        return null;
      });
      expect(on, `${name} can be tapped`).not.toBeNull();
      await host.mouse.click(...(on as readonly [number, number]));
      await expect(host.getByText(`${name} waves.`)).toBeVisible();
    }
    await Promise.all([guest, other, host].map((p) => p.context().close()));
  });

  test('a screen reader hears who comes and who goes, once each', async ({ browser }) => {
    test.setTimeout(60_000);
    const { relay, guest, host } = await pair(browser);
    await home(host);
    const heard = host.getByRole('log').locator('span');
    await visit(guest);
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
    // His line drops and comes back: nothing more is said. Only her side hears the goodbye, and
    // nothing of his gets through until she has been seen without him: else what he says 3 s after
    // joining brings him back before the look. Then his last "here" is said again: a beat is 5 s
    // apart, and one 8 s after the goodbye would find him already said to have left.
    const hereAgain = (who: string) =>
      relay.say(
        `visit:${ADAM}:${BASMA}`,
        'here',
        relay.sent.findLast((m) => m.event === 'here' && (m.payload as { u?: string }).u === who)
          ?.payload,
      );
    await expect(guest.getByText('Basma is home.')).toBeVisible();
    const mend = relay.cut(guest);
    relay.say(`visit:${ADAM}:${BASMA}`, 'bye', {});
    await expect(host.getByText('Adam is here.')).toBeHidden();
    mend();
    hereAgain(ADAM);
    await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 15_000 });
    await expect(heard).toHaveText(['Adam is here now.']);
    // Your own climbs are not their moves, in your house or in theirs.
    const theirs = guest.getByRole('log').locator('span');
    await expect(theirs).toHaveText(['Basma is home now.']);
    // Hers drops and comes back: he says nothing more either.
    const mendHers = relay.cut(host);
    relay.say(`visit:${ADAM}:${BASMA}`, 'bye', {});
    await expect(guest.getByText('Basma is home.')).toBeHidden();
    mendHers();
    hereAgain(BASMA);
    await expect(guest.getByText('Basma is home.')).toBeVisible({ timeout: 15_000 });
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
    await home(host);
    await visit(guest);
    await expect(host.getByRole('alert')).toContainText(
      'Adam’s figure couldn’t be loaded. Check your connection.',
      { timeout: 10_000 },
    );
    await expect(host.getByRole('button', { name: 'Reload' })).toBeVisible();
    // Your own room is fine: it stays as it was, Decorate and all, and nothing lies over you.
    await expect(host.getByRole('button', { name: 'Decorate' })).toBeVisible();
    await expect(host.locator('.corner__things')).toHaveCSS('position', 'absolute');
    await viewSet(host);
    expect(await overFigure(me(host))).toEqual([]);
    // With no room for the line among the others (200% text) it takes the strip under the room:
    // you stay in sight, “Reload” whole, and Decorate with you.
    const size = host.viewportSize() as { width: number; height: number };
    await host.setViewportSize({ width: 320, height: 568 });
    const large = await host.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await expect(host.getByRole('alert')).toHaveClass(/corner__failed/);
    await viewSet(host);
    expect(await reached(host)).toEqual([]);
    expect(await overFigure(me(host))).toEqual([]);
    await host.getByRole('button', { name: 'Reload' }).click({ trial: true });
    await expect(host.getByRole('button', { name: 'Decorate' })).toBeAttached();
    await large.evaluate((el) => el.parentNode?.removeChild(el));
    await host.setViewportSize(size);
    // With the room for it again, the line goes back among the others.
    await expect(host.locator('.corner__things')).toHaveCSS('position', 'absolute');
    // Another friend comes, whose shapes are slow: the failure stays said, not said again.
    await host.route(/\/assets\/slim-[\w-]{8}\.json$/, () => {});
    await visit(other);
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

  test('a room of your own that can’t be read is still said when a friend’s shapes fail too', async ({
    browser,
  }) => {
    const { guest, host } = await pair(browser);
    await signedIn(host, [], [], null, [], {
      me: { id: BASMA, name: 'Basma' },
      fellowship: { friends: [friendCard(ADAM, 'Adam', { look: { build: 'broad' } })] },
    });
    await host.route('**/rest/v1/rpc/my_home', (route) => route.fulfill({ status: 500, json: {} }));
    await host.route(/\/assets\/broad-[\w-]{8}\.json$/, (route) => route.abort());
    await home(host);
    const failed = host.waitForEvent('requestfailed', (r) => r.url().includes('/assets/broad-'));
    await visit(guest);
    await failed;
    await viewSet(host);
    await expect(host.getByRole('alert')).toContainText('Your room couldn’t be loaded');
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
      await home(host);
      await visit(guest);
      await host.setViewportSize({ width, height });
      await host.addStyleTag({ content: ':root { font-size: 225% !important }' });
      const gold = host.locator('.corner .btn--main');
      const clear = async (who: string) => {
        await viewSet(host);
        expect.soft(await overFigure(me(host)), `${who}, over you`).toEqual([]);
        expect.soft(await reached(host), `${who}, at the top`).toEqual([]);
      };
      await expect(host.getByText('Adam is here.')).toBeVisible({ timeout: 10_000 });
      // At the door the gold button shows.
      await expect(gold).toBeVisible();
      await clear('one friend');
      await visit(other);
      await expect(host.getByText(/ are here\.$/)).toBeVisible({ timeout: 10_000 });
      await clear('two friends');
      // Walked off the bed there is no gold button, and the names are written.
      await press(myRoom(host), 'ArrowDown', 6);
      await expect(scene(host)).not.toHaveAttribute('data-walking', /.*/);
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
      await home(host);
      await climb(host, 'Up to the roof', 'roof');
      for (const page of [guest, other]) {
        await visit(page);
        await climb(page, 'Up to their roof', 'roof');
      }
      await host.setViewportSize({ width: 320, height });
      await host.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await expect(host.getByText(/ are here\.$/)).toBeVisible({ timeout: 10_000 });
      await viewSet(host);
      // The coziness line is heard only here: a pixel of it, which shows nothing.
      const over = await overFigure(me(host));
      expect(over.filter((line) => !/^Coziness:.*: [0-4]px²$/.test(line))).toEqual([]);
      expect(await reached(host)).toEqual([]);
      const list = host.getByRole('button', { name: /^(In this room|On the roof)$/ });
      await list.click();
      await expect(
        host.getByRole('navigation', { name: /^(In this room|On the roof)$/ }),
      ).toBeVisible();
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
