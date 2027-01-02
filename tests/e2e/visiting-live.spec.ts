import { viewSet } from './over-figure.ts';
import { overFigure } from './over-figure.ts';
import AxeBuilder from '@axe-core/playwright';
import type { Browser, Page } from '@playwright/test';
import { floorPoint } from '../../src/core/home/corner/grid.ts';
import { ROOF_STARTER, STARTER, STARTER_PIECES, type Layout } from '../../src/core/home/layout.ts';
import { doubleTapOnto, expect, test } from './fixtures.ts';
import { aMoment, linesSaid } from './decorating.ts';
import { wireRelay } from './fake-realtime.ts';
import { friendCard, signedIn } from './fake-supabase.ts';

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

const CARIM = '00000000-0000-0000-0000-0000000000c3';

/** Basma at home, and two of her friends to come by: Adam (`guest`) and Carim (`other`). */
async function trio(browser: Browser, layout?: Layout) {
  const { relay, guest, host } = await pair(browser, layout);
  await signedIn(host, [], [], null, [], {
    roof: ROOF_STARTER,
    ...(layout && { home: layout }),
    me: { id: BASMA, name: 'Basma' },
    fellowship: { friends: [friendCard(ADAM, 'Adam'), friendCard(CARIM, 'Carim')] },
  });
  const other = await (await browser.newContext()).newPage();
  await relay.connect(other);
  await signedIn(other, [], [], null, [], {
    me: { id: CARIM, name: 'Carim' },
    fellowship: {
      friends: [friendCard(BASMA, 'Basma')],
      roofs: { [BASMA]: ROOF_STARTER },
      ...(layout && { homes: { [BASMA]: layout } }),
    },
  });
  return { relay, guest, other, host };
}

test.describe('visiting on the corner view (#1026)', () => {
  test(
    'a friend walks, leaves and comes back, and the lines say so',
    { tag: '@phone' },
    async ({ browser, isMobile }) => {
      test.setTimeout(45_000);
      const { relay, guest, host } = await pair(browser);
      // A friend whose figure can’t load is said, and Reload brings it.
      await signedIn(host, [], [], null, [], {
        me: { id: BASMA, name: 'Basma' },
        fellowship: { friends: [friendCard(ADAM, 'Adam', { look: { build: 'broad' } })] },
      });
      const shapes = /\/assets\/broad-[\w-]{8}\.json$/;
      await host.route(shapes, (route) => route.abort());
      await home(host);
      await visit(guest);
      await expect(host.getByRole('alert')).toContainText('Adam’s figure couldn’t be loaded.', {
        timeout: 10_000,
      });
      await host.unroute(shapes);
      await host.getByRole('button', { name: 'Reload' }).click();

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
    },
  );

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
});

/**
 * Drawn on their feet, on a square beside the chair (`CHAIR`), and turned the way they walked there
 * from the door, not the seat's way (`back true`).
 */
async function standsByChair(figure: ReturnType<typeof me>) {
  const beside = (
    [
      [2, 4],
      [4, 4],
      [3, 3],
      [3, 5],
    ] as const
  ).map((square) => `translate(${middle(square).join(' ')})`);
  await expect
    .poll(async () => beside.includes((await drawn(figure)).at), { timeout: 12_000 })
    .toBe(true);
  await expect(figure).toHaveAttribute('data-facing', 'front false');
}

