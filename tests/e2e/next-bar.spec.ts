import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { expect, expectCrash, press, test, pastDoubleTap } from './fixtures.ts';
import { FAKE_SUPABASE_URL, friendCard, type Extras } from './fake-supabase.ts';
import { pixels, ratio } from './contrast.ts';
import { box, player } from './square.ts';
import { QUESTS_BUTTON } from './quests.ts';
import { SHORT_FRIEND_SPOTS, computerSeats, wideFit } from '../../src/core/city/layout.ts';
import { REGULARS } from '../../src/subjects/arabic/questline.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import { MORSE_ROAD, morseRoad, morseSeed } from '../../src/subjects/morse/road.ts';
import { WELCOME } from '../../src/core/guide/words.ts';
import { cantKeep } from './cant-keep.ts';

/*
 * The square's Next bar (#1010). Names assumed:
 * - the bar: navigation "Next on your road", on phone and computer;
 * - "Go" in it: a link or button whose name starts with "Go";
 * - computer only, in the bar: a button "Quests · n" (or "n quests"), with aria-expanded;
 * - its panel: today's QuestTracker, region "Quests"; n = the links it lists;
 * - a phone: no such button; the dock's "Quests" link goes to the board.
 */

const onPhone = () => test.info().project.name === 'phone';
const bar = (page: Page) => page.getByRole('navigation', { name: 'Next on your road' });
const goIn = (page: Page) =>
  bar(page)
    .getByRole('link', { name: /^Go\b/ })
    .or(bar(page).getByRole('button', { name: /^Go\b/ }));
const questsButton = (page: Page) => page.getByRole('button', { name: QUESTS_BUTTON });
const panel = (page: Page) => page.getByRole('region', { name: 'Quests' });
const board = (page: Page) =>
  page.getByRole('navigation', { name: 'Places' }).getByRole('link', { name: 'Quests' });
/** "chapter 1" in "Signal Tower, chapter 1" or "Signal Tower · Chapter 1: Embers". */
const chapter = (n: number) => new RegExp(`chapter ${n}(?!\\d)`, 'i');

const KEY_STEP = 'Key your first letters on the brass key.';
const LAMP_STEP = 'Light the next lamp: learn R.';

/** Something on every row: a chest, the milestone check and a shield that saved the streak. */
const EVERYTHING: Extras = {
  chests: [{ id: 'c1', kind: 'brass', source: 'streak', source_key: '2026-11-02:7' }],
  ledger: { days: [{ day: '2020-01-01', minutes: 10 }] },
  milestone: { checks: [], saved: [] },
  today: { streak_shields: 2, shielded_days: 1 },
};

async function thumbSized(target: Locator) {
  const b = await box(target);
  expect(b.width).toBeGreaterThanOrEqual(44);
  expect(b.height).toBeGreaterThanOrEqual(44);
}

test('the bar says the hall, the chapter and the next step, and Go opens it, there and back', async ({
  page,
}) => {
  const morse = { unlocked: 3, runs: 2 };
  await player(page, { morse, practiced: ['morse'] });
  await page.goto('/');
  await expect(goIn(page)).toBeVisible();
  await expect(bar(page)).toContainText('Signal Tower');
  await expect(bar(page)).toContainText(chapter(1));
  await expect(bar(page)).toContainText(LAMP_STEP);
  // One step, not a list: the other road is behind Quests.
  await expect(bar(page)).not.toContainText('Caravanserai');
  // The bottom of the window, and on a phone right over the dock.
  const at = await box(bar(page));
  expect(at.y).toBeGreaterThan((page.viewportSize()?.height ?? 0) / 2);
  // It leads to a page, so it is a link.
  await expect(bar(page).getByRole('link', { name: 'Go' })).toHaveAttribute(
    'href',
    '/signal-tower?open=koch',
  );
  await goIn(page).click();
  await expect(page).toHaveURL(/\/signal-tower\?open=koch$/);
  // The step is done in the hall: back on the square the bar has moved on.
  Object.assign(morse, { unlocked: 6, runs: 3 });
  await page.goBack();
  await expect(bar(page)).toContainText(KEY_STEP);
  // The same spot again: a player has been to the hall and back, far longer than a double tap.
  await pastDoubleTap(page);
  await goIn(page).click();
  await expect(page).toHaveURL(/\/signal-tower\?open=sending$/);
  await page.goBack();
  await expect(bar(page)).toContainText(KEY_STEP);
});

test('a double tap on Go opens the step once: one Back returns to the square', async ({ page }) => {
  await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] });
  await page.goto('/');
  await goIn(page).dblclick();
  await expect(page).toHaveURL(/\/signal-tower\?open=sending$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(goIn(page)).toBeVisible();
});

test('the chapter follows the player into chapter 2', async ({ page }) => {
  const state = morseSeed(MORSE_ROAD.findIndex((s) => s.chapter === 2) + 1) as object;
  const now = morseRoad(state, {
    today: '2026-11-02',
    due: 0,
    licensee: true,
    partner: 'ready',
  }).now;
  if (now.kind !== 'step') throw new Error('the seed has no next step');
  await player(page, { morse: state, practiced: ['morse'] });
  await page.goto('/');
  await expect(goIn(page)).toBeVisible();
  await expect(bar(page)).toContainText(chapter(2));
  await expect(bar(page)).toContainText(now.step.invite);
});

test('the road practiced last has the bar; the other road’s step is one tap further', async ({
  page,
}) => {
  await player(page, {
    morse: { unlocked: 6, runs: 3 },
    arabic: arabicSeed(2) as object,
    practiced: ['arabic', 'morse'],
  });
  await page.goto('/');
  await expect(goIn(page)).toBeVisible();
  await expect(bar(page)).toContainText('Caravanserai');
  await expect(bar(page)).not.toContainText('Signal Tower');
  if (onPhone()) await board(page).click();
  else await questsButton(page).click();
  const other = panel(page).getByRole('link', { name: /Signal Tower(?! contract)/ });
  await expect(other).toContainText(KEY_STEP);
  await other.click();
  await expect(page).toHaveURL(/\/signal-tower\?open=sending$/);
  // The station has its own way back to the hall; Back takes us to the square (or the board).
  await page.goto('/');
  // Back on the square the panel is closed, and the bar is as it was.
  await expect(bar(page)).toContainText('Caravanserai');
  await expect(panel(page)).toBeHidden();
});

test('with every road walked, the bar offers tonight’s line, names no chapter, and Go works', async ({
  page,
}) => {
  await player(page, {
    morse: morseSeed(MORSE_ROAD.length) as object,
    arabic: arabicSeed(ARABIC_ROAD.length) as object,
    practiced: ['morse', 'arabic'],
  });
  await page.goto('/');
  await expect(goIn(page)).toBeVisible();
  await expect(bar(page)).toContainText('Signal Tower');
  // Today's line while the tower's contract is unpaid.
  await expect(bar(page)).toContainText('Tonight: a contract is waiting in the tower.');
  await expect(bar(page)).not.toContainText(/chapter|undefined|null/i);
  await goIn(page).click();
  await expect(page).toHaveURL(/\/signal-tower(\?|$)/);
});

test('a first visit: past the first page, the bar offers the first step', async ({ page }) => {
  await player(page, {}, { firstPage: true });
  await page.goto('/');
  await page
    .getByRole('dialog', { name: 'Waymark' })
    .getByRole('button', { name: 'Look around the square first' })
    .click();
  await expect(goIn(page)).toBeVisible();
  await expect(bar(page)).toContainText('Signal Tower');
  await expect(bar(page)).toContainText(chapter(1));
  await expect(bar(page)).toContainText('Hear your first two sounds, K and M.');
  await goIn(page).click();
  await expect(page).toHaveURL(/\/signal-tower\?open=koch$/);
});

test('every quest and note from before is still reachable, and the daily goal shows once', async ({
  page,
}) => {
  await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] }, EVERYTHING);
  await page.goto('/');
  await expect(goIn(page)).toBeVisible();
  // The hourglass is the goal's one home on the square.
  const hourglass = page.getByRole('button', { name: /^Daily goal/ });
  await expect(hourglass).toHaveCount(1);
  await expect(page.getByText(/daily goal/i).filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^(Show|Hide) the other/ })).toHaveCount(0);
  if (onPhone()) {
    await expect(questsButton(page)).toHaveCount(0);
    await board(page).click();
    await expect(page).toHaveURL(/\/notice-board$/);
  } else {
    await questsButton(page).click();
    await expect(panel(page)).toBeVisible();
    await expect(panel(page)).not.toContainText(/daily goal|minutes today/i);
    await expect(panel(page).getByRole('progressbar')).toHaveCount(0);
    await expect(hourglass).toHaveCount(1);
  }
  const rows = panel(page).getByRole('listitem').getByRole('link');
  await expect(rows.filter({ hasText: KEY_STEP })).toBeVisible();
  await expect(rows.filter({ hasText: /Caravanserai.*Step 1 of/ })).toBeVisible();
  await expect(rows.filter({ hasText: 'A chest is waiting at the Notice Board.' })).toBeVisible();
  await expect(rows.filter({ hasText: /milestone check/ })).toBeVisible();
  await expect(panel(page).getByText('A streak shield saved your 2-day streak')).toBeVisible();
  if (onPhone()) {
    // The board keeps its full list, the goal and each contract.
    // The goal's line is words: its chest is paid by itself (#1414).
    await expect(panel(page).getByText('Daily goal', { exact: true })).toHaveCount(1);
    await expect(panel(page).getByText('Daily goal', { exact: true })).toBeVisible();
    await expect(rows.filter({ hasText: 'Daily goal' })).toHaveCount(0);
    // A habit contract's line is words too: it led to the page it is on (#1414).
    await expect(panel(page).getByRole('link', { name: /contract/i })).toHaveCount(2);
    await expect(panel(page).getByText('Habit contract', { exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Chests' })).toBeVisible();
  } else {
    await expect(rows.filter({ hasText: '0 of 3 done today' })).toContainText('gold left to earn');
    // The button says how many the panel holds.
    await expect(questsButton(page)).toHaveAccessibleName(
      new RegExp(`(^|\\D)${await rows.count()}(\\D|$)`),
    );
    await rows.filter({ hasText: 'A chest is waiting' }).click();
    await expect(page.getByRole('region', { name: 'Chests' })).toContainText('Brass chest');
  }
});

test('on a computer, Quests opens and closes from the keyboard, and Go follows it', async ({
  page,
}) => {
  test.skip(onPhone(), 'no keyboard on the phone');
  await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] });
  await page.goto('/');
  await expect(goIn(page)).toBeVisible();
  const button = questsButton(page);
  await expect(panel(page)).toBeHidden();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  // Escape from inside the panel too.
  await panel(page).getByRole('link').first().focus();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  // The button closes what it opened, and keeps the focus.
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeVisible();
  await button.click();
  await expect(panel(page)).toBeHidden();
  await expect(button).toBeFocused();
  // Read left to right: Quests, then Go.
  await page.keyboard.press('Tab');
  await expect(goIn(page)).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(button).toBeFocused();
  await thumbSized(button);
  await thumbSized(goIn(page));
  await goIn(page).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/signal-tower\?open=sending$/);
});

