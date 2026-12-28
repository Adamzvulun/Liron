// The keeper sees what a player did and where they are (#1552; #1523's checks 1 to 4 and 9),
// played on a phone and a computer.
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { ACHIEVEMENTS } from '../../src/core/achievements/achievements.ts';
import { arabicSeed } from '../../src/subjects/arabic/road.ts';
import { morseSeed } from '../../src/subjects/morse/road.ts';
import { expect, fadesDone, pastDoubleTap, test } from './fixtures.ts';
import { listed, markLive, playerHistory } from './keeper.ts';

// West of UTC, so a day read as a moment would show as the day before.
test.use({ timezoneId: 'America/Los_Angeles' });

const SCREEN = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } };

test.beforeEach(async ({ page }, info) => {
  await page.setViewportSize(info.project.name === 'phone' ? SCREEN.phone : SCREEN.desktop);
});

type History = Omit<ReturnType<typeof playerHistory>, 'events' | 'played'> & {
  played: Partial<Record<string, string>>;
  events: { day: string; kind: string; what: string; key: string | null }[];
};
type Asked = { p_id: string; p_limit: number };
type Row = { subject_id: string; state: unknown; last_day: string };

const NOA = '22222222-2222-2222-2222-222222222222';
const SAMI = '33333333-3333-3333-3333-333333333333';
const player = (id: string, name: string, last_day: string | null = '2027-03-04') => ({
  id,
  name,
  email: `${name.toLowerCase()}@example.com`,
  created_at: '2026-10-01T10:00:00Z',
  last_day,
  level: 3,
  gold: 5,
  gems: 1,
  banned: false,
});

/** Both stories begun: Morse last played Mar 2, Arabic Mar 4. */
const IN_BOTH: Row[] = [
  { subject_id: 'morse', state: morseSeed(9), last_day: '2027-03-02' },
  { subject_id: 'arabic', state: arabicSeed(12), last_day: '2027-03-04' },
];
const STORY = {
  morse: /Morse|Silent Beacon|Signal Tower/,
  arabic: /Arabic|Long Road In|Caravanserai/,
};

/** The made-up database. `answer` replaces what the history call does. */
const keeper = async (
  page: Page,
  {
    history = playerHistory() as History,
    roads = IN_BOTH,
    answer,
  }: {
    history?: History;
    roads?: Row[];
    answer?: (route: Route, asked: Asked) => Promise<unknown>;
  } = {},
) => {
  await listed(page, true);
  const asked: Asked[] = [];
  for (const [fn, json] of Object.entries({
    admin_requests: [],
    admin_players: [player(NOA, 'Noa'), player(SAMI, 'Sami')],
    admin_player_progress: roads,
  }))
    await page.route(`**/rest/v1/rpc/${fn}`, (route) => route.fulfill({ json }));
  await page.route('**/rest/v1/rpc/admin_player_history', (route) => {
    const body = route.request().postDataJSON() as Asked;
    asked.push(body);
    return answer ? answer(route, body) : route.fulfill({ json: history });
  });
  return asked;
};

const room = (page: Page) => page.getByRole('dialog', { name: 'Keeper’s room' });
const people = (page: Page) => room(page).getByRole('tabpanel', { name: 'People' });
const inList = (page: Page, name: string) =>
  people(page)
    .getByRole('button', { name: new RegExp(`^${name}\\b`) })
    .filter({ visible: true });
const nameOf = (page: Page, name: string) =>
  people(page).getByRole('heading', { name, exact: true });
const wayBack = (page: Page) => room(page).getByRole('button', { name: '‹ People' });
const section = (page: Page, name: string) =>
  people(page).getByRole('heading', { level: 3, name, exact: true });
const showMore = (page: Page) => people(page).getByRole('button', { name: 'Show more' });
const charts = (page: Page) => people(page).getByRole('group', { name: /arrow keys read a day/ });
const chart = (page: Page, title: 'Minutes' | 'XP') =>
  people(page)
    .getByRole('figure')
    .filter({ has: page.getByRole('group', { name: new RegExp(`^${title}\\b`) }) });

