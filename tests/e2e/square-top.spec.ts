import type { Locator, Page } from '@playwright/test';
import { expect, press, test } from './fixtures.ts';
import type { Extras } from './fake-supabase.ts';
import { box, player, type Seed } from './square.ts';
import { pixels } from './contrast.ts';
import { QUESTS_BUTTON } from './quests.ts';
import { arabicSeed } from '../../src/subjects/arabic/road.ts';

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
const ARABIC: Seed = { arabic: arabicSeed(2) as object, practiced: ['arabic'] };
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

/** Every element's words, as seen: hidden units and labels are not in it. */
const seen = (l: Locator) => l.innerText().then((t) => t.replace(/\s+/g, ' ').trim());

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

for (const [width, height] of [
  [320, 568],
  [360, 640],
  [375, 667],
  [412, 839],
] as const) {
  test(`at ${width}x${height} a full purse and a long name leave every top button whole`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'a phone');
    await page.setViewportSize({ width, height });
    await rich(page);
    await page.goto('/');
    await settled(page);
    await expect(keeper(page)).toBeVisible();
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
  });
}

for (const [gold, short] of [
  [31, '31'],
  [9999, '9,999'],
  [12345, '12K'],
  [999999, '999K'],
  [1200000, '1.2M'],
] as const) {
  test(`a phone writes ${gold} gold as ${short}, with the exact amount read out`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'a phone');
    await page.setViewportSize({ width: 360, height: 640 });
    await player(page, {}, { ...RICH, gold });
    await page.goto('/');
    await settled(page);
    const coin = page.getByLabel(/^Gold: /);
    // The number counts up: wait for where it ends.
    await expect.poll(() => seen(coin)).toBe(short);
    expect((await coin.getAttribute('aria-label'))?.replace(/,/g, '')).toBe(`Gold: ${gold}`);
    // No units: 99,999 gems, a 1,365 day streak and a goal reached.
    await expect.poll(() => seen(page.getByLabel(/^Gems: /))).toMatch(/^(99K|100K)$/);
    await expect(page.getByLabel(/^Gems: 99,?999$/)).toBeVisible();
    expect(await seen(page.getByLabel(/^Streak: /))).toMatch(/^1,?365( 2)?$/);
    await expect(page.getByLabel(/^Streak: 1,?365 days, 2 streak shields$/)).toBeVisible();
    expect(await seen(goal(page))).toBe('Done');
    await expect(goal(page)).toHaveAccessibleName(/120 of 60 minutes/);
    expect(await seen(plate(page))).toContain('Level 3');
    expect(await seen(plate(page))).not.toContain('XP');
  });
}

test('a computer writes the purse in full, with units', async ({ page }) => {
  test.skip(onPhone(), 'a computer');
  await page.setViewportSize({ width: 1280, height: 720 });
  await player(page, {}, RICH);
  await page.goto('/');
  await settled(page);
  await expect.poll(() => seen(page.getByLabel(/^Gold: /))).toBe('999,999');
  await expect.poll(() => seen(page.getByLabel(/^Gems: /))).toBe('99,999');
  expect(await seen(page.getByLabel(/^Streak: /))).toMatch(/^1,?365 days( 2)?$/);
  expect(await seen(plate(page))).toContain('Level 3');
  // The table's sizes: 16 and 14 px from the edges, a 60 px plate of at most 340, a 48 px gear.
  const p = await box(plate(page));
  expect([p.x, p.y, p.height].map(Math.round)).toEqual([16, 14, 60]);
  expect(p.width).toBeLessThanOrEqual(340.5);
  expect((await box(gear(page))).height).toBeCloseTo(48, 0);
});

for (const [width, height] of [
  [900, 901],
  [900, 1000],
] as const) {
  test(`at ${width}x${height} the name plate holds on one line`, async ({ page }) => {
    test.skip(onPhone(), 'a computer');
    await page.setViewportSize({ width, height });
    await rich(page);
    await announce(page, 'The lamps are lit at nine tonight.');
    await page.goto('/');
    await settled(page);
    await expect(message(page)).toBeVisible();
    const p = await box(plate(page));
    expect(p.height).toBeCloseTo(60, 0);
    const name = page.getByText(LONG, { exact: true });
    await expect(name).toHaveCSS('text-overflow', 'ellipsis');
    expect((await box(name)).height, 'the name is one line').toBeLessThan(30);
    const spilled = await plate(page).evaluate((el) => {
      const b = el.getBoundingClientRect();
      const out: string[] = [];
      const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let t = texts.nextNode(); t; t = texts.nextNode()) {
        const parent = t.parentElement as HTMLElement;
        if (parent.closest('.visually-hidden') || !parent.offsetHeight) continue;
        const r = parent.getBoundingClientRect();
        if (r.top < b.top || r.bottom > b.bottom || r.left > b.right) out.push(t.textContent ?? '');
      }
      return out;
    });
    expect(spilled).toEqual([]);
    await whole(page, gear(page), 44);
    await whole(page, keeper(page), 44);
  });
}

// ---------------------------------------------------------------- nothing moves (rules 4, 5)

for (const gold of [31, 999999]) {
  test(`the square holds still while a purse of ${gold} gold arrives (#1130)`, async ({ page }) => {
    test.skip(!onPhone() && gold === 31, 'on a computer the long purse covers the short one');
    await page.setViewportSize(
      onPhone() ? { width: 360, height: 640 } : { width: 1280, height: 720 },
    );
    await player(page, {}, gold === 31 ? {} : RICH);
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
  });
}

const NEWS = 'Waymark is closed tonight from nine to ten for repairs.';
/** The longest the keeper can write. */
const LETTER = 'Your streak is safe, and the lamps will be lit again. '.repeat(6).slice(0, 280);

