import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Request } from '@playwright/test';
import { STARTER } from '../../src/core/home/layout.ts';
import { expect, fadesDone, test } from './fixtures.ts';
import { friendCard, KEEPER_ID, PASSWORD, signedIn, type Extras } from './fake-supabase.ts';
import { doublePress } from './second-tap.ts';
import { besideKeeper, who } from './two-accounts.ts';

// A problem or an idea, sent from Settings, and Adam's answer read there (#1515).

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const SENT = 'Sent. Adam will read it, and any answer appears here.';
const BACKUP = 'A copy stays in our locked weekly backup for up to 90 days, then it is gone too.';

/** A row of `my_messages`. */
interface Row {
  id: string;
  kind: string;
  body: string;
  place: string;
  version: string;
  user_agent: string;
  screen: string;
  created_at: string;
  closed_at: string | null;
  answer: string | null;
}

/** What `send_message` is called with. */
type Sent = Record<
  'p_id' | 'p_kind' | 'p_body' | 'p_place' | 'p_version' | 'p_user_agent' | 'p_screen',
  string
>;

/** Signs in, with the database's two functions for messages standing in (#1514). */
async function start(page: Page, rows: Row[] = [], extras: Extras = {}) {
  await signedIn(page, [], [], null, [], extras);
  const server = {
    rows,
    calls: [] as Sent[],
    /** What the next sends do instead of storing and answering "ok". */
    next: [] as ('lost' | 'down' | 'limit' | 'full')[],
    listDown: false,
    hold: undefined as Promise<void> | undefined,
  };
  await page.route('**/rest/v1/rpc/send_message', async (route) => {
    const sent = route.request().postDataJSON() as Sent;
    server.calls.push(sent);
    await server.hold;
    const how = server.next.shift();
    if (how === 'down') return route.fulfill({ status: 500, json: { message: 'boom' } });
    if (how === 'limit' || how === 'full') return route.fulfill({ json: how });
    // The same id again is still one row.
    if (!server.rows.some((r) => r.id === sent.p_id))
      server.rows.unshift({
        id: sent.p_id,
        kind: sent.p_kind,
        body: sent.p_body,
        place: sent.p_place,
        version: sent.p_version,
        user_agent: sent.p_user_agent,
        screen: sent.p_screen,
        created_at: new Date().toISOString(),
        closed_at: null,
        answer: null,
      });
    // Stored, and the answer never arrives.
    if (how === 'lost') return route.abort('connectionreset');
    return route.fulfill({ json: 'ok' });
  });
  await page.route('**/rest/v1/rpc/my_messages', (route) =>
    server.listDown
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fulfill({ json: server.rows }),
  );
  return server;
}

const reportRow = (page: Page) =>
  page.getByRole('button', { name: 'Report a problem or send an idea', exact: true });
const kindList = (page: Page) => page.getByRole('combobox', { name: 'What is it?' });
const box = (page: Page) => page.getByRole('textbox', { name: 'Your message', exact: true });
const sendButton = (page: Page) => page.getByRole('button', { name: 'Send', exact: true });
const said = (page: Page, words: string | RegExp) =>
  page.getByRole('status').filter({ hasText: words });
const goesAlong = (page: Page) => page.getByText('Sent with your name');
const keptFocus = (page: Page) => expect(page.locator('body:focus')).toHaveCount(0);

/** 200% text: the root is 112.5% of the browser's size, so twice that is 225%. */
const doubled = (page: Page) =>
  page.addStyleTag({ content: ':root { font-size: 225% !important }' });

/** What slides sideways: the page, any scrolling box in it, and words past the screen's edge. */
const sideways = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const found: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth)
      found.push(`page slides ${root.scrollWidth - root.clientWidth}`);
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const over = el.scrollWidth - el.clientWidth;
      // A one-pixel box hides words meant only for a screen reader.
      if (el.clientWidth > 1 && over > 1 && getComputedStyle(el).overflowX !== 'visible')
        found.push(`${el.tagName}.${el.className} slides ${over}`);
    }
    const main = document.querySelector('main') ?? document.body;
    const text = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    for (let n = text.nextNode(); n; n = text.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects())
        if (r.width > 1 && (r.left < -0.5 || r.right > root.clientWidth + 0.5))
          found.push(`past the edge: ${n.textContent}`);
    }
    return found;
  });

