import { expect, leaving, test } from './fixtures.ts';
import {
  emailLinkFragment,
  FAKE_SUPABASE_URL,
  fakeSession,
  fakeSupabase,
  PASSWORD,
  signedIn,
} from './fake-supabase.ts';

test('logged out, you see the login screen and not the lobby', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page).toHaveTitle('Sign in – Waymark'); // #1001: each screen names its tab
  await expect(page.getByRole('heading', { name: 'Signal Tower' })).toHaveCount(0);
});

test('a wrong password shows an error', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/login');
  await page.getByLabel('Email').fill('adam@example.com');
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('status')).toHaveText('Incorrect email or password.');
});

test("a sign-in that can't reach the server doesn't blame the password (review, 2026-11-15)", async ({
  page,
}) => {
  await fakeSupabase(page);
  await page.route('**/auth/v1/token**', (route) => route.abort());
  await page.goto('/login');
  await page.getByLabel('Email').fill('adam@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('status')).toHaveText(/Couldn’t reach Waymark just now/);
});

test('the right password opens the lobby, and the session survives a reload', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/login');
  await page.getByLabel('Email').fill('adam@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Signal Tower' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Signal Tower' })).toBeVisible();
});

for (const [name, picture] of [
  ['blocked', 'abort'],
  ['still on its way', 'hang'],
] as const) {
  test(`with the gate's picture ${name}, signing in works (#1047)`, async ({ page }) => {
    await fakeSupabase(page);
    const asked: string[] = [];
    await page.route(/gate[\w-]*\.avif/, (route) => {
      asked.push(route.request().url());
      if (picture === 'abort') return route.abort();
    });
    // `load` waits for pictures, so it would never come for one that hangs.
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.getByLabel('Email').fill('adam@example.com');
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Signal Tower' })).toBeVisible();
  });
}

test('"forgot your password?" opens its own step, which confirms without saying whether the account exists', async ({
  page,
}) => {
  await fakeSupabase(page);
  await page.goto('/login');
  // Invite-only (ADR 0016, 0052): no sign-up, and the hint says how a friend gets in.
  await expect(
    page.getByText(
      'New here? Waymark is invite-only. Open the invite link you were sent, or sign in with the email and password you were given.',
    ),
  ).toBeVisible();
  // The email already typed comes along (Adam, 2026-11-19: the reset was easy to miss).
  await page.getByLabel('Email').fill('someone@example.com');
  await page.getByRole('button', { name: 'Forgot your password?' }).click();
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await expect(page).toHaveTitle('Reset your password – Waymark');
  await expect(page.getByLabel('Email')).toHaveValue('someone@example.com');
  await page.getByRole('button', { name: 'Send reset email' }).click();
  // Supabase's own mail reaches only the projects' owner, so friends are told who can help (#324).
  await expect(page.getByRole('status')).toHaveText(
    'If an account exists for that email, we’ve sent a password reset link. Didn’t get it within a few minutes? Ask whoever invited you to reset your password.',
  );
  await page.getByRole('button', { name: 'Back to sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('someone@example.com');
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('the reset step asks for an email before sending (2026-11-19)', async ({ page }) => {
  const asked: string[] = [];
  await fakeSupabase(page);
  page.on('request', (r) => {
    if (r.url().includes('/auth/v1/recover')) asked.push(r.url());
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Forgot your password?' }).click();
  await page.getByRole('button', { name: 'Send reset email' }).click();
  await expect(page.getByLabel('Email')).toBeFocused();
  expect(asked).toEqual([]);
});

test('a password can be shown while typed, and Caps Lock is pointed out (2026-11-19)', async ({
  page,
}) => {
  await fakeSupabase(page);
  await page.goto('/login');
  const password = page.getByLabel('Password', { exact: true });
  await password.fill('secret words');
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(page.getByRole('button', { name: 'Hide password' })).not.toHaveAttribute(
    'aria-pressed',
  );
  await page.getByRole('button', { name: 'Hide password' }).click();
  await expect(password).toHaveAttribute('type', 'password');
  // Headless Chromium doesn't lock Caps from a key press: the key events carry the state.
  await password.focus();
  await password.dispatchEvent('keydown', { key: 'A', modifierCapsLock: true });
  await expect(page.getByText('Caps Lock is on.')).toBeVisible();
  await expect(password).toHaveAccessibleDescription('Caps Lock is on.');
  await password.dispatchEvent('keydown', { key: 'b', modifierCapsLock: false });
  await expect(page.getByText('Caps Lock is on.')).toHaveCount(0);
});

test('a player changes their password in Settings (#324)', async ({ page }) => {
  const updates: unknown[] = [];
  await fakeSupabase(page, updates);
  await page.addInitScript(() => localStorage.setItem('waymark:first-page-closed', '1'));
  await page.goto('/login');
  await page.getByLabel('Email').fill('friend@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Password', exact: true }).click();
  const fresh = page.getByLabel('New password', { exact: true });
  await expect(fresh).toHaveAccessibleDescription('At least 8 characters.');
  await fresh.fill('a long new password');
  // Typing stops short of the Show button: the field's own padding doesn't undo its room.
  const room = await fresh.evaluate((e) => parseFloat(getComputedStyle(e).paddingRight));
  const button = await page.getByRole('button', { name: 'Show new password' }).boundingBox();
  expect(room).toBeGreaterThanOrEqual(button?.width ?? Infinity);
  await page.getByLabel('Confirm password', { exact: true }).fill('a long new passwort');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('Passwords do not match.')).toBeVisible();
  expect(updates).toEqual([]);
  await page.getByLabel('Confirm password', { exact: true }).fill('a long new password');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('Password changed. Use it next time you sign in.')).toBeFocused();
  expect(updates).toEqual([expect.objectContaining({ password: 'a long new password' })]);
  await expect(page.getByLabel('New password', { exact: true })).toHaveCount(0);
});

test('signing out returns to the landing page and stays there after a reload', async ({ page }) => {
  await signedIn(page);
  await page.goto('/login');
  await page.getByRole('link', { name: 'Settings' }).click();
  // Signing out starts the page afresh (App.tsx, report §4ay): wait for that load, or the
  // reload below can race it.
  const fresh = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await fresh;
  // Signed out, the bare address is the landing page.
  await expect(page).toHaveURL(/\/welcome\/$/);
  await page.reload();
  await expect(page).toHaveURL(/\/welcome\/$/);
  await page
    .getByRole('navigation', { name: 'Top' })
    .getByRole('link', { name: 'Sign in' })
    .click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

// The page that signed out is on its way to `/`: what it loads meanwhile is dropped, and a
// missing file would reload the page over the trip (#1445).
test('signing out never draws the sign-in form on the way to the front page', async ({ page }) => {
  await signedIn(page);
  await page.goto('/login');
  await page.getByRole('link', { name: 'Settings' }).click();
  const { drawn } = await leaving(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/welcome\/$/);
  expect(await drawn()).toBeNull();
});

test('a sign-out in another tab takes this one to the front page the same way', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await signedIn(tab);
    await tab.goto('/login');
    await tab.getByRole('link', { name: 'Settings' }).click();
    await expect(tab.getByRole('button', { name: 'Sign out' })).toBeVisible();
  }
  const { drawn } = await leaving(other);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(other).toHaveURL(/\/welcome\/$/);
  expect(await drawn()).toBeNull();
});

// Offline on an iPhone, or Stop: the page stays, so it must still offer a way back in.
for (const from of ['/settings', '/']) {
  test(`signed out with no way to leave ${from}, the sign-in form comes`, async ({
    page,
    context,
  }) => {
    await page.clock.install();
    const other = await context.newPage();
    await signedIn(page);
    await signedIn(other);
    await page.goto('/login');
    await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
    if (from === '/settings') await page.getByRole('link', { name: 'Settings' }).click();
    await other.goto('/login');
    await other.getByRole('link', { name: 'Settings' }).click();
    let tried = false;
    await page.route(
      (url) => url.pathname === '/',
      (route) => {
        tried = true;
        return route.abort('aborted');
      },
    );
    await other.getByRole('button', { name: 'Sign out' }).click();
    await expect.poll(() => tried).toBe(true);
    await expect(page.getByText('Opening the gates…')).toBeVisible();
    await page.clock.fastForward(10_000);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });
}

for (const type of ['invite', 'recovery'] as const) {
  test(`a ${type} email link asks for a new password twice, then opens the lobby`, async ({
    page,
  }) => {
    const updates: unknown[] = [];
    await fakeSupabase(page, updates);
    await page.goto(`/${emailLinkFragment(type)}`);
    await expect(page.getByRole('heading', { name: 'Set your password' })).toBeVisible();
    // Which account it's for, also for the browser's password manager.
    await expect(page.getByText('Enter a new password for adam@example.com.')).toBeVisible();
    await expect(page.locator('input[autocomplete="username"]')).toHaveValue('adam@example.com');
    // The rule is said up front, not only by the browser after a try.
    const fresh = page.getByLabel('New password', { exact: true });
    const again = page.getByLabel('Confirm password', { exact: true });
    await expect(fresh).toHaveAccessibleDescription('At least 8 characters.');
    await fresh.fill('short');
    await page.getByRole('button', { name: 'Save new password' }).click();
    await expect(page.getByRole('heading', { name: 'Set your password' })).toBeVisible();
    expect(updates).toEqual([]);
    // Two that differ are caught before anything is saved (Adam, 2026-11-19).
    await fresh.fill('a long new password');
    await again.fill('a long new passwort');
    await page.getByRole('button', { name: 'Save new password' }).click();
    await expect(page.getByText('Passwords do not match.')).toBeVisible();
    expect(updates).toEqual([]);
    await again.fill('a long new password');
    await page.getByRole('button', { name: 'Save new password' }).click();
    await expect(page.getByRole('heading', { name: 'Signal Tower' })).toBeVisible();
    expect(updates).toEqual([expect.objectContaining({ password: 'a long new password' })]);
  });
}

test('a slow sign-in check says so instead of showing an empty screen', async ({ page }) => {
  await signedIn(page);
  // The kept session has run out, so the app must renew it before it knows who you are.
  await page.addInitScript(() => {
    const key = 'sb-127-auth-token';
    const kept = JSON.parse(localStorage.getItem(key) ?? '{}') as { expires_at?: number };
    localStorage.setItem(key, JSON.stringify({ ...kept, expires_at: 1 }));
  });
  let renew!: () => void;
  const renewed = new Promise<void>((done) => (renew = done));
  await page.route(`${FAKE_SUPABASE_URL}/auth/v1/token**`, async (route) => {
    await renewed;
    await route.fulfill({ json: fakeSession() });
  });
  await page.goto('/login');
  await expect(page.getByRole('status').filter({ hasText: 'Opening the gates…' })).toBeVisible();
  renew();
  await expect(page.getByRole('heading', { name: 'Signal Tower' })).toBeVisible();
  await expect(page.getByText('Opening the gates…')).toHaveCount(0);
});

// A save that rejects (the sign-in can't be stored) must not leave the button busy (#1191).
test('a new password that can’t be kept says so, and the button works again', async ({ page }) => {
  await fakeSupabase(page, []);
  await page.goto(`/${emailLinkFragment('invite')}`);
  await expect(page.getByRole('heading', { name: 'Set your password' })).toBeVisible();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await page.getByLabel('New password', { exact: true }).fill('a long new password');
  await page.getByLabel('Confirm password', { exact: true }).fill('a long new password');
  const save = page.getByRole('button', { name: 'Save new password' });
  await save.click();
  await expect(page.getByText('Couldn’t save the password. Try again.')).toBeVisible();
  await expect(save).toBeEnabled();
});
