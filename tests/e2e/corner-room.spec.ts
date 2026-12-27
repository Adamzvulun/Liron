import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { floorPoint, HALF_H } from '../../src/core/home/corner/grid.ts';
import { ROOF_STARTER, STARTER } from '../../src/core/home/layout.ts';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { viewSet } from './over-figure.ts';
import { fromTheSquare, hold, isUp } from './opening.ts';

// Your House from the corner (#1015, ADR 0069): look only, at /house?view=corner.

const scene = (page: Page) => page.locator('.corner__scene');
/** The view's viewBox: left, top, width, height on the stage. */
async function view(page: Page) {
  const box = (await scene(page).getAttribute('viewBox')) ?? '';
  const [x = 0, y = 0, w = 0, h = 0] = box.split(' ').map(Number);
  return { x, y, w, h };
}

async function open(page: Page, home?: unknown) {
  await signedIn(page, [], [], null, [], home === undefined ? {} : { home });
  await page.goto('/house?view=corner');
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
}

test('the room fills the screen with the saved wallpaper and floor, and each picture loads', async ({
  page,
}) => {
  await open(page, { ...STARTER, wallpaper: 'zellige', floor: 'dark-oak' });
  const hrefs = await scene(page)
    .locator('> image')
    .evaluateAll((all) => all.map((i) => i.getAttribute('href') ?? ''));
  expect(hrefs[0]).toContain('floor-dark-oak');
  expect(hrefs[1]).toContain('walls-zellige');
  for (const href of hrefs)
    expect(
      await page.evaluate(async (src) => {
        const i = new Image();
        i.src = src;
        await i.decode();
        return i.naturalWidth;
      }, href),
    ).toBeGreaterThan(0);
  expect(await scene(page).boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });
  await expect(page.getByRole('heading', { name: 'Your House' })).toBeFocused();
});

test('the figure walks where you tap, and the view follows it on a phone', async ({
  page,
  isMobile,
}) => {
  await open(page);
  const before = await view(page);
  // Three squares along the columns, toward the right wall’s window.
  await page.getByRole('group', { name: /^Your room, seen/ }).focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
  await expect(scene(page)).toHaveAttribute('data-at', '8,4');
  if (isMobile) await expect.poll(async () => (await view(page)).x).toBeGreaterThan(before.x + 100);
  else expect(await view(page)).toEqual(before);
  // A tap: the square the figure left, found through the view as it now stands.
  const { x, y, w, h } = await view(page);
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  // The middle of square 6,6 on the stage.
  const spot = floorPoint(6.5, 6.5);
  await page.mouse.click(((spot[0] - x) / w) * size.width, ((spot[1] - y) / h) * size.height);
  await expect(scene(page)).toHaveAttribute('data-at', '6,6');
});

// The plan's camera (#1294): the view is max(1000, min(1250, 2 × the screen's height)) high, so a
// computer sees a step farther, and a square stays big enough for a finger. An upright phone sees
// it from farther still (#1473, corner-phone.spec.ts).
test('the camera is a step back, in the house and on the roof, and a square stays 24 px high', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a computer’s screen');
  await signedIn(page, [], [], null, [], { roof: ROOF_STARTER });
  await page.goto('/house?view=corner');
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
  const sizes: [number, number][] = [[1280, 800]];
  for (const place of ['home', 'roof']) {
    if (place === 'roof') await page.getByRole('button', { name: 'Up to the roof' }).click();
    await expect(scene(page)).toHaveAttribute('data-room', place);
    await expect(page.locator('.corner__loading')).toHaveCount(0);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const where = `${place} at ${width}x${height}`;
      // The scene is the whole screen here, so its height is the screen's.
      await expect
        .poll(async () => (await view(page)).h, { message: where })
        .toBeCloseTo(Math.min(1250, 2 * height), 0);
      const scale = await scene(page).evaluate(
        (svg: SVGSVGElement) => (svg.getScreenCTM() as DOMMatrix).d,
      );
      expect(2 * HALF_H * scale, `${where}: a square’s height, px`).toBeGreaterThanOrEqual(24);
    }
  }
});