async function axe(page: Page) {
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
}

async function tabTo(page: Page, to: Locator) {
  await expect(to).toBeVisible();
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    if (await to.evaluate((el) => el === document.activeElement)) return;
  }
  await expect(to).toBeFocused();
}

test('from the Signal Tower, at 320 px: one sent with what goes along, then another', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const server = await start(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Signal Tower: Morse code by sound and light' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Signal Tower' })).toBeVisible();
  await page.goBack();
  await page.getByRole('link', { name: 'Settings' }).click();

  const row = reportRow(page);
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  await expect(row).toHaveAccessibleDescription('Only Adam reads it');
  await row.click();
  await expect(kindList(page).getByRole('option')).toHaveText([
    'Something is broken',
    'An idea or a fix',
    'A complaint or something else',
  ]);
  await expect(
    page.getByText(/Please leave out passwords and other people.s private details\./),
  ).toBeVisible();
  await expect(goesAlong(page)).toContainText(
    `Sent with your name, the last place you visited (Signal Tower), the version (${version}), and your browser and window size. Only Adam, who runs Waymark, reads it.`,
  );
  await expect(page.getByText('Your messages', { exact: true })).toHaveCount(0);

  // 1,000 characters is the most, and the count says so.
  const long = 'The tower is stuck. '.repeat(50);
  await box(page).fill(long.slice(0, 999));
  await expect(page.getByText(/999\s*(\/|of)\s*1,000/)).toBeVisible();
  await box(page).pressSequentially('bc');
  await expect(box(page)).toHaveValue(`${long.slice(0, 999)}b`);
  await expect(page.getByText(/1,000\s*(\/|of)\s*1,000/)).toBeVisible();
  expect(await sideways(page)).toEqual([]);
  expect(await axe(page)).toEqual([]);

  await kindList(page).selectOption({ label: 'An idea or a fix' });
  await sendButton(page).click();
  await expect(said(page, SENT)).toBeVisible();
  await expect(box(page)).toHaveValue('');
  await keptFocus(page);
  const [first] = server.calls;
  expect(first).toMatchObject({
    p_kind: 'idea',
    p_body: `${long.slice(0, 999)}b`,
    p_version: version,
    p_user_agent: await page.evaluate(() => navigator.userAgent),
  });
  expect(first?.p_id).toMatch(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/);
  expect(first?.p_place).toMatch(/signal.?tower/i);
  expect(first?.p_screen).toMatch(/320\D+700/);
  await expect(page.getByText('Your messages', { exact: true })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'The tower is stuck.' })).toContainText(
    'Waiting',
  );
  expect(await sideways(page)).toEqual([]);

  await box(page).fill('And a second thing');
  await sendButton(page).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'And a second thing' })).toBeVisible();
  await expect(box(page)).toHaveValue('');
  expect(server.rows).toHaveLength(2);
  expect(server.calls[1]?.p_id).not.toBe(first?.p_id);
});

test('by keyboard alone, at 320 px and 200% text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const server = await start(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await doubled(page);
  await tabTo(page, reportRow(page));
  await page.keyboard.press('Enter');
  await tabTo(page, kindList(page));
  await page.keyboard.type('An');
  await expect(kindList(page).locator('option:checked')).toHaveText('An idea or a fix');
  await tabTo(page, box(page));
  await page.keyboard.type('A louder bell, please');
  await tabTo(page, sendButton(page));
  await page.keyboard.press('Enter');
  await expect(said(page, SENT)).toBeVisible();
  await keptFocus(page);
  expect(server.calls).toMatchObject([{ p_kind: 'idea', p_body: 'A louder bell, please' }]);
  await expect(page.getByRole('listitem').filter({ hasText: 'A louder bell' })).toBeVisible();
  expect(await sideways(page)).toEqual([]);
  expect(await axe(page)).toEqual([]);
});

