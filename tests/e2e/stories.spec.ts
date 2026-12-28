import type { Locator, Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { GUIDE_SAID, TODAY, WALLET, type Extras } from './fake-supabase.ts';
import { box, player, type Seed } from './square.ts';
import { openQuests } from './quests.ts';
import { heldEnter } from './second-tap.ts';
import { arabicSeed } from '../../src/subjects/arabic/road.ts';

/*
 * Choosing your stories (#1482, #1486, #1487).
 *
 * Assumed, and answered here by `play` until the fake server has it:
 * - the profile row has `subjects_off: string[]`;
 * - `rpc/set_subject` takes `{ p_subject, p_on }`, answers what is off now, and refuses (400,
 *   P0001, hint `last-story`) to switch the last story off;
 * - `rpc/todays_contracts` then deals three contracts without the off story; switching one on
 *   again leaves today's board as it is.
 * Names assumed:
 * - Settings: a heading "Your stories", and a switch per hall named after the hall;
 * - the last switch that is on stays focusable, and its accessible description and a line on the
 *   screen say why it stays on (WHY below);
 * - a save that fails: the switch goes back and the screen says it couldn't save (COULDNT below);
 * - the quests list, on the square and the Notice Board, ends with a link "Choose your stories";
 * - in the hall of an off story: a line "… quests … off" and a button "Follow this story again";
 * */

const WHY = /(only|last) (story|one)\b|at least one|one story/i;
const COULDNT = /(couldn.t|could not|didn.t) (save|be saved)|not saved/i;
const FOLLOW = 'Follow this story again';

interface Story {
  id: string;
  hall: string;
  /** The hall's building on the square. */
  building: 'tower' | 'caravanserai';
  path: string;
  /** Its way in on an upright phone's dock. */
  dock: RegExp;
  /** Words that speak of it. */
  words: RegExp;
}
const MORSE: Story = {
  id: 'morse',
  hall: 'Signal Tower',
  building: 'tower',
  path: '/signal-tower',
  dock: /^Tower, the Signal Tower/,
  words: /morse|\btower\b|beacon|brass key|\bkoch\b|\blamps?\b|callsign|codebook|K and M\b/i,
};
const ARABIC: Story = {
  id: 'arabic',
  hall: 'Caravanserai',
  building: 'caravanserai',
  path: '/caravanserai',
  dock: /^Khan, the Caravanserai/,
  words:
    /arabic|caravanserai|\bkhan\b|scribe|coffee|phrases|storyteller|innkeeper|fountain|\bslate\b|[\u0600-\u06FF]/i,
};

/** Both roads started; `first` practiced last, so it has the Next bar while it is on. */
const both = (first: Story = MORSE): Seed => ({
  morse: { unlocked: 6, runs: 3 },
  arabic: arabicSeed(2) as object,
  practiced: first === MORSE ? ['morse', 'arabic'] : ['arabic', 'morse'],
});
/** The brass key, the step of `both`'s Morse road. */
const KEY_STEP = 'Key your first letters on the brass key.';

const card = (id: string, subject: string | null, text: string, gold: number) => ({
  id,
  subject,
  text,
  target: 1,
  gold,
  progress: 0,
  paid: false,
});
const HABIT = card('habit-sessions', null, 'Finish 3 sessions today', 10);
const RUN = card('morse-run-90', 'morse', 'Pass a Koch run at 90%', 20);
const ROUNDS = card('morse-recognition', 'morse', 'Play 2 rounds of Instant Recognition', 15);
const SLATE = card('arabic-slate', 'arabic', 'Write letters on the slate', 15);
const LETTERS = card('arabic-letters', 'arabic', 'Finish 2 letters sessions', 15);
const deal = (off: readonly string[]) =>
  off.includes('morse')
    ? [HABIT, SLATE, LETTERS]
    : off.includes('arabic')
      ? [HABIT, RUN, ROUNDS]
      : [HABIT, RUN, SLATE];

/** What the server holds for one player: shared by every device that plays on it. */
interface Account {
  off: string[];
  guide: string[];
  board: ReturnType<typeof deal>;
  saves: { p_subject: string; p_on: boolean }[];
  save: 'works' | 'fails';
}
const account = (off: string[] = [], guide: string[] = GUIDE_SAID): Account => ({
  off,
  guide: [...guide],
  board: deal(off),
  saves: [],
  save: 'works',
});

/** `square.ts`'s player, on a server that keeps the choice of stories. */
async function play(
  page: Page,
  server: Account,
  seed: Seed = both(),
  extras: Extras = {},
): Promise<void> {
  await player(page, seed, extras);
  await page.route('**/rest/v1/profiles*', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const row = {
      display_name: 'Adam',
      title: '',
      share_milestones: true,
      guide_seen: server.guide,
      subjects_off: server.off,
    };
    const single = route.request().headers()['accept']?.includes('vnd.pgrst.object');
    return route.fulfill({ json: single ? row : [row] });
  });
  await page.route('**/rest/v1/rpc/guide_mark', (route) => {
    const { p_ids } = route.request().postDataJSON() as { p_ids: string[] };
    server.guide = [...new Set([...server.guide, ...p_ids])];
    return route.fallback();
  });
  await page.route('**/rest/v1/rpc/todays_contracts', (route) =>
    route.fulfill({
      json: { day: TODAY.day, contracts: server.board, paid_now: [], gold: WALLET.gold },
    }),
  );
  await page.route('**/rest/v1/rpc/set_subject', (route) => {
    const call = route.request().postDataJSON() as Account['saves'][number];
    server.saves.push(call);
    if (server.save === 'fails') return route.fulfill({ status: 500, json: { message: 'boom' } });
    const off = server.off.filter((id) => id !== call.p_subject);
    if (!call.p_on) off.push(call.p_subject);
    if (off.length > 1) {
      const json = { code: 'P0001', hint: 'last-story', message: 'one stays on' };
      return route.fulfill({ status: 400, json });
    }
    server.off = off;
    if (!call.p_on) server.board = deal(off);
    return route.fulfill({ json: off });
  });
}