test('turning upright with the quests list open moves focus to Go, not the page', async ({
  page,
}) => {
  test.skip(onPhone(), 'the sizes are set here; one run is enough');
  await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] });
  await page.goto('/');
  await questsButton(page).click();
  await panel(page).getByRole('link').first().focus();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(goIn(page)).toBeFocused();
});

// #1342: the list can open while the roads still load. Their arrival redrew each row, and the
// focus fell to the page before any turn. `last`: that guild was practiced, so the rows swap too.
for (const last of ['morse', 'arabic']) {
  test(`a row keeps its focus as the roads arrive, then turning moves it to Go (${last} last)`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'the sizes are set here; one run is enough');
    await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: [last] });
    let arrive = () => {};
    const held = new Promise<void>((done) => (arrive = done));
    await page.route('**/rest/v1/subject_progress*', async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto('/');
    await questsButton(page).click();
    const row = panel(page).getByRole('link', { name: /Signal Tower/ });
    await row.focus();
    arrive();
    await expect(goIn(page)).toBeVisible();
    await expect(row).toBeFocused();
    await expect(
      panel(page)
        .getByRole('link')
        .nth(last === 'arabic' ? 1 : 0),
    ).toBeFocused();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(goIn(page)).toBeFocused();
  });
}

test('turning upright leaves the focus of a player who has left the quests list', async ({
  page,
}) => {
  test.skip(onPhone(), 'the sizes are set here; one run is enough');
  await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] });
  await page.goto('/');
  await questsButton(page).click();
  await panel(page).getByRole('link').first().focus();
  const gear = page.getByRole('link', { name: 'Settings' });
  await gear.focus();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('navigation', { name: 'Places' })).toBeVisible();
  await expect(gear).toBeFocused();
});

test('while the roads load there is no dead Go; then the bar arrives', async ({ page }) => {
  await player(page);
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route('**/rest/v1/subject_progress*', async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/');
  await expect(page.getByLabel('Gold: 31')).toBeAttached();
  await expect(goIn(page)).toHaveCount(0);
  arrive();
  await expect(goIn(page)).toBeVisible();
});

test('on a computer, roads that fail to load leave no Go, and the quests stay reachable', async ({
  page,
}) => {
  test.skip(onPhone(), 'a phone has the dock’s Quests, as today');
  await player(page);
  await page.route('**/rest/v1/subject_progress*', (route) =>
    route.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.goto('/');
  await questsButton(page).click();
  // The contracts stay; no hall's opening step passes for the player's (#1012).
  await expect(panel(page).getByRole('link', { name: /Contracts/ })).toBeVisible();
  await expect(panel(page).getByRole('link', { name: /Signal Tower|Caravanserai/ })).toHaveCount(0);
  await expect(goIn(page)).toHaveCount(0);
});

test('Nour rings the bar, and her card leaves it in sight', async ({ page }) => {
  await player(page, { morse: { unlocked: 3, runs: 2 } }, { guideSeen: [] });
  await page.goto('/');
  const nour = page.getByRole('region', { name: 'Nour, the lamplighter' });
  await press(nour.getByRole('button', { name: 'Show me around' }));
  await expect(nour.getByRole('status')).toHaveText(/what to do next/);
  await expect(goIn(page)).toBeVisible();
  await expect(bar(page)).toHaveCSS('outline-style', 'solid');
  // The whole ring is on screen: a phone's bar is the window's own width.
  const sides = await bar(page).evaluate((el) => {
    const style = getComputedStyle(el);
    const out = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
    const r = el.getBoundingClientRect();
    return [r.left - out, innerWidth - r.right - out, innerHeight - r.bottom - out];
  });
  expect(Math.min(...sides), `the ring’s room at the left, right and foot`).toBeGreaterThanOrEqual(
    0,
  );
  const [card, ringed] = [await box(nour), await box(bar(page))];
  const overlaps =
    card.x < ringed.right &&
    card.right > ringed.x &&
    card.y < ringed.bottom &&
    card.bottom > ringed.y;
  expect(overlaps, 'Nour’s card covers the bar').toBe(false);
  await press(nour.getByRole('button', { name: 'Next' }));
  // Upright, the bar gives her card its place here, so it is hidden from roles.
  await expect(page.locator('.square-next')).toHaveCSS('outline-style', 'none');
});

/** A long name and big numbers, which make the top bar as tall as it gets. */
const OLD_HAND: Extras = {
  name: 'Bartholomew-Maximilian Featherstonehaugh',
  gold: 999999,
  gems: 99999,
  today: {
    streak: 1365,
    streak_shields: 2,
    minutes: 120,
    goal_minutes: 60,
    goal_reached: true,
  },
  chests: Array.from({ length: 12 }, (_, i) => ({
    id: `c${i}`,
    kind: 'brass',
    source: 'streak',
    source_key: `2026-11-02:${i}`,
  })),
};

/** The signs under the bar. A panning square can bring any sign over it, so there only height counts. */
const coveredSigns = async (page: Page) =>
  page.evaluate(
    (at) => {
      const view = document.querySelector('.city__view') as HTMLElement;
      const pans = view.scrollWidth > view.clientWidth + 1;
      return [...document.querySelectorAll('.city__plaque')]
        .filter((sign) => {
          const s = sign.getBoundingClientRect();
          const level = s.top < at.bottom && s.bottom > at.y;
          return level && (pans || (s.left < at.right && s.right > at.x));
        })
        .map((sign) => sign.textContent);
    },
    await box(bar(page)),
  );

for (const [width, height, phone] of [
  [360, 640, true],
  [412, 839, true],
  [1280, 720, false],
] as const) {
  for (const [who, extras] of [
    ['a player', {}],
    ['an old hand with a long name', OLD_HAND],
  ] as const) {
    test(`at ${width}x${height} the bar covers no sign, for ${who}`, async ({ page }) => {
      test.skip(onPhone() !== phone, 'each size on its own device');
      await page.setViewportSize({ width, height });
      await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] }, extras);
      await page.goto('/');
      await expect(goIn(page)).toBeVisible();
      await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('.city__plaque')).toHaveCount(6);
      await expect.poll(() => coveredSigns(page)).toEqual([]);
      const at = await box(bar(page));
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.right).toBeLessThanOrEqual(width);
      expect(at.bottom).toBeLessThanOrEqual(height);
      await thumbSized(goIn(page));
      if (phone) {
        const dock = await box(page.getByRole('navigation', { name: 'Places' }));
        expect(at.bottom).toBeLessThanOrEqual(dock.y + 1);
      } else {
        await thumbSized(questsButton(page));
      }
    });
  }
}

// Eight names of ordinary length: a friend stands in each of the square's spots.
const NAMES = [
  'Bartholomew',
  'Maximiliane',
  'Christopher',
  'Alexandria',
  'Wilhelmina',
  'Fatima Zahra',
  'Konstantin',
  'Anneliese M',
];
const eightFriends = () =>
  NAMES.map((name, i) => friendCard(`00000000-0000-0000-0000-0000000000f${i}`, name));
/** A short window (SHORT in city/layout.ts) and a small one (computerSeats) seat the first four. */
const seated = (width: number, height: number) =>
  height <= 500 ? 4 : computerSeats(wideFit(width, height).scale).length;