test('blank words aren’t sent, and two quick taps on Send make one message', async ({
  page,
  hasTouch,
}) => {
  const server = await start(page);
  let answer = () => {};
  server.hold = new Promise((done) => (answer = done));
  await page.goto('/settings');
  await reportRow(page).click();
  await box(page).fill('  \n  ');
  await sendButton(page).click({ force: true }); // it may be disabled
  await box(page).fill('Two taps');
  await doublePress(page, sendButton(page), hasTouch);
  answer();
  await expect(said(page, SENT)).toBeVisible();
  await keptFocus(page);
  expect(server.calls[0]?.p_body).toBe('Two taps');
  expect(new Set(server.calls.map((c) => c.p_id)).size).toBe(1);
  expect(server.rows).toHaveLength(1);
});

test('a lost answer or a failing server keeps the words, and Send again makes one', async ({
  page,
}) => {
  const server = await start(page);
  await page.goto('/settings');
  await reportRow(page).click();
  for (const [how, words] of [
    ['lost', 'The bell is silent'],
    ['down', 'The door sticks'],
  ] as const) {
    const before = server.calls.length;
    server.next = [how];
    await box(page).fill(words);
    await sendButton(page).click();
    await expect(said(page, /try again/i)).toBeVisible();
    await expect(box(page)).toHaveValue(words);
    await keptFocus(page);
    await sendButton(page).click();
    await expect(said(page, SENT)).toBeVisible();
    await expect(box(page)).toHaveValue('');
    const [tried, again] = server.calls.slice(before);
    expect(again?.p_id).toBe(tried?.p_id);
    expect(server.rows.filter((r) => r.body === words)).toHaveLength(1);
  }
  expect(new Set(server.calls.map((c) => c.p_id)).size).toBe(2);
});

test('closing the row while it is being sent loses neither the words nor the news', async ({
  page,
}) => {
  const server = await start(page);
  let answer = () => {};
  server.hold = new Promise((done) => (answer = done));
  server.next = ['down'];
  await page.goto('/settings');
  const row = reportRow(page);
  await row.click();
  await box(page).fill('Shut while sending');
  await sendButton(page).click();
  await row.click();
  await expect(row).toHaveAccessibleDescription('Sending…');
  answer();
  await expect(row).toHaveAccessibleDescription(/try again/i);
  await row.click();
  await expect(box(page)).toHaveValue('Shut while sending');
  await sendButton(page).click();
  await expect(said(page, SENT)).toBeVisible();
  expect(server.calls[1]?.p_id).toBe(server.calls[0]?.p_id);
});

test('words typed while one is on its way stay in the box', async ({ page }) => {
  const server = await start(page);
  let answer = () => {};
  server.hold = new Promise((done) => (answer = done));
  await page.goto('/settings');
  await reportRow(page).click();
  await box(page).fill('The first thing');
  await sendButton(page).click();
  await box(page).fill('A second thought');
  await expect(page.getByRole('button', { name: 'Sending…', exact: true })).toBeVisible();
  answer();
  await expect(said(page, SENT)).toBeVisible();
  await expect(box(page)).toHaveValue('A second thought');
});

test('an older list that answers late doesn’t take a newer one’s place', async ({ page }) => {
  await start(page);
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  let reads = 0;
  // The first read, made as Settings opens, is slow and from before the message was there.
  await page.route('**/rest/v1/rpc/my_messages', async (route) => {
    if (++reads > 1)
      return route.fulfill({
        json: [{ id: 'new', body: 'Newer', created_at: '2026-12-20T12:00:00Z' }],
      });
    await held;
    return route.fulfill({ json: [] });
  });
  await page.goto('/settings');
  await expect.poll(() => reads).toBe(1);
  await reportRow(page).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Newer' })).toBeVisible();
  const late = page.waitForResponse('**/rest/v1/rpc/my_messages');
  answer();
  await (await late).finished();
  // Nothing on the screen says the late one was read: give it a moment to do harm.
  await page.waitForTimeout(500);
  await expect(page.getByRole('listitem').filter({ hasText: 'Newer' })).toBeVisible();
  // The empty line for a failed read takes no room.
  for (const line of await page.locator('.settings__part > p[role="status"]:empty').all())
    await expect(line).toHaveCSS('position', 'absolute');
  await expect(page.locator('.settings__part > p[role="status"]:empty')).toHaveCount(1);
});

