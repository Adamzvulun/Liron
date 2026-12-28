import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, friendCard, signedIn, type Extras } from './fake-supabase.ts';
import { fromTheSquare } from './opening.ts';

// A place whose code or answer never comes says so after 10 seconds, with a way to try again,
// instead of waiting for good in silence (#1204).

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const LATE = 'This is taking longer than it should.';

const rpc = (name: string) => `${FAKE_SUPABASE_URL}/rest/v1/rpc/${name}`;
const ARENA_ANSWER = rpc('my_challenges');
const RECORDS = `${FAKE_SUPABASE_URL}/rest/v1/profiles*`;

/** Holds back every request for `url`, for good unless the test lets it through. */
async function holdBack(page: Page, url: string) {
  const waiting: Route[] = [];
  let through = false;
  await page.route(url, async (route) => {
    if (through) await route.fallback();
    else waiting.push(route);
  });
  const end = async (how: (route: Route) => Promise<void>) => {
    through = true;
    await Promise.all(waiting.splice(0).map(how));
  };
  return {
    asked: () => waiting.length,
    /** New requests get through; what was asked for already never arrives. */
    open: () => {
      through = true;
    },
    /** What was asked for arrives after all. */
    arrive: () => end((route) => route.fallback()),
    /** What was asked for fails after all. */
    fail: () => end((route) => route.fulfill({ status: 500, json: { message: 'down' } })),
  };
}

/** Signed in on a clock the test can move, walking to `path` with `url` held back. */
async function visit(page: Page, path: string, url: string) {
  const extras: Extras = { fellowship: { friends: [] } };
  if (path.startsWith('/house/visit/'))
    extras.fellowship = { friends: [friendCard(BASMA, 'Basma')] };
  await signedIn(page, [], [], null, [], extras);
  // After `signedIn`: the route added last is asked first.
  const hold = await holdBack(page, url);
  await page.clock.install();
  const records = page.waitForResponse(RECORDS);
  await fromTheSquare(page, path);
  // The wait that lasts has begun: the held thing was asked for, and the player's records are
  // in (a wait for them may come first, and its ten seconds are not these).
  await expect.poll(hold.asked, { intervals: [50] }).toBeGreaterThan(0);
  await records;
  return hold;
}

const again = (page: Page) => page.getByRole('button', { name: 'Try again' });
const lateStatus = (page: Page) => page.getByRole('status').filter({ hasText: LATE });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
/** Only the open Arena has this, for a player with no friends. */
const arenaOpen = (page: Page) => page.getByText(/Friends challenge each other here/);

/** Nothing more at 5 seconds, then by 11 the line and the button. The clock also runs by itself,
 * so the first step stays well short of 10 for a slow runner. */
async function turnsLate(page: Page) {
  await page.clock.runFor(5_000);
  await expect(page.getByText(LATE)).toHaveCount(0);
  await expect(again(page)).toHaveCount(0);
  await page.clock.runFor(6_000);
  await expect(lateStatus(page)).toHaveCount(1);
  await expect(again(page)).toBeVisible();
}

async function noLongerLate(page: Page) {
  await expect(page.getByText(LATE)).toHaveCount(0);
  await expect(again(page)).toHaveCount(0);
}

test.describe('a place that keeps you waiting (#1204)', () => {
  test('one status says it all; the button takes no focus, and Tab and Enter reach it', async ({
    page,
  }) => {
    const hold = await visit(page, '/arena', ARENA_ANSWER);
    await expect(title(page)).toBeFocused();
    const status = page.getByRole('status').filter({ hasText: 'Opening the gates…' });
    await expect(status).toHaveText('Opening the gates…');
    // Marked, to see that the same live region gets the line: a new one may not be read out.
    await status.evaluate((el) => el.setAttribute('data-first', 'yes'));
    await turnsLate(page);
    await expect(status).toHaveCount(1);
    await expect(status).toHaveText(
      /^Opening the gates…\s*This is taking longer than it should\.$/,
    );
    await expect(status).toHaveAttribute('data-first', 'yes');
    await expect(status.getByRole('button')).toHaveCount(0);
    await expect(title(page)).toBeFocused();

    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);

    await page.keyboard.press('Tab');
    await expect(again(page)).toBeFocused();
    hold.open();
    await page.keyboard.press('Enter');
    await expect(arenaOpen(page)).toBeVisible();
    await noLongerLate(page);
  });

  test(
    'at 320 px with 200% text, nothing scrolls sideways and the button is whole',
    { tag: '@phone' },
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await visit(page, '/arena', ARENA_ANSWER);
      await expect(page.getByText('Opening the gates…')).toBeVisible();
      // Twice the city's own 112.5%.
      await page.addStyleTag({ content: ':root { font-size: 225% !important; }' });
      await turnsLate(page);
      await again(page).scrollIntoViewIfNeeded();
      await expect(again(page)).toBeInViewport({ ratio: 1 });
      expect(
        await again(page).evaluate(
          (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
        ),
      ).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
      );
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
    },
  );
});