const onPhone = () => test.info().project.name === 'phone';
const bar = (page: Page) => page.getByRole('navigation', { name: 'Next on your road' });
const quests = (page: Page) => page.getByRole('region', { name: 'Quests' });
const choose = (page: Page) => quests(page).getByRole('link', { name: 'Choose your stories' });
const toggle = (page: Page, story: Story) =>
  page.getByRole('switch', { name: story.hall, exact: true });
const stories = (page: Page) => page.getByRole('heading', { level: 2, name: 'Your stories' });
const follow = (page: Page) => page.getByRole('button', { name: FOLLOW });
const offLine = (page: Page) => page.getByText(/quests\b.*\boff\b/i);
const goldSign = (page: Page, story: Story) =>
  page.locator(`.city__place--${story.building} .city__plaque--next`);
const press = (target: Locator, force = false) =>
  onPhone() ? target.tap({ force }) : target.click({ force });

async function toSettings(page: Page) {
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(stories(page)).toBeVisible();
}
const toSquare = (page: Page) => page.getByRole('link', { name: 'Back to the square' }).click();

/** Presses a story's switch and waits until it is saved. */
async function flip(page: Page, server: Account, story: Story, on: boolean) {
  const it = toggle(page, story);
  await expect(it).toBeChecked({ checked: !on });
  await pastDoubleTap(page);
  await press(it);
  await expect.poll(() => server.saves.at(-1)).toEqual({ p_subject: story.id, p_on: on });
  await expect(it).toBeChecked({ checked: on });
  await expect(it).not.toHaveAttribute('aria-busy', 'true');
}

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((e) => e === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target, 'Tab never reaches it').toBeFocused();
}