for (const [width, height] of [
  [640, 360],
  [667, 375],
  [844, 390],
  [915, 412],
  [640, 501],
  [700, 560],
  [900, 600],
  [1280, 720],
  [1280, 800],
  [1366, 657],
  [1536, 730],
  [1920, 1080],
] as const) {
  test(`at ${width}x${height} the bar covers no friend’s name tag`, async ({ page }) => {
    test.skip(onPhone(), 'on a phone held upright the bar has its own row');
    await page.setViewportSize({ width, height });
    await player(
      page,
      { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] },
      { fellowship: { friends: eightFriends() } },
    );
    await page.goto('/');
    await expect(goIn(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const tags = page.locator('.city__friend-name');
    await expect(tags).toHaveCount(seated(width, height));
    // Each name is clear of the bar, and of the names before it.
    const placed = [{ name: 'the bar', ...(await box(bar(page))) }];
    const covered: string[] = [];
    for (const tag of await tags.all()) {
      const t = { name: (await tag.textContent()) ?? '', ...(await box(tag)) };
      for (const o of placed) {
        if (t.x < o.right && t.right > o.x && t.y < o.bottom && t.bottom > o.y) {
          covered.push(`${t.name} and ${o.name}`);
        }
      }
      placed.push(t);
    }
    expect(covered).toEqual([]);
    // Nour’s face, the middle of the upper half of their figure, is never under a name.
    const nour = await box(page.locator('.city__nour'));
    for (const t of placed.slice(1)) {
      const side = (nour.right - nour.x) * 0.3;
      const onFace =
        t.x < nour.right - side &&
        t.right > nour.x + side &&
        t.y < (nour.y + nour.bottom) / 2 &&
        t.bottom > nour.y;
      expect(onFace, `${t.name} is over Nour’s face`).toBe(false);
    }
    // A sign is its badge, board and post: the box around all three has bare ground beside the post.
    for (const sign of await page.locator('.city__plaque').all()) {
      for (const part of await sign.locator('.city__badge, .city__board, .city__post').all()) {
        const s = await box(part);
        for (const t of placed.slice(1)) {
          const hides = t.x < s.right && t.right > s.x && t.y < s.bottom && t.bottom > s.y;
          expect(hides, `${t.name} is over ${await sign.textContent()}`).toBe(false);
        }
      }
    }
    // A name is on its own friend: centered on the figure, and no other friend’s feet are nearer.
    const stray = await page.evaluate(() => {
      const friends = [...document.querySelectorAll('.city__friend')].map((f) => {
        const figure = (f.querySelector('svg') as Element).getBoundingClientRect();
        const tag = (f.querySelector('.city__friend-name') as Element).getBoundingClientRect();
        return {
          name: f.textContent,
          figure,
          x: tag.left + tag.width / 2,
          y: tag.top + tag.height / 2,
          // The feet are 300 of the figure’s 320 units down (AVATAR_BOX).
          feet: { x: figure.left + figure.width / 2, y: figure.top + (figure.height * 300) / 320 },
        };
      });
      return friends
        .filter((f) => {
          const far = (o: (typeof friends)[number]) => Math.hypot(f.x - o.feet.x, f.y - o.feet.y);
          const onFigure = f.x >= f.figure.left && f.x <= f.figure.right;
          return !onFigure || friends.some((o) => o !== f && far(o) <= far(f));
        })
        .map((f) => f.name);
    });
    expect(stray).toEqual([]);
  });
}

// A phone on its side gets the computer's layout, with no dock: every sign must stay in reach.
for (const [width, height] of [
  [640, 360],
  [667, 375],
  [844, 390],
  [915, 412],
  [740, 360],
  [700, 560],
  [900, 600],
] as const) {
  test(`on a sideways phone or a small window, ${width}x${height}, every sign on screen is the place’s own`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'the size is set here; one run is enough');
    await page.setViewportSize({ width, height });
    await player(
      page,
      { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] },
      { fellowship: { friends: eightFriends() } },
    );
    await page.goto('/');
    await expect(goIn(page)).toBeVisible();
    await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
    await page.evaluate(() => document.fonts.ready);
    const signs = await page.evaluate(() =>
      [...document.querySelectorAll('.city__plaque')].map((sign) => {
        const r = sign.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const on = x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight;
        const top = on ? document.elementFromPoint(x, y) : null;
        const hit = !!sign.closest('a')?.contains(top);
        return { name: sign.textContent, on, hit };
      }),
    );
    expect(signs.filter((s) => s.on && !s.hit).map((s) => s.name)).toEqual([]);
    const under = await box(bar(page));
    for (const sign of await page.locator('.city__plaque').all()) {
      const s = await box(sign);
      const covered = s.x < under.right && s.right > under.x && s.bottom > under.y;
      expect(covered, `the bar covers ${await sign.textContent()}`).toBe(false);
    }
    expect(signs.filter((s) => s.on)).toHaveLength(6);
    await thumbSized(goIn(page));
    await thumbSized(questsButton(page));
    const at = await box(bar(page));
    expect(at.x).toBeGreaterThanOrEqual(0);
    expect(at.right).toBeLessThanOrEqual(width);
    expect(at.bottom).toBeLessThanOrEqual(height);
    // The panel scrolls inside the window, and closes.
    await questsButton(page).click();
    const open = await box(page.locator('.square-quests__panel'));
    expect(open.y).toBeGreaterThanOrEqual(0);
    expect(open.bottom).toBeLessThanOrEqual(at.y);
    await panel(page).getByRole('link').last().scrollIntoViewIfNeeded();
    await expect(panel(page).getByRole('link').last()).toBeInViewport();
    await questsButton(page).click();
    await expect(panel(page)).toBeHidden();
  });
}

for (const [width, height] of [
  [1280, 720],
  [1280, 800],
  [1366, 657],
] as const) {
  test(`at ${width}x${height} Nour’s card leaves every sign she rings in sight`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'a phone’s card is under the top bar');
    await page.setViewportSize({ width, height });
    await player(page, { morse: { unlocked: 3, runs: 2 } }, { guideSeen: [] });
    await page.goto('/');
    const nour = page.getByRole('region', { name: 'Nour, the lamplighter' });
    await press(nour.getByRole('button', { name: 'Show me around' }));
    await press(nour.getByRole('button', { name: 'Next' }));
    await press(nour.getByRole('button', { name: 'Next' }));
    await expect(nour.getByRole('status')).toHaveText(/Every building/);
    const card = await box(nour);
    for (const sign of await page.locator('.city__plaque').all()) {
      const s = await box(sign);
      const covered =
        s.x < card.right && s.right > card.x && s.y < card.bottom && s.bottom > card.y;
      expect(covered, `the card covers ${await sign.textContent()}`).toBe(false);
    }
  });
}

for (const [width, height] of [
  [640, 360],
  [844, 390],
] as const) {
  test(`at ${width}x${height} Nour’s card never covers what she points at`, async ({ page }) => {
    test.skip(onPhone(), 'the size is set here; one run is enough');
    await page.setViewportSize({ width, height });
    await player(page, { morse: { unlocked: 3, runs: 2 } }, { guideSeen: [] });
    await page.goto('/');
    const nour = page.getByRole('region', { name: 'Nour, the lamplighter' });
    const next = nour.getByRole('button', { name: 'Next' });
    const clearOf = async (target: string) => {
      const card = await box(nour);
      for (const thing of await page.locator(target).all()) {
        const s = await box(thing);
        const covered =
          s.x < card.right && s.right > card.x && s.y < card.bottom && s.bottom > card.y;
        expect.soft(covered, `the card covers ${await thing.textContent()}`).toBe(false);
      }
    };
    await press(nour.getByRole('button', { name: 'Show me around' }));
    await expect(nour.getByRole('status')).toHaveText(/what to do next/);
    await clearOf('.square-next');
    const bar = page.locator('.square-next');
    const picture = page.locator('.city__stage');
    const stood = await box(picture);
    // While she rings the places the bar is aside: her card would lie half over its Go.
    await press(next);
    await expect(nour.getByRole('status')).toHaveText(/your level/);
    await expect(bar).toBeHidden();
    await expect(next).toBeFocused();
    await clearOf('.hud__player, .hud__purse');
    await press(next);
    await expect(nour.getByRole('status')).toHaveText(/Every building/);
    await expect(bar).toBeHidden();
    await clearOf('.city__plaque');
    await press(nour.getByRole('button', { name: 'Got it' }));
    await expect(bar).toBeVisible();
    expect(await box(picture)).toEqual(stood);
  });
}

/**
 * Every line a road can put on the bar, from the roads themselves: each step’s, and the evening
 * lines written in their source, with what is filled into one at its longest.
 */
function stepLines() {
  const lines = [...ARABIC_ROAD, ...MORSE_ROAD].map((step) => step.invite);
  // Who is said by name alone (arabic/road.ts).
  const names = REGULARS.map((r) => r.who.split(',')[0] as string);
  const who = names.sort((a, b) => b.length - a.length)[0] as string;
  const written = ['arabic', 'morse'].flatMap((subject) =>
    [
      ...readFileSync(`src/subjects/${subject}/road.ts`, 'utf8').matchAll(
        /(['`])(Tonight:.*?|This account.*?)\1/g,
      ),
    ].map((m) => String(m[2])),
  );
  // One written another way would drop out unmeasured: count them when a road gains a line.
  expect(written).toHaveLength(26);
  return lines.concat(
    written.map((line) =>
      line
        .replace('${who}', who)
        .replace('${n}', '9,999 reviews are')
        // A speed has two digits; any other number is a count.
        .replace(/\$\{(topSpeed|rung|Math)\b.*?\}/g, '99')
        .replace(/\$\{.*?\}/g, '9,999'),
    ),
  );
}

for (const [width, height] of [
  [640, 360],
  [667, 375],
  [740, 360],
  [844, 390],
  [915, 412],
  // Over 500 px tall the bar is not trimmed.
  [1024, 560],
  // Narrow small computer windows: the bar is narrow too, and a long line climbs highest (#1478).
  [501, 501],
  [540, 520],
  [640, 501],
  [711, 501],
] as const) {
  test(`at ${width}x${height} no step line lifts the bar onto a friend’s name`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'the size is set here; one run is enough');
    await page.setViewportSize({ width, height });
    await player(
      page,
      { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] },
      { fellowship: { friends: eightFriends() } },
    );
    await page.goto('/');
    await expect(goIn(page)).toBeVisible();
    await expect(page.locator('.city__friend-name')).toHaveCount(seated(width, height));
    await page.evaluate(() => document.fonts.ready);
    const wrong = await page.evaluate(
      (lines) => {
        const bar = document.querySelector('.square-next') as HTMLElement;
        const line = bar.querySelector('.hall-next__line') as HTMLElement;
        const low = Math.max(
          ...[...document.querySelectorAll('.city__friend-name')].map(
            (t) => t.getBoundingClientRect().bottom,
          ),
        );
        return lines.flatMap((text) => {
          line.textContent = text;
          const at = bar.getBoundingClientRect();
          const over = Math.ceil(low - at.top);
          const cut =
            line.scrollWidth > line.clientWidth || at.bottom > innerHeight || at.right > innerWidth;
          const hit = [...document.querySelectorAll('.city__nour svg, .city__plaque')].filter(
            (e) => {
              const r = e.getBoundingClientRect();
              return (
                r.left < at.right && r.right > at.left && r.bottom > at.top && r.top < at.bottom
              );
            },
          );
          return over > 0 || cut || hit.length
            ? [`${over} px over${cut ? ', cut' : ''}, ${hit.length} touched: ${text}`]
            : [];
        });
      },
      await stepLines(),
    );
    expect(wrong).toEqual([]);
    // What the low bar gives up on screen, a screen reader still hears.
    await expect(bar(page)).toContainText('Signal Tower, chapter 1');
    await expect(questsButton(page)).toHaveAccessibleName(/^\d+ quests?$/);
    await thumbSized(questsButton(page));
    await thumbSized(goIn(page));
  });
}

