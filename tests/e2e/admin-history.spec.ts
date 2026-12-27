// The keeper sees what a player did and where they are (#1552; #1523's checks 1 to 4 and 9),
// played on a phone and a computer.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import { ACHIEVEMENTS } from '../../src/core/achievements/achievements.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import { MORSE_ROAD, morseSeed } from '../../src/subjects/morse/road.ts';
import { expect, fadesDone, pastDoubleTap, test } from './fixtures.ts';
import { listed, markLive, noHistory, playerHistory, thirtyDays } from './keeper.ts';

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

// ---------------------------------------------------------------------------------------------
// Where they are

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

test('“Where they are” names the step the player’s own hall shows, and the day, per story', async ({
  page,
}) => {
  await keeper(page);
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
});

test('a finished story says Finished, and one never begun says Not started with no day', async ({
  page,
}) => {
  await keeper(page, {
    roads: [{ subject_id: 'morse', state: morseSeed(MORSE_ROAD.length), last_day: '2027-03-02' }],
  });
  await openNoa(page);
  await expect(section(page, 'Where they are')).toBeVisible();
  await expect.poll(() => whereText(page)).toMatch(/Finished[^]*last played Mar 2, 2027/);
  const where = await whereText(page);
  expect(where).toContain('Not started');
  expect(where.match(/last played/g)).toHaveLength(1);
  expect(where).not.toContain(String(MORSE_ROAD[0]?.title));
  expect(where).not.toContain(String(ARABIC_ROAD[0]?.title));
});

test('when the roads can’t be loaded, “Where they are” does not claim Not started', async ({
  page,
}) => {
  await keeper(page);
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) =>
    route.fulfill({ status: 500, json: { message: 'boom' } }),
  );
  await openNoa(page);
  await expect(chart(page, 'Minutes')).toBeVisible();
  const where = await whereText(page);
  expect(where).not.toMatch(/Not started|Finished|last played/);
  expect(where).toMatch(/Couldn.t/);
});

// ---------------------------------------------------------------------------------------------
// The month, the list and the numbers

test('the two charts’ days, minutes and XP are the answer’s, by arrow keys and hidden table', async ({
  page,
}) => {
  const history = playerHistory();
  const asked = await keeper(page, { history });
  await openNoa(page);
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
  await axeClean(page);
});

test('trials, achievements and what the keeper did stand on their days, newest first, in words', async ({
  page,
}) => {
  const history = playerHistory() as History;
  history.events.push({ day: '2027-02-04', kind: 'keeper', what: 'polished_lantern', key: null });
  await keeper(page, { history });
  await openNoa(page);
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
});

test('the numbers are the answer’s', async ({ page }) => {
  await keeper(page);
  await openNoa(page);
  await expect(section(page, 'Numbers')).toBeVisible();
  await expect.poll(() => numbersText(page)).toMatch(/Streak\s*3(?!\d)/);
  const text = await numbersText(page);
  expect(text).toMatch(/Days played\s*41(?!\d)/);
  expect(text).toMatch(/Minutes in all\s*612(?!\d)/);
  expect(text).toMatch(new RegExp(`Achievements earned\\s*5 of ${ACHIEVEMENTS.length}(?!\\d)`));
  expect(text).toMatch(/Daily goal met\s*9 of the last 30 days/);
});

test('back to People and in again, by the page’s way and the browser’s, shows it again', async ({
  page,
}) => {
  await keeper(page);
  await openNoa(page);
  await expect(charts(page)).toHaveCount(2);
  await wayBack(page).click();
  await expect(inList(page, 'Noa')).toBeFocused();
  await expect(section(page, 'History')).toHaveCount(0);
  await pastDoubleTap(page);
  await open(page);
  await expect(charts(page)).toHaveCount(2);
  await page.goBack();
  await expect(inList(page, 'Noa')).toBeVisible();
  await page.goForward();
  await expect(nameOf(page, 'Noa')).toBeVisible();
  await expect(charts(page)).toHaveCount(2);
  await expect.poll(() => historyText(page)).toContain('Earned the achievement “First Light”');
});

