import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, fakeSupabase } from './fake-supabase.ts';

// The landing page (ADR 0060): plain HTML at /welcome/, the front door for signed-out visitors.

test('signed out, the bare address lands on the landing page', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Learn things by walking around a city.',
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

test('Nour stands on the street: the picture loads, with its alt text', async ({ page }) => {
  await page.goto('/welcome/');
  const nour = page.getByRole('img', { name: 'Nour, the lamplighter, holding a lantern' });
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
  // One main button on the street; the footer's link is the only other way to the form.
  const main = page.getByRole('main');
  await expect(main.locator('.btn--primary').first()).toHaveText('Join the private testing');
  await expect(main.getByRole('link', { name: 'Join the private testing' })).toHaveAttribute(
    'href',
    '#join',
  );
  await expect(main.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  await expect(page.getByRole('link', { name: /See the halls/ })).toHaveAttribute('href', '#halls');
  await expect(page.getByRole('link', { name: 'Contact' })).toHaveAttribute(
    'href',
    'mailto:adam.zvulun@gmail.com',
  );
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

for (const [name, width] of [
  ['a 320 px phone', 320],
  ['a 375 px phone', 375],
  ['1280 px at 200% zoom (640 px)', 640],
] as const) {
  test(`no sideways scroll on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/welcome/');
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(wide).toBe(false);
  });
}

test('each place of the street is on the page once', async ({ page }) => {
  await page.goto('/welcome/');
  for (let n = 0; n <= 6; n++)
    await expect(page.locator(`main [data-scene="${n}"], footer[data-scene="${n}"]`)).toHaveCount(
      1,
    );
});

test('the FAQ: nine questions, Open all, and a question opens from the keyboard', async ({
  page,
}) => {
  await page.goto('/welcome/');
  const items = page.locator('.window details');
  await expect(items).toHaveCount(9);
  await expect(items.locator('p:visible')).toHaveCount(0);

  const first = items.first();
  await first.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(first).toHaveJSProperty('open', true);
  await page.keyboard.press('Space');
  await expect(first).toHaveJSProperty('open', false);

  const toggle = page.getByRole('button', { name: 'Open all' });
  await toggle.click();
  await expect(items.locator('p:visible')).toHaveCount(9);
  await page.getByRole('button', { name: 'Close all' }).click();
  await expect(items.locator('p:visible')).toHaveCount(0);
  // Opening them one by one flips the button too.
  for (let i = 0; i < 9; i++) await items.nth(i).locator('summary').click();
  await expect(page.getByRole('button', { name: 'Close all' })).toBeVisible();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the FAQ still opens, and no dead Open all button shows', async ({ page }) => {
    await page.goto('/welcome/');
    await expect(page.locator('#faq-toggle')).toBeHidden();
    await page.getByText('Is it free?').click();
    await expect(page.getByText('There’s nothing to pay for')).toBeVisible();
  });
});

test('printing opens every answer', async ({ page }) => {
  await page.goto('/welcome/');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.window details p:visible')).toHaveCount(9);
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
    'We’ve had a lot of requests. Please try again later.',
  );
});