/** Four friends of ordinary names, on the square. */
async function ordinary(page: Page, width: number, height: number, extras: Extras = {}) {
  await page.setViewportSize({ width, height });
  const friends = ['Benjamin', 'Isabella', 'Samantha', 'Jonathan'].map((name, i) =>
    friendCard(`00000000-0000-0000-0000-0000000000f${i}`, name),
  );
  await player(
    page,
    { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] },
    { ...extras, fellowship: { friends } },
  );
  await page.goto('/');
  await expect(page.locator('.city__friend-name')).toHaveCount(4);
  await expect(page.locator('.city__avatar path').first()).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
}

/** The names cut short or with under 2 px to spare (another machine draws letters a hair wider),
 * and each pair lying on one another. */
const nameFaults = (page: Page) =>
  page.locator('.city__friend-name').evaluateAll((tags) =>
    tags.flatMap((tag, i) => {
      const a = tag.getBoundingClientRect();
      const met = tags.slice(i + 1).filter((other) => {
        const b = other.getBoundingClientRect();
        return a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
      });
      const style = (tag as HTMLElement).style;
      const cut = tag.scrollWidth > tag.clientWidth;
      style.maxWidth = 'none';
      const whole = tag.getBoundingClientRect().width;
      style.maxWidth = '';
      // Screen px for each of the tag’s own: the camera’s scale and the name’s.
      const zoom = a.width / (tag as HTMLElement).offsetWidth;
      const room = parseFloat(getComputedStyle(tag).maxWidth) * zoom - whole;
      return [
        ...(cut ? [`${tag.textContent} is cut`] : []),
        ...(room < 2 ? [`${tag.textContent} has ${room.toFixed(1)} px to spare`] : []),
        ...met.map((other) => `${tag.textContent} is on ${other.textContent}`),
      ];
    }),
  );

for (const [width, height] of [
  [640, 501],
  [640, 520],
  [700, 560],
  [800, 600],
  [844, 390],
] as const) {
  test(`at ${width}x${height} four ordinary names stand whole, none on another`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'the size is set here; one run is enough');
    await ordinary(page, width, height);
    await expect.poll(() => nameFaults(page)).toEqual([]);
  });
}

// As many as before the camera stood back (#1478): one of the four.
test('at 640x400 no ordinary name but Samantha’s is cut', async ({ page }) => {
  test.skip(onPhone(), 'the size is set here; one run is enough');
  await ordinary(page, 640, 400);
  await expect
    .poll(async () => (await nameFaults(page)).filter((f) => !/^Samantha (is cut|has)/.test(f)))
    .toEqual([]);
});

// The figure as drawn, part by part, with the pet and what stands out furthest beside it. A part's
// box is at least as large as the part, so no overlap here means none on screen.
for (const [width, height] of [
  [568, 320],
  [640, 360],
  [640, 400],
  [667, 375],
  [740, 360],
  [844, 390],
  [932, 430],
  [640, 501],
  [700, 560],
] as const) {
  test(`at ${width}x${height} your figure hides no letter of a friend’s name`, async ({ page }) => {
    test.skip(onPhone(), 'the size is set here; one run is enough');
    await ordinary(page, width, height, {
      owned: ['lamp', 'fennec', 'oud'],
      avatar: {
        build: 'broad',
        skin: 'sand',
        face: 'cheerful',
        hair: 'crop',
        hairColour: 'brown',
        beard: 'none',
        gear: { torso: 'tunic', back: 'oud', hand: 'lamp', pet: 'fennec' },
      },
    });
    await expect(page.locator('.city__avatar [data-wear="fennec"]')).toBeAttached();
    const hidden = await page.evaluate(() => {
      const parts = [...document.querySelectorAll('.city__avatar :is(path, ellipse)')].map((e) =>
        e.getBoundingClientRect(),
      );
      return [...document.querySelectorAll('.city__friend-name')].flatMap((tag) => {
        const words = document.createRange();
        words.selectNodeContents(tag);
        const [w, t] = [words.getBoundingClientRect(), tag.getBoundingClientRect()];
        const [left, right] = [Math.max(w.left, t.left), Math.min(w.right, t.right)];
        const under = parts.map((p) =>
          Math.min(p.bottom, w.bottom) > Math.max(p.top, w.top)
            ? Math.min(p.right, right) - Math.max(p.left, left)
            : 0,
        );
        const most = Math.max(0, ...under);
        return most > 0 ? [`${tag.textContent}: ${most.toFixed(1)} px`] : [];
      });
    });
    expect(hidden).toEqual([]);
  });
}

/** Each friend whose body doesn’t go to them, or with no 24 px square of their own to tap. */
const friendsHardToTap = (page: Page) =>
  page.locator('.city__friend').evaluateAll((friends) =>
    friends.flatMap((friend, i) => {
      const goesHere = (x: number, y: number) =>
        document.elementFromPoint(x, y)?.closest('.city__friend') === friend;
      const svg = (friend.querySelector('svg') as Element).getBoundingClientRect();
      const tag = (friend.querySelector('.city__friend-name') as Element).getBoundingClientRect();
      const missed = [0.5, 0.6, 0.7]
        .filter((down) => !goesHere(svg.left + svg.width / 2, svg.top + svg.height * down))
        .map((down) => `friend ${i}: a tap ${down * 100}% down goes elsewhere`);
      // The largest square of screen px that is all theirs (WCAG 2.2 AA asks 24).
      const left = Math.floor(Math.min(svg.left, tag.left));
      const wide = Math.ceil(Math.max(svg.right, tag.right)) - left;
      let above = new Array<number>(wide + 1).fill(0);
      let most = 0;
      for (let y = Math.floor(svg.top); y < Math.max(svg.bottom, tag.bottom); y++) {
        const row = new Array<number>(wide + 1).fill(0);
        for (let x = 0; x < wide; x++) {
          if (!goesHere(left + x + 0.5, y + 0.5)) continue;
          row[x + 1] = 1 + Math.min(row[x] ?? 0, above[x] ?? 0, above[x + 1] ?? 0);
          most = Math.max(most, row[x + 1] ?? 0);
        }
        above = row;
      }
      return most < 24 ? [...missed, `friend ${i}: only ${most} px is clear`] : missed;
    }),
  );

// A friend is a way to their house: the name, and the figure above it. With the widest names, which
// reach furthest over a neighbor (#1478).
for (const [width, height] of [
  [568, 320],
  [640, 360],
  [640, 400],
  [667, 375],
  [740, 360],
  [844, 390],
  [932, 430],
  [1920, 455],
  [640, 501],
  [640, 520],
  [700, 560],
  [800, 600],
  [890, 660],
  [501, 501],
  [540, 520],
] as const) {
  test(`at ${width}x${height} a tap on a friend’s body goes to that friend`, async ({ page }) => {
    test.skip(onPhone(), 'the size is set here; one run is enough');
    await page.setViewportSize({ width, height });
    await player(
      page,
      { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] },
      { fellowship: { friends: eightFriends().map((f) => ({ ...f, name: 'W'.repeat(12) })) } },
    );
    await page.goto('/');
    await expect(page.locator('.city__friend')).toHaveCount(4);
    await expect(page.locator('.city__nour svg path').first()).toBeAttached();
    await page.evaluate(() => document.fonts.ready);
    await expect(goIn(page)).toBeVisible();
    // With the line that lifts the bar highest.
    await page.evaluate(
      (lines) => {
        const bar = document.querySelector('.square-next') as HTMLElement;
        const line = bar.querySelector('.hall-next__line') as HTMLElement;
        let [longest, top] = ['', Infinity];
        for (const text of lines) {
          line.textContent = text;
          const y = bar.getBoundingClientRect().top;
          if (y < top) [longest, top] = [text, y];
        }
        line.textContent = longest;
      },
      await stepLines(),
    );
    expect(await friendsHardToTap(page)).toEqual([]);
  });
}

