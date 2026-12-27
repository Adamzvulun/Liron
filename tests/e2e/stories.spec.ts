import type { Locator, Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { friendCard, GUIDE_SAID, TODAY, WALLET, type Extras } from './fake-supabase.ts';
import { box, player, type Seed } from './square.ts';
import { openQuests } from './quests.ts';
import { doublePress, heldEnter } from './second-tap.ts';
import { arabicSeed } from '../../src/subjects/arabic/road.ts';

/*
 * Choosing your stories (#1482, #1486, #1487). Written before the code.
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
 * - a save that fails, or gets no answer within 10 s: the switch goes back, the screen says it
 *   couldn't save (COULDNT below), and it is `aria-busy` while it waits;
 * - the quests list, on the square and the Notice Board, ends with a link "Choose your stories";
 * - in the hall of an off story: a line "… quests … off" and a button "Follow this story again";
 * - the Arena's empty board, with no challenge round's story on, links to Settings.
 */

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
  save: 'works' | 'fails' | 'hangs';
  /** How long the profile takes to arrive, in ms. */
  slow: number;
  /** The profile is answered when this resolves. */
  gate?: Promise<unknown>;
  unread?: true;
}
const account = (off: string[] = [], guide: string[] = GUIDE_SAID): Account => ({
  off,
  guide: [...guide],
  board: deal(off),
  saves: [],
  save: 'works',
  slow: 0,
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
    await new Promise((done) => setTimeout(done, server.slow));
    await server.gate;
    if (server.unread) return route.fulfill({ status: 500, json: { message: 'boom' } });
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
    if (server.save === 'hangs') return; // no answer, ever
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
const nour = (page: Page) => page.getByRole('region', { name: 'Nour, the lamplighter' });
const nourHerself = (page: Page) => page.getByRole('button', { name: /^Nour, the lamplighter/ });
const toggle = (page: Page, story: Story) =>
  page.getByRole('switch', { name: story.hall, exact: true });
const stories = (page: Page) => page.getByRole('heading', { level: 2, name: 'Your stories' });
const follow = (page: Page) => page.getByRole('button', { name: FOLLOW });
const offLine = (page: Page) => page.getByText(/quests\b.*\boff\b/i);
const goldSign = (page: Page, story: Story) =>
  page.locator(`.city__place--${story.building} .city__plaque--next`);
const newMark = (page: Page, spot: string) =>
  page.locator(`.city__place--${spot} .city__new, .city__dockitem--${spot} .city__new`);
const press = (target: Locator, force = false) =>
  onPhone() ? target.tap({ force }) : target.click({ force });

/** The buildings' own signs and doors: they stand as they are, whatever is off. */
const SIGNS = '.city__place, .city__dock, .city__friend, script, style, noscript';

/** Every word on the page, seen or read out, apart from the buildings' signs. */
const wordsOn = (page: Page) =>
  page.evaluate((signs) => {
    const said: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      if (!node.parentElement?.closest(signs)) said.push(node.textContent ?? '');
    for (const e of document.querySelectorAll('[aria-label], [alt], [title]'))
      if (!e.closest(signs))
        for (const name of ['aria-label', 'alt', 'title']) said.push(e.getAttribute(name) ?? '');
    return said.filter((s) => s.trim()).join(' | ');
  }, SIGNS);

/** Nothing on this page speaks of `story`. Call it once the page shows what only the end has. */
async function quiet(page: Page, story: Story) {
  expect(await wordsOn(page)).not.toMatch(story.words);
  await expect(goldSign(page, story)).toHaveCount(0);
  await expect(newMark(page, story.building)).toHaveCount(0);
  await expect(page.locator(`.city__place--${story.building} .city__lit`)).toHaveCount(0);
}

/** From the page's first moment, notes every word, gold sign, New mark or lit window of `story`. */
const watch = (page: Page, story: Story, words = true) =>
  page.addInitScript(
    ([source, building, signs]) => {
      const said = new RegExp(source, 'i');
      const seen: string[] = [];
      (window as unknown as { __flashed: string[] }).__flashed = seen;
      new MutationObserver(() => {
        if (!document.body) return;
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node.textContent ?? '';
          if (said.test(text) && !node.parentElement?.closest(signs)) seen.push(text);
        }
        const marks = `.city__place--${building} :is(.city__plaque--next, .city__new, .city__lit), .city__dockitem--${building} .city__new`;
        if (document.querySelector(marks)) seen.push('a mark on the building');
      }).observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
    },
    [words ? story.words.source : '(?!)', story.building, SIGNS] as const,
  );
const flashed = (page: Page) =>
  page.evaluate(() => [...new Set((window as unknown as { __flashed: string[] }).__flashed)]);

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

/** The hall of `story`, through its building: the dock on an upright phone, its sign elsewhere. */
async function enter(page: Page, story: Story) {
  if (onPhone()) await page.getByRole('link', { name: story.dock }).click();
  else await page.locator(`a.city__place--${story.building}`).click();
  await expect(page).toHaveURL(new RegExp(`${story.path}$`));
}

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((e) => e === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target, 'Tab never reaches it').toBeFocused();
}