// ---------------------------------------------------------------------------------------------
// “Show more”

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

test('“Show more” pressed twice while it waits asks once', async ({ page }) => {
  const slow = held();
  const asked = await keeper(page, {
    answer: async (route, { p_limit }) => {
      if (p_limit > 20) await slow.until;
      await route.fulfill({ json: upTo(p_limit) });
    },
  });
  await openNoa(page);
  await expect(showMore(page)).toBeVisible();
  await showMore(page).focus();
  await enter(page);
  await expect.poll(() => asked.length).toBe(2);
  await enter(page);
  await pastDoubleTap(page);
  // What was shown stays while it waits.
  await expect(note(page, 20)).toBeVisible();
  slow.release();
  await expect(note(page, 40)).toBeVisible();
  expect(asked.map((a) => a.p_limit)).toEqual([20, 40]);
});

test('a “Show more” that fails keeps what was shown, says so, and works on a second try', async ({
  page,
}) => {
  let fail = true;
  await keeper(page, {
    answer: (route, { p_limit }) => {
      if (p_limit > 20 && fail) {
        fail = false;
        return route.fulfill({ status: 500, json: { message: 'boom' } });
      }
      return route.fulfill({ json: upTo(p_limit) });
    },
  });
  await openNoa(page);
  await expect(showMore(page)).toBeVisible();
  await showMore(page).focus();
  await enter(page);
  const said = people(page)
    .getByRole('alert')
    .or(people(page).getByRole('status'))
    .filter({ hasText: /Couldn.t/ });
  await expect(said).toBeVisible();
  await expect(note(page, 1)).toBeVisible();
  await expect(note(page, 20)).toBeVisible();
  await expect(charts(page)).toHaveCount(2);
  await expect(showMore(page)).toBeFocused();
  await enter(page);
  await expect(note(page, 40)).toBeVisible();
  await expect(said).toHaveCount(0);
});

test('a “Show more” that fails twice takes its words away and says them again', async ({
  page,
}) => {
  const second = held();
  let tries = 0;
  await keeper(page, {
    answer: async (route, { p_limit }) => {
      if (p_limit === 20) return route.fulfill({ json: upTo(p_limit) });
      if (++tries === 2) await second.until;
      return route.fulfill({ status: 500, json: { message: 'boom' } });
    },
  });
  await openNoa(page);
  const said = people(page).getByRole('alert').filter({ hasText: 'history' });
  await showMore(page).focus();
  await enter(page);
  await expect(said).toBeVisible();
  await enter(page);
  await expect.poll(() => tries).toBe(2);
  await expect(said).toHaveCount(0);
  await expect(note(page, 20)).toBeVisible();
  second.release();
  await expect(said).toBeVisible();
});

// ---------------------------------------------------------------------------------------------
// Nothing to show

test('a player who never played gets plain words and no chart', async ({ page }) => {
  await keeper(page, { history: noHistory() as History, roads: [] });
  await openNoa(page);
  await expect(people(page).getByText('Hasn’t played yet.')).toBeVisible();
  await expect(people(page).getByText('Nothing reached yet.')).toBeVisible();
  await expect(charts(page)).toHaveCount(0);
  await expect(people(page).getByRole('table', { name: /^(Minutes|XP)$/ })).toHaveCount(0);
  await expect(showMore(page)).toHaveCount(0);
  expect((await whereText(page)).match(/Not started/g)).toHaveLength(2);
  expect(await numbersText(page)).toMatch(/Days played\s*0(?!\d)/);
  await axeClean(page);
});

