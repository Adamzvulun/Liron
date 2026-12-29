import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakeSupabase, PASSWORD, signedIn } from './fake-supabase.ts';

// Invite links (ADR 0052): an inviter makes one in Settings; a friend opens it, creates their
// account and is signed in. api/join.ts itself is tested in tests/join-api.test.ts.

const CODE = 'ab'.repeat(32);

/** Fakes /api/join: `check` answers `open`, `join` answers `joined`; every body is recorded. */
async function joinApi(page: Page, open: boolean, joined: object = { ok: true }, from?: string) {
  const sent: Record<string, unknown>[] = [];
  await page.route('**/api/join', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    sent.push(body);
    if (body.action === 'check') return route.fulfill({ json: { open, ...(from && { from }) } });
    const failed = 'error' in joined;
    return route.fulfill({ status: failed ? 409 : 200, json: joined });
  });
  return sent;
}

async function fill(page: Page, again = PASSWORD) {
  await page.getByLabel('Email').fill('friend@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password', { exact: true }).fill(again);
}

test.describe('invite links (ADR 0052)', () => {
  test('an inviter creates a link in Settings and copies it', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      const w = window as unknown as { shared: unknown[] };
      w.shared = [];
      navigator.share = async (data) => {
        if (w.shared.push(data) === 1) throw new DOMException('no sheet', 'NotAllowedError');
      };
    });
    const made: string[] = [];
    await signedIn(page, [], [], null, [], { invites: { inviter: true, made } });
    await page.goto('/');
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Invite a friend' }).click();
    await page.getByRole('button', { name: 'Create invite link' }).click();
    const link = page.getByLabel('Invite link');
    // The fake records the code when the request arrives: wait for it before reading it, or a
    // slow run compares the link with "undefined" (seen on the phone, 2026-11-21).
    await expect.poll(() => made.length).toBe(1);
    await expect(link).toHaveValue(new RegExp(`/join#${made[0]}$`));
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByText('Link copied.')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await link.inputValue());
    // The phone’s share sheet gets the words and the link; one that fails says to copy it.
    const share = page.getByRole('button', { name: 'Share' });
    await share.click();
    await expect(page.getByText('Couldn’t share. Use Copy link.')).toBeVisible();
    await share.click();
    const shared = await page.evaluate(() => (window as unknown as { shared: unknown[] }).shared);
    expect(shared[1]).toEqual({
      title: 'Join me on Waymark',
      text: 'Join me on Waymark',
      url: await link.inputValue(),
    });
    // Another link is another code.
    await page.getByRole('button', { name: 'Create another link' }).click();
    await expect.poll(() => made.length).toBe(2);
    await expect(link).toHaveValue(new RegExp(`/join#${made[1]}$`));
    expect(made[1]).not.toBe(made[0]);
  });

  test(
    'a friend opens the link, creates an account and is signed in',
    { tag: '@phone' },
    async ({ page }) => {
      await fakeSupabase(page);
      const sent = await joinApi(page, true);
      await page.goto(`/join#${CODE}`);
      await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
      await expect(page).toHaveTitle('Create your account – Waymark');
      await expect(page.getByText('You’ve been invited to Waymark.')).toBeVisible();
      // Passwords that differ are caught before anything is sent.
      await fill(page, 'something else');
      await page.getByRole('button', { name: 'Create account' }).click();
      await expect(page.getByText('Passwords do not match.')).toBeVisible();
      await fill(page);
      await page.getByRole('button', { name: 'Create account' }).click();
      await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
      await expect(page).toHaveURL(/\/$/);
      expect(sent).toEqual([
        { action: 'check', code: CODE },
        { action: 'join', code: CODE, email: 'friend@example.com', password: PASSWORD },
      ]);
    },
  );

  test('an answer lost, then “used”: the account may have been made (#1414)', async ({ page }) => {
    await fakeSupabase(page);
    let joins = 0;
    await page.route('**/api/join', (route) => {
      if (route.request().postDataJSON().action === 'check') {
        return route.fulfill({ json: { open: true } });
      }
      return joins++ === 0
        ? route.abort('connectionreset')
        : route.fulfill({ status: 409, json: { error: 'used' } });
    });
    await page.goto(`/join#${CODE}`);
    await fill(page);
    const create = page.getByRole('button', { name: 'Create account' });
    await create.click();
    await expect(page.getByRole('status')).toContainText(/connection/i);
    await create.click();
    await expect(page.getByText('your account may have been created')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  });

  test('only an inviter is offered a link, and only where links are set up', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Invite a friend' }),
      'not an inviter',
    ).toHaveCount(0);
    // On a site without the secret key, an inviter is told, and no link is made.
    await signedIn(page, [], [], null, [], { invites: { inviter: true } });
    await page.route('**/api/join', (route) =>
      route.fulfill({ status: 503, json: { error: 'not-set-up' } }),
    );
    await page.reload();
    await page.getByRole('button', { name: 'Invite a friend' }).click();
    await expect(
      page.getByText('Invite links aren’t set up on this site yet', { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create invite link' })).toHaveCount(0);
  });

  test('a used link, a taken email, no answer and a failed sign-in each say so', async ({
    page,
  }) => {
    await fakeSupabase(page);
    let open = false;
    let joined: object = { error: 'email-taken' };
    let down = false;
    let checks = 0;
    let held = Promise.resolve();
    await page.route('**/api/join', async (route) => {
      if (route.request().postDataJSON().action !== 'check')
        return route.fulfill({ status: 'error' in joined ? 409 : 200, json: joined });
      checks++;
      await held;
      return down
        ? route.abort('internetdisconnected')
        : route.fulfill({ json: { open, from: 'Adam' } });
    });
    await page.goto(`/join#${CODE}`);
    await expect(page.getByRole('heading', { name: 'Invite link expired' })).toBeVisible();
    open = true;
    down = true;
    await page.reload();
    const unchecked = page.getByRole('alert').filter({
      hasText: 'Couldn’t check your invite. Check your connection and try again.',
    });
    await expect(unchecked).toBeVisible();
    await expect(page.getByRole('button', { name: 'Go to sign in' })).toBeVisible();
    // “Try again” asks anew in the same page (#1414): a reload would get nothing while offline.
    const again = page.getByRole('button', { name: 'Try again' });
    // A press in the frame the opening drawing still covers a waiting line would lose the focus.
    await expect(page.locator('.opening')).toHaveCount(0);
    await page.context().setOffline(true);
    const before = checks;
    await again.click();
    await expect.poll(() => checks).toBe(before + 1);
    await expect(unchecked).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Go to sign in' })).toBeVisible();
    down = false;
    await page.context().setOffline(false);
    // The answer is held until the page has said it is asking.
    let answer = () => {};
    held = new Promise<void>((done) => (answer = done));
    await again.click();
    await expect(page.getByText('Checking your invite…')).toBeVisible();
    await expect(again).toHaveCount(0);
    answer();
    await expect(page.getByText('Adam invited you to Waymark.')).toBeVisible();
    const create = page.getByRole('button', { name: 'Create account' });
    await fill(page);
    await create.click();
    await expect(
      page.getByText('An account with this email already exists. Sign in instead.'),
    ).toBeVisible();
    joined = { error: 'unsure' };
    await create.click();
    await expect(page.getByText('your account may have been created')).toBeVisible();
    // Made, but this password doesn't sign in.
    joined = { ok: true };
    await page.getByLabel('Password', { exact: true }).fill('another good one');
    await page.getByLabel('Confirm password', { exact: true }).fill('another good one');
    await create.click();
    await expect(page.getByRole('heading', { name: 'Your account is ready' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });
});
