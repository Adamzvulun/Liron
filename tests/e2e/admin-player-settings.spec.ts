// The keeper changes a player's shown name, daily goal and stories (#1553; #1523's checks 7 to 9),
// played on a phone and a computer. The database's own rules are tested with the database.
import type { Locator, Page, Route } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { listed, playerHistory } from './keeper.ts';
import { doublePress } from './second-tap.ts';

const SCREEN = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } };

test.beforeEach(async ({ page }, info) => {
  await page.setViewportSize(info.project.name === 'phone' ? SCREEN.phone : SCREEN.desktop);
});

const NOA = '22222222-2222-2222-2222-222222222222';
const STORY = { morse: /Morse|Signal Tower/, arabic: /Arabic|Caravanserai/ };

type Settings = { name: string; goal: number; off: string[] };
type Write = { p_player: string; p_setting: string; p_value: string };

/** A promise and the button that keeps it. */
const held = () => {
  let release = () => {};
  const until = new Promise<void>((done) => (release = done));
  return { until, release };
};

/** The made-up database: a write changes what is read next, and adds its line to the history.
 * `write` and `read` answer instead, to fail or wait; `save` is the write itself. */
const keeper = async (
  page: Page,
  {
    write,
    read,
    ...start
  }: Partial<Settings> & {
    write?: (route: Route, save: () => Promise<void>, n: number) => Promise<unknown>;
    read?: (route: Route, now: Settings) => Promise<unknown>;
  } = {},
) => {
  await listed(page, true);
  const now: Settings = { name: 'Noa', goal: 15, off: [], ...start };
  const history = { ...playerHistory(), events: [] as object[], more: false };
  const writes: Write[] = [];
  const rpc = (fn: string, answer: (route: Route) => unknown) =>
    page.route(`**/rest/v1/rpc/${fn}`, async (route) => {
      await answer(route);
    });
  await rpc('admin_requests', (r) => r.fulfill({ json: [] }));
  await rpc('admin_player_progress', (r) => r.fulfill({ json: [] }));
  await rpc('admin_player_history', (r) => r.fulfill({ json: history }));
  await rpc('admin_players', (r) =>
    r.fulfill({
      json: [
        {
          id: NOA,
          name: now.name,
          email: 'noa@example.com',
          created_at: '2026-10-01T10:00:00Z',
          last_day: '2027-03-04',
          level: 3,
          gold: 5,
          gems: 1,
          banned: false,
        },
      ],
    }),
  );
  await rpc('admin_player_settings', (r) => (read ? read(r, now) : r.fulfill({ json: now })));
  await rpc('admin_set_player', (route) => {
    const body = route.request().postDataJSON() as Write;
    writes.push(body);
    const save = async () => {
      const { p_setting: what, p_value: to } = body;
      let note: string;
      if (what === 'name') {
        note = `${now.name} → ${to}`;
        now.name = to;
      } else if (what === 'goal') {
        note = `${now.goal} → ${to}`;
        now.goal = Number(to);
      } else {
        // The design says “from → to”; which story it was has to be in it too.
        note = `${what}: ${now.off.includes(what) ? 'off' : 'on'} → ${to}`;
        now.off = now.off.filter((s) => s !== what).concat(to === 'off' ? [what] : []);
      }
      const action = what === 'name' || what === 'goal' ? what : 'stories';
      history.events.unshift({
        day: '2027-03-04',
        kind: 'keeper',
        what: `set_${action}`,
        key: note,
      });
      await route.fulfill({ json: null });
    };
    return write ? write(route, save, writes.length) : save();
  });
  return writes;
};

const room = (page: Page) => page.getByRole('dialog', { name: 'Keeper’s room' });
const people = (page: Page) => room(page).getByRole('tabpanel', { name: 'People' });
const inList = (page: Page, name: string) =>
  people(page)
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .filter({ visible: true });
const title = (page: Page, name: string) =>
  people(page).getByRole('heading', { level: 2, name, exact: true });
const wayBack = (page: Page) => room(page).getByRole('button', { name: '‹ People' });

const field = (page: Page) => people(page).getByLabel('Shown name', { exact: true });
const change = (page: Page) => people(page).getByRole('button', { name: 'Change', exact: true });
const goal = (page: Page, minutes: number) =>
  people(page)
    .getByRole('group', { name: 'Daily goal' })
    .getByRole('button', { name: `${minutes} minutes a day`, exact: true });