/** The words of one section of the player's page: from its heading to the next one's. */
const under = (page: Page, from: string, to: string) =>
  section(page, from).evaluate((start, to) => {
    const end = [...(start.closest('[role="tabpanel"]')?.querySelectorAll('h3') ?? [])].find(
      (h) => h.textContent === to,
    );
    if (!end) return `(no heading “${to}”)`;
    const range = document.createRange();
    range.setStartAfter(start);
    range.setEndBefore(end);
    return range.toString();
  }, to);
const whereText = (page: Page) => under(page, 'Where they are', 'History');
const historyText = (page: Page) => under(page, 'History', 'Numbers');
const numbersText = (page: Page) => under(page, 'Numbers', 'Roads');

const open = async (page: Page, name = 'Noa') => {
  await inList(page, name).click();
  await expect(nameOf(page, name)).toBeFocused();
};
const toPeople = async (page: Page) => {
  await page.goto('/admin');
  await room(page).getByRole('tab', { name: 'People' }).click();
};
const openNoa = async (page: Page) => {
  await toPeople(page);
  await open(page);
};

/** A keyboard press. The app ignores one hard on the heels of the last (#1194). */
const enter = async (page: Page) => {
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
};

const axeClean = async (page: Page) => {
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
};

/** A promise and the button that keeps it. */
const held = () => {
  let release = () => {};
  const until = new Promise<void>((done) => (release = done));
  return { until, release };
};