for (const [width, height, top] of [
  [360, 640, 98],
  [412, 839, 98],
  [844, 390, 52],
  [740, 360, 52],
  [568, 320, 52],
  [1280, 720, 82],
] as const) {
  test(`at ${width}x${height} a late message moves nothing and covers no sign`, async ({
    page,
  }) => {
    test.skip(onPhone() !== width < 900, 'each size on its own device');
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
    if (width < height) {
      const purse = await box(page.locator('.hud__purse'));
      expect((await box(message(page))).y - (purse.y + purse.height)).toBeGreaterThan(0);
    }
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
  });
}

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
for (const size of [null, [320, 330], [195, 332], [740, 360], [568, 320], [422, 195]] as const) {
  const low = size !== null;
  test(`a long message opens with More ${size ? `and is read to its end at ${size.join('x')}` : 'whole'}, closes, and stays closed`, async ({
    page,
  }) => {
    test.skip(low && !onPhone(), 'a low window');
    const sideways = low && size[0] > size[1];
    const [width, height] = size ?? (onPhone() ? [360, 640] : [1280, 720]);
    await page.setViewportSize({ width, height });
    await player(page);
    await announce(page, LETTER);
    await page.goto('/');
    await settled(page, !low);
    const more = message(page).getByRole('button', { name: /^More\b/ });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await whole(page, more, 44);
    const before = await standing(page);
    const small = await box(message(page));
    if (sideways) expect((await words(page)).width).toBeGreaterThanOrEqual(90);
    await more.click();
    const close = message(page).getByRole('button', { name: /^Close\b/ });
    await expect(close).toHaveAttribute('aria-expanded', 'true');
    const open = await box(message(page));
    expect(open.height).toBeGreaterThan(small.height);
    expect(open.y).toBeGreaterThanOrEqual(0);
    expect(open.bottom, 'it stays in the window').toBeLessThanOrEqual(height);
    await whole(page, close, 44);
    if (!low)
      expect(open.bottom, 'it stops at the bar').toBeLessThanOrEqual((await box(bar(page))).y + 1);
    await expect(message(page)).toContainText(LETTER.trim());
    const read = await words(page);
    expect(read.width, 'px for the words').toBeGreaterThanOrEqual(90);
    expect(read.broken).toEqual([]);
    if (low && !sideways) {
      const over = await message(page).evaluate((card) => card.scrollHeight - card.clientHeight);
      expect(over, 'px of the card to scroll').toBeGreaterThan(0);
    }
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
    await settled(page, !low);
    await expect(message(page)).toHaveCount(0);
  });
}

for (const size of [null, [740, 360], [195, 332]] as const) {
  test(`a short message has Close at once, and no More${size ? `, at ${size.join('x')}` : ''}`, async ({
    page,
  }) => {
    test.skip(size !== null && !onPhone(), 'a low window');
    if (size) await page.setViewportSize({ width: size[0], height: size[1] });
    await player(page);
    await announce(page, 'Lamps at nine.');
    await page.goto('/');
    await settled(page, size?.[0] !== 195);
    const close = message(page).getByRole('button', { name: /^Close\b/ });
    await expect(close).toBeVisible();
    await expect(message(page).getByRole('button', { name: /^More\b/ })).toHaveCount(0);
    if (size) {
      expect((await words(page)).width, 'px for the words').toBeGreaterThanOrEqual(90);
      expect((await words(page)).broken).toEqual([]);
      await whole(page, close, 44);
    }
  });
}

test('one double press of More opens the message and leaves it open', async ({ page }) => {
  test.skip(!onPhone(), 'a finger');
  await player(page);
  await announce(page, LETTER);
  await page.goto('/');
  await settled(page);
  // Two clicks a frame apart on the one button: a double tap, at a finger’s speed on any machine.
  await message(page)
    .getByRole('button')
    .evaluate(async (button: HTMLElement) => {
      button.click();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      button.click();
    });
  const close = message(page).getByRole('button', { name: /^Close\b/ });
  await expect(close).toHaveAttribute('aria-expanded', 'true');
});

test('a held Enter opens the message and does nothing more', async ({ page }) => {
  await player(page);
  await announce(page, LETTER);
  await page.goto('/');
  await settled(page);
  await message(page)
    .getByRole('button', { name: /^More\b/ })
    .focus();
  await page.keyboard.down('Enter');
  // Past the wait: only its being a repeat stops this one.
  await page.waitForTimeout(450);
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(message(page).getByRole('button', { name: /^Close\b/ })).toBeVisible();
});

