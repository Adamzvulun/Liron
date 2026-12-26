// The keeper changes a player's shown name, daily goal and stories (#1553; #1523's checks 7 to 9),
// played on a phone and a computer. The database's own rules are tested with the database.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import { expect, fadesDone, pastDoubleTap, test } from './fixtures.ts';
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
const press = async (page: Page, key = 'Enter') => {
  await pastDoubleTap(page);
  await page.keyboard.press(key);
};

/** Asked, the safe answer focused; Keep sends nothing and gives the focus back to `from`. */
const keptFirst = async (page: Page, from: Locator, question: RegExp, writes: Write[]) => {
  await tap(page, from);
  await expect(people(page).getByText(question)).toBeVisible();
  await expect(keep(page)).toBeFocused();
  await expect(keep(page)).toHaveAccessibleDescription(question);
  await tap(page, keep(page));
  await expect(people(page).getByText(question)).toHaveCount(0);
  await expect(from).toBeFocused();
  await expect(done(page)).toHaveCount(0);
  expect(writes).toEqual([]);
};

const axeClean = async (page: Page) => {
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
};

// ---------------------------------------------------------------------------------------------
// The three settings

test('the shown name: asks naming both, Keep leaves it, Yes on a double tap sends once, and title, list and history follow', async ({
  page,
}, info) => {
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
});

test('the daily goal: the player’s own choices, asks, Keep leaves it, Yes sends once', async ({
  page,
}, info) => {
  const writes = await keeper(page);
  await openNoa(page);
  await expect(goal(page, 15)).toHaveAttribute('aria-pressed', 'true');
  for (const m of [5, 10, 20, 30, 45, 60])
    await expect(goal(page, m)).toHaveAttribute('aria-pressed', 'false');
  const question = /Change their daily goal from 15 to 20 minutes\?/;
  await keptFirst(page, goal(page, 20), question, writes);
  await expect(goal(page, 15)).toHaveAttribute('aria-pressed', 'true');
  await tap(page, goal(page, 20));
  await expect(keep(page)).toBeFocused();
  await pastDoubleTap(page);
  await doublePress(page, yes(page), info.project.name === 'phone');
  await expect(done(page)).toContainText('20');
  expect(writes).toEqual([{ p_player: NOA, p_setting: 'goal', p_value: '20' }]);
  await expect(goal(page, 20)).toHaveAttribute('aria-pressed', 'true');
  await expect(goal(page, 15)).toHaveAttribute('aria-pressed', 'false');
  await expect(goal(page, 20)).toBeFocused();
  await expect(
    people(page).getByText('You changed their daily goal from 15 to 20 minutes'),
  ).toBeVisible();
});

test('a goal that isn’t one of the choices is shown as theirs', async ({ page }) => {
  await keeper(page, { goal: 25 });
  await openNoa(page);
  await expect(goal(page, 25)).toHaveAttribute('aria-pressed', 'true');
  await expect(goal(page, 20)).toHaveAttribute('aria-pressed', 'false');
});

test('a story: switched off and on again, each asked first; the last one on stays', async ({
  page,
}, info) => {
  const writes = await keeper(page);
  await openNoa(page);
  await expect(story(page, 'morse')).toBeChecked();
  await expect(story(page, 'arabic')).toBeChecked();
  const question = /Switch [^?]*(Morse|Signal Tower)[^?]*\?/;
  await keptFirst(page, story(page, 'morse'), question, writes);
  await expect(story(page, 'morse')).toBeChecked();
  await tap(page, story(page, 'morse'));
  await expect(people(page).getByText(question)).toContainText(/\boff\b/);
  await expect(story(page, 'morse'), 'not switched before the answer').toBeChecked();
  await pastDoubleTap(page);
  await doublePress(page, yes(page), info.project.name === 'phone');
  await expect(done(page)).toContainText(STORY.morse);
  expect(writes).toEqual([{ p_player: NOA, p_setting: 'morse', p_value: 'off' }]);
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
  expect(writes).toHaveLength(1);

  await tap(page, story(page, 'morse'));
  await expect(people(page).getByText(question)).toContainText(/\bon\b/);
  await tap(page, yes(page));
  await expect(story(page, 'morse')).toBeChecked();
  expect(writes[1]).toEqual({ p_player: NOA, p_setting: 'morse', p_value: 'on' });
  await expect(people(page).getByText(/You switched on [^.]*for them/)).toBeVisible();
  await expect(people(page).getByText('At least one story stays on.')).toHaveCount(0);
});