test('at either limit it says which, and the words stay', async ({ page }) => {
  const server = await start(page);
  server.next = ['limit', 'full'];
  await page.goto('/settings');
  await reportRow(page).click();
  await box(page).fill('One more thing');
  for (const words of [
    /You.ve sent 5 in the last day\. Try again tomorrow\./,
    /Waymark has had too many messages today\. Try again tomorrow\./,
  ]) {
    await sendButton(page).click();
    await expect(said(page, words)).toBeVisible();
    await expect(box(page)).toHaveValue('One more thing');
    await keptFocus(page);
  }
  await expect(said(page, SENT)).toHaveCount(0);
});

test('when the list can’t be read it says so and still sends; after a reload, the square', async ({
  page,
}) => {
  const server = await start(page);
  server.listDown = true;
  await page.goto('/signal-tower');
  await expect(page.getByRole('heading', { level: 1, name: 'Signal Tower' })).toBeVisible();
  await page.goto('/settings'); // a fresh load: the last place is forgotten
  await reportRow(page).click();
  await expect(said(page, /couldn.t .*your messages/i)).toBeVisible();
  await expect(goesAlong(page)).toContainText(/visited \([^)]*square[^)]*\)/i);
  await box(page).fill('Still getting through');
  await sendButton(page).click();
  await expect(said(page, SENT)).toBeVisible();
  expect(server.calls[0]?.p_place).toMatch(/square/i);
});

// The dates on screen are the reader’s own day: noon UTC is the next one from UTC+12 on.
test.describe(() => {
  test.use({ timezoneId: 'UTC' });

  test('Adam’s answer is told on the closed row and read under the form, all as letters', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const html = '<img src=x onerror="window.pwned=1">';
    const link = `see https://example.com/${'long'.repeat(20)}`;
    const row = (id: string, more: Partial<Row>): Row => ({
      id: `00000000-0000-4000-8000-0000000000${id}`,
      kind: 'bug',
      body: '',
      place: 'Signal Tower',
      version,
      user_agent: 'e2e',
      screen: '320x700',
      created_at: '2026-12-20T12:00:00Z',
      closed_at: null,
      answer: null,
      ...more,
    });
    await start(page, [
      row('a2', { body: html, created_at: '2026-12-27T12:00:00Z' }),
      row('a1', {
        body: link,
        created_at: '2026-12-24T12:00:00Z',
        closed_at: '2026-12-26T12:00:00Z',
        answer: '<b>Fixed</b> in the next one',
      }),
    ]);
    await page.goto('/settings');
    await expect(reportRow(page)).toHaveAccessibleDescription('Adam answered on Dec 26');
    await reportRow(page).click();
    const items = page.getByRole('listitem').filter({ hasText: /Waiting|Closed/ });
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText(html);
    await expect(items.nth(0)).toContainText('Dec 27');
    await expect(items.nth(0)).toContainText('Waiting');
    await expect(items.nth(1)).toContainText(link);
    await expect(items.nth(1)).toContainText('Closed');
    await expect(items.nth(1)).toContainText('<b>Fixed</b> in the next one');
    await expect(items.getByRole('link')).toHaveCount(0);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(await page.evaluate(() => 'pwned' in window)).toBe(false);
    await doubled(page);
    expect(await sideways(page)).toEqual([]);
    expect(await axe(page)).toEqual([]);
  });
});