const story = (page: Page, id: keyof typeof STORY) =>
  people(page).getByRole('switch', { name: STORY[id] });
const yes = (page: Page) => people(page).getByRole('button', { name: 'Yes, change', exact: true });
const keep = (page: Page) => people(page).getByRole('button', { name: 'Keep', exact: true });
/** The line that says a change was made. A refusal never starts this way. */
const done = (page: Page) =>
  people(page)
    .getByRole('status')
    .filter({ hasText: /^(Changed|Switched)\b/ });
const alert = (page: Page) => people(page).getByRole('alert');

const openNoa = async (page: Page, name = 'Noa') => {
  await page.goto('/admin');
  await room(page).getByRole('tab', { name: 'People' }).click();
  await inList(page, name === '(no name)' ? '\\(no name\\)' : name).click();
  await expect(title(page, name)).toBeFocused();
};

/** A tap or click that isn't hard on the heels of the last (#1194). */
const tap = async (page: Page, on: Locator) => {
  await pastDoubleTap(page);
  await on.click();
};
/** A keyboard press, the same way. */
const press = async (page: Page, key: string) => {
  await pastDoubleTap(page);
  await page.keyboard.press(key);
};

/** Asked, the safe answer focused; Keep sends nothing and gives the focus back to `from`. */
const keptFirst = async (page: Page, from: Locator, question: RegExp, writes: Write[]) => {
  const sent = [...writes];
  await tap(page, from);
  await expect(people(page).getByText(question)).toBeVisible();
  await expect(keep(page)).toBeFocused();
  await expect(keep(page)).toHaveAccessibleDescription(question);
  await tap(page, keep(page));
  await expect(people(page).getByText(question)).toHaveCount(0);
  await expect(from).toBeFocused();
  await expect(done(page)).toHaveCount(0);
  expect(writes).toEqual(sent);
};