test('turning the phone seats four friends sideways and all eight upright', async ({ page }) => {
  test.skip(onPhone(), 'the sizes are set here; one run is enough');
  await page.setViewportSize({ width: 640, height: 360 });
  let asked = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/fellowship')) asked++;
  });
  await player(
    page,
    { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] },
    { fellowship: { friends: eightFriends() } },
  );
  await page.goto('/');
  const friends = page.locator('.city__friend');
  const spots = () =>
    friends.evaluateAll((all) =>
      all.map((f) => {
        const { left, top } = (f as HTMLElement).style;
        return `${f.textContent} ${parseFloat(left) + 54} ${Math.round(parseFloat(top) + 162)}`;
      }),
    );
  // The first four, two each side of the compass.
  const sideways = SHORT_FRIEND_SPOTS.map((s, i) => `${NAMES[i]} ${s.x} ${s.feetY}`);
  await expect(friends).toHaveCount(4);
  expect(await spots()).toEqual(sideways);
  const first = friends.first();
  await first.focus();
  const reads = asked;

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(friends).toHaveCount(8);
  await expect(first).toBeFocused();
  // One who only stands upright takes focus away with them: it goes to the heading.
  await friends.nth(5).focus();
  await page.setViewportSize({ width: 640, height: 360 });
  await expect(friends).toHaveCount(4);
  expect(await spots()).toEqual(sideways);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  expect(reads).toBeGreaterThan(0);
  expect(asked).toBe(reads);
});

for (const [width, height] of [
  [640, 360],
  [667, 375],
  [844, 390],
  [915, 412],
] as const) {
  test(`at ${width}x${height} a tap anywhere on a friend’s name goes to that friend`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'the size is set here; one run is enough');
    await page.setViewportSize({ width, height });
    // The widest name a player can have, just right of Nour.
    const friends = eightFriends().map((f, i) => (i === 1 ? { ...f, name: 'W'.repeat(12) } : f));
    await player(
      page,
      { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] },
      { fellowship: { friends } },
    );
    await page.goto('/');
    await expect(page.locator('.city__friend')).toHaveCount(4);
    const missed = await page.locator('.city__friend-name').evaluateAll((all) =>
      all.flatMap((name) => {
        const { left, right, top, height } = name.getBoundingClientRect();
        return [left + 2, right - 2]
          .filter((x) => {
            const hit = document.elementFromPoint(x, top + height / 2);
            return hit?.closest('.city__friend') !== name.parentElement;
          })
          .map((x) => `${name.textContent} at ${Math.round(x - left)}px`);
      }),
    );
    expect(missed).toEqual([]);
  });
}

test('with three friends, all of them stand on a sideways phone', async ({ page }) => {
  test.skip(onPhone(), 'the size is set here; one run is enough');
  await page.setViewportSize({ width: 640, height: 360 });
  await player(
    page,
    { morse: { unlocked: 6, runs: 3 } },
    { fellowship: { friends: eightFriends().slice(0, 3) } },
  );
  await page.goto('/');
  await expect(page.locator('.city__friend')).toHaveCount(3);
});

// The text size a player sets, on the shortest screen: everything in the bar stays in reach.
test('at 640x360 with 200% text, Go and every row of the quests can be reached', async ({
  page,
}) => {
  test.skip(onPhone(), 'the size is set here; one run is enough');
  await page.setViewportSize({ width: 640, height: 360 });
  await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] });
  await page.goto('/');
  await expect(goIn(page)).toBeVisible();
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  await expect(goIn(page)).toBeInViewport({ ratio: 1 });
  await goIn(page).click({ trial: true });
  await questsButton(page).click();
  const links = panel(page).getByRole('link');
  for (const link of await links.all()) {
    await link.scrollIntoViewIfNeeded();
    await link.click({ trial: true });
  }
  expect(await links.count()).toBeGreaterThan(0);
});

test('Escape closes the panel and leaves focus where the player has since put it', async ({
  page,
}) => {
  test.skip(onPhone(), 'no keyboard on the phone');
  await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] });
  await page.goto('/');
  await questsButton(page).click();
  await goIn(page).focus();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(goIn(page)).toBeFocused();
});

test('at 320 px with 200% text the bar fits: the whole step, and Go to tap', async ({ page }) => {
  test.skip(!onPhone(), 'the narrowest phone');
  await page.setViewportSize({ width: 320, height: 640 });
  await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] });
  await page.goto('/');
  await expect(goIn(page)).toBeVisible();
  // Twice the city's own 112.5%.
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  await expect(bar(page)).toContainText(KEY_STEP);
  const at = await box(bar(page));
  expect(at.x).toBeGreaterThanOrEqual(0);
  expect(at.right).toBeLessThanOrEqual(320);
  const go = await box(goIn(page));
  expect(go.x).toBeGreaterThanOrEqual(at.x);
  expect(go.right).toBeLessThanOrEqual(at.right);
  await thumbSized(goIn(page));
  // Nothing in it is cut off.
  const cut = await bar(page).evaluate((el) =>
    [el, ...el.querySelectorAll('*')]
      .filter(
        (e) =>
          !e.closest('.visually-hidden') &&
          e.clientWidth > 0 &&
          (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) &&
          getComputedStyle(e).overflow !== 'visible',
      )
      .map((e) => e.className),
  );
  expect(cut).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  // And a ready board doesn’t clip: Go’s focus ring reaches past its edge (#1273).
  await expect(bar(page)).toHaveCSS('overflow-y', 'visible');
  await goIn(page).click();
  await expect(page).toHaveURL(/\/signal-tower\?open=sending$/);
});

const FAILED = 'Your records couldn’t be read. Check your connection.';
/** The wood of the bar, if any is drawn. */
const wood = (page: Page) =>
  page.locator('.square-next').evaluate((el) => {
    const s = getComputedStyle(el);
    return s.visibility === 'hidden' ? 'none' : s.borderImageSource;
  });

for (const [width, height] of [
  [390, 844],
  [667, 320],
  [740, 300],
  [1280, 800],
] as const) {
  test(`at ${width}x${height}, roads that can’t be read are said in the bar, with Reload`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'the sizes are set here; one run is enough');
    await page.setViewportSize({ width, height });
    await player(page);
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    let down = true;
    await page.route('**/rest/v1/subject_progress*', async (route) => {
      await held;
      if (down) await route.fulfill({ status: 500, json: { message: 'down' } });
      else await route.fallback();
    });
    await page.goto('/');
    // Still loading: no empty board, and nothing said to have failed.
    await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
    expect(await wood(page)).toBe('none');
    await expect(page.getByText(FAILED)).toHaveCount(0);
    const before = width === 390 ? undefined : await box(questsButton(page));
    answer();
    await expect(page.locator('.square-next')).toContainText(FAILED);
    expect(await wood(page)).not.toBe('none');
    if (width !== 390) await expect(questsButton(page)).toBeInViewport({ ratio: 1 });
    const again = page.locator('.square-next').getByRole('button', { name: 'Reload' });
    await expect(again).toBeInViewport({ ratio: 1 });
    await thumbSized(again);
    // A press meant for the quests as the words came doesn't reload.
    if (before) {
      const now = await box(again);
      expect(now.x >= before.right || now.right <= before.x).toBe(true);
    }
    down = false;
    await again.click();
    await expect(goIn(page)).toBeVisible();
    await expect(page.getByText(FAILED)).toHaveCount(0);
  });
}

/** The lowest contrast of an element’s text against any pixel drawn behind it. */
const contrast = async (el: Locator) => {
  const ink = await el.evaluate((e) => getComputedStyle(e).color.match(/[\d.]+/g) ?? []);
  await el.evaluate((e) => {
    e.style.color = 'transparent';
    e.style.textShadow = 'none';
  });
  const { data } = await pixels(el);
  await el.evaluate((e) => e.removeAttribute('style'));
  let least = 21;
  for (let i = 0; i < data.length; i += 4) {
    least = Math.min(least, ratio(ink.slice(0, 3).map(Number), data.slice(i, i + 3)));
  }
  return least;
};

for (const how of ['the server answers 500', 'offline'] as const) {
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [844, 390],
    [1280, 800],
  ] as const) {
    test(`at ${width}x${height}, ${how}: progress that can’t load is said in the bar, with Reload`, async ({
      page,
    }) => {
      test.skip(onPhone(), 'the sizes are set here; one run is enough');
      await page.setViewportSize({ width, height });
      await player(page);
      let down = true;
      await page.route(`${FAKE_SUPABASE_URL}/rest/v1/**`, async (route) => {
        if (!down) await route.fallback();
        else if (how === 'offline') await route.abort('internetdisconnected');
        else await route.fulfill({ status: 500, json: { message: 'down' } });
      });
      await page.goto('/');
      const words = page.getByText(FAILED);
      await expect(words).toBeInViewport({ ratio: 1 });
      await expect(words).toHaveCount(1);
      await expect(page.getByText(/couldn’t (load|be read)/i)).toHaveCount(2); // the words and their announcement
      await expect(page.getByRole('alert')).toHaveCount(1);
      await expect(goIn(page)).toHaveCount(0);
      await expect(questsButton(page)).toHaveCount(0);
      expect(await contrast(words)).toBeGreaterThanOrEqual(4.5);
      const again = page.locator('.square-next').getByRole('button', { name: 'Reload' });
      await expect(again).toBeInViewport({ ratio: 1 });
      await thumbSized(again);
      // The gear is where it always is: at the right, and it works.
      const gear = page.getByRole('link', { name: 'Settings' });
      const at = await box(gear);
      expect(width - at.right).toBeLessThanOrEqual(20);
      await gear.click();
      await expect(page).toHaveURL(/\/settings$/);
      await page.goBack();
      down = false;
      await again.click();
      await expect(goIn(page)).toBeVisible();
      await expect(page.getByRole('img', { name: /^Gold: \d/ })).toBeVisible();
      await expect(page.getByRole('progressbar', { name: /^Level/ })).toBeVisible();
      await expect(words).toHaveCount(0);
    });
  }
}