test('a friend’s name never goes along; your own house is a place', async ({ page }) => {
  const basma = '00000000-0000-4000-8000-0000000000b1';
  const server = await start(page, [], {
    fellowship: { friends: [friendCard(basma, 'Basma')], homes: { [basma]: STARTER } },
  });
  await page.goto('/');
  await page.getByRole('link', { name: /^Your House:/ }).click();
  await expect(page.getByRole('group', { name: /^Your room/ })).toBeVisible();
  await page.goBack();
  await page.getByRole('link', { name: 'Basma, a friend: visit their house' }).click();
  await expect(page.getByRole('group', { name: /^Basma’s room/ })).toBeVisible();
  await page.goBack();
  await page.getByRole('link', { name: 'Settings' }).click();
  await reportRow(page).click();
  await expect(goesAlong(page)).toContainText(/visited \([^)]*house[^)]*\)/i);
  await expect(goesAlong(page)).not.toContainText('Basma');
  await box(page).fill('The chair floats');
  await sendButton(page).click();
  await expect(said(page, SENT)).toBeVisible();
  expect(server.calls[0]?.p_place).toMatch(/house/i);
  expect(server.calls[0]?.p_place).not.toMatch(/basma|visit|0000/i);
});

test('the privacy words name messages, and say what is true of backups', async ({ page }) => {
  await start(page);
  // Any space between the words: the front page's source wraps the sentence over lines.
  const sentence = new RegExp(
    'name, email, progress, settings, activity and the messages you send (Adam|him), never your notes, recordings or pasted lyrics\\.'.replaceAll(
      ' ',
      '\\s+',
    ),
    'i',
  );
  await page.goto('/settings');
  await expect(page.getByRole('main')).toContainText(sentence);
  await page.getByRole('button', { name: 'Delete my account', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await expect(dialog).toContainText(/messages/i);
  await expect(dialog).toContainText(BACKUP);
  await expect(dialog).not.toContainText('bring it back');
  await page.goto('/guidebook?page=leaving');
  await expect(page.getByRole('main')).toContainText(/messages/i);
  await expect(page.getByRole('main')).toContainText(BACKUP);
  await page.goto('/welcome/');
  await expect(page.locator('body')).toContainText(sentence);
  expect(readFileSync('docs/design/landing/copy.md', 'utf8')).toMatch(sentence);
});

// Kept for the visit, never on disk (#1536).

const squareLink = (page: Page) => page.getByRole('link', { name: 'Back to the square' });
const settingsLink = (page: Page) => page.getByRole('link', { name: 'Settings', exact: true });

/** To the square and back, as the player goes: the app is not loaded again. */
async function awayAndBack(page: Page, meanwhile = async () => {}) {
  await squareLink(page).click();
  await expect(settingsLink(page)).toBeVisible();
  await meanwhile();
  await settingsLink(page).click();
  await expect(reportRow(page)).toHaveAttribute('aria-expanded', 'false');
}

/** What the browser could write to disk. */
const onDisk = (page: Page) =>
  page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state as unknown]),
  );

test('a send that fails after you left is told on return, and Send again makes one', async ({
  page,
}) => {
  const server = await start(page);
  await page.goto('/settings');
  await reportRow(page).click();
  // A failing server, and an answer lost after the message was stored.
  for (const [how, words] of [
    ['down', 'The door sticks'],
    ['lost', 'The bell is silent'],
  ] as const) {
    const before = server.calls.length;
    let answer = () => {};
    server.hold = new Promise((done) => (answer = done));
    server.next = [how];
    await kindList(page).selectOption({ label: 'An idea or a fix' });
    await box(page).fill(words);
    await sendButton(page).click();
    await expect.poll(() => server.calls.length).toBe(before + 1);
    await awayAndBack(page, async () => {
      const lost = how === 'lost';
      const ofSend = (r: Request) => r.url().includes('/send_message');
      const failed = lost
        ? page.waitForEvent('requestfailed', ofSend)
        : page.waitForEvent('requestfinished', ofSend);
      answer();
      await failed;
    });

    await expect(reportRow(page)).toHaveAccessibleDescription('Couldn’t send it. Try again.');
    await reportRow(page).click();
    await expect(box(page)).toHaveValue(words);
    await expect(kindList(page).locator('option:checked')).toHaveText('An idea or a fix');
    await expect(said(page, 'Couldn’t send it. Try again.')).toBeVisible();
    expect(await onDisk(page)).not.toContain(words);
    // Looked at, left again without a press: the words are still there.
    await awayAndBack(page);
    await reportRow(page).click();
    await expect(box(page)).toHaveValue(words);

    await sendButton(page).click();
    await expect(said(page, SENT)).toBeVisible();
    await expect(box(page)).toHaveValue('');
    const [tried, again] = server.calls.slice(before);
    expect(again).toMatchObject({ p_id: tried?.p_id, p_kind: 'idea', p_body: words });
    expect(server.rows.filter((r) => r.body === words)).toHaveLength(1);
  }
});