test('a held Arrow Down on the button keeps scrolling the opened message', async ({ page }) => {
  test.skip(!onPhone(), 'a low window');
  await page.setViewportSize({ width: 195, height: 332 });
  await player(page);
  await announce(page, LETTER);
  await page.goto('/');
  await settled(page, false);
  await message(page)
    .getByRole('button', { name: /^More\b/ })
    .press('Enter');
  await expect(message(page).getByRole('button', { name: /^Close\b/ })).toBeFocused();
  // One press and seven repeats: further than the one step (40 px) of a press.
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(50);
  }
  await page.keyboard.up('ArrowDown');
  await expect.poll(() => message(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(60);
});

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

test('at 195x332 every purse item is whole, and the message starts under the purse', async ({
  page,
}) => {
  test.skip(!onPhone(), 'a very small phone');
  await page.setViewportSize({ width: 195, height: 332 });
  await player(page, {}, RICH);
  await announce(page, LETTER);
  await page.goto('/');
  await settled(page, false);
  await expect.poll(() => seen(goal(page))).toBe('Done');
  await expect.poll(() => seen(page.getByLabel(/^Gold: /))).toBe('999K');
  const purse = await box(page.locator('.hud__purse'));
  for (const chip of chips(page)) {
    const c = await box(chip);
    expect.soft(c.x, `${chip} off the left`).toBeGreaterThanOrEqual(purse.x);
    expect.soft(c.right, `${chip} off the right`).toBeLessThanOrEqual(purse.right);
  }
  await whole(page, goal(page), 40);
  expect((await box(message(page))).y).toBeGreaterThanOrEqual(purse.bottom);
});

for (const [width, height] of [
  [195, 332],
  [280, 600],
] as const) {
  test(`at ${width}x${height} Nour’s words wrap in the card, and Next takes a tap`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'a very small phone');
    await page.setViewportSize({ width, height });
    await firstStep(page);
    await page.goto('/');
    await says(page, /I’m Nour/);
    await page.evaluate(() => document.fonts.ready);
    const onScreen = async () => {
      const c = await box(card(page));
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.right).toBeLessThanOrEqual(width);
      expect(c.bottom).toBeLessThanOrEqual(height);
    };
    const hung = () =>
      card(page).evaluate((el) =>
        [...el.querySelectorAll('p, button')]
          .filter((e) => {
            const [r, o] = [e.getBoundingClientRect(), el.getBoundingClientRect()];
            return r.left < o.left || r.right > o.right || e.scrollWidth > e.clientWidth;
          })
          .map((e) => e.textContent),
      );
    // The meeting first, then an ordinary step.
    await onScreen();
    expect(await hung()).toEqual([]);
    await press(card(page).getByRole('button', { name: 'Show me around' }));
    await says(page, /what to do next/);
    await onScreen();
    expect(await hung()).toEqual([]);
    const next = card(page).getByRole('button', { name: 'Next' });
    await press(next);
    await says(page, /your level, your gold and gems/);
  });
}

// ---------------------------------------------------------------- the dock (rule 6)

for (const [width, height, forcedColors] of [
  [320, 568, 'none'],
  [320, 568, 'active'], // high contrast, where the mark is padded more
  [390, 664, 'none'],
  [390, 844, 'none'],
] as const) {
  const where = `${width}x${height}${forcedColors === 'active' ? ' in high contrast' : ''}`;
  test(`at ${where} the New mark is whole on any dock item, over no icon or name`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'a phone has the dock');
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ forcedColors });
    await player(page, {}, { guideSeen: ['welcome'] });
    await page.goto('/');
    await press(card(page).getByRole('button', { name: 'Got it' }));
    await expect(dock(page).locator('.city__new')).toHaveCount(1);
    await page.evaluate(() => document.fonts.ready);
    // The mark moves to whichever place is being introduced: each item in turn wears a copy.
    // High contrast keeps the outline whole around the letters’ plate, so it may graze an icon.
    const graze = forcedColors === 'active' ? 1.5 : 0.5;
    const wrong = await dock(page).evaluate((nav, graze) => {
      const mark = nav.querySelector('.city__new') as Element;
      // The dock scrolls sideways, so it clips upward too, at its border.
      const top = nav.getBoundingClientRect().top + nav.clientTop;
      return [...nav.querySelectorAll('a')].flatMap((item) => {
        const copy = item.appendChild(mark.cloneNode(true)) as Element;
        const tag = copy.getBoundingClientRect();
        const word = document.createRange();
        word.selectNodeContents([...item.childNodes].find((n) => n.nodeType === 3) as Node);
        // The picture's ink, not its box.
        // How deep the mark reaches into each.
        const over = [item.querySelector('path') as Element, word].flatMap((part) => {
          const r = part.getBoundingClientRect();
          const x = Math.min(r.right, tag.right) - Math.max(r.left, tag.left);
          const y = Math.min(r.bottom, tag.bottom) - Math.max(r.top, tag.top);
          return x > 0.5 && y > graze ? [Math.round(y * 10) / 10] : [];
        });
        copy.remove();
        const clipped = Math.max(0, top - tag.top);
        return clipped || over.length
          ? [`${item.textContent}: ${clipped} px clipped, [${over}] px covered`]
          : [];
      });
    }, graze);
    expect(wrong).toEqual([]);
  });
}

for (const [width, height] of [
  [320, 568],
  [360, 640],
  [412, 839],
] as const) {
  test(`at ${width}x${height} the dock is five pictures over five one-line names`, async ({
    page,
  }) => {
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
          const words: { text: string; size: number; rows: number; top: number; fits: boolean }[] =
            [];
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
  });
}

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

for (const [width, height] of [
  [390, 844],
  [320, 568],
] as const) {
  test(`at ${width}x${height} a waiting chest is a number on Quests, seen and heard`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'a phone has the dock');
    await page.setViewportSize({ width, height });
    await player(page, {}, { chests: [CHEST] });
    await arrive(page, () => page.goto('/'));
    await expect
      .soft(quests(page))
      .toHaveAccessibleName('Quests, the Notice Board, 1 chest waiting');
    await numberShows(page, '1');
  });

  test(`at ${width}x${height} with no waiting chest Quests has no number`, async ({ page }) => {
    test.skip(!onPhone(), 'a phone has the dock');
    await page.setViewportSize({ width, height });
    await player(page);
    await arrive(page, () => page.goto('/'));
    await expect(quests(page)).toHaveAccessibleName('Quests, the Notice Board');
    await expect(chestCount(page)).toHaveCount(0);
  });
}

test('each collected waiting chest comes off the number, until none is left', async ({ page }) => {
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
});

