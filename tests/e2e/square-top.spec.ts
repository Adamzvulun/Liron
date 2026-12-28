import type { Locator, Page } from '@playwright/test';
import { expect, press, test } from './fixtures.ts';
import type { Extras } from './fake-supabase.ts';
import { box, player } from './square.ts';
import { pixels } from './contrast.ts';

/*
 * The square's top, stops, dock, message and Nour's card (#1012, #1130, #1145;
 * docs/design/redrawn-v0/square-layout.md, rules 4 to 8). Hooks that are not roles or names:
 * .hud__player (the plate), .city__view, .city__stage, .place-picture--in, .city__place--<id>
 * and its .city__plaque (the sign).
 */

const onPhone = () => test.info().project.name === 'phone';
const LONG = 'Bartholomew-Maximilian Featherstonehaugh'; // 40 letters, the most a name can have
const RICH: Extras = {
  name: LONG,
  gold: 999999,
  gems: 99999,
  today: {
    streak: 1365,
    streak_shields: 2,
    minutes: 120,
    goal_minutes: 60,
    goal_reached: true,
  },
};
const CHEST = { id: 'c1', kind: 'brass', source: 'streak', source_key: '2026-11-02:7' };

const bar = (page: Page) => page.getByRole('navigation', { name: 'Next on your road' });
const dock = (page: Page) => page.getByRole('navigation', { name: 'Places' });
const card = (page: Page) => page.getByRole('region', { name: 'Nour, the lamplighter' });
const message = (page: Page) => page.getByRole('complementary', { name: 'A message from Waymark' });
const gear = (page: Page) => page.getByRole('link', { name: 'Settings' });
const goal = (page: Page) => page.getByRole('button', { name: /^Daily goal/ });
const keeper = (page: Page) => page.getByRole('button', { name: 'Keeper’s room' });
const plate = (page: Page) => page.locator('.hud__player');
const chips = (page: Page) => [
  page.getByLabel(/^Gold: /),
  page.getByLabel(/^Gems: /),
  page.getByLabel(/^Streak: /),
  goal(page),
];
type Box = Awaited<ReturnType<typeof box>>;
const meet = (a: Box, b: Box) =>
  Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0.5 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 0.5;
const topBoards = async (page: Page) =>
  Promise.all([plate(page), gear(page), ...chips(page)].map(box));

/** The picture, the fonts, the player's numbers, and the bar unless Nour stands in its place. */
async function settled(page: Page, withBar = true) {
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  await expect(page.getByLabel(/^Gold: \d/)).toBeAttached();
  // Hidden too: on a low window the top bar steps aside while Nour is met.
  await expect(
    page.getByRole('button', { name: /^Daily goal/, includeHidden: true }),
  ).toBeAttached();
  if (withBar) await expect(bar(page)).toBeVisible();
  await expect(page.locator('.city__plaque')).toHaveCount(6);
  await page.evaluate(() => document.fonts.ready);
}

async function announce(page: Page, text: string, until?: Promise<void>) {
  await page.route('**/rest/v1/announcements*', async (route) => {
    await until;
    await route.fulfill({ json: [{ id: 7, text }] });
  });
}

function hold() {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  return { held, release };
}

/** Where the picture and every sign stand on the screen. */
const standing = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.city__view, .city__stage, .city__plaque')].map((e) => {
      const r = e.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map(Math.round);
    }),
  );

/** Pressable: on the screen whole, and a press at the middle and near each corner lands on it. */
async function whole(page: Page, target: Locator, size: number) {
  const b = await box(target);
  const view = page.viewportSize() as { width: number; height: number };
  expect.soft(b.x, `${target} off the left`).toBeGreaterThanOrEqual(0);
  expect.soft(b.y, `${target} off the top`).toBeGreaterThanOrEqual(0);
  expect.soft(b.right, `${target} off the right`).toBeLessThanOrEqual(view.width);
  expect.soft(Math.min(b.width, b.height), `${target} is small`).toBeGreaterThanOrEqual(size - 0.5);
  const missed = await target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [
      [0.5, 0.5],
      [0.15, 0.25],
      [0.85, 0.25],
      [0.15, 0.75],
      [0.85, 0.75],
    ].filter(
      ([x = 0, y = 0]) =>
        !el.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)),
    ).length;
  });
  expect.soft(missed, `${target} is covered at ${missed} of 5 points`).toBe(0);
}