test('a gift to a player who never played is listed all the same', async ({ page }) => {
  await keeper(page, {
    history: {
      ...noHistory(),
      events: [
        { day: '2027-03-02', kind: 'keeper', what: 'gift', key: '50 gold, 2 gems: Welcome' },
      ],
    },
    roads: [],
  });
  await openNoa(page);
  await expect(people(page).getByText('Hasn’t played yet.')).toBeVisible();
  await expect(people(page).getByText(/You gave 50 gold, 2 gems: Welcome/)).toBeVisible();
  await expect(people(page).getByText('Nothing reached yet.')).toHaveCount(0);
});

test('a player who played long ago: “Nothing in the last 30 days.”, and the old list', async ({
  page,
}) => {
  await keeper(page, {
    history: {
      ...playerHistory(),
      days: thirtyDays(() => ({ minutes: 0, xp: 0 })),
      streak: 0,
      goal_days: 0,
      events: [{ day: '2026-11-01', kind: 'chest', what: 'trial', key: 'morse:1' }],
      more: false,
    },
  });
  await openNoa(page);
  await expect(people(page).getByText('Nothing in the last 30 days.')).toBeVisible();
  await expect(people(page).getByText('Hasn’t played yet.')).toHaveCount(0);
  await expect(charts(page)).toHaveCount(0);
  await expect(people(page).getByText(/chapter 1 trial passed/)).toBeVisible();
  expect(await numbersText(page)).toMatch(/Days played\s*41(?!\d)/);
});

// ---------------------------------------------------------------------------------------------
// Waiting and failing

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

test('while the history loads it says so, and the roads and actions are there', async ({
  page,
}) => {
  const slow = held();
  await keeper(page, {
    answer: async (route) => {
      await slow.until;
      await route.fulfill({ json: playerHistory() });
    },
  });
  await openNoa(page);
  await expect(loading(page)).toBeVisible();
  await rest(page);
  await expect(charts(page)).toHaveCount(0);
  await expect(people(page).getByText('Hasn’t played yet.')).toHaveCount(0);
  slow.release();
  await expect(charts(page)).toHaveCount(2);
  await expect(loading(page)).toHaveCount(0);
});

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

test('after a gift its entry is there without a reload, and the keyboard stays on Give', async ({
  page,
}) => {
  const history: History = playerHistory();
  await keeper(page, { history });
  let roadsAsked = 0;
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) =>
    ++roadsAsked === 1
      ? route.fulfill({ json: IN_BOTH })
      : route.fulfill({ status: 500, json: { message: 'boom' } }),
  );
  await page.route('**/rest/v1/rpc/admin_gift', (route) => {
    history.events.unshift({
      day: '2027-03-04',
      kind: 'keeper',
      what: 'gift',
      key: '100 gold, 0 gems: lost a day',
    });
    return route.fulfill({ json: null });
  });
  await openNoa(page);
  await expect(charts(page)).toHaveCount(2);
  await expect(people(page).getByText(/lost a day/)).toHaveCount(0);
  await page.evaluate(() => document.body.setAttribute('data-same-page', ''));
  const card = people(page).getByRole('region', { name: 'Give gold or gems' });
  await card.getByLabel(/^Gold/).fill('100');
  await card.getByLabel(/^Why/).fill('lost a day');
  const give = card.getByRole('button', { name: 'Give' });
  await give.focus();
  await enter(page);
  await expect(card.getByText('Gave 100 gold.')).toBeVisible();
  await expect(people(page).getByText(/You gave 100 gold.*lost a day/)).toHaveCount(1);
  await expect(give).toBeFocused();
  await expect(page.locator('body[data-same-page]')).toHaveCount(1);
  // The roads were asked again and failed: what was shown stays.
  await expect.poll(() => roadsAsked).toBe(2);
  await page.waitForTimeout(300);
  await expect(people(page).getByRole('progressbar', { name: 'Morse road' })).toBeVisible();
  await expect(people(page).getByText('Couldn’t load this player’s roads.')).toHaveCount(0);
  await expect(staleRoads(page)).toHaveText(STALE);
});