/** A small phone to a big one and on its side; a computer, tall and short. */
const HANDS = {
  phone: [
    { width: 375, height: 667 },
    { width: 412, height: 839 },
    { width: 667, height: 375 },
    { width: 320, height: 568 },
  ],
  desktop: [
    { width: 1280, height: 800 },
    { width: 1280, height: 650 },
  ],
};
/** Low on the screen, where the focus moving to Keep scrolls the page under the finger. */
const doubleLow = async (page: Page, on: Locator, touch: boolean) => {
  await on.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await pastDoubleTap(page);
  await doublePress(page, on, touch);
};
const asked = (page: Page) => people(page).locator('#setting-question');

for (const size of [0, 1, 2, 3])
  test(`a double tap asks about the control pressed and no other, screen ${size + 1}`, async ({
    page,
  }, info) => {
    const touch = info.project.name === 'phone';
    const screen = HANDS[touch ? 'phone' : 'desktop'][size];
    test.skip(!screen, 'the computer has two sizes');
    await page.setViewportSize(screen as { width: number; height: number });
    const writes = await keeper(page);
    await openNoa(page);
    for (const id of ['morse', 'arabic'] as const)
      for (const on of [story(page, id), people(page).locator(`label[for="set-story-${id}"]`)]) {
        await doubleLow(page, on, touch);
        await expect(asked(page)).toContainText(STORY[id]);
        await expect(keep(page)).toBeFocused();
        await doubleLow(page, keep(page), touch);
        await expect(asked(page)).toHaveCount(0);
      }
    for (const m of [5, 10, 20, 30, 45, 60]) {
      await doubleLow(page, goal(page, m), touch);
      await expect(asked(page)).toContainText(`to ${m} minutes`);
    }
    await field(page).fill('Mia');
    await doubleLow(page, change(page), touch);
    await expect(asked(page)).toContainText('Mia');
    await doubleLow(page, keep(page), touch);
    await expect(asked(page)).toHaveCount(0);
    expect(writes).toEqual([]);

    await doubleLow(page, story(page, 'morse'), touch);
    await doubleLow(page, yes(page), touch);
    await expect(done(page)).toContainText(STORY.morse);
    await expect(asked(page)).toHaveCount(0);
    expect(writes).toEqual([{ p_player: NOA, p_setting: 'morse', p_value: 'off' }]);

    // Unhurried, another setting takes the question over.
    await tap(page, goal(page, 20));
    await expect(asked(page)).toContainText('20 minutes');
    await tap(page, story(page, 'morse'));
    await expect(asked(page)).toContainText(STORY.morse);
  });

test('a save on its way says so in its own card', async ({ page }) => {
  const slow = held();
  await keeper(page, {
    write: async (_, save) => {
      await slow.until;
      await save();
    },
  });
  await openNoa(page);
  await tap(page, goal(page, 20));
  await tap(page, yes(page));
  const card = people(page).locator('section', { has: page.locator('#set-goal-head') });
  const saving = card.getByRole('status').filter({ hasText: 'Saving…' });
  await expect(saving).toBeVisible();
  await expect(people(page).getByText('Saving…')).toHaveCount(1);
  slow.release();
  await expect(card.getByRole('status').filter({ hasText: /^Changed/ })).toBeVisible();
  await expect(saving).toHaveCount(0);
});

test('nothing changed, spaces included, asks nothing; a name stops at 40 characters', async ({
  page,
}) => {
  const writes = await keeper(page);
  await openNoa(page);
  for (const same of ['Noa', '   Noa   ']) {
    await field(page).fill(same);
    await tap(page, change(page));
    await field(page).press('Enter');
    await pastDoubleTap(page);
    await expect(yes(page)).toHaveCount(0);
  }
  await tap(page, goal(page, 15));
  await pastDoubleTap(page);
  await expect(yes(page)).toHaveCount(0);
  await expect(done(page)).toHaveCount(0);
  expect(writes).toEqual([]);

  await field(page).fill('');
  await field(page).pressSequentially('a'.repeat(41));
  await expect(field(page)).toHaveValue('a'.repeat(40));
});