test('a phone on its side keeps today’s camera', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone’s screen');
  await page.setViewportSize({ width: 852, height: 393 });
  await open(page);
  await expect.poll(async () => (await view(page)).h).toBe(1000);
});

test('there is no layer for the room, and the way back leads to the square', async ({ page }) => {
  await open(page);
  // The room is all in first: the loading words leaving between evaluateAll’s two steps (find,
  // then read) read as blank styles, and were counted as a layer.
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  expect(
    await page.locator('.corner *').evaluateAll((all) =>
      all.flatMap((el) => {
        const s = getComputedStyle(el);
        return s.willChange !== 'auto' || s.filter !== 'none' || s.mixBlendMode !== 'normal'
          ? [[el.outerHTML.slice(0, 120), s.willChange, s.filter, s.mixBlendMode]]
          : [];
      }),
    ),
  ).toEqual([]);
  await page.getByRole('link', { name: '← Back to the square' }).click();
  await expect(page).toHaveURL(/\/$/);
});

const listButton = (page: Page) => page.getByRole('button', { name: 'In this room', exact: true });
const coziness = (page: Page) => page.getByText(/^Coziness:/);
/** What the room has held is its own answer, in before the room is. */
const heldRead = (page: Page) => page.waitForResponse('**/rest/v1/rpc/my_home_held');

test('a room that can’t be read says so, with no starter room or coziness, its four openers listed, and a way to try again', async ({
  page,
}) => {
  await signedIn(page);
  await page.route('**/rest/v1/rpc/my_home', (route) => route.fulfill({ status: 500, json: {} }));
  const warned = page.waitForEvent('console', (m) => m.text().includes('couldn’t be read'));
  const kept = heldRead(page);
  await page.goto('/house?view=corner');
  await warned;
  await (await kept).finished();
  await expect(page.getByRole('alert')).toContainText('Your room couldn’t be loaded');
  await viewSet(page);
  const images = scene(page).locator('> image');
  await expect(images.nth(0)).toHaveAttribute('href', /floor-planks/);
  await expect(images.nth(1)).toHaveAttribute('href', /walls-plaster/);
  await expect(scene(page).locator('image[data-piece]')).toHaveCount(0);
  await expect(coziness(page)).toHaveCount(0);
  // Nothing else on the screen leads to what opens, so the list keeps those four.
  await listButton(page).click();
  await expect(
    page.getByRole('navigation', { name: 'In this room' }).getByRole('button'),
    // In the starter room’s own order, as a room that was read lists them.
  ).toHaveText([
    /: read your ledger$/,
    /: open the wardrobe$/,
    /: open the Fellowship$/,
    /: see your trophies$/,
  ]);
  await expect(page.locator('.corner__next')).toHaveCount(0);
  await page.unroute('**/rest/v1/rpc/my_home');
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(scene(page)).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(listButton(page)).toBeVisible();
  await expect(coziness(page)).toBeVisible();
});

test('while the room is read there is no list and no coziness; both come with the room (#1387)', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'the same on both');
  await signedIn(page);
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route('**/rest/v1/rpc/my_home', async (route) => {
    await held;
    await route.fallback();
  });
  const kept = heldRead(page);
  await fromTheSquare(page, '/house?view=corner');
  await expect(page.getByText('Opening the doors…')).toBeVisible();
  await (await kept).finished();
  await viewSet(page);
  await expect(listButton(page)).toHaveCount(0);
  await expect(coziness(page)).toHaveCount(0);
  arrive();
  await expect(listButton(page)).toBeVisible();
  await expect(coziness(page)).toBeVisible();
  await expect(page.getByText('Opening the doors…')).toHaveCount(0);
});