test('back while it is still on its way: “Sending…”, no second one, and the answer lands here', async ({
  page,
}) => {
  const server = await start(page);
  let answer = () => {};
  server.hold = new Promise((done) => (answer = done));
  await page.goto('/settings');
  await reportRow(page).click();
  await box(page).fill('Slow to arrive');
  await sendButton(page).click();
  await awayAndBack(page);

  await expect(reportRow(page)).toHaveAccessibleDescription('Sending…');
  await reportRow(page).click();
  await expect(box(page)).toHaveValue('Slow to arrive');
  const sending = page.getByRole('button', { name: 'Sending…', exact: true });
  await sending.click({ force: true }); // a hurried player presses it anyway
  answer();
  await expect(said(page, SENT)).toBeVisible();
  await expect(box(page)).toHaveValue('');
  await expect(page.getByRole('listitem').filter({ hasText: 'Slow to arrive' })).toBeVisible();
  expect(server.calls).toHaveLength(1);

  await awayAndBack(page);
  await expect(reportRow(page)).not.toHaveAccessibleDescription(/couldn.t send|sending/i);
  await reportRow(page).click();
  await expect(box(page)).toHaveValue('');
});

test('words left unsent are there on return, gone once sent, and gone after a reload', async ({
  page,
}) => {
  const server = await start(page);
  await page.goto('/settings');
  await reportRow(page).click();
  await kindList(page).selectOption({ label: 'A complaint or something else' });
  await box(page).fill('Half a thought');
  await awayAndBack(page);

  await expect(reportRow(page)).toHaveAccessibleDescription('Only Adam reads it');
  await reportRow(page).click();
  await expect(box(page)).toHaveValue('Half a thought');
  await expect(kindList(page).locator('option:checked')).toHaveText(
    'A complaint or something else',
  );
  await expect(said(page, /couldn.t send/i)).toHaveCount(0);
  expect(await onDisk(page)).not.toContain('Half a thought');

  // Sent, then left: it succeeds with nobody looking.
  let answer = () => {};
  server.hold = new Promise((done) => (answer = done));
  await sendButton(page).click();
  await expect.poll(() => server.calls.length).toBe(1);
  await awayAndBack(page, async () => {
    const answered = page.waitForResponse('**/rest/v1/rpc/send_message');
    answer();
    await (await answered).finished();
  });
  await expect(reportRow(page)).not.toHaveAccessibleDescription(/couldn.t send|sending/i);
  await reportRow(page).click();
  await expect(box(page)).toHaveValue('');
  await expect(page.getByRole('listitem').filter({ hasText: 'Half a thought' })).toBeVisible();

  await box(page).fill('A new one');
  await sendButton(page).click();
  await expect(said(page, SENT)).toBeVisible();
  expect(server.rows.map((r) => r.body)).toEqual(['A new one', 'Half a thought']);

  // Words the player wiped out don't come back.
  await box(page).fill('Never mind');
  await box(page).fill('');
  await awayAndBack(page);
  await reportRow(page).click();
  await expect(box(page)).toHaveValue('');

  await box(page).fill('Gone with a reload');
  await page.reload();
  await reportRow(page).click();
  await expect(box(page)).toHaveValue('');
});