test('an empty name shows as “(no name)”, can be given one, and be emptied again', async ({
  page,
}) => {
  const writes = await keeper(page, { name: '' });
  await openNoa(page, '(no name)');
  await expect(field(page)).toHaveValue('');
  await field(page).fill('   ');
  await tap(page, change(page));
  await pastDoubleTap(page);
  await expect(yes(page)).toHaveCount(0);

  await field(page).fill('Mia');
  await tap(page, change(page));
  await expect(
    people(page).getByText(/Change their name from .*no name.* to “Mia”\?/),
  ).toBeVisible();
  await tap(page, yes(page));
  await expect(title(page, 'Mia')).toBeVisible();

  await field(page).fill('');
  await tap(page, change(page));
  await expect(people(page).getByText(/Change their name from “Mia” to .*no name/)).toBeVisible();
  await tap(page, yes(page));
  await expect(title(page, '(no name)')).toBeVisible();
  await expect(done(page)).toBeVisible();
  expect(writes.map((w) => w.p_value)).toEqual(['Mia', '']);
  await tap(page, wayBack(page));
  await expect(inList(page, '\\(no name\\)')).toBeVisible();
});

test('a name with HTML shows as letters, and an Arabic one reads right to left', async ({
  page,
}) => {
  const html = '<img src=x onerror=alert(1)>';
  const writes = await keeper(page, { name: 'ميا' });
  await openNoa(page, 'ميا');
  await expect(field(page)).toHaveValue('ميا');
  await expect(field(page)).toHaveCSS('direction', 'rtl');
  await field(page).fill(html);
  await expect(field(page)).toHaveCSS('direction', 'ltr');
  await tap(page, change(page));
  await expect(people(page).getByText(`from “ميا” to “${html}”?`)).toBeVisible();
  await tap(page, yes(page));
  await expect(title(page, html)).toBeVisible();
  await expect(done(page)).toContainText(html);
  await expect(field(page)).toHaveValue(html);
  await expect(room(page).locator('img[src="x"]')).toHaveCount(0);
  expect(writes[0]?.p_value).toBe(html);
});

// ---------------------------------------------------------------------------------------------
// Refused, failed, unanswered, unreadable

const UNSURE = /No answer.*may (not )?have/i;
for (const [how, fail, words] of [
  [
    'is refused',
    (r: Route) => r.fulfill({ status: 400, json: { code: 'P0001', message: 'not that one' } }),
    /Couldn.t/,
  ],
  ['fails', (r: Route) => r.fulfill({ status: 500, json: { message: 'boom' } }), /Couldn.t/],
  ['gets no answer', (r: Route) => r.abort(), UNSURE],
] as const)
  test(`a save that ${how} says so, never “done”, and works when tried again`, async ({ page }) => {
    const writes = await keeper(page, {
      write: (route, save, n) => (n === 1 ? fail(route) : save()),
    });
    await openNoa(page);
    await field(page).fill('Mia B.');
    await tap(page, change(page));
    await tap(page, yes(page));
    await expect(alert(page)).toContainText(words);
    if (words === UNSURE) await expect(alert(page)).not.toContainText(/Couldn.t|nothing was/i);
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
  });

test('a refused goal or story stays as it was', async ({ page }) => {
  await keeper(page, {
    write: (route) =>
      route.fulfill({ status: 400, json: { code: 'P0001', message: 'not that one' } }),
  });
  await openNoa(page);
  // In page order, so the last line said is this one’s.
  for (const control of [goal(page, 20), story(page, 'morse')]) {
    await tap(page, control);
    await tap(page, yes(page));
    await expect(alert(page).last()).toContainText(/Couldn.t/);
    await expect(done(page)).toHaveCount(0);
    await expect(goal(page, 15)).toHaveAttribute('aria-pressed', 'true');
    await expect(story(page, 'morse')).toBeChecked();
  }
});

test('a save that hangs is given up on, without saying it failed', async ({ page }) => {
  await page.clock.install();
  const writes = await keeper(page, { write: () => new Promise<void>(() => {}) });
  await openNoa(page);
  await tap(page, goal(page, 20));
  await tap(page, yes(page));
  await expect.poll(() => writes.length).toBe(1);
  await page.clock.runFor(16_000);
  await expect(alert(page)).toContainText(UNSURE);
  await expect(done(page)).toHaveCount(0);
});