for (const part of ['walls', 'floor']) {
  test(`${part} that fail to load are said, with a way to try again`, async ({ page }) => {
    await page.route(`**/assets/${part}-*.avif`, (route) => route.abort());
    await open(page);
    await expect(page.getByRole('alert')).toContainText('The room’s pictures couldn’t be loaded.');
    await expect(scene(page).locator('> image').nth(2)).toHaveAttribute('visibility', 'hidden');
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
    await page.getByRole('link', { name: '← Back to the square' }).click();
    await expect(page).toHaveURL(/\/$/);
  });
}

// A figure's files are data, fetched (#1039), and asked for again until they come.
const HEAD = /\/assets\/head-[\w-]{8}\.json$/;

test('a figure whose shapes fail to load is said too, with a way to try again', async ({
  page,
}) => {
  let broken = true;
  await page.route(HEAD, (route) => (broken ? route.abort() : route.continue()));
  await open(page);
  await expect(page.getByRole('alert')).toContainText('The room’s pictures couldn’t be loaded.');
  // Mended by the reload, not by a try before it: the app’s own next try would take the line, and
  // its button, away.
  page.on('request', (request) => {
    if (request.isNavigationRequest()) broken = false;
  });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(scene(page).locator('g[data-facing] path').first()).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a figure that comes on a later try takes the failure line away', async ({ page }) => {
  let broken = true;
  await page.route(HEAD, (route) => (broken ? route.abort() : route.continue()));
  await open(page);
  await expect(page.getByRole('alert')).toContainText('The room’s pictures couldn’t be loaded.');
  broken = false;
  await expect(scene(page).locator('g[data-facing] path').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the lamp’s light stays on the room', async ({ page }) => {
  await open(page);
  await expect(scene(page).locator('> g')).not.toHaveAttribute('visibility', 'hidden');
  // Just past the top of the left wall, inside the light’s square: what a press there meets.
  const [sx, sy] = floorPoint(-1.2, 1.5);
  const { x, y, w, h } = await view(page);
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  // Its pictures, by their widths: the light’s is the pool’s 520, small enough to be built in.
  const met = await page.evaluate(
    ([px, py]) =>
      document.elementsFromPoint(px ?? 0, py ?? 0).map((el) => el.getAttribute('width')),
    [((sx - x) / w) * size.width, ((sy - 262 - y) / h) * size.height],
  );
  expect(met).not.toContain('520');
});

test('the lamp’s light waits for the walls it falls on', async ({ page }) => {
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route('**/assets/walls-*.avif', async (route) => {
    await held;
    await route.continue();
  });
  await open(page);
  const light = scene(page).locator('> image').nth(2);
  await expect(light).toHaveAttribute('visibility', 'hidden');
  arrive();
  await expect(light).not.toHaveAttribute('visibility', 'hidden');
});

test('the scene is left out of the accessibility tree: its group already names it', async ({
  page,
}) => {
  await open(page);
  await expect(scene(page)).toHaveAttribute('aria-hidden', 'true');
});

test('a striped or waved wall keeps the plain wall’s outlines, and runs on above the door', async ({
  page,
}) => {
  await open(page);
  const hrefs = Object.fromEntries(
    ['plaster', 'rose-stripe', 'sea-wash'].map((style) => [
      style,
      `data:image/avif;base64,${readFileSync(`src/assets/corner/walls-${style}.avif`, 'base64')}`,
    ]),
  );
  // A patch of the left wall above the door’s arch, from the picture's own corner (corner.json's
  // box); the page turns it into the picture's pixels.
  const {
    box: [bx, by, bw],
  } = JSON.parse(readFileSync('src/assets/corner/corner.json', 'utf8')) as {
    box: [number, number, number, number];
  };
  const above = Array.from({ length: 17 }, (_, row) =>
    Array.from({ length: 80 }, (_, i) => {
      const [x, y] = floorPoint(0, 3.6 + i * 0.022);
      return [x - bx, y - by - 202 - row * 2] as const;
    }),
  );
  const found = await page.evaluate(
    async ([src, spots, wide]) => {
      const read = async (href: string) => {
        const image = new Image();
        image.src = href;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const g = canvas.getContext('2d') as CanvasRenderingContext2D;
        g.drawImage(image, 0, 0);
        return {
          width: canvas.width,
          data: g.getImageData(0, 0, canvas.width, canvas.height).data,
        };
      };
      const light = (p: Uint8ClampedArray, i: number) =>
        ((p[i] ?? 0) + (p[i + 1] ?? 0) + (p[i + 2] ?? 0)) / 3;
      const plain = await read(src.plaster ?? '');
      // The middle of the plain wall’s dark lines: dark there and all around.
      const core: number[] = [];
      const dark = (i: number) => (plain.data[i + 3] ?? 0) > 250 && light(plain.data, i) < 45;
      const around = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => (y * plain.width + x) * 4));
      for (let i = 0; i < plain.data.length; i += 4)
        if (dark(i) && around.every((d) => dark(i + d))) core.push(i);
      const out: Record<string, { lost: number; changes: number }> = {};
      for (const style of ['rose-stripe', 'sea-wash']) {
        const own = await read(src[style] ?? '');
        const lost = core.filter((i) => light(own.data, i) > 90).length;
        let changes = 0;
        for (const row of spots) {
          const k = own.width / wide;
          const seen = row.map(([x, y]) =>
            light(own.data, (Math.round(y * k) * own.width + Math.round(x * k)) * 4),
          );
          changes += seen.filter((v, i) => i > 0 && Math.abs(v - (seen[i - 1] ?? v)) > 6).length;
        }
        out[style] = { lost, changes };
      }
      return out;
    },
    [hrefs, above, bw] as const,
  );
  for (const [style, { lost, changes }] of Object.entries(found)) {
    // A few stray pixels are the picture’s compression; a dashed trim loses hundreds.
    expect(lost, `${style}: outline painted out`).toBeLessThan(10);
    expect(changes, `${style}: pattern above the door`).toBeGreaterThan(5);
  }
});

