import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakeSession, KEEPER_ID, PASSWORD, signedIn } from './fake-supabase.ts';
import {
  ADAM,
  besideKeeper,
  besideKeeperInHall,
  held,
  CURRENT,
  KEPT,
  keeperToken,
  playArabic,
  playMorse,
  REFRESH,
  slowSwitch,
  startArabic,
  startMorse,
  who,
} from './two-accounts.ts';

// Two accounts on one device: what the page says is true, stands where the player looks, is
// announced and says what to do next (#1146). The exact words are free: only their meaning is held.

/** Words a screen reader is told of as they appear. */
const announced = (page: Page, words: RegExp) =>
  page
    .getByRole('alert')
    .or(page.getByRole('status'))
    .or(page.getByRole('alertdialog'))
    .or(page.getByRole('dialog'))
    .filter({ hasText: words })
    .first();

const inSight = async (said: Locator) => {
  await expect(said).toBeVisible();
  await expect(said).toBeInViewport();
};

// A run or a session finished in a tab the device has left (the account was switched elsewhere).
for (const [hall, start, play] of [
  ['a Morse run', startMorse, playMorse],
  ['an Arabic session', startArabic, playArabic],
] as const) {
  test(`${hall} finished after a switch in another tab says it wasn’t saved`, async ({ page }) => {
    test.setTimeout(60_000);
    await besideKeeperInHall(page);
    await start(page);
    // The tab is slow to start afresh: the next page doesn't come (204 keeps this one up).
    let asked = false;
    await page.route(/:\d+\/$/, (route) => {
      asked = true;
      return route.fulfill({ status: 204 });
    });
    const other = await page.context().newPage();
    await besideKeeperInHall(other);
    await other.goto('/settings');
    await other.getByRole('button', { name: 'Switch to Keeper' }).click();
    await expect.poll(() => who(other)).toBe(KEEPER_ID);
    await page.bringToFront();
    const said = announced(page, /account/i);
    // It has heard: it tries to start afresh, or already says so.
    await expect.poll(async () => asked || (await said.isVisible())).toBe(true);
    if (!(await said.isVisible())) await play(page);

    await inSight(said);
    await expect(said).toContainText(
      /(not|n[’']t)( be| been)? saved|couldn[’']t be saved|didn[’']t save/i,
    );
    await expect(said).toContainText(/reload|square|switch back|start(ing)? (again|over|afresh)/i);
    await expect(
      page.getByText(
        /will be (kept|saved)|with the next|next (one|run|session) that|check your connection/i,
      ),
    ).toHaveCount(0);
    // No XP beside a round that wasn't saved.
    await expect(page.getByText(/\+\d+ XP/).filter({ visible: true })).toHaveCount(0);
  });
}

// The Lamp Signal shows its XP, which a lesson's Morse run doesn't.
test('a lamp trial finished after a switch in another tab shows no XP', async ({ page }) => {
  await besideKeeper(page);
  const letters = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
  await signedIn(page, [], [], {
    unlocked: 41,
    met: [...letters],
    trials: [1, 2, 3, 4, 5],
    ranks: ['listener'],
  });
  await page.goto('/signal-tower?open=lamp');
  await page.getByRole('button', { name: 'Work the lamp' }).click();
  await expect(page.getByText('Key this')).toBeVisible();
  await page.route(/:\d+\/$/, (route) => route.fulfill({ status: 204 }));
  const other = await page.context().newPage();
  await besideKeeperInHall(other);
  await other.goto('/settings');
  await other.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => who(other)).toBe(KEEPER_ID);
  await page.bringToFront();

  await page.getByRole('button', { name: /Morse key/ }).press('Space', { delay: 100 });
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('heading', { name: 'The tower needs 9 words' })).toBeVisible();
  await inSight(announced(page, /wasn’t saved/));
  await expect(page.getByText('+10 XP')).toBeHidden();
});

// The stored sign-in in use has run out and won't be renewed when the player presses Switch.
test('a switch pressed once nobody is signed in any more shows the sign-in page', async ({
  page,
}) => {
  await besideKeeper(page);
  await page.route(REFRESH, (route) =>
    route.fulfill({ status: 400, json: { code: 'refresh_token_not_found', msg: 'gone' } }),
  );
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('button', { name: 'Switch to Keeper' })).toBeVisible();
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k) ?? 'null');
    localStorage.setItem(k, JSON.stringify({ ...s, expires_at: 1 }));
  }, CURRENT);
  await page.getByRole('button', { name: 'Switch to Keeper' }).click();

  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  expect(await held(page)).toEqual([null, KEEPER_ID]);
});

