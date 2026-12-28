import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, fadesDone, pastDoubleTap, press, test } from './fixtures.ts';
import {
  FAKE_SUPABASE_URL,
  fakeSupabase,
  GUIDE_SAID,
  PASSWORD,
  signedIn,
} from './fake-supabase.ts';

// The What’s new page (#1511): what is new since the release the player had, then what is planned.

interface News {
  releases: { version: string; groups: { title: string; lines: string[] }[] }[];
  planned: string[];
}
/** The page’s words, read only once the page is up, so that each journey fails by itself. */
const news = () => JSON.parse(readFileSync('content/core/news.json', 'utf8')) as News;
const minor = (version: string) => version.split('.').slice(0, 2).join('.');
const PROMISE = 'These are plans, not promises. They may change, and so may their order.';
const TITLE = 'What’s new – Waymark';

const row = (page: Page) => page.getByRole('link', { name: 'What’s new', exact: true });
const heading = (page: Page) => page.getByRole('heading', { level: 1, name: 'What’s new' });
const settings = (page: Page) => page.getByRole('heading', { level: 1, name: 'Settings' });
const back = (page: Page) => page.getByRole('link', { name: 'Back to the square' });

async function openSettings(page: Page) {
  await signedIn(page);
  await page.goto('/settings');
  await expect(settings(page)).toBeVisible();
  await expect(row(page)).toBeVisible();
}

/** The page is up once the last planned line is: the words come with it. */
async function arrived(page: Page) {
  await expect(page).toHaveURL(/\/whats-new$/);
  await expect(heading(page)).toBeVisible();
  const last = news().planned.at(-1);
  if (!last) throw new Error('nothing planned in content/core/news.json');
  await expect(page.getByRole('main').getByText(last, { exact: true })).toBeVisible();
}

async function openNews(page: Page) {
  await signedIn(page);
  await page.goto('/whats-new');
  await arrived(page);
}

test('Settings, Help has the row between Guidebook and Credits; a tap opens the page, and Back returns, twice over', async ({
  page,
  hasTouch,
}) => {
  await openSettings(page);
  const help = page.locator('.settings__group', {
    has: page.getByRole('heading', { name: 'Help' }),
  });
  await expect(help.locator('.settings__press')).toHaveText([
    'Guidebook',
    'What’s new',
    'Report a problem or send an idea',
    'Credits',
  ]);
  await expect(row(page)).toHaveAccessibleDescription('The latest changes, and what’s planned');
  for (let visit = 1; visit <= 2; visit++) {
    await pastDoubleTap(page); // sooner on the same spot is a double tap (#1194)
    await (hasTouch ? row(page).tap() : row(page).click());
    await arrived(page);
    await expect(heading(page)).toBeFocused();
    await expect(page).toHaveTitle(TITLE);
    await page.goBack();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(settings(page)).toBeVisible();
    await expect(page).toHaveTitle('Settings – Waymark');
  }
});

