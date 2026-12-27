import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakeSupabase, signedIn } from './fake-supabase.ts';
import { drawing } from './opening.ts';

// No blue backgrounds (#313, docs/design/grounds.md): every screen stands on wood, stone, earth
// or cobbles, never on a plain blue. Each screen is photographed and its ground is sampled on a
// grid; a sample fails if blue leads it. Only points where the ground itself is on top are
// sampled, so paintings (whose skies may be any hour) and the guilds' teal are left alone.

const ROUTES = [
  '/',
  '/nowhere',
  '/signal-tower',
  '/signal-tower?open=koch',
  '/signal-tower?open=recognition',
  '/signal-tower?open=sending',
  '/signal-tower?open=words',
  '/signal-tower?open=radio',
  '/caravanserai',
  '/caravanserai?open=lesson',
  '/caravanserai?open=write',
  '/caravanserai?open=echo',
  '/caravanserai?open=words',
  '/caravanserai?open=chat',
  '/market',
  '/house',
  '/notice-board',
];

/** What counts as the ground being on top at a point: the page or a screen's own frame. */
// The corner room fills Your House: its ground is what its drawing leaves bare.
const GROUND =
  'html, body, #root, main, .city, .tower, .hall-frame, .hall, .lesson, .corner__room, .corner__scene';

/** Set `GROUNDS_SHOTS` to a folder to keep the pictures, for looking at them. */
const SHOTS = process.env.GROUNDS_SHOTS;

/**
 * The Market's picture has a purple stall (#1045), #7A5A9C, and purple is not blue. There alone a
 * blue-led sample isn't counted when its red is well ahead of its green (a plain blue's isn't)
 * and its blue stays near its red (a violet's doesn't). The picture's own purples, edges and
 * shadows too, have red 18 or more ahead and blue at most 49 over red.
 */
const PURPLE = { overGreen: 17, underBlue: 49 };

async function blueSamples(
  page: Page,
  reader: Page,
  name: string,
  ground = GROUND,
  purple?: typeof PURPLE,
) {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const points = await page.evaluate(
    ([w, h, ground]) => {
      // Words the pointer goes through (the room's title and lines) lie on the ground unseen by
      // the hit test below. Their pixels are letters, not ground: smoothed for a screen's three
      // colored stripes, as some machines do, a cream letter has blue edges.
      const words: DOMRect[] = [];
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let text = texts.nextNode(); text; text = texts.nextNode()) {
        const line = text.parentElement;
        if (!line || getComputedStyle(line).pointerEvents !== 'none') continue;
        range.selectNodeContents(text);
        words.push(...range.getClientRects());
      }
      const onWords = (x: number, y: number) =>
        words.some(
          (r) => x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1,
        );
      const out: [number, number][] = [];
      for (let y = 6; y < h; y += 14) {
        for (let x = 6; x < w; x += 14) {
          if (document.elementFromPoint(x, y)?.matches(ground) && !onWords(x, y)) out.push([x, y]);
        }
      }
      return out;
    },
    [width, height, ground] as const,
  );
  // Still: the lamps' flicker and a screen's entrance would otherwise be caught halfway.
  const shot = await page.screenshot({
    animations: 'disabled',
    ...(SHOTS ? { path: `${SHOTS}/${name}.png` } : {}),
  });
  const blue = await reader.evaluate(
    async ([png, pts, w, purple]) => {
      const bitmap = await createImageBitmap(await (await fetch(png)).blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no canvas');
      ctx.drawImage(bitmap, 0, 0);
      const k = bitmap.width / w;
      return pts
        .map(([x, y]) => {
          const [r = 0, g = 0, b = 0] = ctx.getImageData(
            Math.round(x * k),
            Math.round(y * k),
            1,
            1,
          ).data;
          return { x, y, r, g, b };
        })
        .filter(({ r, g, b }) => b > r + 12 && b > g + 12)
        .filter(
          ({ r, g, b }) => !(purple && r - g > purple.overGreen && b - r <= purple.underBlue),
        );
    },
    [`data:image/png;base64,${shot.toString('base64')}`, points, width, purple] as const,
  );
  return { sampled: points.length, blue };
}

async function check(page: Page, reader: Page, name: string, least = 20, purple?: typeof PURPLE) {
  const { sampled, blue } = await blueSamples(page, reader, name, GROUND, purple);
  expect(sampled, `${name}: ground samples`).toBeGreaterThanOrEqual(least);
  expect(blue.slice(0, 5), `${name}: blue-led ground`).toEqual([]);
}

test('no screen stands on a blue background', async ({ page, context }) => {
  test.setTimeout(180_000);
  const project = test.info().project.name;
  const reader = await context.newPage();
  await reader.goto('about:blank');
  // The phone project is 412 wide; the desktop project covers a wide window and the narrowest phone.
  const widths = project === 'phone' ? [412] : [1280, 320];
  await signedIn(page);
  for (const width of widths) {
    if (project !== 'phone')
      await page.setViewportSize({ width, height: width === 320 ? 640 : 720 });
    for (const route of ROUTES) {
      await page.goto(route);
      // The opening drawing is gone and something of the page stands. A hall’s `main` is an empty
      // box once its frame (fixed to the window) is up, so the frame counts too.
      await expect(drawing(page)).toHaveCount(0);
      await expect(
        page.locator('main, .city, .hall-frame').filter({ visible: true }).first(),
      ).toBeVisible();
      await page.waitForLoadState('networkidle');
      // The square and the two halls can be all painting: no ground need be on top there.
      // '/nowhere' is the gate's picture: the sign-in test below samples it for blue.
      const painted = ['/', '/nowhere', '/signal-tower', '/caravanserai'].includes(route);
      // The house is sampled with its room drawn, not while it loads.
      if (route === '/house') {
        await expect(page.locator('.corner__scene [data-piece]').first()).toBeVisible();
        await expect(page.locator('.corner__loading')).toHaveCount(0);
      }
      const market = route === '/market';
      if (market) await expect(page.locator('.place-picture--in')).toHaveCSS('opacity', '1');
      const name = `${project}-${width}-${ROUTES.indexOf(route)}`;
      await check(page, reader, name, painted ? 0 : 20, market ? PURPLE : undefined);
    }
  }
});

test('the gate stands behind sign-in, and no blue', async ({ page, context }) => {
  const reader = await context.newPage();
  await reader.goto('about:blank');
  await fakeSupabase(page);
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  const picture = page.locator('.place-picture img');
  await expect(picture).toHaveClass('place-picture--in');
  // The picture is most of what stands behind, so it is sampled too: its purple roofs lead blue,
  // and each limit sits just above what they make at that width (mostly blue would be 0.66 up).
  const phone = test.info().project.name === 'phone';
  for (const [width, limit] of phone
    ? ([[412, 0.065]] as const)
    : ([
        [1280, 0.05],
        [320, 0.085],
      ] as const)) {
    if (!phone) await page.setViewportSize({ width, height: width === 320 ? 640 : 720 });
    // The picture fills the window.
    await expect.poll(() => picture.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });
    await expect(picture).toHaveJSProperty('complete', true);
    const ground = `${GROUND}, .place-picture img`;
    const { sampled, blue } = await blueSamples(page, reader, `signin-${width}`, ground);
    expect(sampled, `${width}: samples`).toBeGreaterThanOrEqual(150);
    expect(blue.length / sampled, `${width}: blue-led share`).toBeLessThanOrEqual(limit);
  }
});
