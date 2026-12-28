import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { safari } from './engine.ts';
import {
  emailLinkFragment,
  FAKE_SUPABASE_URL,
  fakeSession,
  fakeSupabase,
  friendCard,
  signedIn,
} from './fake-supabase.ts';
import {
  drawing,
  GATES,
  hasLeft,
  hold,
  isUp,
  keyboardStaysOut,
  LATE,
  openBehindIt,
  readOut,
  seen,
  skipTo,
  turnsLate,
  watch,
} from './opening.ts';

// One loading screen on every other link (#1620, ask #1599): the drawing stays until the first
// page's own content is there, so no second waiting line shows between.

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const INVITE = 'ab'.repeat(32);
const rest = (path: string) => `${FAKE_SUPABASE_URL}/rest/v1/${path}`;
const rpc = (name: string) => rest(`rpc/${name}`);
const chunk = (name: string) => `**/assets/${name}-*.js`;

const member = (page: Page) =>
  signedIn(page, [], [], null, [], { fellowship: { friends: [friendCard(BASMA, 'Basma')] } });
const stranger = async (page: Page) => {
  await fakeSupabase(page);
  await page.route('**/api/join', (route) => route.fulfill({ json: { open: true } }));
};

const heading = (page: Page, name: string) => page.getByRole('heading', { name });

/** No second loading line, at any frame, under or after the drawing. */
async function nothingBetween(page: Page, content: ReturnType<Page['locator']>) {
  await expect(content).toBeVisible();
  await hasLeft(page);
  expect((await seen(page)).waits, 'waiting lines a player saw').toEqual([]);
}

test.describe('every link shows the drawing, then the page', () => {
  test('the square', async ({ page }) => {
    await member(page);
    await watch(page);
    await openBehindIt(page, '/');
    await nothingBetween(page, page.getByRole('link', { name: /Signal Tower/ }).first());
  });

  // The drawing is one for every link: plain with the link that asks for a password, held with a
  // place’s answer.
  test('a reset link', async ({ page }) => {
    await stranger(page);
    await watch(page);
    await openBehindIt(page, `/${emailLinkFragment('recovery')}`);
    await expect(page.locator('html')).not.toHaveAttribute('data-opening', 'square');
    await nothingBetween(page, heading(page, 'Set your password'));
  });

  test('the Market, its answer held back: the drawing stays until it has come', async ({
    page,
  }) => {
    await member(page);
    await watch(page);
    await page.clock.install();
    const late = await hold(page, rpc('market_today'));
    await page.goto('/market', { waitUntil: 'domcontentloaded' });
    await late.asked();
    // The app has come to its own wait, under the drawing.
    await expect(page.locator('#root')).toContainText('Setting out the wares…');
    await isUp(page);
    // It waits for as long as it takes, unlike for the square's picture (1.5 s).
    // Two seconds more, without sitting them out: the page's timers run on by as much, and so
    // does each of the drawing's style animations, from where it is.
    await page.clock.runFor(2_000);
    await skipTo(page, 2_000, true);
    await isUp(page);
    await late.arrive();
    await nothingBetween(page, heading(page, 'Today’s wares'));
  });

  // The service can answer, and auth-js clear the address, before the app's first screen (#1780):
  // here React is kept from starting until it has.
  test('a reset link answered before the first screen still asks for a password', async ({
    page,
  }) => {
    await stranger(page);
    await page.addInitScript(() => {
      // How React asks for its next turn.
      const post = MessagePort.prototype.postMessage;
      MessagePort.prototype.postMessage = function (this: MessagePort, message: unknown) {
        const later = () => {
          if (location.hash) setTimeout(later, 20);
          else post.call(this, message);
        };
        later();
      };
    });
    await page.goto(`/${emailLinkFragment('recovery')}`);
    await expect(page.getByRole('heading', { name: 'Set your password' })).toBeVisible();
  });

  test('a kept sign-in that must be renewed first', async ({ page }) => {
    await member(page);
    await page.addInitScript(() => {
      const key = 'sb-127-auth-token';
      const kept = JSON.parse(localStorage.getItem(key) ?? '{}') as { expires_at?: number };
      localStorage.setItem(key, JSON.stringify({ ...kept, expires_at: 1 }));
    });
    await page.route(`${FAKE_SUPABASE_URL}/auth/v1/token**`, (route) =>
      route.fulfill({ json: fakeSession() }),
    );
    await watch(page);
    const renewal = await hold(page, `${FAKE_SUPABASE_URL}/auth/v1/token**`);
    await page.goto('/arena', { waitUntil: 'domcontentloaded' });
    await renewal.asked();
    await expect(page.locator('#root')).toContainText(GATES);
    await isUp(page);
    await renewal.arrive();
    await nothingBetween(page, page.getByText(/Friends challenge each other here/));
  });
});