test('the next account on the device never sees the words: a switch, then a sign-out', async ({
  page,
}) => {
  await besideKeeper(page);
  const server = await start(page);
  server.next = ['down'];
  await page.goto('/settings');
  await reportRow(page).click();
  await box(page).fill('Only for the first account');
  await sendButton(page).click();
  await expect(said(page, /couldn.t send/i)).toBeVisible();

  await page.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => who(page)).toBe(KEEPER_ID);
  await settingsLink(page).click();
  await expect(reportRow(page)).not.toHaveAccessibleDescription(/couldn.t send|sending/i);
  await reportRow(page).click();
  await expect(box(page)).toHaveValue('');
  await expect(said(page, /couldn.t send/i)).toHaveCount(0);

  await box(page).fill('Only for the second account');
  await awayAndBack(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/welcome\//);
  // The same tab, and somebody else signs in.
  await page.goto('/login');
  await page.getByLabel('Email').fill('adam@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await settingsLink(page).click();
  await reportRow(page).click();
  await expect(box(page)).toHaveValue('');
});

/** How `words` are drawn: the direction they're set in, and whether they end on the left. */
const drawn = (line: Locator, words: string) =>
  line.evaluate((el, words) => {
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = text.nextNode(); n; n = text.nextNode()) {
      const at = n.textContent?.indexOf(words) ?? -1;
      if (at < 0) continue;
      const left = (i: number) => {
        const range = document.createRange();
        range.setStart(n, i);
        range.setEnd(n, i + 1);
        return range.getBoundingClientRect().left;
      };
      return {
        direction: getComputedStyle(n.parentElement as Element).direction,
        endsOnTheLeft: left(at + words.length - 1) < left(at),
      };
    }
    return null;
  }, words);

test('Arabic reads right to left in the box, in what was sent and in Adam’s answer', async ({
  page,
}) => {
  const arabic = 'الدرس لا يعمل.';
  const reply = 'تم الإصلاح الآن.';
  const rtl = { direction: 'rtl', endsOnTheLeft: true };
  const ltr = { direction: 'ltr', endsOnTheLeft: false };
  const row = (id: string, body: string, answer: string, at: string): Row => ({
    id: `00000000-0000-4000-8000-0000000000${id}`,
    kind: 'bug',
    body,
    place: 'the square',
    version,
    user_agent: 'e2e',
    screen: '390x800',
    created_at: at,
    closed_at: at,
    answer,
  });
  await start(page, [
    row('a2', arabic, 'Fixed now.', '2026-12-22T12:00:00Z'),
    row('a1', 'The lesson is stuck.', reply, '2026-12-20T12:00:00Z'),
    // Both kinds of line in one message, each way round.
    row('a0', `This line is wrong:\n${arabic}`, `${reply}\nTry it again.`, '2026-12-18T12:00:00Z'),
    row('a3', `${arabic}\nIt says so.`, `Now it reads:\n${reply}`, '2026-12-16T12:00:00Z'),
  ]);
  await page.goto('/settings');
  await reportRow(page).click();

  await box(page).fill(arabic);
  await expect(box(page)).toHaveCSS('direction', 'rtl');
  await box(page).fill('The lesson is stuck.');
  await expect(box(page)).toHaveCSS('direction', 'ltr');

  // Each set of words goes its own way, whatever the other one in the same message does.
  const items = page.getByRole('listitem').filter({ hasText: 'Closed' });
  await expect(items).toHaveCount(4);
  expect(await drawn(items.nth(0), arabic)).toEqual(rtl);
  expect(await drawn(items.nth(0), 'Fixed now.')).toEqual(ltr);
  expect(await drawn(items.nth(1), 'The lesson is stuck.')).toEqual(ltr);
  // The answer's line starts with the English “Adam:”, and the Arabic after it still ends left.
  expect(await drawn(items.nth(1), reply)).toEqual(rtl);
  // Line by line, as in the box: in one message, and in an answer of several lines.
  for (const [item, english] of [
    [items.nth(2), ['This line is wrong:', 'Try it again.']],
    [items.nth(3), ['It says so.', 'Now it reads:']],
  ] as const) {
    for (const words of [arabic, reply])
      expect((await drawn(item, words))?.endsOnTheLeft).toBe(true);
    for (const words of english) expect((await drawn(item, words))?.endsOnTheLeft).toBe(false);
  }
});