test(
  'a player’s name, goal and stories: each asked first, Keep leaves it, a double tap sends once',
  { tag: '@phone' },
  async ({ page }, info) => {
    const slow = held();
    const writes = await keeper(page, {
      write: async (_, save) => {
        await slow.until;
        await save();
      },
    });
    await openNoa(page);
    await expect(field(page)).toHaveValue('Noa');
    // After Roads, before the other actions.
    await expect(people(page).getByRole('heading', { level: 3 })).toContainText([
      'Roads',
      'Settings',
      'Things you can do',
    ]);
    await page.evaluate(() => document.body.setAttribute('data-same-page', ''));

    const question = /Change their name from “Noa” to “Mia B\.”\?/;
    await field(page).fill('  Mia    B.  ');
    await keptFirst(page, change(page), question, writes);
    await field(page).fill('  Mia    B.  ');
    await tap(page, change(page));
    await expect(people(page).getByText(question)).toBeVisible();
    await pastDoubleTap(page);
    await doublePress(page, yes(page), info.project.name === 'phone');
    await expect.poll(() => writes.length).toBe(1);
    await expect(done(page), 'nothing is “done” while it is on its way').toHaveCount(0);
    slow.release();

    await expect(done(page)).toContainText('Mia B.');
    expect(writes).toEqual([{ p_player: NOA, p_setting: 'name', p_value: 'Mia B.' }]);
    await expect(change(page)).toBeFocused();
    await expect(field(page)).toHaveValue('Mia B.');
    await expect(title(page, 'Mia B.')).toBeVisible();
    await expect(people(page).getByText('You changed their name')).toBeVisible();
    await tap(page, wayBack(page));
    await expect(inList(page, 'Mia B\\.')).toBeVisible();
    await expect(inList(page, 'Noa')).toHaveCount(0);
    await expect(page.locator('body[data-same-page]')).toHaveCount(1);
    // In again: the new one is what they have.
    await tap(page, inList(page, 'Mia B\\.'));
    await expect(field(page)).toHaveValue('Mia B.');
    await expect(done(page)).toHaveCount(0);

    // Their goal.
    await expect(goal(page, 15)).toHaveAttribute('aria-pressed', 'true');
    for (const m of [5, 10, 20, 30, 45, 60])
      await expect(goal(page, m)).toHaveAttribute('aria-pressed', 'false');
    const goalQuestion = /Change their daily goal from 15 to 20 minutes\?/;
    await keptFirst(page, goal(page, 20), goalQuestion, writes);
    await expect(goal(page, 15)).toHaveAttribute('aria-pressed', 'true');
    await tap(page, goal(page, 20));
    await expect(keep(page)).toBeFocused();
    await pastDoubleTap(page);
    await doublePress(page, yes(page), info.project.name === 'phone');
    await expect(done(page)).toContainText('20');
    expect(writes.slice(1)).toEqual([{ p_player: NOA, p_setting: 'goal', p_value: '20' }]);
    await expect(goal(page, 20)).toHaveAttribute('aria-pressed', 'true');
    await expect(goal(page, 15)).toHaveAttribute('aria-pressed', 'false');
    await expect(goal(page, 20)).toBeFocused();
    await expect(
      people(page).getByText('You changed their daily goal from 15 to 20 minutes'),
    ).toBeVisible();

    // Their stories.
    await expect(story(page, 'morse')).toBeChecked();
    await expect(story(page, 'arabic')).toBeChecked();
    const storyQuestion = /Switch [^?]*(Morse|Signal Tower)[^?]*\?/;
    await keptFirst(page, story(page, 'morse'), storyQuestion, writes);
    await expect(story(page, 'morse')).toBeChecked();
    await tap(page, story(page, 'morse'));
    await expect(people(page).getByText(storyQuestion)).toContainText(/\boff\b/);
    await expect(story(page, 'morse'), 'not switched before the answer').toBeChecked();
    await pastDoubleTap(page);
    await doublePress(page, yes(page), info.project.name === 'phone');
    await expect(done(page)).toContainText(STORY.morse);
    expect(writes.slice(2)).toEqual([{ p_player: NOA, p_setting: 'morse', p_value: 'off' }]);
    await expect(story(page, 'morse')).not.toBeChecked();
    await expect(story(page, 'morse')).toBeFocused();
    await expect(people(page).getByText(/You switched off [^.]*for them/)).toBeVisible();

    // Arabic is now the only one on: it says why, and neither a tap nor a key asks anything.
    await expect(people(page).getByText('At least one story stays on.')).toBeVisible();
    await pastDoubleTap(page);
    await story(page, 'arabic').click({ force: true });
    await story(page, 'arabic').focus();
    await press(page, 'Space');
    await pastDoubleTap(page);
    await expect(yes(page)).toHaveCount(0);
    await expect(story(page, 'arabic')).toBeChecked();
    expect(writes).toHaveLength(3);

    await tap(page, story(page, 'morse'));
    await expect(people(page).getByText(storyQuestion)).toContainText(/\bon\b/);
    await tap(page, yes(page));
    await expect(story(page, 'morse')).toBeChecked();
    expect(writes[3]).toEqual({ p_player: NOA, p_setting: 'morse', p_value: 'on' });
    await expect(people(page).getByText(/You switched on [^.]*for them/)).toBeVisible();
    await expect(people(page).getByText('At least one story stays on.')).toHaveCount(0);
  },
);

const UNSURE = /No answer.*may (not )?have/i;
test('a save with no answer says so, never “done”, and works when tried again', async ({
  page,
}) => {
  const writes = await keeper(page, {
    write: (route, save, n) => (n === 1 ? route.abort() : save()),
  });
  await openNoa(page);
  await field(page).fill('Mia B.');
  await tap(page, change(page));
  await tap(page, yes(page));
  await expect(alert(page)).toContainText(UNSURE);
  await expect(alert(page)).not.toContainText(/Couldn.t|nothing was/i);
  await expect(done(page)).toHaveCount(0);
  await expect(title(page, 'Noa')).toBeVisible();
  await expect(people(page).getByText('You changed their name')).toHaveCount(0);
  // What was typed stays.
  await expect(field(page)).toHaveValue('Mia B.');
  await tap(page, change(page));
  await tap(page, yes(page));
  await expect(done(page)).toContainText('Mia B.');
  await expect(alert(page)).toHaveCount(0);
  await expect(title(page, 'Mia B.')).toBeVisible();
  expect(writes).toHaveLength(2);

  // A name typed and not sent is asked about before leaving.
  await field(page).fill('Mia C.');
  await tap(page, wayBack(page));
  const leaving = page.getByRole('alertdialog');
  await expect(leaving).toContainText(/hasn’t been/);
  await tap(page, leaving.getByRole('button', { name: 'Keep writing' }));
  await expect(field(page)).toHaveValue('Mia C.');
});