for (const [width, height] of [
  [390, 844],
  [320, 568],
] as const) {
  test(`at ${width}x${height} a waiting chest’s number keeps clear of the New mark`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'a phone has the dock');
    await page.setViewportSize({ width, height });
    await player(page, {}, { guideSeen: ['welcome'], chests: [CHEST] });
    await page.goto('/');
    await press(card(page).getByRole('button', { name: 'Got it' }));
    const mark = quests(page).locator('.city__new');
    await expect(mark).toBeVisible();
    await expect
      .soft(quests(page))
      .toHaveAccessibleName('Quests, the Notice Board, new, 1 chest waiting');
    await numberShows(page, '1');
    const [n, m, link] = await Promise.all(
      [quests(page).locator('.city__count'), mark, quests(page)].map(box),
    );
    expect(meet(n as Box, m as Box), 'the number is on the New mark').toBe(false);
    expect(n?.x, 'the number is on the left shoulder').toBeLessThan(
      (link?.x ?? 0) + (link?.width ?? 0) / 2,
    );
    expect(n?.right, 'the number is left of the mark').toBeLessThanOrEqual((m?.x ?? 0) + 0.5);
  });
}

for (const [width, height] of [
  [844, 390],
  [1280, 720],
] as const) {
  test(`at ${width}x${height} a waiting chest puts no number on the square`, async ({ page }) => {
    test.skip(onPhone() !== height < 500, 'each size on its own device');
    await page.setViewportSize({ width, height });
    await player(page, {}, { chests: [CHEST] });
    await arrive(page, () => page.goto('/'));
    await expect(dock(page)).toHaveCount(0);
    // The chest is known here: the list says so.
    await page.getByRole('button', { name: QUESTS_BUTTON }).click();
    await expect(page.getByRole('region', { name: 'Quests' })).toContainText(
      'A chest is waiting at the Notice Board.',
    );
    await expect(chestCount(page)).toHaveCount(0);
  });
}

// ---------------------------------------------------------------- ring, tap and digits (#1454)

const PHONES = [
  [320, 568],
  [390, 844],
] as const;
const waitingChests = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    ...CHEST,
    id: `c${i}`,
    source_key: `2026-11-02:${i + 7}`,
  }));
// Larger text: the root is 112.5% of the browser's size, so 200% text is 225%.
const largerText = async (page: Page, times: number) => {
  await page.addStyleTag({ content: `:root { font-size: ${112.5 * times}% !important }` });
  await page.evaluate(() => document.fonts.ready);
};