test('after a reset, the list, the step and the roads are new, and it isn’t called played', async ({
  page,
}) => {
  const history: History = playerHistory();
  history.events = [];
  history.more = false;
  const roads = IN_BOTH.map((r) => ({ ...r }));
  const asked = await keeper(page, { history, roads });
  await page.route('**/rest/v1/rpc/admin_reset_progress', (route) => {
    const did = { day: '2027-03-04', kind: 'keeper', what: 'reset_progress', key: 'arabic' };
    history.events.unshift(did);
    delete history.played.arabic;
    (roads[1] as Row).state = {};
    return route.fulfill({ json: null });
  });
  await openNoa(page);
  await expect(charts(page)).toHaveCount(2);
  await expect.poll(() => whereText(page)).toContain('last played Mar 4, 2027');
  await people(page).getByRole('button', { name: 'Reset Arabic road' }).click();
  await pastDoubleTap(page);
  await people(page).getByRole('button', { name: 'Yes, reset' }).click();
  await expect(people(page).getByText('You reset their Arabic progress')).toBeVisible();
  await expect.poll(() => whereText(page)).not.toContain('Mar 4, 2027');
  await expect.poll(() => whereText(page)).toContain(String(ARABIC_ROAD[0]?.title));
  expect(await whereText(page)).toContain('last played Mar 2, 2027');
  await expect(people(page).getByRole('button', { name: 'Reset Arabic road' })).toBeFocused();
  expect(asked.map((a) => a.p_limit)).toEqual([20, 20]);
});

test('an older answer for the same player, arriving late, doesn’t take the newer one’s place', async ({
  page,
}) => {
  const first = held();
  let calls = 0;
  const of = (words: string) => ({
    ...playerHistory(),
    events: [{ day: '2027-03-04', kind: 'keeper', what: 'gift', key: `1 gold, 0 gems: ${words}` }],
    more: false,
  });
  await keeper(page, {
    answer: async (route) => {
      const n = ++calls;
      if (n === 1) await first.until;
      await route.fulfill({ json: of(n === 1 ? 'before the gift' : 'after the gift') });
    },
  });
  await page.route('**/rest/v1/rpc/admin_gift', (route) => route.fulfill({ json: null }));
  await openNoa(page);
  await expect(loading(page)).toBeVisible();
  const card = people(page).getByRole('region', { name: 'Give gold or gems' });
  await card.getByLabel(/^Gold/).fill('1');
  await card.getByLabel(/^Why/).fill('after the gift');
  await pastDoubleTap(page);
  await card.getByRole('button', { name: 'Give' }).click();
  await expect(people(page).getByText(/You gave 1 gold: after the gift/)).toBeVisible();
  const late = page.waitForResponse((r) => r.url().includes('admin_player_history'));
  first.release();
  await (await late).finished();
  await page.waitForTimeout(500);
  await expect(people(page).getByText(/You gave 1 gold: after the gift/)).toBeVisible();
  await expect(people(page).getByText(/before the gift/)).toHaveCount(0);
});

const switchOff = async (page: Page) => {
  await pastDoubleTap(page);
  await people(page).getByRole('button', { name: 'Switch off' }).click();
  await pastDoubleTap(page);
  await people(page).getByRole('button', { name: 'Yes, switch off' }).click();
};

test('after access is switched off, the list says so without a reload', async ({ page }) => {
  const history: History = playerHistory();
  history.events = [];
  history.more = false;
  const asked = await keeper(page, { history });
  await page.route('**/api/admin', (route) => {
    history.events.unshift({ day: '2027-03-04', kind: 'keeper', what: 'ban', key: null });
    return route.fulfill({ json: { ok: true } });
  });
  await openNoa(page);
  await expect(charts(page)).toHaveCount(2);
  await switchOff(page);
  await expect(people(page).getByText('You switched their access off')).toBeVisible();
  expect(asked.map((a) => a.p_limit)).toEqual([20, 20]);
});