async function rich(page: Page, listed = true) {
  await player(page, {}, RICH);
  if (listed) {
    await page.route('**/rest/v1/rpc/admin_listed', (route) => route.fulfill({ json: true }));
  }
}

// ---------------------------------------------------------------- the top (rule 4)

test(
  `at 320x568 a full purse and a long name leave every top button whole`,
  { tag: '@phone' },
  async ({ page }) => {
    const [width, height] = [320, 568];
    test.skip(!onPhone(), 'a phone');
    await page.setViewportSize({ width, height });
    await rich(page);
    await page.goto('/');
    await settled(page);
    await expect(keeper(page)).toBeVisible();
    // Short on screen, exact when read out.
    await expect(page.getByLabel(/^Gold: 999,?999$/)).toBeVisible();
    await whole(page, gear(page), 44);
    await whole(page, keeper(page), 44);
    await whole(page, goal(page), 24);

    // Two rows: the plate with the gear beside it, then the purse across the screen.
    const [p, g, ...row] = await topBoards(page);
    const mid = (b?: Box) => (b ? b.y + b.height / 2 : NaN);
    expect(Math.abs(mid(g) - mid(p)), 'the gear is on the plate’s row').toBeLessThan(8);
    for (const c of row) {
      expect(Math.abs(mid(c) - mid(row[0])), 'the purse is one row').toBeLessThan(5);
      expect(c.y, 'the purse is under the plate').toBeGreaterThanOrEqual((p?.bottom ?? 0) - 1);
      expect(c.right).toBeLessThanOrEqual(width - 4);
    }
    expect(Math.max(...row.map((c) => c.bottom)), 'the top is short').toBeLessThanOrEqual(104);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

    // Each one does its work, and the square comes back.
    await goal(page).click();
    const panel = page.getByRole('group', { name: 'Daily goal' });
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await gear(page).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByRole('link', { name: 'Back to the square' }).click();
    await settled(page);
    await whole(page, gear(page), 44);
  },
);

// ---------------------------------------------------------------- nothing moves (rules 4, 5)

test(
  'the square holds still while a purse of 999999 gold arrives (#1130)',
  { tag: '@phone' },
  async ({ page }) => {
    await page.setViewportSize(
      onPhone() ? { width: 360, height: 640 } : { width: 1280, height: 720 },
    );
    await player(page, {}, RICH);
    const { held, release } = hold();
    await page.route(/\/rest\/v1\/(wallets|rpc\/today_status)/, async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto('/');
    await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
    await expect(page.locator('.city__plaque')).toHaveCount(6);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByLabel(/^Gold: \d/)).toHaveCount(0);
    const before = await standing(page);
    release();
    await settled(page);
    expect(await standing(page)).toEqual(before);
  },
);

const NEWS = 'Waymark is closed tonight from nine to ten for repairs.';
/** The longest the keeper can write. */
const LETTER = 'Your streak is safe, and the lamps will be lit again. '.repeat(6).slice(0, 280);