test.describe('what waits under the drawing', () => {
  test('is neither read out nor reached by keyboard', async ({ page }) => {
    test.skip(safari, 'what is read out is asked of Chromium');
    await member(page);
    // The place's title and way back are in the page, under the drawing.
    const code = await hold(page, chunk('placeViews'));
    await page.goto('/market', { waitUntil: 'domcontentloaded' });
    await code.asked();
    await expect(page.locator('#root a[href="/"]').first()).toBeAttached();
    await isUp(page);
    expect(await readOut(page)).toEqual(['status', `StaticText ${GATES}`]);
    await keyboardStaysOut(page);
    await code.arrive();
    await expect(page.getByRole('heading', { name: 'Today’s wares' })).toBeVisible();
    await expect(drawing(page)).toHaveCount(0);
    // Once it has left, everything is there again for both.
    await page.getByRole('link', { name: 'Back to the square' }).focus();
    await expect(page.getByRole('link', { name: 'Back to the square' })).toBeFocused();
    expect((await readOut(page)).join('\n')).toMatch(/^heading market$/im);
  });

  // Where the app puts the focus today (measured on `dev`, at d764f2c1 and a2e7aae7): the element
  // and its words.
  test('the Arena: the focus lands where it does today', async ({ page }) => {
    await member(page);
    await page.goto('/arena');
    await expect(page.getByRole('heading').first()).toBeVisible();
    await expect(drawing(page)).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(
          () => `${document.activeElement?.tagName} ${document.activeElement?.textContent}`,
        ),
      )
      .toMatch(/^H1 The Arena/);
  });
});

test.describe('something that fails shows its error, not the drawing', () => {
  test('the Market’s answer fails', async ({ page }) => {
    await member(page);
    await watch(page);
    const late = await hold(page, rpc('market_today'));
    await page.goto('/market', { waitUntil: 'domcontentloaded' });
    await late.asked();
    await isUp(page);
    await late.fail();
    await expect(page.getByText('The stall couldn’t be set out.')).toBeVisible();
    await hasLeft(page);
    expect((await seen(page)).waits).toEqual([]);
  });

  // It has no error of its own to show: sign-in comes, as it did before the drawing.
  test('a reset link’s answer fails', async ({ page }) => {
    await stranger(page);
    await watch(page);
    const late = await hold(page, `${FAKE_SUPABASE_URL}/auth/v1/user*`);
    await page.goto(`/${emailLinkFragment('recovery')}`, { waitUntil: 'domcontentloaded' });
    await late.asked();
    await isUp(page);
    await late.fail();
    await nothingBetween(page, page.getByRole('heading', { name: 'Sign in' }));
  });

  // Only a signed-in player is told (auth/linkError.ts).
  test('an expired reset link, opened signed in', async ({ page }) => {
    await member(page);
    await watch(page);
    await openBehindIt(page, '/#error=access_denied&error_code=otp_expired');
    await nothingBetween(page, page.getByText('That email link has expired.'));
  });

  test('an invite link that can’t be checked', async ({ page }) => {
    await fakeSupabase(page);
    await page.route('**/api/join', (route) => route.fulfill({ status: 500, json: {} }));
    await watch(page);
    await page.goto(`/join#${INVITE}`);
    await nothingBetween(page, page.getByText('Couldn’t check your invite.', { exact: false }));
  });
});

test('a link that keeps you waiting: after 10 seconds the drawing’s words and Try again, once', async ({
  page,
}) => {
  await member(page);
  const answer = await hold(page, rpc('my_challenges'));
  await page.clock.install();
  const profile = page.waitForResponse(rest('profiles*'));
  await page.goto('/arena', { waitUntil: 'domcontentloaded' });
  await answer.asked();
  await profile;
  await expect(page.locator('#root')).toContainText(GATES);
  await isUp(page);
  // The app's own line under the drawing turns late on the page's clock, the drawing on its own.
  await page.clock.runFor(11_000);
  await turnsLate(page);
  await isUp(page);
  // Once: the app's own line and button, under the drawing, are not read out beside its own.
  if (!safari) {
    const told = await readOut(page);
    expect(told.filter((t) => t === 'status')).toEqual(['status']);
    // The app's own line under it says the same words: they are read once.
    expect(told.filter((t) => t === `StaticText ${GATES}`)).toHaveLength(1);
    expect(told.filter((t) => t.includes(LATE))).toEqual([`StaticText ${LATE}`]);
    expect(told.filter((t) => t.startsWith('button'))).toEqual(['button Try again']);
  }
  await keyboardStaysOut(page);
  const button = drawing(page).getByRole('button', { name: 'Try again' });
  await button.focus();
  await expect(button).toBeFocused();
  answer.open();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Friends challenge each other here/)).toBeVisible();
  await expect(drawing(page)).toHaveCount(0);
});