// A switch that fails after the player left Settings and opened it again.
const refusesKeeper = (page: Page) =>
  page.route('**/auth/v1/user', (route) =>
    route.request().headers().authorization === `Bearer ${keeperToken}`
      ? route.fulfill({ status: 403, json: { code: 'bad_jwt', msg: 'refused' } })
      : route.fallback(),
  );
const SWITCH_OFFLINE = /couldn[’']t switch|try again/i;
const SIGN_IN_AGAIN = /sign(ed)? ?in[^.]*again|again[^.]*sign ?in/i;

const leaveAndComeBack = async (page: Page) => {
  await page.getByRole('link', { name: 'Back to the square' }).click();
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('button', { name: 'Switch to Keeper' })).toBeDisabled();
};

test('a switch that fails offline, on Settings opened again, says so and works next time', async ({
  page,
}) => {
  await besideKeeper(page);
  await page.goto('/');
  const answer = await slowSwitch(page);
  await leaveAndComeBack(page);
  answer('offline');

  const again = page.getByRole('button', { name: 'Switch to Keeper' });
  await expect(again).toBeEnabled();
  await inSight(announced(page, SWITCH_OFFLINE));
  // Back on the network, the next step it names works.
  await page.unroute('**/auth/v1/user');
  await signedIn(page);
  await again.click();
  await expect.poll(() => held(page).catch(() => null)).toEqual([KEEPER_ID, ADAM]);
});

test('a switch refused, on Settings opened again, says why and offers the way in', async ({
  page,
}) => {
  await besideKeeper(page);
  await refusesKeeper(page);
  await page.goto('/');
  const answer = await slowSwitch(page);
  await leaveAndComeBack(page);
  answer();

  const row = page.getByRole('button', { name: 'Another account' });
  await expect(row).toBeVisible();
  await inSight(announced(page, SIGN_IN_AGAIN));
  await row.click();
  await expect(page.getByRole('button', { name: 'Sign in to another account' })).toBeVisible();
});

// Settings opens with the word already waiting: it is seen without scrolling, on every size.
for (const [size, width, height, text] of [
  ['as it is', 0, 0, 100],
  ['320 px wide', 320, 568, 100],
  ['sideways', 844, 390, 100],
  ['with 200% text', 320, 568, 225],
] as const)
  test(`a switch refused while the player is on the square is still explained, ${size}`, async ({
    page,
  }) => {
    if (width) await page.setViewportSize({ width, height });
    await besideKeeper(page);
    await refusesKeeper(page);
    await page.goto('/');
    // The root is 112.5% of the browser’s size, so twice that is 225% (#1217).
    if (text !== 100)
      await page.addStyleTag({ content: `:root { font-size: ${text}% !important }` });
    const answer = await slowSwitch(page);
    await page.getByRole('link', { name: 'Back to the square' }).click();
    answer();
    // Over once the refused account is off the device.
    await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), KEPT)).toBeNull();
    const said = announced(page, SIGN_IN_AGAIN);
    // Told on the square, or else on Settings the next time it is opened.
    if (!(await said.isVisible())) {
      await page.getByRole('link', { name: 'Settings' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    }
    await inSight(said);
  });