test('by keyboard: Tab to the row, Enter, and back by the browser and by the page’s link', async ({
  page,
}) => {
  await openSettings(page);
  const toRow = async () => {
    await settings(page).focus();
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      if (await row(page).evaluate((e) => e === document.activeElement)) break;
    }
    await expect(row(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await arrived(page);
    await expect(heading(page)).toBeFocused();
  };
  await toRow();
  await page.goBack();
  await expect(settings(page)).toBeVisible();
  await toRow();
  // The one way back is above the heading, as on Settings.
  await page.keyboard.press('Shift+Tab'); // the message icon, across from it (#1555)
  await page.keyboard.press('Shift+Tab');
  await expect(back(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Signal Tower' })).toBeVisible();
});

test('signed out, the address asks to sign in and shows no news; signed in, the page follows', async ({
  page,
}) => {
  await fakeSupabase(page);
  await page.goto('/whats-new');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(heading(page)).toHaveCount(0);
  await expect(page.getByText(PROMISE)).toHaveCount(0);
  await page.getByLabel('Email').fill('adam@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await arrived(page);
});

test('the newest release comes first, then the plans with “plans, not promises”, and no date', async ({
  page,
}) => {
  // A player who had the newest release already (#1600): what others get is told below.
  await signedIn(page, [], [], null, [], { guideSeen: [...GUIDE_SAID, idOf(newestVersion())] });
  await page.goto('/whats-new');
  await arrived(page);
  const { releases, planned } = news();
  const newest = releases[0];
  if (!newest) throw new Error('no release in content/core/news.json');
  const release = `New in ${minor(newest.version)}`;
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 2 })).toHaveText([release, 'What’s planned']);

  // Read in the page’s order: each thing is looked for after the one before it.
  const text = (await main.textContent()) ?? '';
  let at = 0;
  const next = (words: string) => {
    const found = text.indexOf(words, at);
    expect(found, `“${words}” in its place`).toBeGreaterThanOrEqual(0);
    at = found + words.length;
  };
  next(release);
  for (const group of newest.groups) {
    next(group.title);
    group.lines.forEach(next);
  }
  next('What’s planned');
  next(PROMISE);
  planned.forEach(next);

  // Every release of this X.Y is shown, above the plans; no older one is.
  const shown = releases.filter((r) => minor(r.version) === minor(newest.version));
  const lines = (list: News['releases']) => list.flatMap((r) => r.groups.flatMap((g) => g.lines));
  const above = text.slice(0, text.indexOf('What’s planned'));
  for (const line of lines(shown)) {
    expect(above, line).toContain(line);
    await expect(main.getByText(line, { exact: true }).first()).toBeVisible();
  }
  for (const line of lines(releases.filter((r) => !shown.includes(r))))
    if (!lines(shown).includes(line) && !planned.includes(line)) expect(text).not.toContain(line);
  for (const line of planned)
    await expect(main.getByText(line, { exact: true }).first()).toBeVisible();

  await expect(main.locator('time')).toHaveCount(0);
  const months =
    'January|February|March|April|June|July|August|September|October|November|December';
  expect(await main.innerText()).not.toMatch(
    new RegExp(
      `\\b(${months})\\b|\\bMay \\d|\\b20\\d\\d\\b|\\b\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}\\b`,
    ),
  );
});

/** Words off the side of the screen, or cut by a box that hides or scrolls them sideways. */
const cut = (page: Page) =>
  page.evaluate(() => {
    const wide = document.documentElement.clientWidth;
    const found: string[] = [];
    const walker = document.createTreeWalker(
      document.querySelector('main') as Element,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      if (!text) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 1);
      if (rects.some((r) => r.left < -1 || r.right > wide + 1)) found.push(`off screen: ${text}`);
      for (let box = node.parentElement; box; box = box.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(box);
        const edge = box.getBoundingClientRect();
        // A box of no size is there for screen readers only.
        if (box === document.documentElement || box === document.body || edge.width <= 1) continue;
        if (overflowX !== 'visible' && rects.some((r) => r.right > edge.right + 1))
          found.push(`cut at the side: ${text}`);
        if (/hidden|clip/.test(overflowY) && rects.some((r) => r.bottom > edge.bottom + 1))
          found.push(`cut below: ${text}`);
      }
    }
    return found;
  });