/** The step the player’s own hall says is next to walk. */
const stepInHall = async (page: Page, hall: string) => {
  await page.goto(hall);
  await page.getByRole('button', { name: /^Chapter \d/ }).click();
  await page.getByRole('button', { name: /your journey/ }).click();
  const journey = page.getByRole('region', { name: 'Your journey' });
  const step =
    (await journey.locator('[aria-current="step"] .road-next__title').textContent()) ?? '';
  expect(step.length).toBeGreaterThan(0);
  return step;
};
test('a player’s page: where they are, the month by keyboard, the history and the numbers', async ({
  page,
}) => {
  const history = playerHistory() as History;
  history.events.push({ day: '2027-02-04', kind: 'keeper', what: 'polished_lantern', key: null });
  const asked = await keeper(page, { history });
  // The same two states, read as the player.
  await page.route('**/rest/v1/subject_progress*', (route) => {
    const id = new URL(route.request().url()).searchParams.get('subject_id')?.replace(/^eq\./, '');
    const rows = IN_BOTH.filter((r) => !id || r.subject_id === id).map((r) => ({
      ...r,
      xp: 0,
      minutes: 0,
    }));
    const single = route.request().headers()['accept']?.includes('vnd.pgrst.object');
    return route.fulfill({ json: single ? rows[0] : rows });
  });
  const morse = await stepInHall(page, '/signal-tower');
  const arabic = await stepInHall(page, '/caravanserai');

  await openNoa(page);
  await expect(section(page, 'Where they are')).toBeVisible();
  const line = (story: RegExp, step: string, day: string, not: string) =>
    people(page)
      .locator('*')
      .filter({ hasText: story })
      .filter({ hasText: step })
      .filter({ hasText: `last played ${day}` })
      .filter({ hasNotText: not })
      .last();
  await expect(line(STORY.morse, morse, 'Mar 2, 2027', 'Mar 4, 2027')).toBeVisible();
  await expect(line(STORY.arabic, arabic, 'Mar 4, 2027', 'Mar 2, 2027')).toBeVisible();
  // The new sections stand in their order, above Roads and the actions.
  await expect(people(page).getByRole('heading', { level: 3 })).toContainText([
    'Where they are',
    'History',
    'Numbers',
    'Roads',
    'Things you can do',
  ]);
  await expect(charts(page)).toHaveCount(2);
  expect(asked).toEqual([{ p_id: NOA, p_limit: 20 }]);
  for (const [title, key] of [
    ['Minutes', 'minutes'],
    ['XP', 'xp'],
  ] as const) {
    const figure = chart(page, title);
    const at = (i: number, day: string) =>
      expect(figure.getByRole('status')).toContainText(
        new RegExp(`${day}: ${history.days.at(i)?.[key]}(?!\\d)`),
      );
    await figure.getByRole('group').focus();
    await at(-1, 'Mar 4');
    await page.keyboard.press('ArrowLeft');
    await at(-2, 'Mar 3');
    await page.keyboard.press('Home');
    await at(0, 'Feb 3');
    await page.keyboard.press('ArrowRight');
    await at(1, 'Feb 4');
    await page.keyboard.press('End');
    await at(-1, 'Mar 4');
    // These days are the player’s own, not UTC’s.
    await expect(figure.getByRole('img')).toHaveAccessibleName(/last 30 /);
    await expect(figure.getByRole('img')).not.toHaveAccessibleName(/UTC/);
    const table = people(page).getByRole('table', { name: title, exact: true });
    await expect(table.getByRole('rowheader')).toHaveText(history.days.map((d) => d.day));
    await expect(table.getByRole('cell')).toHaveText(history.days.map((d) => String(d[key])));
  }
  await expect(section(page, 'History')).toBeVisible();
  await expect.poll(() => historyText(page)).toContain('Earned the achievement “First Light”');
  const text = await historyText(page);
  const day = (month: 'Feb' | 'Mar', d: number) =>
    new RegExp(`${month === 'Feb' ? 'Feb(ruary)?' : 'Mar(ch)?'} ${d}, 2027`);
  // Each day's date, then its event, before the next older day's.
  const inOrder: RegExp[] = [
    day('Mar', 4),
    /chapter 3 trial passed/,
    day('Mar', 3),
    /Earned the achievement “First Light”/,
    day('Mar', 2),
    /You gave 50 gold, 1 gem: Well done/,
    day('Mar', 1),
    /Finished a day.s three contracts/,
    day('Feb', 27),
    /Reached a 7-day streak/,
    day('Feb', 20),
    /First milestone check/,
    day('Feb', 15),
    /You reset their Arabic progress/,
    day('Feb', 12),
    /You switched their access on/,
    day('Feb', 11),
    /You switched their access off/,
    day('Feb', 5),
    /You closed a message from them/,
    day('Feb', 4),
    /polished_lantern/,
  ];
  let from = 0;
  for (const words of inOrder) {
    const at = text.slice(from).search(words);
    expect(at, `${words} comes next in the list`).toBeGreaterThanOrEqual(0);
    from += at + 1;
  }
  expect(text).toMatch(new RegExp(`(${STORY.arabic.source})[^]{0,30}chapter 3 trial passed`));
  expect(text).not.toMatch(
    /first-light|arabic:\d|reset_progress|close_message|unban|\d{4}-\d\d-\d\d:\d/,
  );
  await expect(section(page, 'Numbers')).toBeVisible();
  await expect.poll(() => numbersText(page)).toMatch(/Streak\s*3(?!\d)/);
  const numbers = await numbersText(page);
  expect(numbers).toMatch(/Days played\s*41(?!\d)/);
  expect(numbers).toMatch(/Minutes in all\s*612(?!\d)/);
  expect(numbers).toMatch(new RegExp(`Achievements earned\\s*5 of ${ACHIEVEMENTS.length}(?!\\d)`));
  expect(numbers).toMatch(/Daily goal met\s*9 of the last 30 days/);
  await axeClean(page);
});

/** 45 gifts, newest first; “note 01” is the newest. */
const GIFTS = Array.from({ length: 45 }, (_, i) => ({
  day: new Date(Date.UTC(2027, 2, 4 - i)).toISOString().slice(0, 10),
  kind: 'keeper',
  what: 'gift',
  key: `1 gold, 0 gems: note ${String(i + 1).padStart(2, '0')}`,
}));
const upTo = (limit: number) => ({
  ...playerHistory(),
  events: GIFTS.slice(0, limit),
  more: GIFTS.length > limit,
});
const note = (page: Page, n: number) =>
  people(page).getByText(new RegExp(`note ${String(n).padStart(2, '0')}(?!\\d)`));
const liveWords = (page: Page) =>
  page
    .locator('[data-was-there]')
    .allTextContents()
    .then((all) => all.join('|'));