test(
  'at 360x640 a late message moves nothing and covers no sign',
  { tag: '@phone' },
  async ({ page }) => {
    const [width, height, top] = [360, 640, 98];
    test.skip(!onPhone(), 'upright');
    await page.setViewportSize({ width, height });
    await player(page);
    const { held, release } = hold();
    await announce(page, LETTER, held);
    await page.goto('/');
    await settled(page);
    await expect(message(page)).toHaveCount(0);
    const before = await standing(page);
    const boards = await topBoards(page);
    // Its status region stands before the words: one born with them is often not read out.
    const region = page.locator('p.announce__text[role="status"]');
    await expect(region).toHaveText('');
    await region.evaluate((el) => el.setAttribute('data-was-empty', ''));
    release();
    await expect(message(page).getByRole('status')).toContainText(LETTER.slice(0, 40));
    await expect(message(page).getByRole('status')).toHaveAttribute('data-was-empty', '');
    const purse = await box(page.locator('.hud__purse'));
    expect((await box(message(page))).y - (purse.y + purse.height)).toBeGreaterThan(0);
    expect(await standing(page)).toEqual(before);
    expect(await topBoards(page)).toEqual(boards);
    const m = await box(message(page));
    expect(Math.abs(m.y - top), `it stands ${m.y} from the top`).toBeLessThanOrEqual(6);
    for (const b of boards) expect(meet(m, b), 'the message is on the top bar').toBe(false);
    // Every sign that shows, at every place the view can stand.
    const across = await page
      .locator('.city__view')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    for (const part of [0, 0.25, 0.5, 0.75, 1]) {
      await page.locator('.city__view').evaluate((el, x) => (el.scrollLeft = x), across * part);
      // A sign hides or shows a frame after the scroll.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      for (const sign of await page.locator('.city__plaque').all()) {
        if (!(await sign.isVisible())) continue;
        expect.soft(meet(m, await box(sign)), `on ${await sign.textContent()}`).toBe(false);
      }
    }
  },
);

/** The message's words: how wide, and which of them a line breaks in two. */
const words = (page: Page) =>
  message(page)
    .getByRole('status')
    .evaluate((p) => {
      const node = p.firstChild as Text;
      const range = document.createRange();
      const broken = [...node.data.matchAll(/\S+/g)].filter((w) => {
        range.setStart(node, w.index);
        range.setEnd(node, w.index + w[0].length);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1;
      });
      return { width: p.getBoundingClientRect().width, broken: broken.map((w) => w[0]) };
    });

// On a very low window the opened card can't hold 280 letters: there it has to scroll.
// 195×332 and 422×195 are phones at 200% zoom.
test(
  'a long message opens with More whole, closes, and stays closed',
  { tag: '@phone' },
  async ({ page }) => {
    const [width, height] = onPhone() ? [360, 640] : [1280, 720];
    await page.setViewportSize({ width, height });
    await player(page);
    await announce(page, LETTER);
    await page.goto('/');
    await settled(page);
    const more = message(page).getByRole('button', { name: /^More\b/ });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await whole(page, more, 44);
    const before = await standing(page);
    const small = await box(message(page));
    await more.click();
    const close = message(page).getByRole('button', { name: /^Close\b/ });
    await expect(close).toHaveAttribute('aria-expanded', 'true');
    const open = await box(message(page));
    expect(open.height).toBeGreaterThan(small.height);
    expect(open.y).toBeGreaterThanOrEqual(0);
    expect(open.bottom, 'it stays in the window').toBeLessThanOrEqual(height);
    await whole(page, close, 44);
    expect(open.bottom, 'it stops at the bar').toBeLessThanOrEqual((await box(bar(page))).y + 1);
    await expect(message(page)).toContainText(LETTER.trim());
    const read = await words(page);
    expect(read.width, 'px for the words').toBeGreaterThanOrEqual(90);
    expect(read.broken).toEqual([]);
    // Scrolled to its end, the last words stand inside the card.
    const beyond = await message(page).evaluate((card) => {
      card.scrollTop = card.scrollHeight;
      const words = card.querySelector('p')?.firstChild as Text;
      const last = document.createRange();
      last.setStart(words, words.data.trimEnd().lastIndexOf(' ') + 1);
      last.setEnd(words, words.data.trimEnd().length);
      return last.getBoundingClientRect().bottom - card.getBoundingClientRect().bottom;
    });
    expect(beyond, 'px of the last words below the card').toBeLessThanOrEqual(0);
    expect(await standing(page)).toEqual(before);
    // At the end of the words the button is still there.
    await whole(page, close, 44);
    // Close takes no press in its first 400 ms.
    await page.waitForTimeout(450);
    await close.click();
    await expect(message(page)).toHaveCount(0);
    expect(await standing(page)).toEqual(before);
    await page.reload();
    await settled(page);
    await expect(message(page)).toHaveCount(0);
  },
);