for (const [how, fails] of [
  ['fails', (route: Route) => route.fulfill({ status: 500, json: { error: 'failed' } })],
  ['gets no answer', (route: Route) => route.abort()],
] as const)
  test(`an access switch that ${how} asks for the history again`, async ({ page }) => {
    const asked = await keeper(page);
    await page.route('**/api/admin', fails);
    await openNoa(page);
    await expect(charts(page)).toHaveCount(2);
    await switchOff(page);
    await expect.poll(() => asked.length).toBe(2);
  });

test('a reset whose new history fails shows the new step with no old day', async ({ page }) => {
  let reset = false;
  await keeper(page, {
    answer: (route) =>
      reset
        ? route.fulfill({ status: 500, json: { message: 'boom' } })
        : route.fulfill({ json: playerHistory() }),
  });
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) =>
    route.fulfill({
      json: reset
        ? IN_BOTH.map((r) => (r.subject_id === 'arabic' ? { ...r, state: {} } : r))
        : IN_BOTH,
    }),
  );
  await page.route('**/rest/v1/rpc/admin_reset_progress', (route) => {
    reset = true;
    return route.fulfill({ json: null });
  });
  await openNoa(page);
  await expect.poll(() => whereText(page)).toContain('last played Mar 4, 2027');
  await people(page).getByRole('button', { name: 'Reset Arabic road' }).click();
  await pastDoubleTap(page);
  await people(page).getByRole('button', { name: 'Yes, reset' }).click();
  await expect(people(page).getByRole('alert').filter({ hasText: 'history' })).toBeVisible();
  await expect.poll(() => whereText(page)).toContain(String(ARABIC_ROAD[0]?.title));
  expect(await whereText(page)).not.toContain('last played');
  await expect(charts(page)).toHaveCount(2);
});

const STALE = 'Couldn’t load the roads again. These may be out of date.';
const staleRoads = (page: Page) => people(page).getByRole('alert').filter({ hasText: 'roads' });
/** The roads answer, except for the second ask. */
const secondRoadsFails = async (page: Page) => {
  let asks = 0;
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) =>
    ++asks === 2
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fulfill({ json: IN_BOTH }),
  );
};
const bar = (page: Page) => people(page).getByRole('progressbar', { name: 'Morse road' });

test('roads that fail to load after a reset stay, and say they may be out of date', async ({
  page,
}) => {
  await keeper(page);
  await secondRoadsFails(page);
  await page.route('**/rest/v1/rpc/admin_reset_progress', (route) => route.fulfill({ json: null }));
  await openNoa(page);
  await expect(bar(page)).toBeVisible();
  await expect(staleRoads(page)).toHaveCount(0);
  await people(page).getByRole('button', { name: 'Reset Arabic road' }).click();
  await pastDoubleTap(page);
  await people(page).getByRole('button', { name: 'Yes, reset' }).click();
  await expect(staleRoads(page)).toHaveText(STALE);
  await expect(bar(page)).toBeVisible();
  // “Where they are” shows the steps kept, and says nothing of its own.
  expect(await whereText(page)).not.toMatch(/Couldn.t/);
});

test('roads that fail on reopening a player say so, until they load', async ({ page }) => {
  await keeper(page);
  await secondRoadsFails(page);
  await openNoa(page);
  await expect(bar(page)).toBeVisible();
  const again = async () => {
    await wayBack(page).click();
    await pastDoubleTap(page);
    await open(page);
  };
  await again();
  await expect(staleRoads(page)).toHaveText(STALE);
  await expect(bar(page)).toBeVisible();
  await again();
  await expect(staleRoads(page)).toHaveCount(0);
  await expect(bar(page)).toBeVisible();
});