for (const [off, on] of [
  [MORSE, ARABIC],
  [ARABIC, MORSE],
] as const)
  test(`only ${on.hall}: switched off in Settings, nothing on the square or in the quests speaks of ${off.id}`, async ({
    page,
  }) => {
    const server = account();
    await play(page, server, both(off));
    await page.goto('/');
    await expect(bar(page)).toContainText(off.hall);
    await toSettings(page);
    await flip(page, server, off, false);
    await toSquare(page);
    await expect(bar(page)).toContainText(on.hall);
    await expect(goldSign(page, on)).toHaveCount(1);
    await quiet(page, off);

    await openQuests(page);
    await expect(quests(page)).toContainText(on.hall);
    await quiet(page, off);
    if (!onPhone())
      await quests(page)
        .getByRole('link', { name: /Contracts/ })
        .click();
    // Today's board changed at once, and still has three, so its chest can be earned.
    await expect(page).toHaveURL(/\/notice-board$/);
    const contracts = quests(page)
      .locator('.hud__quest')
      .filter({ hasText: /contract/i });
    await expect(contracts).toHaveCount(3);
    // Two lead to their places; the habit contract's is this board, so it is words (#1414).
    await expect(contracts.and(page.getByRole('link'))).toHaveCount(2);
    await expect(contracts.and(page.locator(':not(a)'))).toHaveText([/Habit contract/]);
    await quiet(page, off);
  });

