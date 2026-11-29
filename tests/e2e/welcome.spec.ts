import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, fakeSupabase } from './fake-supabase.ts';

// The landing page (ADR 0060): plain HTML at /welcome/, the front door for signed-out visitors.

test('signed out, the bare address lands on the landing page', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Learning, built like a city you want to come back to.',
  );
});

test('a hash on the bare address, such as an expired reset link, reaches the gate', async ({
  page,
}) => {
  await fakeSupabase(page);
  await page.goto('/#error=access_denied&error_code=otp_expired');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page).not.toHaveURL(/\/welcome\//);
});

test('Nour stands in the doorway: the picture loads', async ({ page }) => {
  await page.goto('/welcome/');
  const nour = page.locator('.doorway__nour');
  await expect
    .poll(() => nour.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0);
});

test('Sign in leads to the login form', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/welcome/');
  await page.getByRole('main').getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('the page has its buttons and the sign-up form, and asks Supabase for nothing', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().startsWith(FAKE_SUPABASE_URL)) asked.push(r.url());
  });
  await page.goto('/welcome/');
  await expect(
    page.getByRole('link', { name: 'Join the private testing' }).first(),
  ).toHaveAttribute('href', '#join');
  const form = page.locator('form#join-form');
  await expect(form.getByLabel('Name', { exact: true })).toBeVisible();
  await expect(form.getByLabel('Email', { exact: true })).toBeVisible();
  await expect(form.getByLabel('What would you like to learn?')).toBeVisible();
  await expect(form.getByLabel(/I agree that Waymark keeps/)).toBeVisible();
  await expect(form.getByRole('button', { name: 'Ask to join' })).toBeVisible();
  // The honeypot sits off screen, out of reach.
  const trap = await form.locator('input[name="hp_url"]').boundingBox();
  expect(trap?.x).toBeLessThan(0);
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
});

test('no sideways scroll on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/welcome/');
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(wide).toBe(false);
});

test('axe finds nothing wrong', async ({ page }) => {
  await page.goto('/welcome/');
  await page.waitForLoadState('networkidle');
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
});

test('the sign-up form sends what was typed and says how it went', async ({ page }) => {
  const sent: unknown[] = [];
  let status = 200;
  await page.route('**/api/testing', async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status, json: status === 200 ? { ok: true } : { error: 'full' } });
  });
  await page.goto('/welcome/');
  const form = page.locator('form#join-form');
  const fill = async () => {
    await form.getByLabel('Name', { exact: true }).fill('Dana');
    await form.getByLabel('Email', { exact: true }).fill('dana@example.com');
    await form.getByLabel(/I agree that Waymark keeps/).check();
  };
  // Without consent, nothing is sent.
  await form.getByLabel('Name', { exact: true }).fill('Dana');
  await form.getByRole('button', { name: 'Ask to join' }).click();
  expect(sent).toEqual([]);

  await fill();
  await form.getByRole('button', { name: 'Ask to join' }).click();
  await expect(page.locator('#join-status')).toHaveText('Thank you! You’re on the list.');
  expect(sent).toEqual([{ name: 'Dana', email: 'dana@example.com', consent: true, hp_url: '' }]);
  await expect(form.getByLabel('Name', { exact: true })).toHaveValue('');

  status = 429;
  await fill();
  await form.getByRole('button', { name: 'Ask to join' }).click();
  await expect(page.locator('#join-status')).toHaveText(
    'We’ve had a lot of requests today. Please try again tomorrow.',
  );
});
