import type { Locator, Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// The sign at the top left leads to the screen the player came from, as a step back, or one level
// up when there is none in Waymark (#1678). The browser’s Back alone, from these screens, is in
// news.spec.ts and guide.spec.ts.

const ELSEWHERE = 'http://elsewhere.test/';

/** Signed in, on a page of another website: what a Back too many would fall to. */
async function fromAnotherWebsite(page: Page) {
  await signedIn(page);
  await page.route(ELSEWHERE, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Another website</h1>' }),
  );
  await page.goto(ELSEWHERE);
}

/** The sign at the top left: the first “← ” of the screen. */
const sign = (page: Page) =>
  page.getByRole('main').getByText(/^← /).filter({ visible: true }).first();
const gear = (page: Page) => page.getByRole('link', { name: 'Settings', exact: true });
const nour = (page: Page) => page.getByRole('button', { name: /hear what Nour has to say/ });
const row = (page: Page, name: 'Guidebook' | 'What’s new') =>
  page.getByRole('link', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const entry = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name });
const pageTitle = (page: Page, name: string) =>
  page.getByRole('article').getByRole('heading', { name, exact: true });
const allPages = (page: Page) =>
  page.getByRole('main').getByText('← All pages', { exact: true }).filter({ visible: true });

/** A player’s next tap: the sign lies where the last one was. */
async function tap(target: Locator) {
  await pastDoubleTap(target.page());
  await target.click();
}

async function onSquare(page: Page) {
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(gear(page)).toBeVisible();
}

async function onScreen(page: Page, name: 'Settings' | 'Guidebook' | 'What’s new', back: string) {
  await expect(heading(page, name)).toBeVisible();
  await expect(sign(page)).toHaveText(back);
}

test('from Settings, What’s new and the Guidebook lead back to Settings, and Back doesn’t reopen what the sign left', async ({
  page,
}) => {
  await fromAnotherWebsite(page);
  await page.goto('/');
  await tap(gear(page));

  await tap(row(page, 'What’s new'));
  await onScreen(page, 'What’s new', '← Back to Settings');
  await tap(sign(page));
  await onScreen(page, 'Settings', '← Back to the square');
  await page.goBack();
  await onSquare(page);

  await tap(gear(page));
  await tap(row(page, 'Guidebook'));
  await onScreen(page, 'Guidebook', '← Back to Settings');
  await tap(sign(page));
  await onScreen(page, 'Settings', '← Back to the square');
  await tap(sign(page));
  await onSquare(page);
  // Nothing of Waymark is left behind the square: not Settings, not the Guidebook.
  await page.goBack();
  await expect(page).toHaveURL(ELSEWHERE);
});

test('opened by an address, the sign leads one level up, never out of Waymark', async ({
  page,
}) => {
  await fromAnotherWebsite(page);
  const opened = async (address: string) => {
    await page.goto(ELSEWHERE);
    await page.goto(address);
  };
  const upToSquareAndNoWayBack = async () => {
    await expect(sign(page)).toHaveText('← Back to the square');
    await tap(sign(page));
    await onSquare(page);
    await page.goBack();
    await expect(page).toHaveURL(ELSEWHERE);
  };

  await opened('/whats-new');
  await expect(heading(page, 'What’s new')).toBeVisible();
  await upToSquareAndNoWayBack();

  await opened('/settings');
  await expect(heading(page, 'Settings')).toBeVisible();
  await upToSquareAndNoWayBack();

  // A friend’s link to a page: up to the contents, then up to the square.
  await opened('/guidebook?page=market');
  await expect(pageTitle(page, 'The Market')).toBeVisible();
  await expect(sign(page)).toHaveText('← All pages');
  await tap(sign(page));
  await expect(page).toHaveURL(/\/guidebook$/);
  await upToSquareAndNoWayBack();
});

test(
  'a Guidebook page: one Back is the contents, the next is where the book was opened',
  { tag: '@phone' },
  async ({ page }) => {
    await signedIn(page);
    await page.goto('/');

    // By the sign, from Settings, with a page turned on the way.
    await tap(gear(page));
    await tap(row(page, 'Guidebook'));
    await tap(entry(page, 'The Market'));
    await expect(pageTitle(page, 'The Market')).toBeVisible();
    await tap(page.getByRole('button', { name: /^After:/ }));
    await expect(pageTitle(page, 'Your House')).toBeVisible();
    await expect(sign(page)).toHaveText('← All pages');
    // One way back at a time (#996).
    await expect(allPages(page)).toHaveCount(1);
    await tap(sign(page));
    await expect(page).toHaveURL(/\/guidebook$/);
    await expect(entry(page, 'Your House')).toBeFocused();
    await onScreen(page, 'Guidebook', '← Back to Settings');
    await tap(sign(page));
    await onScreen(page, 'Settings', '← Back to the square');
    await page.goBack();
    await onSquare(page);

    // By the browser to the contents, from the square.
    await tap(nour(page));
    await tap(entry(page, 'The Market'));
    await expect(sign(page)).toHaveText('← All pages');
    await page.goBack();
    await expect(page).toHaveURL(/\/guidebook$/);
    await onScreen(page, 'Guidebook', '← Back to the square');
    await tap(sign(page));
    await onSquare(page);
  },
);

test('by keyboard: after Back, by the browser or the sign, the focus is on what opened the screen', async ({
  page,
}) => {
  await signedIn(page);
  await page.goto('/');
  const enterOn = async (target: Locator) => {
    await pastDoubleTap(page);
    await target.press('Enter');
  };

  await enterOn(gear(page));
  await enterOn(row(page, 'What’s new'));
  await expect(heading(page, 'What’s new')).toBeFocused();
  await page.goBack();
  await expect(row(page, 'What’s new')).toBeFocused();

  await enterOn(row(page, 'Guidebook'));
  await expect(heading(page, 'Guidebook')).toBeVisible();
  await enterOn(sign(page));
  await expect(row(page, 'Guidebook')).toBeFocused();

  await page.goBack();
  await expect(gear(page)).toBeFocused();

  await enterOn(nour(page));
  await expect(heading(page, 'Guidebook')).toBeVisible();
  await enterOn(sign(page));
  await expect(nour(page)).toBeFocused();
});
