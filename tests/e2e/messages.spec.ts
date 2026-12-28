import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { STARTER } from '../../src/core/home/layout.ts';
import { expect, fadesDone, test } from './fixtures.ts';
import { friendCard, KEEPER_ID, PASSWORD } from './fake-supabase.ts';
import { start, type Row } from './message-server.ts';
import { doublePress } from './second-tap.ts';
import { besideKeeper, who } from './two-accounts.ts';

// A problem or an idea, sent from Settings, and Adam's answer read there (#1515).

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const SENT = 'Sent. Adam will read it, and any answer appears here.';
const BACKUP = 'A copy stays in our locked weekly backup for up to 90 days, then it is gone too.';

// The row, not the icon of the same name at the top of Settings (#1555).
const reportRow = (page: Page) =>
  page
    .getByRole('button', { name: 'Report a problem or send an idea', exact: true })
    .and(page.locator(':not(.message-icon)'));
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

test(
  'from the Signal Tower, at 320 px: one sent with what goes along, then another',
  { tag: '@phone' },
  async ({ page }) => {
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
    await expect(
      page.getByRole('listitem').filter({ hasText: 'The tower is stuck.' }),
    ).toContainText('Waiting');
    expect(await sideways(page)).toEqual([]);

    await box(page).fill('And a second thing');
    await sendButton(page).click();
    await expect(
      page.getByRole('listitem').filter({ hasText: 'And a second thing' }),
    ).toBeVisible();
    await expect(box(page)).toHaveValue('');
    expect(server.rows).toHaveLength(2);
    expect(server.calls[1]?.p_id).not.toBe(first?.p_id);
  },
);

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
  await expect(box(page)).toHaveAttribute('dir', 'auto'); // Arabic reads right to left
  await tabTo(page, sendButton(page));
  await page.keyboard.press('Enter');
  await expect(said(page, SENT)).toBeVisible();
  await keptFocus(page);
  expect(server.calls).toMatchObject([{ p_kind: 'idea', p_body: 'A louder bell, please' }]);
  await expect(page.getByRole('listitem').filter({ hasText: 'A louder bell' })).toBeVisible();
  expect(await sideways(page)).toEqual([]);
  expect(await axe(page)).toEqual([]);
});

test('a lost answer or a failing server keeps the words, and Send again makes one', async ({
  page,
}) => {
  const server = await start(page);
  server.listDown = true; // the list can’t be read: it still sends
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
    await expect(said(page, 'Couldn’t send it. Try again.')).toBeVisible();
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

test('the privacy words name messages, and say what is true of backups', async ({ page }) => {
  await start(page);
  // Any space between the words: the front page's source wraps the sentence over lines.
  const sentence = new RegExp(
    'name, email, progress, settings, activity and the messages you send (Adam|him), never your notes, recordings or pasted lyrics\\. Adam can also change your name, your daily goal and the stories you follow, give you gold or gems, and put you back at the start of a subject\\. Adam can block you from signing in, let you back in, and delete your account\\.'.replaceAll(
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