test('with reduced motion the figure is on the new square at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.getByRole('group', { name: /^Your room, seen/ }).focus();
  await page.keyboard.press('ArrowRight');
  // Read once, without waiting: a walk would still be on its way.
  const [x, y] = floorPoint(1.5, 4.5);
  expect(await scene(page).locator('> g').getAttribute('transform')).toBe(`translate(${x} ${y})`);
});

test('an arrow pressed while the room loads does nothing', async ({ page }) => {
  await signedIn(page);
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route('**/rest/v1/rpc/my_home', async (route) => {
    await held;
    await route.fallback();
  });
  await fromTheSquare(page, '/house?view=corner');
  await page.getByRole('group', { name: /^Your room, seen/ }).press('ArrowRight');
  arrive();
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
});

// The profile is read once, as the app starts: only a direct visit can be kept waiting for it, and
// that wait is under the opening drawing (#1619).
test('a direct visit waits for the profile, without showing the old house', async ({ page }) => {
  await signedIn(page);
  const profile = await hold(page, '**/rest/v1/profiles*');
  await page.goto('/house?view=corner', { waitUntil: 'domcontentloaded' });
  await profile.asked();
  await isUp(page);
  // The waiting place, not the room: its heading and way back, and no picture of the old house
  // (#1029).
  const under = page.locator('#root');
  const place = under.locator('.place-screen[data-place="house"]');
  await expect(place.getByText('Opening the doors…')).toBeAttached();
  await expect(place.getByRole('heading', { level: 1, includeHidden: true })).toHaveText(
    'Your House',
  );
  await expect(
    place.getByRole('link', { name: 'Back to the square', includeHidden: true }),
  ).toBeAttached();
  await expect(scene(page)).toHaveCount(0);
  await expect(under.locator('.hall-backdrop')).toHaveCount(0);
  await profile.arrive();
  await expect(scene(page)).toBeVisible();
});