for (const [width, height] of PHONES) {
  test(`at ${width}x${height} Tab shows each dock item’s focus ring whole`, async ({ page }) => {
    test.skip(!onPhone(), 'a phone has the dock');
    await page.setViewportSize({ width, height });
    await player(page, {}, { chests: [CHEST] });
    await arrive(page, () => page.goto('/'));
    await numberShows(page, '1');

    // The bar and a little over it, where a ring would stand: first with no focus on it.
    const d = await box(dock(page));
    const clip = { x: 0, y: Math.floor(d.y) - 8, width, height: height - Math.floor(d.y) + 8 };
    const before = await pixels(dock(page), clip);
    const links = dock(page).getByRole('link');
    const first = links.first();
    await page.getByRole('heading', { name: 'Waymark', level: 1 }).focus();
    for (let i = 0; i < 30 && !(await first.evaluate((a) => a === document.activeElement)); i++)
      await page.keyboard.press('Tab');

    for (let i = 0; i < 5; i++) {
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
  });
}

for (const [width, height] of PHONES) {
  // 40 is the widest two-figure number in this font; past 99 the whole number shows.
  for (const [n, times, isNew] of [
    [1, 1, false],
    [12, 2, false],
    [1, 1, true],
    [12, 2, true],
    ...[40, 100].flatMap((n) =>
      [1.5, 2].flatMap((times) => [false, true].map((isNew) => [n, times, isNew] as const)),
    ),
  ] as const) {
    const how = `${times > 1 ? ` and text at ${times * 100}%` : ''}${isNew ? ', beside the New mark,' : ''}`;
    test(`at ${width}x${height}${how} a tap anywhere on the number ${n} opens the Notice Board`, async ({
      page,
    }) => {
      test.skip(!onPhone(), 'a finger');
      await page.setViewportSize({ width, height });
      await player(
        page,
        {},
        { chests: waitingChests(n), ...(isNew && { guideSeen: ['welcome'] }) },
      );
      await page.goto('/');
      if (isNew) {
        await press(card(page).getByRole('button', { name: 'Got it' }));
        await expect(quests(page).locator('.city__new')).toBeVisible();
      }
      await settled(page);
      const number = quests(page).locator('.city__count');
      await expect(number).toHaveText(String(n));
      if (times > 1) await largerText(page, times);
      const b = await box(number);
      // Inside its own button, and 2 px short of the far edge: nearer, a finger opens the next.
      const own = await box(quests(page));
      expect.soft(b.x - own.x, 'px in from the button’s left edge').toBeGreaterThanOrEqual(-0.1);
      expect.soft(own.right - b.right, 'px in from the right edge').toBeGreaterThanOrEqual(1.9);
      const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
      // What takes a press at its middle and just inside each of its four ends.
      const taken = await page.evaluate(
        (points) =>
          Object.fromEntries(
            Object.entries(points).map(([where, [px = 0, py = 0]]) => [
              where,
              document.elementFromPoint(px, py)?.closest('a')?.getAttribute('href') ?? 'no button',
            ]),
          ),
        {
          middle: [x, y],
          left: [b.x + 1, y],
          right: [b.right - 1, y],
          top: [x, b.y + 1],
          foot: [x, b.bottom - 1],
        },
      );
      const board = '/notice-board';
      expect(taken).toEqual({ middle: board, left: board, right: board, top: board, foot: board });
      // A real finger at the far end: the left one beside the New mark, else the right.
      await page.touchscreen.tap(isNew ? b.x + 1 : b.right - 1, y);
      await expect(page).toHaveURL(/\/notice-board$/);
    });
  }

  for (const n of [1, 12]) {
    test(`at ${width}x${height} and text at 200% the number ${n} has gold all round its digits`, async ({
      page,
    }) => {
      test.skip(!onPhone(), 'a phone has the dock');
      await page.setViewportSize({ width, height });
      await player(page, {}, { chests: waitingChests(n) });
      await arrive(page, () => page.goto('/'));
      await largerText(page, 2);
      const number = quests(page).locator('.city__count');
      await expect(number).toHaveText(String(n));
      // Room round it, for digits that spill over.
      const b = await box(number);
      const clip = {
        x: Math.floor(b.x) - 6,
        y: Math.floor(b.y) - 6,
        width: Math.ceil(b.width) + 12,
        height: Math.ceil(b.height) + 12,
      };
      const inked = await pixels(number, clip);
      await page.addStyleTag({
        content: '.city__count, .city__count * { -webkit-text-fill-color: transparent !important }',
      });
      const bare = await pixels(number, clip);
      const scale = bare.width / clip.width;
      const reach = Math.floor(scale); // 1 px, in the screen's own pixels
      const rgb = (of: typeof bare, x: number, y: number) =>
        of.data.slice(4 * (y * of.width + x), 4 * (y * of.width + x) + 3);
      const gold = ([r = 0, g = 0]: number[]) => r > 180 && g > 130;
      let ink = 0;
      let crowded = 0;
      for (let y = reach; y < bare.height - reach; y++)
        for (let x = reach; x < bare.width - reach; x++) {
          const [a, z] = [rgb(inked, x, y), rgb(bare, x, y)];
          // A pixel the digits darken by more than their soft edge does.
          if (a.reduce((sum, v, c) => sum + Math.abs(v - (z[c] ?? 0)), 0) <= 150) continue;
          ink += 1;
          let clear = true;
          for (let j = -reach; j <= reach; j++)
            for (let i = -reach; i <= reach; i++)
              if (i * i + j * j <= reach * reach && !gold(rgb(bare, x + i, y + j))) clear = false;
          if (!clear) crowded += 1;
        }
      expect(ink, 'the digits are drawn').toBeGreaterThan(20);
      expect.soft(crowded, `of ${ink} pixels of digit, on or within 1 px of the ring`).toBe(0);
      // Inside the dock, under nothing and off the word below.
      await numberShows(page, String(n));
    });

    test(`at ${width}x${height} and normal text the bar and the number ${n} keep their sizes`, async ({
      page,
    }) => {
      test.skip(!onPhone(), 'a phone has the dock');
      await page.setViewportSize({ width, height });
      await player(page, {}, { chests: waitingChests(n) });
      await arrive(page, () => page.goto('/'));
      await numberShows(page, String(n));
      const size = async (l: Locator) => {
        const b = await box(l);
        return [Math.round(b.width), Math.round(b.height)];
      };
      const number = await box(quests(page).locator('.city__count'));
      expect(number.width).toBeCloseTo(n === 1 ? 18 : 18.6, 0);
      expect(number.height).toBeCloseTo(18, 0);
      expect(await size(dock(page))).toEqual([width, 62]);
      for (const link of await dock(page).getByRole('link').all())
        expect(await size(link)).toEqual([Math.round((width - 4) / 5), 53]);
    });
  }
}

// ---------------------------------------------------------------- three stops (rule 7)

const STOPS = [602, 970, 1600] as const;
type Stop = (typeof STOPS)[number];
/** The signs each stop is for. */
const AT: Record<Stop, string[]> = {
  602: ['house', 'board', 'arena', 'tower'],
  970: ['tower', 'caravanserai'],
  1600: ['market'],
};

// The browser’s own snap keeps a resized view on its stop before the app has measured it, and the
// app ignores a scroll until it has. So note the size the view had when the app last placed it.
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    const native = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft') as {
      set: (x: number) => void;
    };
    Object.defineProperty(Element.prototype, 'scrollLeft', {
      ...native,
      set(this: HTMLElement, x: number) {
        native.set.call(this, x);
        if (this.className === 'city__view')
          this.dataset.placed = `${this.clientWidth}x${this.clientHeight}`;
      },
    });
  }),
);

/** The stage x in the middle of the view, and the one that stop gives on this screen. */
const where = (page: Page, stop: Stop) =>
  page.evaluate(
    ([stop, width]) => {
      const view = document.querySelector('.city__view') as HTMLElement;
      const stage = (document.querySelector('.city__stage') as Element).getBoundingClientRect();
      const scale = stage.width / 1920;
      const half = view.clientWidth / 2 / scale;
      return {
        // False until the page has its new size and the app has placed the view at it.
        scaled:
          innerWidth === width &&
          view.dataset.placed === `${view.clientWidth}x${view.clientHeight}` &&
          Math.abs(stage.height - view.clientHeight) < 1,
        off: Math.abs(
          (view.getBoundingClientRect().x + view.clientWidth / 2 - stage.x) / scale -
            Math.min(Math.max(stop, half), 1920 - half),
        ),
        left: Math.min(
          Math.max(stop * scale - view.clientWidth / 2, 0),
          view.scrollWidth - view.clientWidth,
        ),
      };
    },
    [stop, page.viewportSize()?.width] as const,
  );