test('off and on again: the same step, progress, level, gold and streak, and nothing was saved over', async ({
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
  await flip(page, server, MORSE, false);
  await toSquare(page);
  await expect(bar(page)).toContainText(ARABIC.hall);
  await toSettings(page);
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

test('the last story that is on stays on, by tap and by key, and says why; another frees it', async ({
  page,
}) => {
  const server = account();
  await play(page, server);
  await page.goto('/settings');
  // With two on, neither warns of anything.
  await expect(toggle(page, ARABIC)).toBeChecked();
  await expect(toggle(page, ARABIC)).not.toHaveAccessibleDescription(WHY);
  await flip(page, server, MORSE, false);

  const last = toggle(page, ARABIC);
  await expect(last).toHaveAccessibleDescription(WHY);
  await expect(page.getByText(WHY).first()).toBeVisible();
  await press(last, true);
  await page.getByRole('heading', { level: 1 }).focus();
  // A keyboard reaches it, so a screen reader hears why.
  await tabTo(page, last);
  await page.keyboard.press('Space');
  await expect(last).toBeChecked();
  await expect(toggle(page, MORSE)).not.toBeChecked();
  expect(server.saves).toEqual([{ p_subject: 'morse', p_on: false }]);

  await flip(page, server, MORSE, true);
  await expect(last).not.toHaveAccessibleDescription(WHY);
  await flip(page, server, ARABIC, false);
  await expect(toggle(page, MORSE)).toHaveAccessibleDescription(WHY);
});

test('two devices can’t leave no story on: the second is refused and told', async ({
  page,
  browser,
}) => {
  const server = account();
  await play(page, server);
  const other = await (await browser.newContext()).newPage();
  await play(other, server);
  await page.goto('/settings');
  await other.goto('/settings');
  await expect(toggle(other, MORSE)).toBeChecked();
  await flip(page, server, MORSE, false);

  await press(toggle(other, ARABIC));
  await expect(other.getByText(COULDNT).or(other.getByText(WHY)).first()).toBeVisible();
  await expect(toggle(other, ARABIC)).toBeChecked();
  expect(server.off).toEqual(['morse']);
  await other.reload();
  await expect(toggle(other, MORSE)).not.toBeChecked();
  await expect(toggle(other, ARABIC)).toBeChecked();
  await other.context().close();
});

test('a save that fails puts the switch back and says so; the next one works', async ({ page }) => {
  const server = account();
  server.save = 'fails';
  await play(page, server);
  await page.goto('/settings');
  await expect(toggle(page, MORSE)).toBeChecked();
  await press(toggle(page, MORSE));
  await expect(page.getByText(COULDNT)).toBeVisible();
  await expect(toggle(page, MORSE)).toBeChecked();
  expect(server.saves).toHaveLength(1);
  await toSquare(page);
  await expect(bar(page)).toContainText(KEY_STEP);

  server.save = 'works';
  await toSettings(page);
  await flip(page, server, MORSE, false);
  await expect(page.getByText(COULDNT)).toHaveCount(0);
  await toSquare(page);
  await expect(bar(page)).toContainText(ARABIC.hall);
});

test('a save that is never answered ends by saying so, with the switch as the server has it', async ({
  page,
}) => {
  const server = account();
  server.save = 'hangs';
  await play(page, server);
  await page.goto('/settings');
  await expect(toggle(page, MORSE)).toBeChecked();
  await press(toggle(page, MORSE));
  await expect(toggle(page, MORSE)).toHaveAttribute('aria-busy', 'true');
  // One save at a time: the other says so, and shows it, until this one ends.
  const other = toggle(page, ARABIC);
  await expect(other).toHaveAttribute('aria-disabled', 'true');
  await expect(other).toHaveCSS('opacity', '0.6');
  await expect(page.getByText(COULDNT)).toBeVisible({ timeout: 15_000 });
  await expect(other).not.toHaveAttribute('aria-disabled', 'true');
  await expect(toggle(page, MORSE)).toBeChecked();
  await expect(toggle(page, MORSE)).not.toHaveAttribute('aria-busy', 'true');
});

test('the choice holds after a reload and on a second device, with nothing of the off story flashing up', async ({
  page,
  browser,
}) => {
  const server = account();
  await play(page, server);
  await page.goto('/settings');
  await flip(page, server, MORSE, false);
  await page.reload();
  await expect(toggle(page, MORSE)).not.toBeChecked();
  await expect(toggle(page, ARABIC)).toBeChecked();

  // A slow line: the roads can be in long before the choice is.
  server.slow = 1500;
  const phone = await (await browser.newContext()).newPage();
  await play(phone, server);
  await watch(phone, MORSE);
  await phone.goto('/');
  await expect(phone.getByText('Adam', { exact: true })).toBeVisible();
  await expect(bar(phone)).toContainText(ARABIC.hall);
  await quiet(phone, MORSE);
  expect(await flashed(phone)).toEqual([]);
  await toSettings(phone);
  await expect(toggle(phone, MORSE)).not.toBeChecked();
  await phone.context().close();
});

for (const [off, on] of [
  [MORSE, ARABIC],
  [ARABIC, MORSE],
] as const)
  test(`the ${off.hall}, off, still opens from the square and can be followed again there`, async ({
    page,
  }) => {
    const server = account([off.id]);
    await play(page, server, both(off));
    await page.goto('/');
    await expect(bar(page)).toContainText(on.hall);
    await enter(page, off);
    await expect(offLine(page)).toBeVisible();

    server.save = 'fails';
    await press(follow(page));
    await expect(page.getByText(COULDNT)).toBeVisible();
    await expect(follow(page)).toBeVisible();

    server.save = 'works';
    await pastDoubleTap(page);
    await doublePress(page, follow(page), onPhone());
    await expect(follow(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Go', exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(offLine(page)).toHaveCount(0);
    expect(server.saves).toEqual([
      { p_subject: off.id, p_on: true },
      { p_subject: off.id, p_on: true },
    ]);
    await page.goBack();
    await expect(bar(page)).toContainText(off.hall);
    await toSettings(page);
    await expect(toggle(page, off)).toBeChecked();
  });

test('a round finished in an off hall counts, and lights nothing on the square', async ({
  page,
}) => {
  const server = account(['morse']);
  const morse = { unlocked: 3, runs: 2 };
  let sessions = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sessions++;
  });
  await play(page, server, { ...both(), morse });
  await watch(page, MORSE, false);
  await page.clock.install();
  await page.goto('/');
  await expect(bar(page)).toContainText(ARABIC.hall);
  await enter(page, MORSE);
  await expect(follow(page)).toBeVisible();
  await page.getByRole('button', { name: /Instant Recognition/ }).click();
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
  await page.getByRole('button', { name: 'K', exact: true }).click();
  await page.clock.runFor(61_000);
  await expect(page.getByText('points', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => sessions).toBe(1);
  // The road moved on: the tower would light up now, were its story on.
  Object.assign(morse, { unlocked: 6, runs: 3 });
  await page.getByRole('button', { name: /Tower hall/ }).click();
  await expect(follow(page)).toBeVisible();
  // The same spot again: a moment later, as a player, not as a double tap.
  await pastDoubleTap(page);
  await page.getByRole('link', { name: '← Square' }).click();
  await expect(bar(page)).toContainText(ARABIC.hall);
  // The lamps light a moment after the square is up, for two seconds.
  await page.clock.runFor(1000);
  await quiet(page, MORSE);
  expect(await flashed(page)).toEqual([]);
});

test('Nour stops pointing at the tower once Morse is off: no line, no New mark', async ({
  page,
}) => {
  const server = account(
    [],
    GUIDE_SAID.filter((id) => id !== 'intro:other-hall'),
  );
  await play(page, server, { arabic: arabicSeed(4) as object, practiced: ['arabic'] });
  await page.goto('/');
  await expect(nour(page)).toContainText('The other hall’s door is open too');
  await expect(newMark(page, 'tower')).not.toHaveCount(0);
  await toSettings(page);
  await flip(page, server, MORSE, false);
  await toSquare(page);
  await expect(bar(page)).toContainText(ARABIC.hall);
  await expect(nour(page)).toHaveCount(0);
  await quiet(page, MORSE);
  // Asked, Nour has nothing to say but the book.
  await pastDoubleTap(page);
  await nourHerself(page).click();
  await expect(page).toHaveURL(/\/guidebook/);
});

test('with no challenge round’s story on, Nour never introduces the Arena', async ({ page }) => {
  const server = account(
    [],
    GUIDE_SAID.filter((id) => id !== 'intro:arena'),
  );
  await play(
    page,
    server,
    { ...both(ARABIC), arabic: arabicSeed(8) as object },
    { fellowship: { friends: [friendCard('00000000-0000-4000-8000-0000000000b1', 'Basma')] } },
  );
  await page.goto('/');
  await expect(nour(page)).toContainText('Up at the Arena');
  await toSettings(page);
  await flip(page, server, MORSE, false);
  await toSquare(page);
  await expect(bar(page)).toContainText(ARABIC.hall);
  await expect(page.getByRole('link', { name: /Basma, a friend/ })).toBeAttached();
  await expect(nour(page)).toHaveCount(0);
  await expect(newMark(page, 'arena')).toHaveCount(0);
});

/** A month of practice behind the player, so the milestone check is due. */
const DUE: Extras = {
  ledger: { days: [{ day: '2020-01-01', minutes: 10 }] },
  milestone: { checks: [], saved: [] },
};

test('the milestone check is offered and asked for the stories that are on only', async ({
  page,
}) => {
  await play(page, account(['morse']), both(), DUE);
  await page.goto('/');
  await expect(bar(page)).toContainText(ARABIC.hall);
  await openQuests(page);
  await expect(quests(page).getByRole('link', { name: /milestone check/ })).toBeVisible();
  await page.goto('/house#ledger');
  const check = page.getByRole('region', { name: 'The milestone check' });
  await check.getByRole('button', { name: 'Take the check' }).click();
  await expect(check.getByText('Caravanserai: can you?')).toBeVisible();
  await expect(check).not.toContainText('Signal Tower');
});

test('the milestone check is not offered when the only road walked is off', async ({ page }) => {
  await play(
    page,
    account(['morse']),
    { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] },
    DUE,
  );
  await page.goto('/');
  await expect(bar(page)).toContainText(ARABIC.hall);
  await openQuests(page);
  await expect(quests(page)).toContainText(ARABIC.hall);
  await expect(quests(page).getByRole('link', { name: /milestone check/ })).toHaveCount(0);
});

test('a new player switches Morse off: the first page stays closed and only Arabic asks', async ({
  page,
}) => {
  const server = account();
  await play(page, server, {}, { firstPage: true });
  await page.goto('/');
  const first = page.getByRole('dialog', { name: 'Waymark' });
  await first.getByRole('button', { name: 'Look around the square first' }).click();
  await expect(bar(page)).toContainText(MORSE.hall);
  await toSettings(page);
  await flip(page, server, MORSE, false);
  await toSquare(page);
  await expect(bar(page)).toContainText(ARABIC.hall);
  await quiet(page, MORSE);
  await page.reload();
  await expect(bar(page)).toContainText(ARABIC.hall);
  await expect(first).toHaveCount(0);
  await quiet(page, MORSE);
});

test('switching off the only road walked never brings the first page back, on any device', async ({
  page,
}) => {
  await play(
    page,
    account(['morse']),
    { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] },
    { firstPage: true },
  );
  await page.goto('/');
  await expect(bar(page)).toContainText(ARABIC.hall);
  await expect(page.getByRole('dialog', { name: 'Waymark' })).toHaveCount(0);
  await quiet(page, MORSE);
});

// The tower's rounds locked, and open: today each empty board sends the player to the tower.
for (const [name, morse] of [
  ['locked', { unlocked: 6, runs: 3 }],
  ['open', { unlocked: 24, met: [...'KMURESNAPTLWI.JZ=FOY,VG5'], trials: [1, 2] }],
] as const)
  test(`the Arena, rounds ${name} and Morse off, sends nobody to the tower; a challenge stands`, async ({
    page,
  }) => {
    const friend = '00000000-0000-0000-0000-0000000000b2';
    const fellowship: NonNullable<Extras['fellowship']> = {
      friends: [friendCard(friend, 'Basma')],
    };
    await play(page, account(['morse']), { ...both(ARABIC), morse }, { fellowship });
    await page.goto('/arena');
    const main = page.getByRole('main');
    const settings = main.getByRole('link', { name: /Your stories|Settings/i });
    await expect(settings).toBeVisible();
    await expect(main.locator('a[href^="/signal-tower"]')).toHaveCount(0);
    await press(settings);
    await expect(stories(page)).toBeVisible();
    await page.goBack();
    await expect(settings).toBeVisible();

    if (name !== 'open') return;
    fellowship.challenges = [
      {
        id: '00000000-0000-4000-8000-0000000000c1',
        kind: 'rush',
        mine: false,
        from: { id: friend, name: 'Basma', score: 534, best: 610 },
        to: { id: '00000000-0000-0000-0000-000000000001', name: 'Adam', score: null, best: 498 },
        state: 'open',
        sent: TODAY.day,
      },
    ];
    await page.reload();
    await expect(page.getByText('Basma challenges you')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Take it on' })).toBeVisible();
  });

test('the quests list ends with “Choose your stories”, there and back', async ({ page }) => {
  await play(page, account());
  await page.goto('/');
  await expect(bar(page)).toContainText(KEY_STEP);
  await openQuests(page);
  await expect(quests(page).getByRole('link').last()).toHaveText('Choose your stories');
  const from = page.url();
  await press(choose(page));
  await expect(page).toHaveURL(/\/settings/);
  await expect(stories(page)).toBeInViewport();
  await expect(toggle(page, MORSE)).toBeChecked();
  await expect(toggle(page, ARABIC)).toBeChecked();
  await page.goBack();
  await expect(page).toHaveURL(from);
});

test('a double tap on a switch switches once, off and then on', async ({ page }) => {
  const server = account();
  await play(page, server);
  await page.goto('/settings');
  const morse = toggle(page, MORSE);
  await expect(morse).toBeChecked();
  await doublePress(page, morse, onPhone());
  await expect(morse).not.toBeChecked();
  expect(server.saves).toEqual([{ p_subject: 'morse', p_on: false }]);
  await doublePress(page, morse, onPhone());
  await expect(morse).toBeChecked();
  expect(server.saves).toEqual([
    { p_subject: 'morse', p_on: false },
    { p_subject: 'morse', p_on: true },
  ]);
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
for (const size of ['100', '225'])
  test(`at 320 px, root text ${size}%, the switches, the hall's button and the link are whole`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await play(page, account(['morse']));
    const enlarge = async () => {
      if (size !== '100')
        await page.addStyleTag({ content: `:root { font-size: ${size}% !important }` });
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

test('the Arena says it is opening while the choice of stories is still on its way', async ({
  page,
}) => {
  const server = account();
  server.slow = 4000;
  await play(page, server);
  await page.goto('/arena');
  await expect(page.locator('.place-wait--answer')).toHaveText('Opening the gates…');
  await expect(page.locator('.place-wait--answer')).toHaveCount(0, { timeout: 10_000 });
});

/** The hall's bar, opened by its link while the choice of stories is still on its way. */
async function early(page: Page, server: Account, story: Story) {
  let answer = () => {};
  server.gate = new Promise<void>((done) => (answer = done));
  await play(page, server);
  await page.goto(story.path);
  const chapter = page.locator('.hall-next__chapter');
  await expect(chapter).toBeVisible();
  const line = page.locator('.hall-next__line');
  const go = page.locator('.hall-next__go');
  // Nothing that asks for the player, seen or read out, and nothing to press.
  await expect(line).toBeHidden();
  await expect(go).toBeHidden();
  await expect(follow(page)).toHaveCount(0);
  await expect(offLine(page)).toHaveCount(0);
  return { answer, chapter, line, go, bar: page.locator('.hall-next') };
}

for (const story of [MORSE, ARABIC]) {
  test(`${story.hall} on a slow line, off: no next step flashes up before “${FOLLOW}”`, async ({
    page,
  }) => {
    const { answer, chapter, go } = await early(page, account([story.id]), story);
    await chapter.focus();
    answer();
    await expect(follow(page)).toBeVisible();
    await expect(offLine(page)).toBeVisible();
    await expect(go).toHaveCount(0);
    await expect(chapter).toBeFocused();
  });

  test(`${story.hall} on a slow line, on: the next step comes where the bar held its place`, async ({
    page,
  }) => {
    const { answer, chapter, line, go, bar } = await early(page, account(), story);
    await chapter.focus();
    const before = await box(bar);
    answer();
    await expect(line).toBeVisible();
    await expect(go).toBeVisible();
    expect(await box(bar)).toEqual(before);
    await expect(chapter).toBeFocused();
  });
}

test('a tap just before the choice arrives, and its second, don’t follow the story', async ({
  page,
}) => {
  const server = account(['morse']);
  const { answer, go } = await early(page, server, MORSE);
  // Where Go stands, and “Follow this story again” will: the bar’s right end.
  await page.exposeFunction('answerNow', answer);
  await page.evaluate(() => {
    const { answerNow } = window as unknown as { answerNow: () => void };
    addEventListener('click', () => answerNow(), { once: true });
  });
  await doublePress(page, go, onPhone(), { gap: 300 });
  await expect(follow(page)).toBeVisible();
  expect(server.saves).toEqual([]);
});

test('a choice that can’t be read leaves the hall’s bar as it was', async ({ page }) => {
  const server = account(['morse']);
  server.unread = true;
  await play(page, server);
  await page.goto(MORSE.path);
  await expect(page.locator('.hall-next__line')).toBeVisible();
  await expect(page.locator('.hall-next__go')).toBeVisible();
  await expect(follow(page)).toHaveCount(0);
});

// #1601: each hall’s subject, in a small line under its name. Written before the code.
const SUBJECT = (story: Story) => (story === MORSE ? 'Morse' : 'Arabic');
const other = (story: Story) => (story === MORSE ? ARABIC : MORSE);
const settingsRow = (page: Page, story: Story) =>
  page.locator('.settings__row', { has: toggle(page, story) });
const subjectLine = (page: Page, story: Story) =>
  settingsRow(page, story).getByText(SUBJECT(story), { exact: true });
/** Where the words themselves stand: a row's press layer is bigger than its words. */
const wordsAt = (row: Locator, words: string) =>
  row.evaluate((el, words) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.textContent?.trim() !== words) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const { top, bottom } = range.getBoundingClientRect();
      return { top, bottom };
    }
    throw new Error(`no “${words}” in the row`);
  }, words);

/** The switch is still named after the hall alone, and says its subject, on screen and aloud. */
async function says(page: Page, story: Story) {
  await expect(toggle(page, story)).toHaveAccessibleName(story.hall);
  await expect(toggle(page, story)).toHaveAccessibleDescription(
    new RegExp(`\\b${SUBJECT(story)}\\b`),
  );
  await expect(toggle(page, story)).not.toHaveAccessibleDescription(
    new RegExp(`\\b${SUBJECT(other(story))}\\b`),
  );
  await expect(subjectLine(page, story)).toBeVisible();
  const name = await wordsAt(settingsRow(page, story), story.hall);
  const line = await wordsAt(settingsRow(page, story), SUBJECT(story));
  expect(line.top, 'under the name').toBeGreaterThanOrEqual(name.bottom - 2);
}

test('under each hall’s name stands its subject, through off, on again and the last one on', async ({
  page,
}) => {
  const server = account();
  await play(page, server);
  await page.goto('/');
  await toSettings(page);
  await says(page, MORSE);
  await says(page, ARABIC);
  await flip(page, server, MORSE, false);
  await says(page, MORSE);
  await says(page, ARABIC);
  // The last one on says both its subject and why it stays.
  await expect(toggle(page, ARABIC)).toHaveAccessibleDescription(WHY);
  await flip(page, server, MORSE, true);
  await says(page, MORSE);
  await says(page, ARABIC);
  await expect(toggle(page, ARABIC)).not.toHaveAccessibleDescription(WHY);
  await toSquare(page);
  await toSettings(page);
  await says(page, MORSE);
  await says(page, ARABIC);
});

test('a save that fails keeps the subject beside what it says', async ({ page }) => {
  const server = account();
  server.save = 'fails';
  await play(page, server);
  await page.goto('/settings');
  await expect(toggle(page, MORSE)).toBeChecked();
  await press(toggle(page, MORSE));
  await expect(toggle(page, MORSE)).toHaveAccessibleDescription(COULDNT);
  await says(page, MORSE);
});

for (const [width, size] of [
  [320, '100'],
  [320, '225'],
  [375, '225'],
] as const)
  test(`at ${width} px, root text ${size}%, each subject is one whole line in its row`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 640 });
    await play(page, account(['morse']));
    await page.goto('/settings');
    await expect(stories(page)).toBeVisible();
    if (size !== '100')
      await page.addStyleTag({ content: `:root { font-size: ${size}% !important }` });
    await page.evaluate(() => document.fonts.ready);
    for (const story of [MORSE, ARABIC]) {
      await expect(subjectLine(page, story)).toBeVisible();
      await subjectLine(page, story).scrollIntoViewIfNeeded();
      await says(page, story);
      await expect(subjectLine(page, story)).toBeInViewport({ ratio: 1 });
      const [lines, spill] = await subjectLine(page, story).evaluate((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const tops = [...range.getClientRects()].map((r) => Math.round(r.top));
        return [new Set(tops).size, e.scrollWidth - e.clientWidth];
      });
      expect(lines).toBe(1);
      expect(spill).toBeLessThanOrEqual(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
