import { fromTheSquare } from './opening.ts';
import type { Page } from '@playwright/test';
import { floorPoint } from '../../src/core/home/corner/grid.ts';
import { STARTER } from '../../src/core/home/layout.ts';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { viewSet } from './over-figure.ts';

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
  // No layer is made for the room, and the way back leads to the square.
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

test(
  'the figure walks where you tap, and the view follows it on a phone',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    await open(page);
    const before = await view(page);
    // Three squares along the columns, toward the right wall’s window.
    await page.getByRole('group', { name: /^Your room, seen/ }).focus();
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
    await expect(scene(page)).toHaveAttribute('data-at', '8,4');
    if (isMobile)
      await expect.poll(async () => (await view(page)).x).toBeGreaterThan(before.x + 100);
    else expect(await view(page)).toEqual(before);
    // A tap: the square the figure left, found through the view as it now stands.
    const { x, y, w, h } = await view(page);
    const size = page.viewportSize() ?? { width: 0, height: 0 };
    // The middle of square 6,6 on the stage.
    const spot = floorPoint(6.5, 6.5);
    await page.mouse.click(((spot[0] - x) / w) * size.width, ((spot[1] - y) / h) * size.height);
    await expect(scene(page)).toHaveAttribute('data-at', '6,6');
    // Behind the travel chest and then in front of it, and never through it.
    const chestOver = () =>
      scene(page)
        .locator('image[data-piece], svg')
        .evaluateAll((all) => {
          const order = all.map((el) => el.getAttribute('data-piece') ?? 'figure');
          return order.indexOf('home:chest') > order.indexOf('figure');
        });
    const walk = async (keys: string[], to: string) => {
      const room = page.getByRole('group', { name: /^Your room, seen/ });
      for (const key of keys) await room.press(`Arrow${key}`);
      await expect(scene(page)).toHaveAttribute('data-at', to);
    };
    await walk(['Up', 'Up', 'Up', 'Up', 'Right', 'Right', 'Right'], '9,2');
    await expect.poll(chestOver).toBe(true);
    await walk(['Left', 'Down', 'Down', 'Down', 'Right'], '9,5');
    await expect.poll(chestOver).toBe(false);
    // A press into the chest goes nowhere: the next one starts from the same square.
    await walk(['Up', 'Left'], '8,5');
  },
);

const listButton = (page: Page) => page.getByRole('button', { name: 'In this room', exact: true });
const coziness = (page: Page) => page.getByText(/^Coziness:/);
/** What the room has held is its own answer, in before the room is. */
const heldRead = (page: Page) => page.waitForResponse('**/rest/v1/rpc/my_home_held');

test('a room that can’t be read says so, with no starter room or coziness, its four openers listed, and a way to try again', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signedIn(page);
  let fail = () => {};
  const held = new Promise<void>((done) => (fail = done));
  await page.route('**/rest/v1/rpc/my_home', async (route) => {
    await held;
    await route.fulfill({ status: 500, json: {} });
  });
  const warned = page.waitForEvent('console', (m) => m.text().includes('couldn’t be read'));
  const kept = heldRead(page);
  await fromTheSquare(page, '/house?view=corner');
  await (await kept).finished();
  // While the room is still being read there is no list and no coziness (#1387).
  await expect(page.getByText('Opening the doors…')).toBeVisible();
  await viewSet(page);
  await expect(listButton(page)).toHaveCount(0);
  await expect(coziness(page)).toHaveCount(0);
  fail();
  await warned;
  await expect(page.getByRole('alert')).toContainText('Your room couldn’t be loaded');
  // By keyboard the ring reaches 6px out from “Reload”, and no letter of the line is under it.
  const ringed = await page.getByRole('alert').evaluate((line) => {
    const button = (line.querySelector('button') as HTMLElement).getBoundingClientRect();
    const size = parseFloat(getComputedStyle(line).fontSize);
    const words = line.firstChild as Text;
    return [...words.data].filter((letter, i) => {
      const one = document.createRange();
      one.setStart(words, i);
      one.setEnd(words, i + 1);
      const r = one.getBoundingClientRect();
      // About where the ink is, inside the line’s box.
      const middle = (r.top + r.bottom) / 2;
      const apart = Math.max(
        button.left - r.right,
        r.left - button.right,
        button.top - (middle + size * 0.45),
        middle - size * 0.4 - button.bottom,
      );
      return letter.trim() !== '' && apart < 6;
    });
  });
  expect(ringed).toEqual([]);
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
  // Records that can’t be read are said too, with a way to try again.
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 503, body: '' }));
  await page.goto('/house');
  await expect(page.getByRole('alert')).toContainText('Your records couldn’t be read.', {
    timeout: 30_000,
  });
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
  // No house is painted behind the line.
  await page.waitForLoadState('networkidle');
  await expect(page.locator('.hall-backdrop')).toHaveCount(0);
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

// The card is raised over a stacked bar here: large text must not take its top off the screen.
test('at 560x501 and 200% text the guide’s card stays on the screen (#1283)', async ({ page }) => {
  await page.setViewportSize({ width: 560, height: 501 });
  await signedIn(page, [], [], null, [], { guideSeen: [] });
  await page.goto('/house');
  const card = page.getByRole('region', { name: 'About Your House' });
  await expect(card).toBeVisible();
  const size = () =>
    card
      .locator('p')
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const before = await size();
  await page.addStyleTag({ content: ':root { font-size: 200% !important; }' });
  // The card’s own words grow with the page (#1387).
  expect(await size()).toBeGreaterThan(before * 1.5);
  await expect.poll(async () => (await card.boundingBox())?.y).toBeGreaterThanOrEqual(0);
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(card).toHaveCount(0);
});
