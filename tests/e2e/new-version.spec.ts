import type { Page } from '@playwright/test';
import { cantKeep } from './cant-keep.ts';
import { expect, expectCrash, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, signedIn } from './fake-supabase.ts';

// A tab left open while a new version goes out, and the player walks on inside it (#1686): it
// moves on by itself, and where it can't, it says that there is a new version.

const NEW_VERSION = /Waymark has a new version/;
const FAILURE_WORDS = 'couldn’t open|Something went wrong|didn’t load';
const MORSE = { unlocked: 2, met: ['K', 'M'], runs: 1 };

/**
 * A release, as Vercel then answers an open tab: a script or style it hasn’t loaded is a 404
 * (api/missing.ts), and the app’s page asked for again names another script. Loading the page
 * brings the new release, where everything is there. `loads` counts those loads.
 */
async function release(page: Page) {
  const had = new Set(
    await page.evaluate(() =>
      performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname),
    ),
  );
  const html = await (await page.request.get('/')).text();
  const newer = html.replace(/main-[\w-]+\.js/g, 'main-newer.js');
  expect(newer, 'the page names no main script to rename').not.toBe(html);
  const tab = { loads: 0 };
  page.on('request', (r) => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) tab.loads++;
  });
  await page.route(/\/assets\/[^?]+\.(js|css)(\?.*)?$/, (route) =>
    tab.loads || had.has(new URL(route.request().url()).pathname)
      ? route.fallback()
      : route.fulfill({ status: 404, body: 'Not found' }),
  );
  const own = new URL(page.url()).origin;
  await page.route(
    (url) =>
      url.origin === own &&
      (url.pathname === '/index.html' || !/^\/(assets|api)\/|\./.test(url.pathname)),
    (route) =>
      tab.loads || route.request().isNavigationRequest()
        ? route.fallback()
        : route.fulfill({ contentType: 'text/html', body: newer }),
  );
  return tab;
}

/** Keeps every word of failure that was on the page at any moment, over reloads too. */
const noteFailureWords = (page: Page) =>
  page.addInitScript((words) => {
    new MutationObserver(() => {
      const said = new RegExp(words).exec(document.body?.textContent ?? '');
      if (said) sessionStorage.setItem('e2e-failure-said', said[0]);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  }, FAILURE_WORDS);
const failureSaid = (page: Page) => page.evaluate(() => sessionStorage.getItem('e2e-failure-said'));

async function onTheSquare(page: Page) {
  await expect(page.locator('.city .place-picture--in')).toBeAttached();
}

const toArena = (page: Page) => page.getByRole('link', { name: 'The Arena' }).click();
const arenaOpen = (page: Page) => page.getByText(/Friends challenge each other here/);
const toSettings = (page: Page) =>
  page.getByRole('link', { name: 'Settings', exact: true }).click();
const settingsOpen = (page: Page) => page.getByRole('heading', { name: 'Your stories' });
const toSquare = (page: Page) => page.getByRole('link', { name: /Back to the square/ }).click();
/** The card that says it, with whatever else is on it. */
const told = (page: Page) => page.getByRole('alert').filter({ hasText: NEW_VERSION });

// A hall-like place and a page have a boundary of their own each.
test('an old tab walks into the place asked for, by itself and with no word of failure', async ({
  page,
}) => {
  expectCrash();
  await signedIn(page);
  await noteFailureWords(page);
  await page.clock.install();
  await page.goto('/');
  await onTheSquare(page);

  const first = await release(page);
  await toArena(page);
  await expect(arenaOpen(page)).toBeVisible();
  await expect(page).toHaveURL(/\/arena$/);
  expect(first.loads).toBe(1);
  expect(await failureSaid(page)).toBeNull();

  await toSquare(page);
  await onTheSquare(page);
  // Past the minute in which a tab won’t reload itself a second time.
  await page.clock.fastForward('01:05');
  const second = await release(page);
  await toSettings(page);
  await expect(settingsOpen(page)).toBeVisible();
  await expect(page).toHaveURL(/\/settings$/);
  expect(second.loads).toBe(1);
  expect(await failureSaid(page)).toBeNull();
});

test('a second release inside a minute: “Waymark has a new version”, and its one button loads it', async ({
  page,
}) => {
  expectCrash();
  await signedIn(page);
  await noteFailureWords(page);
  await page.goto('/');
  await onTheSquare(page);
  await release(page);
  await toArena(page);
  await expect(arenaOpen(page)).toBeVisible();
  await toSquare(page);
  await onTheSquare(page);

  // The tab has just reloaded itself, so this time it waits to be asked.
  // What the first walk said is the test above’s.
  await page.evaluate(() => sessionStorage.removeItem('e2e-failure-said'));
  const next = await release(page);
  await page
    .getByRole('link', { name: /^Caravanserai/ })
    .first()
    .click();
  await expect(told(page)).toBeVisible();
  await expect(told(page).getByRole('button')).toHaveCount(1);
  expect(next.loads).toBe(0);

  // The way back is still there, and a page says the same as a hall.
  await toSquare(page);
  await onTheSquare(page);
  await toSettings(page);
  await expect(told(page)).toBeVisible();
  await expect(told(page).getByRole('button')).toHaveCount(1);
  expect(next.loads).toBe(0);
  expect(await failureSaid(page)).toBeNull();

  await told(page).getByRole('button').focus();
  await page.keyboard.press('Enter');
  await expect(settingsOpen(page)).toBeVisible();
  await expect(page).toHaveURL(/\/settings$/);
  expect(next.loads).toBe(1);
});

test('an old tab holding an unsaved round doesn’t reload, and its button says what that would lose', async ({
  page,
}) => {
  expectCrash();
  await cantKeep(page);
  await page.addInitScript(() => {
    // No sound: the short run ends at once (reload-unsaved.spec.ts).
    AudioContext.prototype.createOscillator = () => {
      throw new Error('no sound in this test');
    };
  });
  await signedIn(page, [], [], MORSE);
  const save = `${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session_on`;
  await page.route(save, (route) => route.abort());
  await page.goto('/signal-tower?open=koch&run=short');
  const sent = page.waitForRequest(save, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Begin' }).click();
  await sent;
  // Inside the app: loading the page again would drop the round.
  await page.evaluate(() => {
    history.pushState(null, '', '/');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await onTheSquare(page);

  const tab = await release(page);
  await toArena(page);
  await expect(told(page)).toBeVisible();
  await expect(page.getByText(new RegExp(FAILURE_WORDS))).toHaveCount(0);
  await expect(told(page).getByRole('button')).toHaveCount(1);
  expect(tab.loads).toBe(0);

  await told(page).getByRole('button').click();
  await expect(page.getByText(/Your progress isn’t all saved yet/)).toBeVisible();
  expect(tab.loads).toBe(0);
});