// One to a chair (#1694). It holds the way both see the other sit and get up (#1026) too.
test('a chair holds one: who finds it taken stands beside it until it is free, and no seat’s point goes over the line (#1694, #1029)', async ({
  browser,
}) => {
  test.setTimeout(90_000);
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
  const seated = (page: Page) => expect(scene(page)).toHaveAttribute('data-seated', 'true');
  const standing = (page: Page) => expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
  const said = (page: Page) => page.locator('.corner__said');
  const gold = (page: Page) => page.getByRole('button', { name: 'Chair: sit down', exact: true });

  // Both press before either hears of the other: each sits, and sees the other beside the chair.
  const mend = relay.cut(guest);
  await sit(host);
  await sit(guest);
  mend();
  for (const [page, name] of [
    [host, 'Adam'],
    [guest, 'Basma'],
  ] as const) {
    await standsByChair(friend(page, name));
    await seated(page);
    expect((await drawn(me(page))).facing).toBe('back true');
  }
  expect(await about(hostNews, 'Adam')).toEqual([]);
  expect(await about(guestNews, 'Basma')).toEqual([]);

  // She gets up: on her screen he sits down, just where he has himself.
  await press(myRoom(host), 'ArrowLeft');
  await expect
    .poll(() => drawn(friend(host, 'Adam')), { timeout: 10_000 })
    .toEqual(await drawn(me(guest)));
  await expect.poll(() => about(hostNews, 'Adam')).toEqual(['Adam sits down.']);
  await seated(guest);
  const his = await drawn(friend(host, 'Adam'));

  // Now she picks his chair: she stays on her feet and is told why, and he doesn't move.
  await pick(host, 'Chair: sit down');
  await expect(said(host)).toContainText(/taken/i, { timeout: 10_000 });
  await expect(said(host)).toBeInViewport();
  await standing(host);
  // Still so once the room is drawn again, as a turned screen draws it.
  const size = host.viewportSize() as { width: number; height: number };
  const view = (await scene(host).getAttribute('viewBox')) as string;
  await host.setViewportSize({ ...size, height: size.height - 40 });
  await expect(scene(host)).not.toHaveAttribute('viewBox', view);
  await standsByChair(me(host));
  await host.setViewportSize(size);
  await standsByChair(friend(guest, 'Basma'));
  await seated(guest);
  expect(await drawn(friend(host, 'Adam'))).toEqual(his);
  // The gold button and the list still work, and say it again.
  await expect(said(host)).not.toContainText(/taken/i);
  await gold(host).click();
  await expect(said(host)).toContainText(/taken/i);
  await standing(host);
  await expect(said(host)).not.toContainText(/taken/i);
  await pick(host, 'Chair: sit down');
  await expect(said(host)).toContainText(/taken/i);
  await standing(host);

  // He gets up: she can sit, and he sees her on it.
  await press(theirRoom(guest), 'ArrowLeft');
  await standing(guest);
  await expect.poll(() => about(hostNews, 'Adam')).toEqual(['Adam sits down.', 'Adam gets up.']);
  await gold(host).click();
  await seated(host);
  await expect
    .poll(() => drawn(friend(guest, 'Basma')), { timeout: 10_000 })
    .toEqual(await drawn(me(host)));
  await expect.poll(() => about(guestNews, 'Basma')).toEqual(['Basma sits down.']);
  // Said once: the next beat (one every 5 s) still finds her there, and adds nothing.
  const beats = () => relay.sent.filter((m) => (m.payload as { u?: string }).u === BASMA).length;
  const then = beats();
  await expect.poll(beats, { timeout: 15_000 }).toBeGreaterThanOrEqual(then + 2);
  expect(await about(guestNews, 'Basma')).toEqual(['Basma sits down.']);
  expect(await about(hostNews, 'Adam')).toEqual(['Adam sits down.', 'Adam gets up.']);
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

test.describe('a friend in the corner room (#1026)', () => {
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
});

test.describe('in the front half of the corner room (#1026)', () => {
  test(
    'a visitor has stairs and no Decorate, and at 200% text the way back stays uncovered',
    { tag: '@phone' },
    async ({ browser }) => {
      const { guest, host } = await pair(browser);
      await visit(guest);
      await expect(theirRoom(guest)).toBeVisible();
      await expect(guest.getByRole('button', { name: 'Decorate' })).toHaveCount(0);
      // A touch double tap as WebKit sends it (#981) doesn't take a visitor straight back.
      await doubleTapOnto(
        guest,
        guest.getByRole('button', { name: 'Up to their roof' }),
        'Down to their room',
      );
      await expect(scene(guest)).toHaveAttribute('data-room', 'roof');
      await aMoment(guest);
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
    },
  );
});

// The roof seen from the corner (#1027): only who is on it is seen on it.
const roofOf = (page: Page, whose: 'Your' | 'Basma’s') =>
  page.getByRole('group', { name: new RegExp(`^${whose} roof, seen from the corner`) });
/** Up or down the stairs, and there: the room's picture is in. */
async function climb(page: Page, name: string, to: 'home' | 'roof') {
  await page.getByRole('button', { name, exact: true }).click();
  await expect(scene(page)).toHaveAttribute('data-room', to, { timeout: 10_000 });
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  // Pressed again this soon, the stairs would take it for a double tap’s second.
  await aMoment(page);
}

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
});