test('the message opens and closes with two presses of Enter', async ({ page }) => {
  await player(page);
  await announce(page, LETTER);
  await page.goto('/');
  await settled(page);
  await message(page)
    .getByRole('button', { name: /^More\b/ })
    .press('Enter');
  await expect(message(page).getByRole('button', { name: /^Close\b/ })).toBeFocused();
  // Close takes no press in its first 400 ms.
  await page.waitForTimeout(450);
  await page.keyboard.press('Enter');
  await expect(message(page)).toHaveCount(0);
});

test(
  `at 320x568 the dock is five pictures over five one-line names`,
  { tag: '@phone' },
  async ({ page }) => {
    const [width, height] = [320, 568];
    test.skip(!onPhone(), 'a phone has the dock');
    await page.setViewportSize({ width, height });
    // With the Notice Board new, its mark must not push the name onto a second line.
    await player(page, {}, { guideSeen: ['welcome'] });
    await page.goto('/');
    await expect(card(page)).toBeVisible();
    await press(card(page).getByRole('button', { name: 'Got it' }));
    await settled(page);
    await expect(dock(page).getByRole('link')).toHaveCount(5);
    const items = await dock(page)
      .getByRole('link')
      .evaluateAll((links) =>
        links.map((link) => {
          const words: {
            text: string;
            size: number;
            rows: number;
            top: number;
            fits: boolean;
          }[] = [];
          const texts = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
          const at = link.getBoundingClientRect();
          for (let t = texts.nextNode(); t; t = texts.nextNode()) {
            const el = t.parentElement as HTMLElement;
            if (!t.textContent?.trim() || el.closest('.visually-hidden, .city__new')) continue;
            const range = document.createRange();
            range.selectNodeContents(t);
            const rects = [...range.getClientRects()];
            words.push({
              text: t.textContent.trim(),
              size: parseFloat(getComputedStyle(el).fontSize),
              rows: rects.length,
              top: rects[0]?.top ?? 0,
              fits: rects.every((r) => r.left >= at.left - 0.5 && r.right <= at.right + 0.5),
            });
          }
          const icon = link.querySelector('svg, img')?.getBoundingClientRect();
          return { words, icon: icon && { size: icon.width, bottom: icon.bottom } };
        }),
      );
    expect(items.map((i) => i.words.map((w) => w.text).join(' | '))).toEqual([
      'Tower',
      'Khan',
      'Quests',
      'House',
      'Market',
    ]);
    for (const { words, icon } of items) {
      const [w] = words;
      expect(w).toMatchObject({ size: 13, rows: 1, fits: true });
      expect(icon, `${w?.text} has a picture`).toBeTruthy();
      expect(icon?.bottom ?? 999, 'the picture is over the name').toBeLessThanOrEqual(
        (w?.top ?? 0) + 2,
      );
    }
    const links = dock(page).getByRole('link');
    await expect(links.nth(0)).toHaveAccessibleName(/^Tower\b.*Signal Tower/);
    await expect(links.nth(1)).toHaveAccessibleName(/^Khan, the Caravanserai\b/);
    await expect(links.nth(2)).toHaveAccessibleName(/^Quests\b/);
    await expect(links.nth(3)).toHaveAccessibleName(/^House\b/);
    await expect(links.nth(4)).toHaveAccessibleName(/^Market\b/);
    await links.nth(1).click();
    await expect(page).toHaveURL(/\/caravanserai$/);
    await page.goBack();
    await expect(dock(page).getByRole('link')).toHaveCount(5);
  },
);

// ---------------------------------------------------------------- a waiting chest (#1403)

const quests = (page: Page) => dock(page).getByRole('link', { name: /^Quests/ });
const chestCount = (page: Page) => page.locator('.city__count');