const atStop = (page: Page, stop: Stop) =>
  expect
    .poll(
      async () => {
        const at = await where(page, stop);
        return at.scaled ? at.off : Infinity;
      },
      { message: `the view is at ${stop}` },
    )
    .toBeLessThan(5);
const scrollTo = async (page: Page, stop: Stop) => {
  const { left } = await where(page, stop);
  await page.locator('.city__view').evaluate((el, x) => (el.scrollLeft = x), left);
  // The scroll event comes a frame later: the app must hear it before the window changes.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await atStop(page, stop);
};

/** A finger drags the view `by` px onward (back when negative), stops, and lifts: no flick.
 * Raw touches: a synthesized scroll gesture does not scroll in the headless shell. */
async function drag(page: Page, by: number) {
  const view = await box(page.locator('.city__view'));
  const y = view.y + view.height * 0.75;
  // From the edge it moves away from, so one swipe covers as much as it can.
  const from = by > 0 ? view.right - 5 : view.x + 5;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x === undefined ? [] : [{ x, y }],
    });
  await touch('touchStart', from);
  for (let i = 1; i <= 16; i += 1) {
    await touch('touchMove', from - (by * i) / 16);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(150);
  await touch('touchEnd');
  await cdp.detach();
}

for (const [hall, seed] of [
  ['Signal Tower', {}],
  ['Caravanserai', ARABIC],
] as const) {
  test(`with the next step at the ${hall} the square opens on the middle stop`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'only an upright view pans');
    await page.setViewportSize({ width: 412, height: 915 });
    await player(page, seed);
    await page.goto('/');
    await settled(page);
    await expect(bar(page)).toContainText(hall);
    await atStop(page, 970);
    await bar(page).getByRole('link', { name: 'Go' }).click();
    await expect(page).not.toHaveURL(/\/$/);
    await page.goBack();
    await settled(page);
    await atStop(page, 970);
  });
}

test('with no next step to show, the square opens on the middle stop', async ({ page }) => {
  test.skip(!onPhone(), 'only an upright view pans');
  await page.setViewportSize({ width: 412, height: 915 });
  await player(page, {}, { chests: [CHEST] });
  // Neither road can be read: the chest's errand is all there is, and it is never the step.
  await page.route('**/rest/v1/subject_progress*', (route) =>
    route.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.goto('/');
  await settled(page, false);
  await atStop(page, 970);
  await expect(bar(page)).toHaveCount(0);
});

for (const [width, height] of [
  [360, 640],
  [360, 800],
  [390, 664],
  [390, 844],
  [412, 839],
  [412, 915],
] as const) {
  test(`at ${width}x${height} each stop shows its places and cuts no sign`, async ({ page }) => {
    test.skip(!onPhone(), 'only an upright view pans');
    await page.setViewportSize({ width, height });
    await player(page);
    await page.goto('/');
    await settled(page);
    await atStop(page, 970);
    const all = [];
    for (const sign of await page.locator('.city__plaque').all()) {
      const s = await box(sign);
      const name = await sign.textContent();
      for (const other of all)
        expect.soft(meet(s, other.s), `${name} is on ${other.name}`).toBe(false);
      all.push({ s, name });
    }
    for (const stop of STOPS) {
      await scrollTo(page, stop);
      const view = await box(page.locator('.city__view'));
      for (const id of AT[stop]) {
        await expect
          .soft(page.locator(`a.city__place--${id} .city__plaque`), `${id} at ${stop}`)
          .toBeVisible();
      }
      const boards = await topBoards(page);
      for (const sign of await page.locator('.city__plaque').all()) {
        if (!(await sign.isVisible())) continue;
        const s = await box(sign);
        if (s.right <= view.x || s.x >= view.right) continue;
        const name = `${await sign.textContent()} at ${stop}`;
        expect.soft(s.x, `${name} is cut`).toBeGreaterThanOrEqual(view.x - 1);
        expect.soft(s.right, `${name} is cut`).toBeLessThanOrEqual(view.right + 1);
        expect
          .soft(
            boards.some((b) => meet(s, b)),
            `${name} is under the top`,
          )
          .toBe(false);
      }
    }
  });
}

test('a drag that ends near a stop settles on it, there and back', async ({ page }) => {
  test.skip(!onPhone(), 'a finger');
  await page.setViewportSize({ width: 412, height: 915 });
  await player(page);
  await page.goto('/');
  await settled(page);
  await atStop(page, 970);
  const view = page.locator('.city__view');
  // Twice round, ending 40 px short of the stop or past it.
  for (const [stop, short] of [
    [602, 40],
    [970, -40],
    [1600, -40],
    [970, 40],
    [602, -40],
  ] as const) {
    const from = await view.evaluate((el) => el.scrollLeft);
    await drag(page, (await where(page, stop)).left + short - from);
    await atStop(page, stop);
  }
});

test('with reduced motion a drag jumps to the stop, without a glide', async ({ page }) => {
  test.skip(!onPhone(), 'a finger');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 412, height: 915 });
  await player(page);
  await page.goto('/');
  await settled(page);
  await atStop(page, 970);
  const view = page.locator('.city__view');
  await view.evaluate((el) => {
    el.addEventListener('touchend', () => {
      const trail: number[] = [Math.round(el.scrollLeft)];
      (window as unknown as { trail: number[] }).trail = trail;
      el.addEventListener('scroll', () => trail.push(Math.round(el.scrollLeft)));
    });
  });
  const from = await view.evaluate((el) => el.scrollLeft);
  await drag(page, (await where(page, 602)).left + 60 - from);
  await atStop(page, 602);
  const trail = await page.evaluate(() => (window as unknown as { trail: number[] }).trail);
  // Where the finger left it, then the stop: nothing on the way.
  expect(new Set(trail).size, `positions after the finger lifts: ${trail}`).toBeLessThanOrEqual(2);
});

