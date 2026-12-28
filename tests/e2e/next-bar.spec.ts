import type { Locator, Page } from '@playwright/test';
import { expect, expectCrash, test, pastDoubleTap } from './fixtures.ts';
import { FAKE_SUPABASE_URL, friendCard, type Extras } from './fake-supabase.ts';
import { pixels, ratio } from './contrast.ts';
import { box, player } from './square.ts';
import { QUESTS_BUTTON } from './quests.ts';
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

test(
  'the bar says the hall, the chapter and the next step, and Go opens it, there and back',
  { tag: '@phone' },
  async ({ page }) => {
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
  },
);

test(
  'every quest and note from before is still reachable, and the daily goal shows once',
  { tag: '@phone' },
  async ({ page }) => {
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
      await expect(rows.filter({ hasText: '0 of 3 done today' })).toContainText(
        'gold left to earn',
      );
      // The button says how many the panel holds.
      await expect(questsButton(page)).toHaveAccessibleName(
        new RegExp(`(^|\\D)${await rows.count()}(\\D|$)`),
      );
      await rows.filter({ hasText: 'A chest is waiting' }).click();
      await expect(page.getByRole('region', { name: 'Chests' })).toContainText('Brass chest');
    }
  },
);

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

// #1342: the list can open while the roads still load. Their arrival redrew each row, and the
// focus fell to the page before any turn. `last`: that guild was practiced, so the rows swap too.
test('a row keeps its focus as the roads arrive, then turning moves it to Go (arabic last)', async ({
  page,
}) => {
  const last = 'arabic';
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

// A phone on its side gets the computer's layout, with no dock: every sign must stay in reach.
test('on a sideways phone or a small window, 640x360, every sign on screen is the place’s own', async ({
  page,
}) => {
  const [width, height] = [640, 360];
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

test('at 640x501 four ordinary names stand whole, none on another', async ({ page }) => {
  const [width, height] = [640, 501];
  test.skip(onPhone(), 'the size is set here; one run is enough');
  await ordinary(page, width, height);
  await expect.poll(() => nameFaults(page)).toEqual([]);
});

// The figure as drawn, part by part, with the pet and what stands out furthest beside it. A part's
// box is at least as large as the part, so no overlap here means none on screen.
test('at 501x320 your figure hides no letter of a friend’s name', async ({ page }) => {
  const [width, height] = [501, 320];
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

test(
  'at 320 px with 200% text the bar fits: the whole step, and Go to tap',
  { tag: '@phone' },
  async ({ page }) => {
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
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    // And a ready board doesn’t clip: Go’s focus ring reaches past its edge (#1273).
    await expect(bar(page)).toHaveCSS('overflow-y', 'visible');
    await goIn(page).click();
    await expect(page).toHaveURL(/\/signal-tower\?open=sending$/);
  },
);

const FAILED = 'Your records couldn’t be read. Check your connection.';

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

test('at 320x640, the server answers 500: progress that can’t load is said in the bar, with Reload', async ({
  page,
}) => {
  const [width, height] = [320, 640];
  test.skip(onPhone(), 'the sizes are set here; one run is enough');
  await page.setViewportSize({ width, height });
  await player(page);
  let down = true;
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/**`, async (route) => {
    if (!down) await route.fallback();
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

async function shortList(page: Page) {
  await page.setViewportSize({ width: 740, height: 300 });
  await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] }, EVERYTHING);
  await page.goto('/');
  await expect(goIn(page)).toBeVisible();
  await questsButton(page).click();
  await expect(panel(page)).toBeVisible();
}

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

// From 501x390 on they are sideways, where the bar was 612 px wide in a narrower window.
test('at 501x320 with 200% text the unsaved warning leaves the halls’ signs clear (#1327)', async ({
  page,
}) => {
  const [width, height] = [501, 320];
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
    if (['501x501', '540x520', '640x520'].includes(`501x320`)) return;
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

// The roads fail while the list made without them is in use (#1012).
test('a quests list that empties while open hands focus to Reload', async ({ page }) => {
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
  await expect(quests).toBeFocused();
  release();
  await expect(page.getByRole('button', { name: /^Reload/ })).toBeFocused();
  await expect(page.locator('.square-quests__panel')).toHaveCount(0);
});

// The figure as drawn, part by part, with the pet and what stands out furthest beside it. A part's
// box is at least as large as the part, so no overlap here means none on screen.
test('at 667x375 your figure hides no letter of a friend’s name', async ({ page }) => {
  const [width, height] = [667, 375];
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

test(
  'a press meant for Go as the later failure comes doesn’t reload, a later one does',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    // The first moment is no motion: it stays.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await player(page, { morse: { unlocked: 3, runs: 2 } });
    await page.clock.setFixedTime(new Date('2026-11-02T12:00:00'));
    await page.goto('/');
    await expect(goIn(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const was = await box(goIn(page));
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
  },
);