/** The number on Quests: in the dock and on the screen whole, under nothing, off the name. */
async function numberShows(page: Page, n: string) {
  const number = quests(page).locator('.city__count');
  await expect(number).toHaveText(n);
  await expect(number).toBeVisible();
  await expect(chestCount(page)).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  const wrong = await number.evaluate((el) => {
    const link = el.closest('a') as HTMLElement;
    const nav = link.closest('nav') as HTMLElement;
    const r = el.getBoundingClientRect();
    const n = nav.getBoundingClientRect();
    // The dock scrolls sideways, so it clips at its border, upward too.
    const top = n.top + nav.clientTop;
    const word = document.createRange();
    word.selectNodeContents([...link.childNodes].find((c) => c.textContent === 'Quests') as Node);
    const w = word.getBoundingClientRect();
    const out: string[] = [];
    if (r.top < top - 0.5 || r.bottom > n.bottom + 0.5) out.push('clipped by the dock');
    if (r.left < Math.max(0, n.left) - 0.5 || r.right > Math.min(innerWidth, n.right) + 0.5)
      out.push('off the side');
    if (r.bottom > innerHeight + 0.5) out.push('off the screen');
    if (
      Math.min(r.right, w.right) - Math.max(r.left, w.left) > 0.5 &&
      Math.min(r.bottom, w.bottom) - Math.max(r.top, w.top) > 0.5
    )
      out.push('over the name');
    for (const [x, y] of [
      [0.5, 0.5],
      [0.5, 0.2],
      [0.5, 0.8],
      [0.2, 0.5],
      [0.8, 0.5],
    ] as const) {
      const hit = document.elementFromPoint(r.x + r.width * x, r.y + r.height * y);
      // The bar itself shows through where the number takes no press; another button may not.
      if (hit !== nav && !link.contains(hit)) out.push(`covered at ${x},${y}`);
    }
    return out;
  });
  expect(wrong).toEqual([]);
}

/** Loads the square and waits until the chests have been read: without one, nothing shows it. */
async function arrive(page: Page, load: () => Promise<unknown>) {
  const read = page.waitForResponse('**/rest/v1/chests*');
  await load();
  await read;
  await settled(page);
}