test('a second tab left on Settings doesn’t say the account couldn’t be saved', async ({
  page,
}) => {
  await signedIn(page);
  const other = await page.context().newPage();
  await signedIn(other);
  await other.goto('/settings');
  await expect(other.getByRole('button', { name: 'Another account' })).toBeVisible();
  await page.goto('/settings');
  const addAnother = async (tab: Page) => {
    await tab.getByRole('button', { name: 'Another account' }).click();
    await tab.getByRole('button', { name: 'Sign in to another account' }).click();
  };
  await page.bringToFront();
  await addAnother(page);
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();

  await other.bringToFront();
  const signIn = other.getByRole('button', { name: 'Sign in', exact: true });
  // A tab that has already moved on by itself needs no press.
  if (!(await signIn.isVisible())) await addAnother(other);
  // The sign-in page, or words about where the account went.
  const said = announced(other, /couldn[’']t|kept|saved|signed (in|out)/i);
  await expect(signIn.or(said).first()).toBeVisible();
  await expect(other.getByText(/couldn[’']t (save|switch)/i)).toHaveCount(0);
  if (!(await signIn.isVisible())) {
    await inSight(said);
    await other
      .getByRole('button', { name: /sign[ -]?in/i })
      .or(other.getByRole('link', { name: /sign[ -]?in/i }))
      .first()
      .click();
  }
  // The way on: the second account signs in there, and is offered the first.
  await expect(signIn).toBeVisible();
  expect(await held(other)).toEqual([null, ADAM]);
  await other.route(/\/auth\/v1\/token\?grant_type=password/, (route) =>
    route.fulfill({ json: fakeSession(KEEPER_ID) }),
  );
  await other.getByLabel('Email').fill('keeper@example.com');
  await other.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await signIn.click();
  await other.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(other.getByRole('button', { name: /^Switch to/ })).toBeVisible();
});

// What Supabase puts on the address when an emailed link has run out.
const EXPIRED_LINK =
  '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';

test('an expired emailed link opened beside a signed-in player says it has expired', async ({
  page,
}) => {
  await signedIn(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  const link = await page.context().newPage();
  await signedIn(link);
  await link.goto(`/${EXPIRED_LINK}`);

  const settings = link.getByRole('link', { name: 'Settings' });
  await expect(settings).toBeVisible();
  const said = announced(link, /link/i);
  await inSight(said);
  await expect(said).toContainText(/expired|no longer works|already (been )?used/i);
  await expect(said).toContainText(
    /ask|new (one|link|password)|another (one|link)|send|reset|settings/i,
  );
  // Nobody was signed out, and the player goes on from here.
  const close = said.getByRole('button', { name: /close|ok|got it|dismiss/i });
  if (await close.isVisible()) await close.click();
  await settings.click();
  await expect(link.getByRole('button', { name: 'Sign out' })).toBeVisible();
  expect((await held(link))[0]).toBe(ADAM);
});

// These results print their XP another way than the lamp's.
test('a words round finished after a switch in another tab shows no XP', async ({ page }) => {
  test.setTimeout(60_000);
  await besideKeeper(page);
  await signedIn(page, [], [], { unlocked: 9, met: [...'KMURESNAP'], trials: [1] });
  await page.goto('/signal-tower?run=short');
  await page.getByRole('tab', { name: 'Lamp room' }).click();
  await page
    .getByRole('button', { name: /Codebook/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Start a round' }).click();
  await expect(page.getByText('Word 1 of 3 · type what you heard')).toBeVisible({
    timeout: 10_000,
  });
  await page.route(/:\d+\/$/, (route) => route.fulfill({ status: 204 }));
  const other = await page.context().newPage();
  await besideKeeperInHall(other);
  await other.goto('/settings');
  await other.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => who(other)).toBe(KEEPER_ID);
  await page.bringToFront();

  for (let i = 1; i <= 3; i++) {
    await expect(page.getByText(`Word ${i} of 3 · type what you heard`)).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press('a');
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^Right\.|You copied A\./)).toBeVisible();
    await page.keyboard.press('Enter');
  }

  await expect(page.getByText('Round finished')).toBeVisible();
  await inSight(announced(page, /wasn’t saved/));
  await expect(page.getByText(/\+\d+ XP/).filter({ visible: true })).toHaveCount(0);
});

// A round already unsaved when the device switches: its old line mustn't go on promising.
for (const [hall, start, play, old, again] of [
  [
    'a Morse run',
    startMorse,
    playMorse,
    /couldn’t be saved\. It will be kept/,
    async (page: Page) => {
      await page.getByRole('button', { name: 'Next run' }).click();
      for (const c of 'KMKMKK')
        await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
      await expect(page.locator('.lesson__pct')).toBeVisible({ timeout: 20_000 });
    },
  ],
  [
    'an Arabic session',
    startArabic,
    playArabic,
    /Your session couldn’t be saved/,
    async (page: Page) => {
      await page.getByRole('button', { name: 'Practice again' }).click();
      for (let i = 0; i < 30; i++) {
        if (await page.getByText('Session done').isVisible()) break;
        await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
        await page.getByRole('button', { name: 'Next' }).click();
      }
      await expect(page.getByText('Session done')).toBeVisible();
    },
  ],
] as const) {
  test(`${hall} left unsaved says only one thing once the device has switched`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    // Once on GitHub (run 51644710510) this ran out its time: when each step ended and what the
    // page asked to load, printed only if the second round fails.
    const notes: string[] = [];
    const t0 = Date.now();
    const note = (what: string) => notes.push(`${((Date.now() - t0) / 1000).toFixed(2)} ${what}`);
    for (const on of ['request', 'requestfinished', 'requestfailed'] as const)
      page.on(on as 'request', (r) => r.isNavigationRequest() && note(`${on} ${r.url()}`));
    await besideKeeperInHall(page);
    await page.route('**/rpc/save_session', (route) => route.abort());
    await start(page);
    await play(page);
    await expect(page.getByText(old)).toBeVisible();
    note('first round done');
    await page.route(/:\d+\/$/, (route) => route.fulfill({ status: 204 }));
    const other = await page.context().newPage();
    await besideKeeperInHall(other);
    await other.goto('/settings');
    await other.getByRole('button', { name: 'Switch to Keeper' }).click();
    // With that round unsaved in the first tab, this one asks first (#1376). The keyboard, as a
    // click this soon would be taken for a double tap's second one.
    await other.getByRole('button', { name: 'Switch anyway' }).press('Enter');
    await expect.poll(() => who(other)).toBe(KEEPER_ID);
    await page.bringToFront();
    note('switched');

    try {
      await again(page);
    } catch (error) {
      console.log(`SECOND ROUND failed\n${notes.join('\n')}`);
      throw error;
    }
    await inSight(announced(page, /wasn’t saved/));
    await expect(page.getByText(old)).toBeHidden();
    await expect(page.getByRole('alert')).toHaveCount(1);
  });
}

// The inn: our own function doesn't go through the database client (#1146).
const GUEST = { lesson: 8, done: true, guest: true, ranks: ['guest'], chat: { hebrew: false } };
const TIP = { said: 'شكرا', better: 'شكرًا كتير', why: 'Warmer.' };

/** A chat with one line of yours, and who each ask of the partner was signed for. */
const talkAtTheInn = async (page: Page) => {
  const asks: { kind: string; auth: string }[] = [];
  await page.route('**/api/partner', (route) => {
    const { kind } = route.request().postDataJSON() as { kind: string };
    asks.push({ kind, auth: route.request().headers().authorization ?? '' });
    const text = kind === 'inn-coach' ? JSON.stringify({ tips: [TIP] }) : 'أهلا وسهلا!';
    return route.fulfill({ json: { text, left: 40 } });
  });
  await page.goto('/caravanserai?open=chat');
  await page.getByLabel('The name they know you by').fill('Adam');
  await page.getByRole('button', { name: /Salim the carter/ }).click();
  await page.getByLabel('Your line, in Arabic').fill('شكرا');
  await page.getByRole('button', { name: 'Say it' }).click();
  await expect.poll(() => asks.length).toBe(2);
  await expect(page.locator('.arabic__typing')).toHaveCount(0);
  return asks;
};

test('the Coach asked on a page left behind gets no line signed for the other account', async ({
  page,
}) => {
  await besideKeeperInHall(page, [], GUEST);
  const asks = await talkAtTheInn(page);
  await page.route(/:\d+\/$/, (route) => route.fulfill({ status: 204 }));
  const other = await page.context().newPage();
  await besideKeeperInHall(other);
  await other.goto('/settings');
  const heard = page.waitForRequest(/:\d+\/$/);
  await other.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => who(other)).toBe(KEEPER_ID);
  await heard;
  await page.bringToFront();
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await inSight(announced(page, /wasn’t saved/));

  await page.getByRole('button', { name: 'Ask the Coach' }).click();
  await expect(page.getByRole('button', { name: /Ask the Coach|reading/ })).toHaveCount(0);
  await expect(
    page.getByText('This device switched to another account. Reload the page to go on.'),
  ).toBeVisible();

  expect(asks.filter((a) => a.kind === 'inn-coach')).toEqual([]);
  await expect(page.getByText('Kept for practice')).toBeHidden();
  await inSight(announced(page, /wasn’t saved/));
});

test('a Coach’s tip whose save fails is not said to be kept', async ({ page }) => {
  await signedIn(page, [], [], GUEST);
  await talkAtTheInn(page);
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await page.route('**/rpc/save_session', (route) => route.abort());
  await page.getByRole('button', { name: 'Ask the Coach' }).click();

  await inSight(announced(page, /couldn’t be saved/));
  await expect(page.getByLabel('The Coach').getByText(TIP.better)).toBeVisible();
  await expect(page.getByText('Kept for practice')).toBeHidden();
});