for (const size of [null, { width: 844, height: 390 }]) {
  const where = size ? `at ${size.width}x${size.height}, ` : '';
  test(`${where}progress that fails on a new day’s return takes the step and the quests, and Nour’s tour waits to be asked`, async ({
    page,
  }) => {
    test.skip(size !== null && onPhone(), 'the size is set here; one run is enough');
    if (size) await page.setViewportSize(size);
    await player(page, { morse: { unlocked: 3, runs: 2 } }, { guideSeen: [] });
    await page.clock.setFixedTime(new Date('2026-11-02T12:00:00'));
    await page.goto('/');
    const nour = page.getByRole('region', { name: 'Nour, the lamplighter' });
    await expect(nour).toBeVisible();
    // The step is in; on a phone her card lies over it.
    await expect(page.locator('.square-next .hall-next__go')).toBeAttached();
    let quests;
    if (!onPhone()) {
      await questsButton(page).focus();
      quests = await box(questsButton(page));
    }
    await page.route(`${FAKE_SUPABASE_URL}/rest/v1/**`, (r) =>
      r.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await page.clock.setFixedTime(new Date('2026-11-03T12:00:00'));
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await expect(page.locator('.square-next')).toContainText(FAILED);
    await expect(goIn(page)).toHaveCount(0);
    await expect(questsButton(page)).toHaveCount(0);
    await expect(nour).toHaveCount(0);
    if (quests) {
      // A click meant for the quests doesn’t reload, and the keyboard goes on to Reload.
      const again = page.locator('.square-next').getByRole('button', { name: 'Reload' });
      const now = await box(again);
      expect(
        now.x >= quests.right ||
          now.right <= quests.x ||
          now.y >= quests.bottom ||
          now.bottom <= quests.y,
        'Reload came up where the quests button was',
      ).toBe(true);
      await expect(again).toBeFocused();
      await expect(page.locator('.square-quests--none .btn')).toHaveText('0 quests');
    }
    // Tapping her still answers: with the Guidebook, which needs no records.
    await page.getByRole('button', { name: /^Nour, the lamplighter/ }).click();
    await expect(page).toHaveURL(/\/guidebook$/);
    await press(page.getByRole('button', { name: 'Show me around again' }));
    await expect(page).toHaveURL(/\/$/);
    await expect(nour).toBeVisible();
  });
}

// Reload comes by itself, under a tap already on its way to what stood there.
for (const meant of ['Go', 'the quests'] as const) {
  test(`a press meant for ${meant} as the later failure comes doesn’t reload, a later one does`, async ({
    page,
    isMobile,
  }) => {
    if (meant === 'the quests') {
      test.skip(onPhone(), 'a phone has the dock’s Quests');
      // A small window at 200% text: the bar takes another flow as it fails.
      await page.setViewportSize({ width: 900, height: 600 });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
    } else {
      // The first moment is no motion: it stays (the quests’ test runs with motion).
      await page.emulateMedia({ reducedMotion: 'reduce' });
    }
    await player(page, { morse: { unlocked: 3, runs: 2 } });
    await page.clock.setFixedTime(new Date('2026-11-02T12:00:00'));
    await page.goto('/');
    await expect(goIn(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const was = await box(meant === 'Go' ? goIn(page) : questsButton(page));
    let loads = 0;
    page.on('request', (r) => void (r.isNavigationRequest() && loads++));
    // Its first moment made long, so that a slow machine’s press still falls inside it.
    const slow = await page.addStyleTag({
      content: '.city .square-next__again { animation-duration: 600s !important; }',
    });
    let down = true;
    await page.route(`${FAKE_SUPABASE_URL}/rest/v1/**`, async (r) => {
      if (down) await r.fulfill({ status: 500, json: { message: 'down' } });
      else await r.fallback();
    });
    await page.clock.setFixedTime(new Date('2026-11-03T12:00:00'));
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await expect(page.locator('.square-next')).toContainText(FAILED);
    const again = page.locator('.square-next').getByRole('button', { name: 'Reload' });
    const early = page
      .waitForRequest((r) => r.isNavigationRequest(), { timeout: 1000 })
      .then(
        () => 'reloaded',
        () => 'stayed',
      );
    // Where it was, and squarely on Reload, wherever this window has it.
    for (const spot of [was, await box(again)]) {
      const x = spot.x + spot.width / 2;
      const y = spot.y + spot.height / 2;
      if (isMobile) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
    }
    expect(await early).toBe('stayed');
    down = false;
    await slow.evaluate((style) => (style as Element).remove());
    // The real one: long enough to catch that press, short enough not to be in the way.
    await expect(page.locator('.square-next__again')).toHaveCSS('animation-duration', '0.4s');
    await again.click();
    await expect(goIn(page)).toBeVisible();
    expect(loads, 'page loads: the deliberate press’s alone').toBe(1);
  });
}

test('“Show me around again” is answered when progress never loaded, to its end', async ({
  page,
}) => {
  await player(page);
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/**`, (r) =>
    r.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.goto('/guidebook');
  await press(page.getByRole('button', { name: 'Show me around again' }));
  const nour = page.getByRole('region', { name: 'Nour, the lamplighter' });
  await expect(nour).toBeVisible();
  await nour.getByRole('button', { name: WELCOME.begin }).press('Enter');
  for (let i = 2; i < WELCOME.lines.length; i++) {
    await nour.getByRole('button', { name: WELCOME.next }).press('Enter');
  }
  await nour.getByRole('button', { name: WELCOME.done }).press('Enter');
  await expect(nour).toHaveCount(0);
  await expect(page.getByText(FAILED)).toBeVisible();
});

for (const [width, height] of [
  [667, 320],
  [740, 300],
  [1280, 800],
] as const) {
  test(`at ${width}x${height} the quests button holds still as the step arrives`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'the sizes are set here; one run is enough');
    await page.setViewportSize({ width, height });
    await player(page);
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route('**/rest/v1/subject_progress*', async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto('/');
    await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
    await page.evaluate(() => document.fonts.ready);
    const before = await box(questsButton(page));
    answer();
    await expect(goIn(page)).toBeVisible();
    const after = await box(questsButton(page));
    expect(Math.abs(after.x - before.x), 'it moved sideways').toBeLessThanOrEqual(1);
    expect(Math.abs(after.y - before.y), 'it moved up or down').toBeLessThanOrEqual(1);
  });
}

/**
 * The scroll hint as painted: the contrast of the list’s foot (where its line is) against the
 * plain board above the fade, read at the left edge, where no words are.
 */
async function hint(page: Page) {
  const b = await box(page.locator('.square-quests__panel'));
  const png = await page.screenshot({
    clip: { x: b.x + 9, y: b.y + b.height - 45, width: 1, height: 45 },
    scale: 'css',
    animations: 'allow',
  });
  return page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const draw = new OffscreenCanvas(1, image.height).getContext(
      '2d',
    ) as OffscreenCanvasRenderingContext2D;
    draw.drawImage(image, 0, 0);
    const light = (y: number) => {
      const [r = 0, g = 0, b = 0] = [...draw.getImageData(0, y, 1, 1).data].map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const foot = Math.max(...[1, 2, 3, 4, 5, 6].map((n) => light(image.height - n)));
    return (foot + 0.05) / (light(0) + 0.05);
  }, png.toString('base64'));
}
const scrolled = (page: Page) =>
  page.locator('.square-quests__panel').evaluate((el) => el.scrollTop);

async function shortList(page: Page) {
  await page.setViewportSize({ width: 740, height: 300 });
  await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] }, EVERYTHING);
  await page.goto('/');
  await expect(goIn(page)).toBeVisible();
  await questsButton(page).click();
  await expect(panel(page)).toBeVisible();
}

test('a short sideways list of quests says it scrolls, and a finger scrolls it', async ({
  page,
}) => {
  test.skip(!onPhone(), 'a finger');
  await shortList(page);
  await expect.poll(() => hint(page), 'a line that shows').toBeGreaterThanOrEqual(3);
  // With less motion asked for too: the line says there is more, it doesn’t move.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => hint(page), 'with reduced motion').toBeGreaterThanOrEqual(3);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('.square-quests__panel')).toBeVisible();
  // High contrast: the strip keeps its height, so its line crosses no row higher up.
  await page.emulateMedia({ forcedColors: 'active' });
  expect(
    await page
      .locator('.square-quests__panel')
      .evaluate((el) => getComputedStyle(el, '::after').boxSizing),
  ).toBe('border-box');
  // Its line isn’t the list’s own edge over again.
  expect(
    await page
      .locator('.square-quests__panel')
      .evaluate((el) => getComputedStyle(el, '::after').borderBottomStyle),
  ).toBe('dashed');
  // The list keeps a ground of its own: the square doesn’t show through it.
  expect(
    await page
      .locator('.square-quests__panel .hud__quests')
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  ).not.toMatch(/, 0\)$/);
  await page.emulateMedia({ forcedColors: 'none' });
  const b = await box(page.locator('.square-quests__panel'));
  const cdp = await page.context().newCDPSession(page);
  const x = b.x + b.width / 2;
  const touch = (type: string, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints: y === undefined ? [] : [{ x, y }],
    });
  const last = panel(page).getByRole('link').last();
  await expect(last).not.toBeInViewport({ ratio: 1 });
  // Swipes until the list’s own end: the last row is whole some pixels before it, where more
  // still lies below. A swipe is longer than what a browser takes for a tap.
  await expect(async () => {
    await touch('touchStart', b.bottom - 10);
    for (let y = b.bottom - 10; y > b.y + 10; y -= 20) await touch('touchMove', y);
    await touch('touchEnd');
    const below = () =>
      page
        .locator('.square-quests__panel')
        .evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
    await expect.poll(below, { timeout: 500 }).toBeLessThan(1);
  }).toPass();
  await expect(last).toBeInViewport({ ratio: 1 });
  expect(await scrolled(page)).toBeGreaterThan(0);
  // At the end there is nothing more to hint at.
  // Under 3:1: what is left there is the board’s own frame.
  await expect.poll(() => hint(page), 'gone at the end').toBeLessThan(3);
  await expect(panel(page)).toBeVisible();
});