test(
  'each collected waiting chest comes off the number, until none is left',
  { tag: '@phone' },
  async ({ page }) => {
    test.skip(!onPhone(), 'a phone has the dock');
    await page.setViewportSize({ width: 390, height: 844 });
    const second = { id: 'c2', kind: 'wooden', source: 'contracts', source_key: '2026-11-02' };
    await player(page, {}, { chests: [CHEST, second] });
    await arrive(page, () => page.goto('/'));
    // Gone after any reload: the number must change without one.
    await page.evaluate(() => Object.assign(window, { sameVisit: true }));

    const open = page.getByRole('region', { name: 'Chests' }).getByRole('button', { name: 'Open' });
    const toBoard = async () => {
      await quests(page).click();
      await expect(page).toHaveURL(/\/notice-board$/);
    };
    const toSquare = async () => {
      await page.getByRole('link', { name: 'Back to the square' }).click();
      await settled(page);
    };
    const collect = async (left: number) => {
      await open.first().click();
      await page.getByRole('dialog').getByRole('button', { name: 'Collect' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(open).toHaveCount(left);
    };
    const places = () =>
      dock(page)
        .getByRole('link')
        .evaluateAll((links) => links.map((l) => JSON.stringify(l.getBoundingClientRect())));
    const two = async () => {
      await expect(quests(page)).toHaveAccessibleName('Quests, the Notice Board, 2 chests waiting');
      await numberShows(page, '2');
    };

    await two();
    const before = await places();
    // A look at the board that takes nothing leaves the number.
    await toBoard();
    await expect(open).toHaveCount(2);
    await toSquare();
    await two();

    await toBoard();
    await collect(1);
    await toSquare();
    await expect(quests(page)).toHaveAccessibleName('Quests, the Notice Board, 1 chest waiting');
    await numberShows(page, '1');

    await toBoard();
    await collect(0);
    await toSquare();
    await expect(quests(page)).toHaveAccessibleName('Quests, the Notice Board');
    await expect(chestCount(page)).toHaveCount(0);
    expect(await places(), 'the bar is as it was').toEqual(before);
    expect(await page.evaluate(() => 'sameVisit' in window), 'no reload').toBe(true);

    await arrive(page, () => page.reload());
    await expect(quests(page)).toHaveAccessibleName('Quests, the Notice Board');
    await expect(chestCount(page)).toHaveCount(0);
  },
);

// ---------------------------------------------------------------- ring, tap and digits (#1454)

test(
  'at 320x568 and text at 200% the number 100 stays in its button, and a tap on its edge opens Quests',
  { tag: '@phone' },
  async ({ page }) => {
    test.skip(!onPhone(), 'a finger');
    await page.setViewportSize({ width: 320, height: 568 });
    const chests = Array.from({ length: 100 }, (_, i) => ({
      ...CHEST,
      id: `c${i}`,
      source_key: `2026-11-02:${i + 7}`,
    }));
    await player(page, {}, { chests });
    await arrive(page, () => page.goto('/'));
    const number = chestCount(page);
    await expect(number).toHaveText('100');
    // The root is 112.5% of the browser’s size, so 200% text is 225%.
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await page.evaluate(() => document.fonts.ready);
    const b = await box(number);
    // Inside its own button, and 2 px short of the far edge: nearer, a finger opens the next.
    const own = await box(quests(page));
    expect.soft(b.x - own.x, 'px in from the button’s left edge').toBeGreaterThanOrEqual(-0.1);
    expect.soft(own.right - b.right, 'px in from the right edge').toBeGreaterThanOrEqual(1.9);
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    // What takes a press at its middle and just inside each of its four ends.
    const taken = await page.evaluate(
      (points) =>
        points.map(([px = 0, py = 0]) =>
          document.elementFromPoint(px, py)?.closest('a')?.getAttribute('href'),
        ),
      [
        [x, y],
        [b.x + 1, y],
        [b.right - 1, y],
        [x, b.y + 1],
        [x, b.bottom - 1],
      ],
    );
    expect(taken).toEqual(Array(5).fill('/notice-board'));
    await page.touchscreen.tap(b.right - 1, y);
    await expect(page).toHaveURL(/\/notice-board$/);
  },
);

test(
  `at 320x568 Tab shows each dock item’s focus ring whole`,
  { tag: '@phone' },
  async ({ page }) => {
    const [width, height] = [320, 568];
    test.skip(!onPhone(), 'a phone has the dock');
    await page.setViewportSize({ width, height });
    await player(page, {}, { chests: [CHEST] });
    await arrive(page, () => page.goto('/'));
    await numberShows(page, '1');

    // Each item with room for its ring, over it too: first with no focus on any. Small pictures,
    // as a whole one of the bar takes seconds to compare.
    const top = Math.floor((await box(dock(page))).y) - 8;
    const links = dock(page).getByRole('link');
    const cuts = [];
    for (const link of await links.all()) {
      const b = await box(link);
      const x = Math.max(0, Math.floor(b.x) - 8);
      const right = Math.min(width, Math.ceil(b.right) + 8);
      const clip = { x, y: top, width: right - x, height: height - top };
      cuts.push({ clip, before: await pixels(dock(page), clip) });
    }
    expect(cuts).toHaveLength(5);
    const first = links.first();
    await page.getByRole('heading', { name: 'Waymark', level: 1 }).focus();
    for (let i = 0; i < 30 && !(await first.evaluate((a) => a === document.activeElement)); i++)
      await page.keyboard.press('Tab');

    for (const [i, { clip, before }] of cuts.entries()) {
      const link = links.nth(i);
      if (i) await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      const after = await pixels(dock(page), clip);
      const scale = after.width / clip.width;
      // The number and the New mark may lie on a short stretch of it.
      const marks = await Promise.all(
        (await page.locator('.city__dock :is(.city__count, .city__new)').all()).map(box),
      );
      const changed = (x: number, y: number) => {
        const at = 4 * (y * after.width + x);
        return (
          [0, 1, 2].reduce(
            (sum, c) => sum + Math.abs((after.data[at + c] ?? 0) - (before.data[at + c] ?? 0)),
            0,
          ) > 60
        );
      };
      let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
      for (let y = 0; y < after.height; y++)
        for (let x = 0; x < after.width; x++)
          if (changed(x, y)) {
            [left, top] = [Math.min(left, x), Math.min(top, y)];
            [right, bottom] = [Math.max(right, x), Math.max(bottom, y)];
          }
      const name = await link.getAttribute('aria-label');
      expect((right - left) / scale, `${name}: focus draws a ring`).toBeGreaterThan(30);

      // Each side away from its corners: how many px of ring stand at its thinnest, inward
      // from the outermost pixel that focus changed.
      const thin: Record<string, number> = {};
      for (const side of ['top', 'bottom', 'left', 'right'] as const) {
        const across = side === 'top' || side === 'bottom';
        const [from, to] = across ? [left, right] : [top, bottom];
        const edge = { top, bottom, left, right }[side];
        const inward = side === 'top' || side === 'left' ? 1 : -1;
        let least = Infinity;
        let read = 0;
        for (let a = Math.ceil(from + (to - from) * 0.2); a <= from + (to - from) * 0.8; a += 1) {
          const point = (deep: number) =>
            across ? [a, edge + inward * deep] : [edge + inward * deep, a];
          const [px = 0, py = 0] = point(2);
          const [cx, cy] = [px / scale + clip.x, py / scale + clip.y];
          if (
            marks.some((m) => cx > m.x - 2 && cx < m.right + 2 && cy > m.y - 2 && cy < m.bottom + 2)
          )
            continue;
          const lit = (deep: number) => {
            const [x = 0, y = 0] = point(deep);
            return changed(x, y);
          };
          // One soft pixel may stand before the ring.
          let deep = lit(0) ? 0 : 1;
          let thick = 0;
          while (thick < 20 && lit(deep++)) thick += 1;
          least = Math.min(least, thick / scale);
          read += 1;
        }
        expect(read, `${name}: ${side} has a stretch clear of the marks`).toBeGreaterThan(10);
        if (least < 1.75) thin[side] = Math.round(least * 10) / 10;
      }
      expect.soft(thin, `${name}: px of ring left on its cut sides`).toEqual({});
    }
  },
);

// ---------------------------------------------------------------- the camera, upright (rule 7)

/** The stage x an upright view opens with in its middle, and the width it shows (layout.ts). */
const START = 1085;
const SHOWN = 1400;

/** What the view shows, in stage pixels, and how far the picture falls short of its edges. */
const camera = (page: Page) =>
  page.evaluate(() => {
    const view = document.querySelector('.city__view') as HTMLElement;
    const at = view.getBoundingClientRect();
    const stage = (document.querySelector('.city__stage') as Element).getBoundingClientRect();
    const picture = (
      document.querySelector('.city__stage .place-picture img') as Element
    ).getBoundingClientRect();
    const scale = stage.width / 1920;
    return {
      across: view.clientWidth / scale,
      middle: (at.left + view.clientWidth / 2 - stage.left) / scale,
      band: Math.max(
        picture.left - at.left,
        at.right - picture.right,
        picture.top - at.top,
        at.bottom - picture.bottom,
      ),
      down: view.scrollHeight - view.clientHeight,
    };
  });
const panTo = async (page: Page, left: number) => {
  await page.locator('.city__view').evaluate((el, x) => (el.scrollLeft = x), left);
  // The scroll event comes a frame later: the app must hear it before the window changes.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
};
const middleAt = (page: Page, x: number) =>
  expect.poll(async () => Math.abs((await camera(page)).middle - x)).toBeLessThan(5);

test(
  `at 412x839 the camera stands back: every sign whole, no edge of the picture`,
  { tag: '@phone' },
  async ({ page }) => {
    const [width, height] = [412, 839];
    test.skip(!onPhone(), 'only an upright view pans');
    const pictures: string[] = [];
    page.on('request', (r) => {
      const file = /square-(tall|1920|2560)/.exec(r.url())?.[1];
      if (file) pictures.push(file);
    });
    await page.setViewportSize({ width, height });
    await player(page);
    await page.goto('/');
    await settled(page);
    const opened = await camera(page);
    expect(opened.across).toBeCloseTo(SHOWN, -1);
    expect(opened.band).toBeLessThan(1);
    expect(opened.down).toBe(0);
    await middleAt(page, START);
    const view = await box(page.locator('.city__view'));
    const boards = await topBoards(page);
    for (const sign of await page.locator('.city__plaque').all()) {
      const name = (await sign.textContent()) ?? '';
      await expect(sign, name).toBeVisible();
      await expect(sign.locator('.city__board'), name).toBeVisible();
      const s = await box(sign);
      expect.soft(s.x, `${name} is cut`).toBeGreaterThanOrEqual(view.x - 1);
      expect.soft(s.right, `${name} is cut`).toBeLessThanOrEqual(view.right + 1);
      expect
        .soft(
          boards.some((b) => meet(s, b)),
          `${name} is under the top`,
        )
        .toBe(false);
    }
    // The far west and the far east of the pan.
    for (const left of [0, 9999]) {
      await panTo(page, left);
      expect((await camera(page)).band, `at ${left}`).toBeLessThan(1);
      const boards = await topBoards(page);
      for (const sign of await page.locator('.city__plaque').all()) {
        if (!(await sign.isVisible())) continue;
        const s = await box(sign);
        expect
          .soft(
            boards.some((b) => meet(s, b)),
            `${await sign.textContent()} is under the top at ${left}`,
          )
          .toBe(false);
      }
    }
    expect(pictures).toEqual(['tall']);
  },
);

// ---------------------------------------------------------------- Nour's card (rule 8)

/** Back from a first step: the welcome's four steps (Nour, the bar, the top, the places). */
const firstStep = (page: Page) =>
  player(page, { morse: { unlocked: 3, runs: 2 }, practiced: ['morse'] }, { guideSeen: [] });

async function says(page: Page, words: RegExp) {
  await expect(card(page).getByRole('status')).toHaveText(words);
}

const parts = async (page: Page) => ({
  c: await box(card(page)),
  name: await box(card(page).getByText('Nour', { exact: true })),
  words: await box(card(page).getByRole('status')),
  button: await box(card(page).getByRole('button', { name: /^(Next|Got it)$/ })),
});

test(
  `at 412x839 Nour stands in the bar’s place, and the message waits`,
  { tag: '@phone' },
  async ({ page }) => {
    const [width, height] = [412, 839];
    test.skip(!onPhone(), 'upright');
    await page.setViewportSize({ width, height });
    await firstStep(page);
    await announce(page, NEWS);
    await page.goto('/');
    await says(page, /I’m Nour/);
    await settled(page, false);
    const before = await standing(page);
    await expect(message(page)).toHaveCount(0);
    await press(card(page).getByRole('button', { name: 'Show me around' }));
    await says(page, /what to do next/);
    // She talks of the bar: her card stands on it.
    await expect(bar(page)).toBeVisible();
    await expect(message(page)).toHaveCount(0);
    expect(Math.abs((await box(bar(page))).y - (await box(card(page))).bottom)).toBeLessThan(10);

    for (const line of [/your level, your gold and gems/, /Every building is a place/]) {
      await press(card(page).getByRole('button', { name: 'Next' }));
      await says(page, line);
      await expect(bar(page)).toBeHidden();
      await expect(message(page)).toHaveCount(0);
      const { c, name, words, button } = await parts(page);
      expect(c.y, 'the card is at the foot').toBeGreaterThan(height / 2);
      expect(c.bottom).toBeLessThanOrEqual((await box(dock(page))).y + 1);
      // The name and the button on the first line, the words under them.
      expect(name.y).toBeLessThan(button.bottom);
      expect(name.bottom).toBeGreaterThan(button.y);
      expect(words.y).toBeGreaterThanOrEqual(button.bottom - 2);
      for (const b of await topBoards(page)) expect(meet(c, b)).toBe(false);
      for (const sign of await page.locator('.city__plaque').all()) {
        if (await sign.isVisible()) expect.soft(meet(c, await box(sign))).toBe(false);
      }
      expect(await standing(page), 'the square holds still').toEqual(before);
    }
    await press(card(page).getByRole('button', { name: 'Got it' }));
    await expect(card(page)).toHaveCount(0);
    await expect(bar(page)).toBeVisible();
    await expect(message(page)).toContainText(NEWS);
    expect(await standing(page)).toEqual(before);
  },
);