test('“Show more” by keyboard: 40 then 60, focus stays, new rows are said, and it goes at the end', async ({
  page,
}) => {
  const asked = await keeper(page, {
    answer: (route, { p_limit }) => route.fulfill({ json: upTo(p_limit) }),
  });
  await openNoa(page);
  await expect(note(page, 20)).toBeVisible();
  await expect(note(page, 21)).toHaveCount(0);

  await markLive(page);
  const before = await liveWords(page);
  await showMore(page).focus();
  await enter(page);
  await expect(note(page, 40)).toBeVisible();
  await expect(note(page, 41)).toHaveCount(0);
  await expect(note(page, 1)).toHaveCount(1);
  await expect(showMore(page)).toBeFocused();
  await expect.poll(() => liveWords(page), 'the new rows are announced').not.toBe(before);

  await enter(page);
  await expect(note(page, 45)).toBeVisible();
  await expect(showMore(page)).toHaveCount(0);
  await expect(note(page, 1)).toHaveCount(1);
  // The button is gone: the keyboard is still in the room.
  await expect
    .poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')))
    .toBe(true);
  expect(asked.map((a) => a.p_limit)).toEqual([20, 40, 60]);
});

const loading = (page: Page) =>
  people(page).getByRole('status').filter({ hasText: 'Loading their history…' });
const rest = async (page: Page) => {
  // The rest of the player's page does not wait for the history, or go down with it.
  await expect(people(page).getByRole('progressbar', { name: 'Morse road' })).toBeVisible();
  await expect(section(page, 'Where they are')).toBeVisible();
  // The steps are there; a day would have to come from the history, which isn't.
  await expect.poll(() => whereText(page)).toMatch(/Arabic road(?!Not started)\S/);
  expect(await whereText(page)).not.toContain('last played');
  await expect(people(page).getByRole('region', { name: 'Give gold or gems' })).toBeVisible();
  await expect(people(page).getByRole('button', { name: 'Delete account' })).toBeVisible();
};
test('a history that fails says so, and the roads and actions still work', async ({ page }) => {
  await keeper(page, {
    answer: (route) => route.fulfill({ status: 500, json: { message: 'boom' } }),
  });
  await openNoa(page);
  await expect(people(page).getByRole('alert').filter({ hasText: 'history' })).toHaveText(
    'Couldn’t load this player’s history.',
  );
  await rest(page);
  await expect(loading(page)).toHaveCount(0);
  await expect(charts(page)).toHaveCount(0);
  await expect(people(page).getByText(/Hasn’t played yet|Nothing reached yet/)).toHaveCount(0);
  await people(page).getByRole('button', { name: 'Reset Morse road' }).click();
  await expect(people(page).getByRole('button', { name: 'Keep' })).toBeFocused();
});

test('a slow answer for one player never shows on another’s page', async ({ page }) => {
  const noa = held();
  let sami = held();
  const of = (words: string) => ({
    ...playerHistory(),
    events: [{ day: '2027-03-04', kind: 'keeper', what: 'gift', key: `1 gold, 0 gems: ${words}` }],
    more: false,
  });
  sami.release();
  await keeper(page, {
    answer: async (route, { p_id }) => {
      await (p_id === NOA ? noa : sami).until;
      await route.fulfill({ json: of(p_id === NOA ? 'for Noa' : 'for Sami') });
    },
  });
  // Noa's is still on its way when Sami is opened.
  await openNoa(page);
  await expect(loading(page)).toBeVisible();
  await wayBack(page).click();
  await pastDoubleTap(page);
  await open(page, 'Sami');
  await expect(people(page).getByText(/for Sami/)).toBeVisible();
  const late = page.waitForResponse(
    (r) => r.url().includes('admin_player_history') && !!r.request().postData()?.includes(NOA),
  );
  noa.release();
  await (await late).finished();
  await page.waitForTimeout(500);
  await expect(people(page).getByText(/for Sami/)).toBeVisible();
  await expect(people(page).getByText(/for Noa/)).toHaveCount(0);
  // And the other way: while Sami's is slow, Noa's doesn't stand under Sami's name.
  await wayBack(page).click();
  await pastDoubleTap(page);
  await open(page);
  await expect(people(page).getByText(/for Noa/)).toBeVisible();
  sami = held();
  await wayBack(page).click();
  await pastDoubleTap(page);
  await open(page, 'Sami');
  await expect(section(page, 'History')).toBeVisible();
  await expect(people(page).getByText(/for Noa/)).toHaveCount(0);
  sami.release();
  await expect(people(page).getByText(/for Sami/)).toBeVisible();
});