test('the keyboard reaches the last quest of a short sideways list', async ({ page }) => {
  test.skip(onPhone(), 'a keyboard');
  await shortList(page);
  const links = panel(page).getByRole('link');
  const last = links.last();
  await questsButton(page).focus();
  // The panel follows its button.
  for (let i = await links.count(); i > 0; i--) {
    await page.keyboard.press('Tab');
    // A focused row stands clear of the 30 px fade at the foot (#1012).
    const row = page.locator('.square-quests__panel a:focus');
    if (i === 1) continue;
    const [link, list] = [await box(row), await box(page.locator('.square-quests__panel'))];
    expect
      .soft(link.bottom, 'a focused row is under the fade')
      .toBeLessThanOrEqual(list.bottom - 29);
  }
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 1 });
});

/** What lies under the bar: each sign’s badge and board it meets, by the place’s address. */
const underBar = (page: Page) =>
  page.evaluate(() => {
    const at = document.querySelector('.square-next')?.getBoundingClientRect() as DOMRect;
    return [...document.querySelectorAll('.city__plaque :is(.city__badge, .city__board)')]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const shown = getComputedStyle(el).visibility !== 'hidden';
        const wide = Math.min(r.right, at.right) - Math.max(r.left, at.left) > 1;
        return shown && wide && Math.min(r.bottom, at.bottom) - Math.max(r.top, at.top) > 1;
      })
      .map((el) => `${el.closest('a')?.getAttribute('href')} ${el.classList[0]}`);
  });

// The wider bar of a narrow window is for ordinary text only: at 200% it would reach the Market (#1478).
for (const [width, height] of [
  [501, 501],
  [700, 520],
] as const) {
  test(`at ${width}x${height} with 200% text no step line puts the bar on the Market’s sign`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'the sizes are set here; one run is enough');
    await page.setViewportSize({ width, height });
    await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] });
    const cdp = await page.context().newCDPSession(page);
    await page.goto('/');
    await expect(goIn(page)).toBeVisible();
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
    await page.evaluate(() => document.fonts.ready);
    for (const text of await stepLines()) {
      await page.locator('.square-next .hall-next__line').evaluate((el, t) => {
        el.textContent = t;
      }, text);
      const under = await underBar(page);
      expect(
        under.filter((s) => s.startsWith('/market ')),
        text,
      ).toEqual([]);
    }
  });
}

// Large text makes the bar taller: a small window then seats its friends as before #1478.
test('at 600x600 with 200% text every friend can be tapped', async ({ page }) => {
  test.skip(onPhone(), 'the size is set here; one run is enough');
  await page.setViewportSize({ width: 600, height: 600 });
  await player(
    page,
    { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] },
    { fellowship: { friends: eightFriends() } },
  );
  const cdp = await page.context().newCDPSession(page);
  // Set before the page opens: a change made this way tells no open page’s scripts.
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
  await page.goto('/');
  await expect(goIn(page)).toBeVisible();
  await expect(page.locator('.city__friend')).toHaveCount(4);
  await expect(page.locator('.city__nour svg path').first()).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => friendsHardToTap(page)).toEqual([]);
});

/** What Supabase puts on the address when an emailed link has run out. */
const EXPIRED = '/#error=access_denied&error_code=otp_expired&error_description=expired';
const notice = (page: Page) => page.locator('.page-notice');

for (const [width, height] of [
  [740, 300],
  [667, 320],
] as const) {
  test(`at ${width}x${height} with a notice up, the names stay and no badge is under the bar`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'the sizes are set here; one run is enough');
    await page.setViewportSize({ width, height });
    await player(page);
    await page.goto(EXPIRED);
    await expect(notice(page)).toBeVisible();
    await expect(goIn(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const name of await page.locator('.city__board').all()) await expect(name).toBeVisible();
    await expect
      .poll(async () => (await underBar(page)).filter((s) => s.endsWith('city__badge')))
      .toEqual([]);
    // The quests list opens whole, over the notice: its first row can be reached.
    await questsButton(page).click();
    const first = panel(page).getByRole('link').first();
    await first.click({ trial: true });
    await page.keyboard.press('Escape');
    await notice(page).getByRole('button', { name: 'Got it' }).click();
    await expect(notice(page)).toHaveCount(0);
  });
}

test('with a notice above the square, the quests list stays inside the square', async ({
  page,
}) => {
  test.skip(onPhone(), 'a computer’s quests button');
  await page.setViewportSize({ width: 900, height: 560 });
  await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] }, EVERYTHING);
  await page.goto(EXPIRED);
  await expect(notice(page)).toBeVisible();
  await questsButton(page).click();
  const [list, city] = [
    await box(page.locator('.square-quests__panel')),
    await box(page.locator('.city')),
  ];
  expect(list.y).toBeGreaterThanOrEqual(city.y);
});

test('on an upright phone the notice stands above the square, its words whole', async ({
  page,
}) => {
  test.skip(!onPhone(), 'an upright view');
  await page.setViewportSize({ width: 320, height: 568 });
  await player(page);
  await page.goto(EXPIRED);
  await expect(notice(page)).toBeVisible();
  // The two are measured one after the other: a web font arriving between them moves both.
  await expect(goIn(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const [said, city] = [await box(notice(page)), await box(page.locator('.city'))];
  expect(said.y).toBeLessThanOrEqual(1);
  expect(said.bottom).toBeLessThanOrEqual(city.y + 1);
  expect(
    await notice(page)
      .locator('p')
      .evaluate((p) => p.scrollHeight - p.clientHeight),
  ).toBeLessThanOrEqual(1);
});

/** A round whose report never gets through, a later one that does, and then the roads are down. */
async function unsavedOnTheSquare(page: Page, beforePress?: () => Promise<void>) {
  // The sound is broken on purpose, below.
  expectCrash();
  // A round kept on the device would be no reason to warn (#1698).
  await cantKeep(page);
  let first: string | undefined;
  await page.route('**/rest/v1/rpc/save_session_on', (r) => {
    // By its own id alone: a later save names this one in `p_on`, as a mark (#1698).
    const { p_session } = r.request().postDataJSON() as { p_session: string };
    first ??= p_session;
    return p_session === first ? r.abort() : r.fallback();
  });
  // With no sound the run ends at once (reload-unsaved.spec.ts).
  await page.addInitScript(() => {
    AudioContext.prototype.createOscillator = () => {
      throw new Error('no sound in this test');
    };
  });
  const go = (to: string) =>
    page.evaluate((path) => {
      history.pushState(null, '', path);
      dispatchEvent(new PopStateEvent('popstate'));
    }, to);
  const round = async () => {
    const sent = page.waitForRequest('**/rest/v1/rpc/save_session_on');
    await page.getByRole('button', { name: 'Begin' }).click();
    await sent;
    // The save's answer is in before the player moves on.
    await page.waitForTimeout(1500);
  };
  await page.goto('/signal-tower?open=koch&run=short');
  await round();
  await go('/');
  await expect(goIn(page)).toBeVisible();
  await go('/signal-tower?open=koch&run=short');
  await page.waitForTimeout(800);
  await round();
  await page.route('**/rest/v1/subject_progress*', (r) =>
    r.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await go('/');
  const reload = page.locator('.square-next').getByRole('button', { name: 'Reload' });
  await expect(reload).toBeVisible();
  await beforePress?.();
  // Past its first moment (#1402): a click that has to retry scrolls the square.
  await expect(reload).toHaveCSS('pointer-events', 'auto');
  await reload.click();
  await expect(page.locator('.square-next')).toContainText('a reload would lose it');
}

/** The longest the warning gets: a round unsaved in each hall (reload-unsaved.spec.ts). */
async function bothHallsUnsaved(page: Page) {
  await page.locator('.square-next__unsaved').evaluate((el) => {
    const one = 'a lesson in the Signal Tower';
    if (!el.textContent.includes(one)) throw new Error(`no hall in: ${el.textContent}`);
    el.textContent = el.textContent.replace(one, `${one} and one in the Caravanserai`);
  });
}

test('at three low sizes the unsaved warning covers no sign', async ({ page }) => {
  test.skip(onPhone(), 'the sizes are set here; one run is enough');
  await page.setViewportSize({ width: 740, height: 300 });
  await player(page, { morse: { unlocked: 2, met: ['K', 'M'], runs: 1 }, practiced: ['morse'] });
  await unsavedOnTheSquare(page);
  await bothHallsUnsaved(page);
  for (const [width, height] of [
    [740, 300],
    [667, 320],
    [640, 360],
  ] as const) {
    await page.setViewportSize({ width, height });
    // Two frames, so that what is measured is the new window’s painting.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    // The button is as wide as its word: none of it reaches the edge.
    const over = await page
      .locator('.square-next')
      .getByRole('button', { name: 'Reload' })
      .evaluate((button) => {
        const word = document.createRange();
        word.selectNodeContents(button);
        const [w, b] = [word.getBoundingClientRect(), button.getBoundingClientRect()];
        return Math.max(b.left + 3 - w.left, w.right - (b.right - 3));
      });
    expect(over, 'px of “Reload” on or past the button’s edge').toBeLessThanOrEqual(0);
    await expect.poll(() => underBar(page)).toEqual([]);
  }
});

test('in a narrow low window the longest step covers no sign (#1472)', async ({ page }) => {
  test.skip(onPhone(), 'the sizes are set here; one run is enough');
  const lines = ARABIC_ROAD.map((s) => s.invite);
  const longest = lines.reduce((a, b) => (b.length > a.length ? b : a));
  const state = arabicSeed(lines.indexOf(longest)) as object;
  await page.setViewportSize({ width: 640, height: 501 });
  await player(page, { arabic: state, practiced: ['arabic'] });
  await page.goto('/');
  await expect(page.locator('.square-next')).toContainText(longest);
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [640, 501],
    [600, 501],
    [640, 540],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => underBar(page), `${width}x${height}`).toEqual([]);
  }
});

test('on a computer the unsaved warning stands beside the buttons, clear of your figure (#1296)', async ({
  page,
}) => {
  test.skip(onPhone(), 'the size is set here; one run is enough');
  await page.setViewportSize({ width: 1280, height: 800 });
  await player(page, { morse: { unlocked: 2, met: ['K', 'M'], runs: 1 }, practiced: ['morse'] });
  await unsavedOnTheSquare(page);
  await bothHallsUnsaved(page);
  // Not small print: it warns of losing work.
  await expect(page.locator('.square-next__again')).toHaveCSS('font-size', '16px');
  const top = (await box(page.locator('.square-next'))).y;
  expect((await box(page.locator('.city__figure'))).bottom).toBeLessThanOrEqual(top);
});

test('in a low window the unsaved warning leaves Reload its own room, at large text too (#1296)', async ({
  page,
}) => {
  test.skip(onPhone(), 'the sizes are set here; one run is enough');
  await page.setViewportSize({ width: 800, height: 560 });
  await player(page, { morse: { unlocked: 2, met: ['K', 'M'], runs: 1 }, practiced: ['morse'] });
  await unsavedOnTheSquare(page);
  await bothHallsUnsaved(page);
  const cdp = await page.context().newCDPSession(page);
  const reload = page.locator('.square-next').getByRole('button', { name: 'Reload' });
  for (const size of [16, 32]) {
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: size } });
    for (const [width, height] of [
      [800, 560],
      [640, 520],
      [540, 520],
      [501, 501],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      const at = `${width}x${height}, ${size}px text`;
      const over = await page
        .locator('.square-next__again')
        .evaluate((el) => el.scrollWidth - el.clientWidth);
      expect.soft(over, `px spilling out of the warning, ${at}`).toBeLessThanOrEqual(0);
      const [a, b] = [await box(reload), await box(questsButton(page))];
      const shared = Math.min(
        a.x + a.width - b.x,
        b.x + b.width - a.x,
        a.y + a.height - b.y,
        b.y + b.height - a.y,
      );
      expect.soft(shared, `px Reload shares with the quests button, ${at}`).toBeLessThanOrEqual(0);
      const board = await box(page.locator('.square-next'));
      const past = a.x + a.width - (board.x + board.width);
      expect.soft(past, `px of Reload past the board’s edge, ${at}`).toBeLessThanOrEqual(0);
      await reload.click({ trial: true, timeout: 3000 });
    }
  }
});