test('a picture that fails to load is hidden, and the room can still be walked', async ({
  page,
}) => {
  await page.route('**/assets/walls-*.avif', (route) => route.abort());
  await open(page);
  const images = scene(page).locator('> image');
  await expect(images.nth(1)).toHaveAttribute('visibility', 'hidden');
  await expect(images.nth(0)).not.toHaveAttribute('visibility', 'hidden');
  await expect(scene(page).locator('> g')).not.toHaveAttribute('visibility', 'hidden');
  await expect(page.getByText('Opening the doors…')).toHaveCount(0);
  await page.getByRole('group', { name: /^Your room, seen/ }).press('ArrowRight');
  await expect(scene(page)).toHaveAttribute('data-at', '1,4');
});

test('the figure waits for the walls, and there are words meanwhile', async ({ page }) => {
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route('**/assets/walls-*.avif', async (route) => {
    await held;
    await route.continue();
  });
  await signedIn(page, [], [], null, [], {});
  await fromTheSquare(page, '/house?view=corner');
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
  await expect(page.getByText('Opening the doors…')).toBeVisible();
  await expect(scene(page).locator('> g')).toHaveAttribute('visibility', 'hidden');
  // No list or coziness line until there is a room to speak of (#1387).
  await expect(listButton(page)).toHaveCount(0);
  await expect(coziness(page)).toHaveCount(0);
  arrive();
  await expect(scene(page).locator('> g')).not.toHaveAttribute('visibility', 'hidden');
  await expect(page.getByText('Opening the doors…')).toHaveCount(0);
  await expect(listButton(page)).toBeVisible();
  await expect(coziness(page)).toBeVisible();
});

test('the title takes focus on arrival without a ring', async ({ page }) => {
  await open(page);
  const title = page.getByRole('heading', { name: 'Your House' });
  await expect(title).toBeFocused();
  await expect(title).toHaveCSS('outline-style', 'none');
});

test('the room shows a gold ring with a dark line when the keyboard reaches it', async ({
  page,
}) => {
  await open(page);
  // From the title: the way back, the stairs under it (#1027, a roof not opened yet), the message icon
  // (#1555), then the room.
  await expect(page.getByRole('button', { name: 'The roof…' })).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const room = page.getByRole('group', { name: /^Your room, seen/ });
  await expect(room).toBeFocused();
  const ring = await room.evaluate((el) => {
    const s = getComputedStyle(el, '::after');
    return [s.borderTopWidth, s.borderTopStyle, s.boxShadow];
  });
  expect(ring[0]).toBe('3px');
  expect(ring[1]).toBe('solid');
  expect(ring[2]).toContain('inset');
});

test('records that can’t be read are said, with a way to try again', async ({ page }) => {
  test.setTimeout(60_000);
  await signedIn(page);
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 503, body: '' }));
  await page.goto('/house');
  await expect(page.getByRole('alert')).toContainText('Your records couldn’t be read.', {
    timeout: 30_000,
  });
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
  // Nor the house as it was, painted behind the line: it came with the code, so wait for that.
  await page.waitForLoadState('networkidle');
  await expect(page.locator('.hall-backdrop')).toHaveCount(0);
});

test('a turned screen gets the view in its new shape, and a tap still finds its square', async ({
  page,
}) => {
  await open(page);
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  await page.setViewportSize({ width: height, height: width });
  await expect
    .poll(async () => {
      const { w, h } = await view(page);
      return w / h;
    })
    .toBeCloseTo(height / width);
  // The bar takes its new shape a frame later, and the view is set again.
  await viewSet(page);
  const { x, y, w, h } = await view(page);
  // A square near the door, in sight on either shape.
  const spot = floorPoint(2.5, 5.5);
  await page.mouse.click(((spot[0] - x) / w) * height, ((spot[1] - y) / h) * width);
  await expect(scene(page)).toHaveAttribute('data-at', '2,5');
});