test.describe('the corner room before the switch (#1332)', () => {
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

  test('a friend’s house says whose it is while they’re away, on small screens', async ({
    browser,
  }) => {
    const { guest, host } = await pair(browser);
    await visit(guest);
    await guest.setViewportSize({ width: 320, height: 568 });
    await guest.addStyleTag({ content: ':root { font-size: 225% !important }' });
    const whose = guest.locator('.corner__whose');
    await expect(whose).toHaveText('Basma’s house');
    await expect(whose).toBeInViewport({ ratio: 1 });
    // Nothing lies over it.
    await whose.click({ trial: true });
    await viewSet(guest);
    expect(await overFigure(me(guest)), '320x568').toEqual([]);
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

  // #1694: a bench and a window seat hold three, the bed two. #1387: each friend waves.
  test('a long seat is shared, each seen, and one too many stands', async ({ browser }) => {
    test.setTimeout(90_000);
    const { guest, other, host } = await trio(browser, {
      ...STARTER,
      pieces: [
        ...STARTER.pieces,
        // Seen from behind, the one way it turns; from the front it is drawn as the bench is.
        { id: 'home-window-seat', at: [7, 8], facing: 'away' },
        { id: 'home-bench', at: [2, 6], facing: 'right' },
      ],
    });
    await home(host);
    await visit(guest);
    await visit(other);
    const both = ['Adam', 'Carim'] as const;
    const friends = both.map((name) => friend(host, name));
    type Seat = { name: string; at: Square; size: Square };
    /** Drawn sitting, on this seat: within its footprint, and with no shadow of one on their feet. */
    const sitsOn = async (
      figure: ReturnType<typeof me>,
      { at: [col, row], size: [w, d] }: Seat,
    ) => {
      const [x = 0, y = 0] = await numbers(figure);
      return (
        (await figure.locator(':scope > ellipse').count()) === 0 &&
        x > floorPoint(col, row + d)[0] &&
        x < floorPoint(col + w, row)[0] &&
        y > floorPoint(col, row)[1] - 80 &&
        y < floorPoint(col + w, row + d)[1] + 20
      );
    };
    /** Of any two of them, the most that one's box lies over of the smaller. */
    const covered = async (figures: ReturnType<typeof me>[]) => {
      const boxes = await Promise.all(figures.map((figure) => figure.boundingBox()));
      let most = 0;
      for (const [i, a] of boxes.entries())
        for (const b of boxes.slice(i + 1)) {
          if (!a || !b) return 1;
          const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
          const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
          const least = Math.min(a.width * a.height, b.width * b.height);
          most = Math.max(most, (Math.max(0, across) * Math.max(0, down)) / least);
        }
      return most;
    };
    /** These sit down on it, and the host sees each on it, about a third at most covered. */
    const share = async (seat: Seat, pages: Page[], figures: ReturnType<typeof me>[]) => {
      for (const page of pages) {
        await pick(page, `${seat.name}: sit down`);
        await expect(scene(page)).toHaveAttribute('data-seated', 'true', { timeout: 10_000 });
      }
      for (const figure of figures)
        await expect.poll(() => sitsOn(figure, seat), { timeout: 10_000 }).toBe(true);
      await expect.soft
        .poll(() => covered(figures), { message: seat.name })
        .toBeLessThanOrEqual(0.4);
    };

    const three = [guest, other, host];
    await share({ name: 'Window seat', at: [7, 8], size: [3, 1] }, three, [...friends, me(host)]);
    await share({ name: 'Bench', at: [2, 6], size: [3, 1] }, three, [...friends, me(host)]);
    for (const name of both) {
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

    // The bed holds two: the third, here the host, stands and is told, and neither of them moves.
    await share({ name: 'Bed', at: [0, 0], size: [3, 4] }, [guest, other], friends);
    const theirs = () => Promise.all(friends.map((figure) => drawn(figure)));
    const there = await theirs();
    await pick(host, 'Bed: sit down');
    await expect(host.locator('.corner__said')).toContainText(/taken/i, { timeout: 10_000 });
    await expect(scene(host)).not.toHaveAttribute('data-seated', /.*/);
    expect(await theirs()).toEqual(there);
    await Promise.all([guest, other, host].map((p) => p.context().close()));
  });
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