test('Morse off and on again: the choice holds, one stays on, progress is as it was', async ({
  page,
}) => {
  const server = account();
  const progressWrites: string[] = [];
  page.on('request', (r) => {
    if (/save_session|save_state_on|save_subject_state|record_/.test(r.url()))
      progressWrites.push(r.url());
  });
  await play(page, server);
  await page.goto('/');
  await expect(bar(page)).toContainText(KEY_STEP);
  await toSettings(page);

  await test.step('a save that fails puts the switch back and says so', async () => {
    server.save = 'fails';
    await press(toggle(page, MORSE));
    await expect(page.getByText(COULDNT)).toBeVisible();
    await expect(toggle(page, MORSE)).toBeChecked();
    server.save = 'works';
  });
  await flip(page, server, MORSE, false);
  await expect(page.getByText(COULDNT)).toHaveCount(0);

  await test.step('the last story on stays on, and says why', async () => {
    const last = toggle(page, ARABIC);
    await expect(last).toHaveAccessibleDescription(WHY);
    await expect(last).toHaveAccessibleDescription(/\bArabic\b/);
    const before = server.saves.length;
    await pastDoubleTap(page);
    await press(last, true);
    await expect(last).toBeChecked();
    expect(server.saves).toHaveLength(before);
  });

  await test.step('it holds after a reload, on the square and in the quests', async () => {
    await page.reload();
    await expect(toggle(page, MORSE)).not.toBeChecked();
    await toSquare(page);
    await expect(bar(page)).toContainText(ARABIC.hall);
    await expect(goldSign(page, ARABIC)).toHaveCount(1);
    await expect(goldSign(page, MORSE)).toHaveCount(0);
    await openQuests(page);
    await expect(quests(page)).toContainText(ARABIC.hall);
    await expect(quests(page)).not.toContainText(MORSE.words);
    await expect(quests(page).getByRole('link').last()).toHaveText('Choose your stories');
    await press(choose(page));
  });
  await expect(stories(page)).toBeVisible();
  await flip(page, server, MORSE, true);
  await toSquare(page);
  await expect(bar(page)).toContainText(KEY_STEP);
  await expect(bar(page)).toContainText(/chapter 1/i);
  await expect(goldSign(page, MORSE)).toHaveCount(1);
  await expect(page.getByText('Level 3')).toBeVisible();
  await expect(page.getByLabel('Gold: 31')).toBeVisible();
  await expect(page.getByLabel('Streak: 2 days')).toBeVisible();
  await openQuests(page);
  await expect(quests(page).getByRole('link', { name: /Signal Tower(?! contract)/ })).toContainText(
    'Step 4 of',
  );
  expect(progressWrites).toEqual([]);
});

test('by keyboard alone: off in Settings, back to the square, followed again in the hall', async ({
  page,
}) => {
  const server = account();
  await play(page, server);
  await page.goto('/');
  await expect(bar(page)).toContainText(KEY_STEP);
  await tabTo(page, page.getByRole('link', { name: 'Settings' }));
  await page.keyboard.press('Enter');
  await expect(stories(page)).toBeVisible();
  const morse = toggle(page, MORSE);
  await tabTo(page, morse);
  await page.keyboard.press('Space');
  await expect(morse).not.toBeChecked();
  await expect(morse).toBeFocused();
  // The way back stands just before the heading, the message icon (#1555) between them.
  await page.getByRole('heading', { level: 1 }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('link', { name: 'Back to the square' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(bar(page)).toContainText(ARABIC.hall);
  await tabTo(page, page.locator('a.city__place--tower'));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/signal-tower$/);
  await tabTo(page, follow(page));
  // Held, as a slow hand does: the repeats must not press what comes in the button's place.
  await heldEnter(page, follow(page));
  await expect(follow(page)).toHaveCount(0);
  // The button went: the keyboard is on the chapter, and nothing opened.
  await expect(page.locator('.hall-next__chapter')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Go', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(server.saves).toEqual([
    { p_subject: 'morse', p_on: false },
    { p_subject: 'morse', p_on: true },
  ]);
});

/** Stands whole across a 320 px screen: not off a side, no words cut, and nothing lies over it. */
async function whole(page: Page, target: Locator, words: Locator[] = [target]) {
  await target.scrollIntoViewIfNeeded();
  const at = await box(target);
  expect(at.x).toBeGreaterThanOrEqual(0);
  expect(at.right).toBeLessThanOrEqual(320);
  for (const part of words)
    expect(await part.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await target.click({ trial: true });
}

// 200% text: the root is 112.5% of the browser's size, so twice that is 225% (#1217).
test('at 320 px with text at 200%, the switches, the hall’s button and the link are whole', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await play(page, account(['morse']));
  const enlarge = async () => {
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await page.evaluate(() => document.fonts.ready);
  };
  await page.goto('/settings');
  await expect(stories(page)).toBeVisible();
  await enlarge();
  // A row’s press layer is wider than it by design (settings.css), so its words are measured.
  const row = (story: Story) => page.locator('.settings__row', { has: toggle(page, story) });
  for (const story of [MORSE, ARABIC])
    await whole(page, row(story), await row(story).locator(':scope > :visible').all());
  // The last one on says why.
  await expect(row(ARABIC).getByText(WHY)).toBeVisible();

  await page.goto('/signal-tower');
  await expect(follow(page)).toBeVisible();
  await enlarge();
  await whole(page, offLine(page));
  await whole(page, follow(page));

  await page.goto('/notice-board');
  await expect(choose(page)).toBeVisible();
  await enlarge();
  await whole(page, choose(page));
});