for (const [width, height] of [
  [360, 640],
  [412, 915],
] as const) {
  test(`at ${width}x${height} turning the phone and back returns to the same stop`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'a phone turns');
    await page.setViewportSize({ width, height });
    await player(page);
    await page.goto('/');
    await settled(page);
    await atStop(page, 970);
    const turn = async (stop: Stop) => {
      await page.setViewportSize({ width: height, height: width });
      await expect(dock(page)).toHaveCount(0);
      await page.setViewportSize({ width, height });
      await expect(dock(page)).toBeVisible();
      await atStop(page, stop);
    };
    // A first load, nothing touched: then from each stop.
    await turn(970);
    for (const stop of [602, 1600, 602] as const) {
      await scrollTo(page, stop);
      await turn(stop);
    }
  });
}

test('back from a place, the square opens on its middle stop again', async ({ page }) => {
  test.skip(!onPhone(), 'only an upright view pans');
  await page.setViewportSize({ width: 412, height: 915 });
  await player(page);
  await page.goto('/');
  await settled(page);
  await atStop(page, 970);
  await scrollTo(page, 1600);
  await dock(page).getByRole('link', { name: 'Market' }).click();
  await expect(page).toHaveURL(/\/market$/);
  await page.goBack();
  await settled(page);
  await atStop(page, 970);
});

test('a view widened and then scrolled keeps its place when the height changes', async ({
  page,
}) => {
  test.skip(!onPhone(), 'only an upright view pans');
  await page.setViewportSize({ width: 600, height: 900 });
  await player(page);
  await page.goto('/');
  await settled(page);
  await atStop(page, 970);
  await page.setViewportSize({ width: 700, height: 900 });
  await atStop(page, 970);
  await scrollTo(page, 1600);
  await page.setViewportSize({ width: 700, height: 960 });
  await atStop(page, 1600);
});

test('at 195x332 each dock item takes a tap at both its edges', async ({ page }) => {
  test.skip(!onPhone(), 'a very small screen');
  await page.setViewportSize({ width: 195, height: 332 });
  await player(page);
  await page.goto('/');
  await settled(page, false);
  const taken = await dock(page)
    .getByRole('link')
    .evaluateAll((links) =>
      links.flatMap((link) => {
        const r = link.getBoundingClientRect();
        return [r.left + 2, r.right - 2].map((x) => {
          const top = document.elementFromPoint(x, r.top + r.height / 3);
          return `${link.textContent}: ${link.contains(top) ? 'own' : top?.closest('a')?.textContent}`;
        });
      }),
    );
  expect(taken).toHaveLength(10);
  expect(taken.filter((t) => !t.endsWith(': own'))).toEqual([]);
});

test('a view the player has dragged stays when Nour introduces a place', async ({ page }) => {
  test.skip(!onPhone(), 'a finger');
  await page.setViewportSize({ width: 412, height: 915 });
  await player(page, {}, { guideSeen: ['welcome'] });
  const { held, release } = hold();
  // The profile says what Nour has already told.
  await page.route('**/rest/v1/profiles*', async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/');
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  await atStop(page, 970);
  const view = page.locator('.city__view');
  await drag(page, (await where(page, 1600)).left - (await view.evaluate((el) => el.scrollLeft)));
  await atStop(page, 1600);
  await expect(card(page)).toHaveCount(0);
  release();
  // The Notice Board is at the west stop.
  await says(page, /Notice Board/);
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await atStop(page, 1600);
});

test('turning the phone with a message up raises no window error', async ({ page }) => {
  test.skip(!onPhone(), 'a phone turns');
  // `pageerror` doesn't hear a ResizeObserver's loop; the app's error log does (main.tsx).
  await page.addInitScript(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    window.addEventListener('error', (e) => heard.push(e.message));
  });
  await page.setViewportSize({ width: 360, height: 900 });
  await player(page);
  await announce(page, LETTER.slice(0, 110));
  await page.goto('/');
  await settled(page);
  const button = message(page).getByRole('button');
  await expect(button).toHaveText(/^More/);
  // Narrow, it needs More; wide, it is whole: the button and the words change each time.
  for (const [width, says] of [
    [800, /^Close/],
    [360, /^More/],
    [800, /^Close/],
    [360, /^More/],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await expect(button).toHaveText(says);
  }
  // Two frames, so that an error still on its way is heard.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  expect(await page.evaluate(() => (window as unknown as { heard: string[] }).heard)).toEqual([]);
});

test('a place reached by keyboard comes into view, sign and all, there and back', async ({
  page,
}) => {
  test.skip(!onPhone(), 'only an upright view pans: a computer shows every place');
  await page.setViewportSize({ width: 360, height: 640 });
  await player(page);
  await page.goto('/');
  await settled(page);
  await page.getByRole('heading', { name: 'Waymark', level: 1 }).focus();
  const ids = ['arena', 'tower', 'caravanserai', 'board', 'house', 'market'];
  const check = async (id: string) => {
    const place = page.locator(`a.city__place--${id}`);
    await expect(place).toBeFocused();
    const sign = place.locator('.city__plaque');
    await expect(sign, `${id} has its sign`).toBeVisible();
    await expect
      .poll(async () => {
        const [s, v] = [await box(sign), await box(page.locator('.city__view'))];
        return s.x >= v.x - 1 && s.right <= v.right + 1;
      }, `${id} is in view`)
      .toBe(true);
  };
  for (const id of ids) {
    await page.keyboard.press('Tab');
    await check(id);
  }
  for (const id of ids.toReversed().slice(1)) {
    await page.keyboard.press('Shift+Tab');
    await check(id);
  }
});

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

for (const [width, height] of [
  [320, 568],
  [360, 640],
  [412, 839],
] as const) {
  test(`at ${width}x${height} Nour stands in the bar’s place, and the message waits`, async ({
    page,
  }) => {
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
      // At 320 the layout lets her cover a sign ("Not at zero").
      if (width > 320) {
        for (const sign of await page.locator('.city__plaque').all()) {
          if (await sign.isVisible()) expect.soft(meet(c, await box(sign))).toBe(false);
        }
      }
      expect(await standing(page), 'the square holds still').toEqual(before);
    }
    await press(card(page).getByRole('button', { name: 'Got it' }));
    await expect(card(page)).toHaveCount(0);
    await expect(bar(page)).toBeVisible();
    await expect(message(page)).toContainText(NEWS);
    expect(await standing(page)).toEqual(before);
  });
}