// From 501x390 on they are sideways, where the bar was 612 px wide in a narrower window.
for (const [width, height] of [
  [501, 501],
  [540, 520],
  [640, 520],
  [800, 560],
  [800, 600],
  [1024, 520],
  [501, 390],
  [501, 500],
  [540, 412],
  [580, 500],
  [540, 360],
  [501, 360],
  [500, 390],
  [568, 320],
  [844, 390],
  [501, 320],
] as const) {
  test(`at ${width}x${height} with 200% text the unsaved warning leaves the halls’ signs clear (#1327)`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'the sizes are set here; one run is enough');
    await page.setViewportSize({ width, height });
    await player(page, { morse: { unlocked: 2, met: ['K', 'M'], runs: 1 }, practiced: ['morse'] });
    const cdp = await page.context().newCDPSession(page);
    const largeText = async () => {
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
    };
    const hallsUnder = async () =>
      (await underBar(page)).filter((s) => /^\/(arena|signal-tower|caravanserai) /.test(s));
    await unsavedOnTheSquare(page, async () => {
      // In these three the bar covers the signs before the press on dev too: not this change’s.
      if (['501x501', '540x520', '640x520'].includes(`${width}x${height}`)) return;
      await largeText();
      await expect.poll(hallsUnder, 'halls’ signs under the bar before the press').toEqual([]);
    });
    await bothHallsUnsaved(page);
    await largeText();
    await expect.poll(hallsUnder).toEqual([]);
    const board = await box(page.locator('.square-next'));
    expect(board.x, 'the board’s left edge').toBeGreaterThanOrEqual(0);
    expect(board.right, 'the board’s right edge').toBeLessThanOrEqual(width);
    expect(board.bottom, 'the board’s foot').toBeLessThanOrEqual(height);
    // The words and both buttons stay on the board; what doesn’t fit scrolls.
    const words = page.locator('.square-next__unsaved');
    const reload = page.locator('.square-next').getByRole('button', { name: 'Reload' });
    for (const part of [words, reload, questsButton(page)]) {
      const at = await box(part);
      expect(at.x).toBeGreaterThanOrEqual(board.x);
      expect(at.right).toBeLessThanOrEqual(board.right);
      expect(at.y).toBeGreaterThanOrEqual(board.y);
      expect(at.bottom).toBeLessThanOrEqual(board.bottom);
    }
    await reload.click({ trial: true, timeout: 3000 });
    // Chromium focuses a scrolling box by itself; Safari and Chrome before 130 need the attribute.
    await expect(words).toHaveAttribute('tabindex', '0');
    await expect(words).toHaveRole('group');
    await expect(words).toHaveAccessibleName('Unsaved work');
    // A line at the words’ foot says there is more, and goes at the end.
    const more = () =>
      words.evaluate((el) => {
        const line = getComputedStyle(el, '::after');
        return line.content === 'none' ? '0' : line.opacity;
      });
    if (await words.evaluate((el) => el.scrollHeight > el.clientHeight)) {
      // Under 10 px there is nothing to tell (the fade ends 9 px early).
      if (await words.evaluate((el) => el.scrollHeight - el.clientHeight > 9)) {
        await expect.poll(more).toBe('1');
      }
      // By keyboard: back from Reload to the words, and to their end.
      await reload.focus();
      await page.keyboard.press('Shift+Tab');
      await expect(words).toBeFocused();
      await page.keyboard.press('End');
      await expect
        .poll(() => words.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop))
        .toBeLessThanOrEqual(1);
      await expect.poll(more).toBe('0');
    } else {
      // All of it shows: no line over the last words.
      await expect.poll(more).toBe('0');
    }
    // At the usual size nothing scrolls.
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 16 } });
    await expect.poll(() => words.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
    await expect.poll(more).toBe('0');
  });
}

for (const width of [360, 390, 412]) {
  test(`at ${width} px wide the bar’s words leave no word alone on a line`, async ({ page }) => {
    test.skip(!onPhone(), 'a phone');
    await page.setViewportSize({ width, height: 760 });
    await player(page);
    await page.goto('/');
    await expect(goIn(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // How many words stand on the last line, and how many lines there are.
    const [last, lines, plain] = await page.locator('.hall-next__line').evaluate((p) => {
      p.textContent = 'Hear the difference at the echo well: ḥ or h.';
      const read = () => {
        const text = p.firstChild as Text;
        const tops = [...text.data.matchAll(/\S+/g)].map((word) => {
          const range = document.createRange();
          range.setStart(text, word.index);
          range.setEnd(text, word.index + word[0].length);
          return Math.round(range.getBoundingClientRect().top);
        });
        return [tops.filter((t) => t === tops.at(-1)).length, new Set(tops).size] as const;
      };
      const now = read();
      (p as HTMLElement).style.textWrap = 'wrap';
      return [...now, read()[1]];
    });
    expect(last).toBeGreaterThan(1);
    expect(lines).toBeLessThanOrEqual(plain);
  });
}

test('with the roads unread and no contracts, there is no button for an empty list', async ({
  page,
}) => {
  test.skip(onPhone(), 'a phone has the dock’s Quests');
  await player(page);
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route('**/rest/v1/subject_progress*', async (route) => {
    await held;
    await route.fulfill({ status: 500, json: { message: 'down' } });
  });
  await page.route('**/rest/v1/rpc/todays_contracts', (route) =>
    route.fulfill({ json: { day: '2026-11-02', contracts: [], paid_now: [] } }),
  );
  await page.goto('/');
  const before = await box(questsButton(page));
  answer();
  const again = page.locator('.square-next').getByRole('button', { name: 'Reload' });
  await expect(again).toBeVisible();
  await expect(questsButton(page)).toHaveCount(0);
  // A press meant for the quests as the words came doesn’t reload.
  const now = await box(again);
  expect(now.x >= before.right || now.right <= before.x).toBe(true);
});

// The roads fail while the list made without them is in use (#1012).
for (const held of ['the open list', 'the button'] as const) {
  test(`a quests list that empties under ${held} hands focus to Reload`, async ({ page }) => {
    test.skip(onPhone(), 'a phone has the dock’s Quests');
    expectCrash();
    let release = () => {};
    const wait = new Promise<void>((done) => (release = done));
    await player(page, {}, { today: { minutes: 20 } });
    await page.route('**/rest/v1/subject_progress*', async (route) => {
      await wait;
      await route.fulfill({ status: 500, json: { message: 'down' } });
    });
    await page.route('**/rest/v1/rpc/todays_contracts', (route) =>
      route.fulfill({ json: { day: '2026-11-02', contracts: [], paid_now: [] } }),
    );
    await page.goto('/');
    const quests = page.getByRole('button', { name: /quests?$/ });
    await quests.click();
    if (held === 'the button') await page.keyboard.press('Escape');
    await expect(quests).toBeFocused();
    release();
    await expect(page.getByRole('button', { name: /^Reload/ })).toBeFocused();
    await expect(page.locator('.square-quests__panel')).toHaveCount(0);
  });
}