test('settings that can’t be read say so, the rest of the page works, and back in shows them', async ({
  page,
}) => {
  const slow = held();
  let broken = true;
  await keeper(page, {
    read: async (route, now) => {
      if (!broken) return route.fulfill({ json: now });
      await slow.until;
      return route.fulfill({ status: 500, json: { message: 'boom' } });
    },
  });
  await openNoa(page);
  await expect(
    people(page)
      .getByRole('status')
      .filter({ hasText: /Loading.*settings/i }),
  ).toBeVisible();
  await expect(field(page)).toHaveCount(0);
  await expect(people(page).getByRole('switch')).toHaveCount(0);
  slow.release();
  await expect(alert(page)).toContainText(/Couldn.t load.*settings/i);
  await expect(field(page)).toHaveCount(0);
  await expect(people(page).getByRole('switch')).toHaveCount(0);
  await expect(people(page).getByRole('heading', { name: 'Numbers' })).toBeVisible();
  await tap(page, people(page).getByRole('button', { name: 'Reset Morse road' }));
  await expect(keep(page)).toBeFocused();

  broken = false;
  await tap(page, wayBack(page));
  await tap(page, inList(page, 'Noa'));
  await expect(field(page)).toHaveValue('Noa');
  await expect(alert(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------
// Leaving, the log

test('leaving with a new name typed asks first, by the page’s way back and the browser’s', async ({
  page,
}) => {
  const writes = await keeper(page);
  await openNoa(page);
  const leaving = page.getByRole('alertdialog');
  await field(page).fill('Mia B.');
  await tap(page, wayBack(page));
  await expect(leaving).toContainText(/hasn’t been/);
  await tap(page, leaving.getByRole('button', { name: 'Keep writing' }));
  await expect(leaving).toHaveCount(0);
  await expect(field(page)).toHaveValue('Mia B.');
  await pastDoubleTap(page);
  await page.goBack();
  await expect(leaving).toBeVisible();
  await tap(page, leaving.getByRole('button', { name: 'Discard it' }));
  await expect(inList(page, 'Noa')).toBeVisible();
  await tap(page, inList(page, 'Noa'));
  await expect(field(page)).toHaveValue('Noa');

  // Saved, or never changed: nothing to ask.
  await field(page).fill('Mia B.');
  await tap(page, change(page));
  await tap(page, yes(page));
  await expect(done(page)).toContainText('Mia B.');
  await tap(page, wayBack(page));
  await expect(inList(page, 'Mia B\\.')).toBeVisible();
  await expect(leaving).toHaveCount(0);
  expect(writes).toHaveLength(1);
});

test('a name typed while a goal is still saving is asked about before leaving', async ({
  page,
}) => {
  const slow = held();
  const writes = await keeper(page, {
    write: async (_, save) => {
      await slow.until;
      await save();
    },
  });
  await openNoa(page);
  await tap(page, goal(page, 20));
  await tap(page, yes(page));
  await expect.poll(() => writes.length).toBe(1);
  await field(page).fill('Mia B.');
  await tap(page, wayBack(page));
  await expect(page.getByRole('alertdialog')).toContainText(/hasn’t been/);
  slow.release();
});

test('a name typed while another is still saving is kept, and asked about', async ({ page }) => {
  const slow = held();
  const writes = await keeper(page, {
    write: async (_, save) => {
      await slow.until;
      await save();
    },
  });
  await openNoa(page);
  const leaving = page.getByRole('alertdialog');
  await field(page).fill('Mia B.');
  await tap(page, change(page));
  await tap(page, yes(page));
  await expect.poll(() => writes.length).toBe(1);
  await field(page).fill('Mia C.');
  await tap(page, wayBack(page));
  await expect(leaving).toBeVisible();
  await tap(page, leaving.getByRole('button', { name: 'Keep writing' }));
  slow.release();
  await expect(done(page)).toContainText('Mia B.');
  await expect(field(page)).toHaveValue('Mia C.');
  await tap(page, wayBack(page));
  await expect(leaving).toBeVisible();
});

test('leaving while the very name typed is being sent asks nothing', async ({ page }) => {
  const writes = await keeper(page, { write: () => new Promise<void>(() => {}) });
  await openNoa(page);
  await field(page).fill('Mia B.');
  await tap(page, change(page));
  await tap(page, yes(page));
  await expect.poll(() => writes.length).toBe(1);
  await tap(page, wayBack(page));
  await expect(inList(page, 'Noa')).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('the Log draws the old name left of the new one, right-to-left names too', async ({
  page,
}) => {
  await keeper(page);
  const [was, is] = ['ميا', 'נועה'];
  await page.route('**/rest/v1/rpc/admin_actions_list', (route) =>
    route.fulfill({
      json: [
        {
          at: '2027-03-05T10:00:00Z',
          action: 'set_name',
          note: `${was} → ${is}`,
          target_name: 'Noa',
        },
      ],
    }),
  );
  await page.goto('/admin');
  await room(page).getByRole('tab', { name: 'Tools' }).click();
  const note = room(page).getByRole('tabpanel', { name: 'Tools' }).getByText('→');
  await expect(note).toContainText(was);
  /** Where a word is drawn, however the line is marked up. */
  const left = (word: string) =>
    note.evaluate((el, word) => {
      const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = texts.nextNode(); node; node = texts.nextNode()) {
        const from = node.textContent?.indexOf(word) ?? -1;
        if (from < 0) continue;
        const range = document.createRange();
        range.setStart(node, from);
        range.setEnd(node, from + word.length);
        return range.getBoundingClientRect().left;
      }
      return NaN;
    }, word);
  expect(await left(was)).toBeLessThan(await left(is));
});

test('the Log says each change in words, from what to what', async ({ page }) => {
  await keeper(page);
  await page.route('**/rest/v1/rpc/admin_actions_list', (route) =>
    route.fulfill({
      json: [
        ['set_name', 'Noa → Mia B.'],
        ['set_goal', '15 → 20'],
        ['set_stories', 'morse: on → off'],
      ].map(([action, note]) => ({
        at: '2027-03-05T10:00:00Z',
        action,
        note,
        target_name: 'Mia B.',
      })),
    }),
  );
  await page.goto('/admin');
  await room(page).getByRole('tab', { name: 'Tools' }).click();
  const tools = room(page).getByRole('tabpanel', { name: 'Tools' });
  await expect(tools).toContainText('Noa → Mia B.');
  await expect(tools).toContainText('15 → 20');
  await expect(tools).toContainText('on → off');
  await expect(tools).not.toContainText(/set_(name|goal|stories)/);
});

// ---------------------------------------------------------------------------------------------
// A small phone, large text, the keyboard only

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
const holds = async (page: Page) => {
  for (const of of [people(page), room(page)])
    await expect
      .poll(() => of.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(0);
  expect(await cutOff(page)).toEqual([]);
};
const tabTo = async (page: Page, to: Locator) => {
  await expect(to).toBeAttached();
  for (let i = 0; i < 60; i++) {
    if (await to.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(to).toBeFocused();
};
/** From the question, where Keep has the focus, back one to Yes. */
const sayYes = async (page: Page) => {
  await expect(keep(page)).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(yes(page)).toBeFocused();
  await expect(yes(page)).toBeInViewport();
  await press(page);
};

for (const width of [320, 390])
  test(`at ${width} px and 200% text, by keyboard alone, all three change and nothing slides`, async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width, height: 700 });
    const long = 'Wolfeschlegelsteinhausenbergerdorffmmmm';
    const writes = await keeper(page);
    await page.goto('/admin');
    await expect(room(page).getByRole('tab')).toHaveCount(4);
    // The root is 112.5% of the browser's size, so twice that is 225%.
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await room(page).getByRole('tab', { name: 'Home' }).focus();
    await page.keyboard.press('ArrowRight');
    await inList(page, 'Noa').focus();
    await press(page);
    await expect(title(page, 'Noa')).toBeFocused();

    await tabTo(page, field(page));
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(long);
    await press(page);
    await expect(keep(page)).toBeFocused();
    await holds(page);
    await axeClean(page);
    await sayYes(page);
    await expect(done(page)).toContainText(long);
    await holds(page);

    await tabTo(page, goal(page, 60));
    await press(page);
    await sayYes(page);
    await expect(goal(page, 60)).toHaveAttribute('aria-pressed', 'true');

    await tabTo(page, story(page, 'morse'));
    await press(page, 'Space');
    await expect(keep(page)).toBeFocused();
    await holds(page);
    await sayYes(page);
    await expect(story(page, 'morse')).not.toBeChecked();
    await expect(story(page, 'morse')).toBeFocused();
    await holds(page);
    await axeClean(page);
    expect(writes.map((w) => w.p_setting)).toEqual(['name', 'goal', 'morse']);
  });