test('a deleted player’s history isn’t asked for again', async ({ page }) => {
  const asked = await keeper(page);
  await page.route('**/api/admin', (route) => route.fulfill({ json: { ok: true } }));
  await openNoa(page);
  await expect(charts(page)).toHaveCount(2);
  await people(page).getByRole('button', { name: 'Delete account' }).click();
  await people(page)
    .getByLabel(/^Delete this account/)
    .fill('Noa');
  await pastDoubleTap(page);
  await people(page).getByRole('button', { name: 'Yes, delete' }).click();
  await expect(people(page).getByText('Deleted Noa.')).toBeVisible();
  await page.waitForTimeout(500);
  expect(asked).toHaveLength(1);
});

// ---------------------------------------------------------------------------------------------
// A phone, the keyboard only, 200% text

const dragged = (of: Locator) => of.evaluate((el) => el.scrollWidth - el.clientWidth);

/** Words of anything that sticks out of the screen, or out of its own button. */
const cutOff = (page: Page) =>
  people(page).evaluate((panel) =>
    [...panel.querySelectorAll<HTMLElement>('*')]
      .filter(
        (el) =>
          !el.closest('.visually-hidden') &&
          el.clientWidth > 1 &&
          (el.getBoundingClientRect().right > innerWidth + 1 ||
            (el.matches('button') && el.scrollWidth > el.clientWidth)),
      )
      .map((el) => el.textContent?.slice(0, 60)),
  );

const tabTo = async (page: Page, to: Locator) => {
  for (let i = 0; i < 40; i++) {
    if (await to.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(to).toBeFocused();
};

for (const width of [320, 390])
  test(`at ${width} px and 200% text, by keyboard alone, nothing is cut or slides`, async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width, height: 700 });
    const long = 'Pneumonoultramicroscopicsilicovolcanoconiosisandmorewithoutasinglebreak';
    await keeper(page, {
      answer: (route, { p_limit }) =>
        route.fulfill({
          json: {
            ...upTo(p_limit),
            minutes: 125000,
            days_played: 1284,
            days: thirtyDays((i) => ({ minutes: 900 + i, xp: 12000 + i })),
            events: [
              { day: '2027-03-04', kind: 'keeper', what: 'gift', key: `50 gold, 1 gems: ${long}` },
              ...playerHistory().events,
              ...GIFTS.slice(0, p_limit > 20 ? 21 : 9),
            ],
            more: p_limit <= 20,
          },
        }),
    });
    await page.goto('/admin');
    await expect(room(page).getByRole('tab')).toHaveCount(4);
    // The root is 112.5% of the browser's size, so twice that is 225%.
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await room(page).getByRole('tab', { name: 'Home' }).focus();
    await page.keyboard.press('ArrowRight');
    await inList(page, 'Noa').focus();
    await enter(page);
    await expect(nameOf(page, 'Noa')).toBeFocused();
    await expect(charts(page)).toHaveCount(2);
    const holds = async () => {
      await expect.poll(() => dragged(people(page))).toBeLessThanOrEqual(0);
      await expect.poll(() => dragged(room(page))).toBeLessThanOrEqual(0);
      expect(await cutOff(page)).toEqual([]);
    };
    await holds();
    // Each chart's read-out stays inside its card.
    for (const title of ['Minutes', 'XP'] as const)
      expect(
        await chart(page, title).evaluate((card) => {
          const out = card.querySelector('figcaption strong') as HTMLElement;
          return out.getBoundingClientRect().right - card.getBoundingClientRect().right;
        }),
        `${title}: the read-out`,
      ).toBeLessThanOrEqual(0);
    await tabTo(page, chart(page, 'Minutes').getByRole('group'));
    await page.keyboard.press('Home');
    await expect(chart(page, 'Minutes').getByRole('status')).toContainText('Feb 3: 900');
    await tabTo(page, chart(page, 'XP').getByRole('group'));
    await tabTo(page, showMore(page));
    await expect(showMore(page)).toBeInViewport();
    await enter(page);
    await expect(note(page, 21)).toHaveCount(1);
    await expect(showMore(page)).toHaveCount(0);
    await holds();
    await axeClean(page);
  });