test(
  `at 320 px with 200% text nothing is cut and nothing slides sideways`,
  { tag: '@phone' },
  async ({ page }) => {
    const width = 320;
    const large = true;
    await page.setViewportSize({ width, height: 640 });
    await openNews(page);
    if (large)
      // Twice the city’s own 112.5%.
      await page.addStyleTag({ content: ':root { font-size: 225%; }' });
    await page.evaluate(() => document.fonts.ready);
    await fadesDone(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    expect(await cut(page)).toEqual([]);
    const last = page.getByRole('main').getByText(news().planned.at(-1) ?? '', { exact: true });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
  },
);

test('axe finds nothing on the page (WCAG 2.2 AA)', async ({ page }) => {
  await openNews(page);
  await page.waitForLoadState('networkidle'); // the painting behind the page, for contrast
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`))).toEqual(
    [],
  );
});

/*
 * #1600: everything since the release the player last had, newest first. Written before the code.
 * What the player had is an id in the profile’s guide_seen, `news:2-3-0` for 2.3.0, saved through
 * guide_mark: the highest such id, known to news.json or not. None, but `welcome`: they had 2.0.0.
 * Neither: a new player, who gets the newest only.
 */

const idOf = (version: string) => `news:${version.replaceAll('.', '-')}`;
const newestVersion = () => news().releases[0]?.version ?? '';
const newer = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true }) > 0;

/** Each X.Y shown to a player who last had `had` (none: a new player), with its groups. */
function since(had?: string) {
  const shown = news().releases.filter(
    (r) =>
      minor(r.version) === minor(newestVersion()) || (had !== undefined && newer(r.version, had)),
  );
  return [...new Set(shown.map((r) => minor(r.version)))].map((m) => ({
    minor: m,
    groups: shown.filter((r) => minor(r.version) === m).flatMap((r) => r.groups),
  }));
}

/** The page holds exactly this, in this order: every heading at its level, and every line. */
async function shows(page: Page, had?: string) {
  const main = page.getByRole('main');
  const sections = since(had);
  const level = (n: number) => main.getByRole('heading', { level: n });
  await expect(level(2)).toHaveText([
    ...sections.map((s) => `New in ${s.minor}`),
    'What’s planned',
  ]);
  await expect(level(3)).toHaveText(sections.flatMap((s) => s.groups.map((g) => g.title)));
  await expect(main.getByRole('heading')).toHaveText([
    'What’s new',
    ...sections.flatMap((s) => [`New in ${s.minor}`, ...s.groups.map((g) => g.title)]),
    'What’s planned',
  ]);
  await expect(main.getByRole('listitem')).toHaveText([
    ...sections.flatMap((s) => s.groups.flatMap((g) => g.lines)),
    ...news().planned,
  ]);
}

/** Every guide_mark the page sends, one list of ids per call. */
function marks(page: Page) {
  const calls: string[][] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/rest/v1/rpc/guide_mark'))
      calls.push([...(r.postDataJSON() as { p_ids: string[] }).p_ids].sort());
  });
  return calls;
}
const releaseMarks = (calls: string[][]) => calls.flat().filter((id) => id.startsWith('news:'));

test('from 2.0.0: every later release, newest first; the next visit and a reload show the newest only', async ({
  page,
  hasTouch,
}) => {
  expect(since('2.0.0').length, 'releases after 2.0.0').toBeGreaterThan(1);
  const calls = marks(page);
  await openSettings(page); // the fake’s old hand: `welcome`, and no release yet
  await (hasTouch ? row(page).tap() : row(page).click());
  await arrived(page);
  await shows(page, '2.0.0');
  await expect.poll(() => releaseMarks(calls)).toEqual([idOf(newestVersion())]);
  // Marked as seen, and the list stays whole while the page is open.
  await page.waitForTimeout(500);
  await shows(page, '2.0.0');

  await page.goBack();
  await expect(settings(page)).toBeVisible();
  await pastDoubleTap(page);
  await (hasTouch ? row(page).tap() : row(page).click());
  await arrived(page);
  await shows(page, newestVersion());

  await page.reload();
  await arrived(page);
  await shows(page, newestVersion());
  expect(releaseMarks(calls)).toEqual([idOf(newestVersion())]);
});

test('on a slow connection nothing is marked before the profile is read, then all of it shows', async ({
  page,
}) => {
  const calls = marks(page);
  await signedIn(page);
  let answer = () => {};
  const gate = new Promise<void>((done) => (answer = done));
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/profiles*`, async (route) => {
    await gate;
    await route.fallback();
  });
  const asked = page.waitForRequest(`${FAKE_SUPABASE_URL}/rest/v1/profiles*`);
  await page.goto('/whats-new');
  await asked;
  await page.waitForTimeout(1000);
  expect(calls).toEqual([]);
  answer();
  await arrived(page);
  await shows(page, '2.0.0');
  await expect.poll(() => releaseMarks(calls)).toEqual([idOf(newestVersion())]);
});

/** From the square: Settings, then the row. */
async function fromSettings(page: Page, hasTouch: boolean) {
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(row(page)).toBeVisible();
  await pastDoubleTap(page);
  await (hasTouch ? row(page).tap() : row(page).click());
  await arrived(page);
}

test('“Show me around again” marks no release: what was missed is still shown', async ({
  page,
  hasTouch,
}) => {
  const calls = marks(page);
  await signedIn(page, [], [], { unlocked: 3, runs: 2 });
  await page.goto('/guidebook');
  await page.getByRole('button', { name: 'Show me around again' }).click();
  const card = page.getByRole('region', { name: 'Nour, the lamplighter' });
  for (const name of ['Show me around', 'Next', 'Next', 'Got it'])
    await press(card.getByRole('button', { name, exact: true }));
  await expect(card).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(releaseMarks(calls)).toEqual([]);
  await fromSettings(page, hasTouch);
  await shows(page, '2.0.0');
});