for (const [width, height, top, wide] of [
  [844, 390, 4, 760],
  [740, 360, 4, 760],
  [1280, 720, 82, 640],
] as const) {
  test(`at ${width}x${height} Nour is one row at the top, and the message waits`, async ({
    page,
  }) => {
    const sideways = height <= 500;
    test.skip(onPhone() !== sideways, 'each size on its own device');
    await page.setViewportSize({ width, height });
    await firstStep(page);
    await announce(page, NEWS);
    await page.goto('/');
    await says(page, /I’m Nour/);
    await settled(page, false);
    const before = await standing(page);
    const row = async () => {
      await expect(message(page)).toHaveCount(0);
      const { c, words, button } = await parts(page);
      expect(Math.abs(c.y - top), `${c.y} from the top`).toBeLessThanOrEqual(6);
      expect(c.width).toBeLessThanOrEqual(wide + 0.5);
      expect(Math.abs(c.x + c.width / 2 - width / 2), 'in the middle').toBeLessThan(8);
      expect(button.x, 'the buttons end the row').toBeGreaterThanOrEqual(words.right - 1);
      expect(button.y).toBeLessThan(words.bottom);
      expect(button.bottom).toBeGreaterThan(words.y);
      for (const sign of await page.locator('.city__plaque').all()) {
        expect.soft(meet(c, await box(sign)), `on ${await sign.textContent()}`).toBe(false);
      }
    };
    // The meeting is its own, taller card: guide.spec.ts places it. It too makes the message wait.
    await expect(message(page)).toHaveCount(0);
    await press(card(page).getByRole('button', { name: 'Show me around' }));
    await says(page, /what to do next/);
    await row();
    await press(card(page).getByRole('button', { name: 'Next' }));
    await says(page, /your level, your gold and gems/);
    if (sideways) {
      // She talks of the top bar: at the foot, so it can be seen.
      const c = await box(card(page));
      expect(height - c.bottom).toBeLessThan(24);
      for (const b of await topBoards(page)) expect(meet(c, b)).toBe(false);
    } else await row();
    await press(card(page).getByRole('button', { name: 'Next' }));
    await says(page, /Every building is a place/);
    await row();
    await press(card(page).getByRole('button', { name: 'Got it' }));
    await expect(card(page)).toHaveCount(0);
    await expect(message(page)).toContainText(NEWS);
    expect(await standing(page)).toEqual(before);
  });
}

for (const [width, height] of [
  [360, 640],
  [360, 740],
  [375, 667],
  [390, 664],
] as const) {
  test(`at ${width}x${height} Nour covers no sign she speaks of`, async ({ page }) => {
    test.skip(!onPhone(), 'upright');
    await page.setViewportSize({ width, height });
    const clear = async (...ids: string[]) => {
      for (const id of ids) {
        const sign = page.locator(`a.city__place--${id} .city__plaque`);
        await expect(sign).toBeVisible();
        await expect
          .poll(async () => meet(await box(card(page)), await box(sign)), `on the ${id}`)
          .toBe(false);
      }
    };
    await firstStep(page);
    await page.goto('/');
    await says(page, /I’m Nour/);
    await settled(page, false);
    await press(card(page).getByRole('button', { name: 'Show me around' }));
    await press(card(page).getByRole('button', { name: 'Next' }));
    await press(card(page).getByRole('button', { name: 'Next' }));
    await says(page, /Every building is a place/);
    await clear('tower', 'caravanserai');
    // The next visit: she introduces the Notice Board, and the view moves to it.
    await player(page, {}, { guideSeen: ['welcome'] });
    await page.reload();
    await expect(card(page)).toBeVisible();
    await settled(page, false);
    await atStop(page, 602);
    await clear('board');
  });
}

// ---------------------------------------------------------------- very small windows (#1145)

for (const [width, height] of [
  [360, 400],
  [195, 332],
] as const) {
  test(`at ${width}x${height} the picture fills its box`, async ({ page }) => {
    test.skip(!onPhone(), 'a phone, split or zoomed');
    await page.setViewportSize({ width, height });
    await player(page);
    await page.goto('/');
    await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
    await expect(bar(page)).toBeVisible();
    await expect
      .poll(async () => {
        const v = await box(page.locator('.city__view'));
        const s = await box(page.locator('.city__stage'));
        return {
          view: Math.round(v.width),
          covered: s.x <= v.x + 1 && s.right >= v.right - 1 && s.y <= v.y + 1,
          foot: s.bottom >= v.bottom - 1,
        };
      })
      .toEqual({ view: width, covered: true, foot: true });
  });
}