// The first tap closes the guide's card, and the room grows into its place: the tap is still where
// it was made.
test('with the guide’s card up, the first tap walks to the square it was on', async ({ page }) => {
  await signedIn(page, [], [], null, [], { guideSeen: [] });
  await page.goto('/house');
  await expect(page.getByRole('button', { name: 'Got it' })).toBeVisible();
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  await viewSet(page);
  const [x, y] = await scene(page).evaluate(
    (el, [px, py]) => {
      const to = (el as SVGSVGElement).getScreenCTM() as DOMMatrix;
      const p = new DOMPoint(px, py).matrixTransform(to);
      return [p.x, p.y] as const;
    },
    floorPoint(2.5, 6.5),
  );
  await page.mouse.click(x, y);
  await expect(page.getByRole('button', { name: 'Got it' })).toHaveCount(0);
  await expect(scene(page)).toHaveAttribute('data-at', '2,6');
});

// Wider than tall, the card lies over the room: the room is at its full size from the start.
for (const [width, height] of [
  [1280, 720],
  [1920, 1080],
  [844, 390],
  [1024, 768],
  [800, 600],
] as const)
  test(`at ${width}x${height} the guide’s card moves nothing as it closes, and covers no way out (#1283)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await signedIn(page, [], [], null, [], { guideSeen: [] });
    await page.goto('/house');
    const card = page.getByRole('region', { name: 'About Your House' });
    await expect(card).toBeVisible();
    await expect(page.locator('.corner__loading')).toHaveCount(0);
    const parts = {
      room: scene(page),
      back: page.getByRole('link', { name: 'Back to the square' }),
      roof: page.getByRole('button', { name: 'The roof…' }),
      decorate: page.getByRole('button', { name: 'Decorate' }),
      list: page.getByRole('button', { name: 'In this room' }),
      cozy: page.locator('.room-cozy__line'),
      gold: page.locator('.corner__slot button'),
      me: page.locator('.corner__scene g[data-facing]:not([data-friend])'),
    };
    const boxes = async () => {
      await viewSet(page);
      const all = Object.entries(parts).map(async ([name, part]) => {
        await expect(part).toBeVisible();
        const box = await part.boundingBox();
        if (!box) throw new Error(`${name} has no box`);
        return [name, box] as const;
      });
      return Object.fromEntries(await Promise.all(all));
    };
    const before = await boxes();
    const over = await card.boundingBox();
    if (!over) throw new Error('the card has no box');
    for (const [name, b] of Object.entries(before))
      if (name !== 'room')
        expect(
          b.x < over.x + over.width &&
            over.x < b.x + b.width &&
            b.y < over.y + over.height &&
            over.y < b.y + b.height,
          `the card lies over ${name}`,
        ).toBe(false);
    expect(before.room).toEqual({ x: 0, y: 0, width, height });
    await page.getByRole('button', { name: 'Got it' }).click();
    await expect(card).toHaveCount(0);
    expect(await boxes()).toEqual(before);
  });

// The card is raised over a stacked bar here: large text must not take its top off the screen.
for (const [width, height] of [
  [560, 501],
  [880, 520],
] as const)
  test(`at ${width}x${height} and 200% text the guide’s card stays on the screen (#1283)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await signedIn(page, [], [], null, [], { guideSeen: [] });
    await page.goto('/house');
    const card = page.getByRole('region', { name: 'About Your House' });
    await expect(card).toBeVisible();
    await page.addStyleTag({ content: ':root { font-size: 200% !important; }' });
    await expect.poll(async () => (await card.boundingBox())?.y).toBeGreaterThanOrEqual(0);
    await page.getByRole('button', { name: 'Got it' }).click();
    await expect(card).toHaveCount(0);
  });
