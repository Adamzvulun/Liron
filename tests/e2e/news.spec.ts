import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, expectCrash, fadesDone, pastDoubleTap, test } from './fixtures.ts';
import { fakeSupabase, PASSWORD, signedIn } from './fake-supabase.ts';
import { doublePress } from './second-tap.ts';

// The What’s new page (#1511): what the latest release brought, then what is planned.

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

test('the page’s own link goes back to the square', async ({ page, hasTouch }) => {
  await openSettings(page);
  await (hasTouch ? row(page).tap() : row(page).click());
  await arrived(page);
  await (hasTouch ? back(page).tap() : back(page).click());
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Signal Tower' })).toBeVisible();
  await expect(page).toHaveTitle('Waymark');
});

for (const [width, height] of [
  [1440, 900],
  [844, 390],
] as const)
  test(`at ${width}x${height} “Back to the square” starts at the panel’s edge, as on Settings`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openNews(page);
    await fadesDone(page);
    const apart = () =>
      page.evaluate(() => {
        const left = (s: string) => document.querySelector(s)?.getBoundingClientRect().x ?? NaN;
        return Math.abs(left('main > .back') - left('main > .panel'));
      });
    expect(await apart()).toBeLessThan(1);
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

test('a double press on the row is one step: one Back returns to Settings', async ({
  page,
  hasTouch,
}) => {
  await openSettings(page);
  await doublePress(page, row(page), hasTouch);
  await arrived(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(settings(page)).toBeVisible();
});

test('the address opens the page signed in, stays on a reload, and leads to the square', async ({
  page,
}) => {
  await openNews(page);
  await expect(heading(page)).toBeFocused();
  await expect(page).toHaveTitle(TITLE);
  await page.reload();
  await arrived(page);
  await back(page).click();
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
  await openNews(page);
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

for (const width of [320, 375])
  for (const large of [false, true])
    test(`at ${width} px${large ? ' with 200% text' : ''} nothing is cut and nothing slides sideways`, async ({
      page,
    }) => {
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
    });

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

/**
 * From Settings on, the scripts first asked for are the page’s own: they are 404s until the page
 * is loaded again, or for good. Says how often it loaded and how many were missed.
 */
async function pageFileLost(page: Page, forGood: boolean) {
  await openSettings(page);
  await page.waitForLoadState('networkidle'); // Settings has all of its own files
  const seen = { loads: 0, missed: 0 };
  const gone = new Set<string>();
  page.on('request', (r) => {
    if (r.isNavigationRequest()) seen.loads++;
  });
  await page.route('**/assets/*.js', (route) => {
    const url = route.request().url();
    if (!seen.loads) gone.add(url);
    else if (!forGood || !gone.has(url)) return route.continue();
    seen.missed++;
    return route.fulfill({ status: 404, body: 'Not found' });
  });
  await row(page).click();
  return seen;
}

test('its file fails to load once: the page reloads itself once and shows', async ({ page }) => {
  expectCrash();
  const seen = await pageFileLost(page, false);
  await arrived(page);
  await expect(heading(page)).toBeFocused();
  expect(seen.missed).toBeGreaterThan(0);
  expect(seen.loads).toBe(1);
});

test('its file stays missing: one reload, then it says so, with a way to the square', async ({
  page,
}) => {
  expectCrash();
  const seen = await pageFileLost(page, true);
  await expect.poll(() => seen.loads).toBe(1);
  const card = page.getByRole('alert');
  await expect(card).toContainText('Something went wrong on this screen');
  await expect(card.getByRole('button', { name: 'Reload' })).toBeVisible();
  expect(seen.loads).toBe(1);
  await card.getByRole('link', { name: 'Back to the square' }).click();
  await expect(page.getByRole('heading', { name: 'Signal Tower' })).toBeVisible();
});
