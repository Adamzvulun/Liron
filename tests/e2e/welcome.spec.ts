import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test, fadesDone } from './fixtures.ts';
import { FAKE_SUPABASE_URL, fakeSupabase, signedIn } from './fake-supabase.ts';

// The landing page (ADR 0060): plain HTML at /welcome/, the front door for signed-out visitors.

test('signed out, the bare address lands on the landing page, which asks Supabase for nothing and leads on', async ({
  page,
}) => {
  await fakeSupabase(page);
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().startsWith(FAKE_SUPABASE_URL)) asked.push(r.url());
  });
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'One city, every skill you’re after.',
  );
  await test.step('the trail has its four stops, each with a signboard and a waymark', async () => {
    const stops = page.locator('main .leg');
    await expect(stops).toHaveCount(4);
    await expect(page.locator('main .leg .sign')).toHaveText([
      'Why I built this',
      'What’s different here',
      'Join the private testing',
      'Questions',
    ]);
    await expect(page.locator('main .leg .stone')).toHaveCount(4);
    await expect(page.locator('.diff dt')).toHaveCount(6);
  });
  // One main button on the first screen, to the form; Sign in is a quiet link beside the name.
  await expect(page.getByRole('link', { name: 'Join the private testing' })).toHaveAttribute(
    'href',
    '#join',
  );
  const top = page.getByRole('navigation', { name: 'Top' });
  await expect(top.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  // The footer: Sign in and Contact, and no link to the code (Adam, 2026-11-29).
  const foot = page.getByRole('navigation', { name: 'Footer' });
  await expect(foot.getByRole('link')).toHaveCount(2);
  await expect(foot.getByRole('link', { name: 'Contact' })).toHaveAttribute(
    'href',
    'mailto:adam.zvulun@gmail.com',
  );
  const form = page.locator('form#join-form');
  await expect(form.getByLabel('Name', { exact: true })).toBeVisible();
  await expect(form.getByLabel('Email', { exact: true })).toBeVisible();
  await expect(form.getByLabel('What would you like to learn?')).toBeVisible();
  await expect(form.getByLabel(/I agree that Waymark may store the details/)).toBeVisible();
  await expect(form.getByRole('button', { name: 'Request an invitation' })).toBeVisible();
  // The honeypot sits off screen, out of reach.
  const trap = await form.locator('input[name="hp_url"]').boundingBox();
  expect(trap?.x).toBeLessThan(0);
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);

  await test.step('the viewer’s tabs, by click and by arrow key', async () => {
    const tabs = page.getByRole('tablist', { name: 'Places in the city' });
    await expect(tabs.getByRole('tab')).toHaveCount(4);
    await tabs.getByRole('tab', { name: 'Signal Tower' }).click();
    await expect(page.getByRole('tabpanel', { name: 'Signal Tower' })).toContainText(
      'The Morse hall',
    );
    await expect(page.getByRole('img', { name: 'Inside the Signal Tower' })).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.getByRole('tab', { name: 'Your house' })).toBeFocused();
    await expect(page.getByRole('tabpanel', { name: 'Your house' })).toContainText(
      'It starts bare',
    );
  });
  await test.step('Nour walks the trail and greets the name typed at the form', async () => {
    await page.locator('#diff-title').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await expect(page.locator('[data-stop="diff"] .say')).toContainText('Try the medallions');
    await expect(page.locator('.say.is-on')).toHaveCount(1);
    const nour = page.getByRole('button', { name: 'Talk to Nour, the lamplighter' });
    await expect
      .poll(() => nour.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth))
      .toBeGreaterThan(0);
    await nour.click();
    await expect(page.locator('[data-stop="diff"] .say')).toContainText('No energy bar here');
    await page.locator('#join-title').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await expect(page.locator('[data-stop="join"] .say')).toHaveClass(/is-on/);
    await form.getByLabel('Name', { exact: true }).fill('Dana Levi');
    await expect(page.locator('[data-stop="join"] .say')).toContainText('Nice to meet you, Dana!');
  });
  await test.step('a question opens from the keyboard, and Open all opens the nine', async () => {
    const items = page.locator('.window details');
    await expect(items).toHaveCount(9);
    const first = items.first();
    await first.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(first).toHaveJSProperty('open', true);
    await page.keyboard.press('Space');
    await expect(first).toHaveJSProperty('open', false);
    await page.getByRole('button', { name: 'Open all' }).click();
    await expect(items.locator('p:visible')).toHaveCount(9);
  });
  expect(await axeFinds(page), 'axe').toEqual([]);
  await top.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('a hash on the bare address, such as an expired reset link, reaches the gate', async ({
  page,
}) => {
  await fakeSupabase(page);
  await page.goto('/#error=access_denied&error_code=otp_expired');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page).not.toHaveURL(/\/welcome\//);
});

test('with text at 200%, nothing scrolls sideways at 320 px and the form stays whole (#1180, #1213)', async ({
  page,
}) => {
  // Text at twice its usual 16 px, by the test protocol: close to the browser's setting, not the same.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no signboard mid-swing
  const width = 320;
  await page.setViewportSize({ width, height: 800 });
  await page.goto('/welcome/');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('html')).toHaveCSS('font-size', '36px'); // twice the usual 18
  const seen = await page.evaluate((screen) => {
    const sheet = document.querySelector('#join-form')?.closest('.sheet') as HTMLElement;
    // Where each word and field ends, against the screen and against the paper it is on.
    const past: string[] = [];
    const check = (what: string, el: Element, right: number) => {
      const paper = el.closest('.sheet, .sign, .letter');
      const edge = Math.min(screen, paper?.getBoundingClientRect().right ?? screen);
      if (right > edge + 0.5) past.push(`${what}: ${Math.round(right - edge)} px`);
    };
    const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = words.nextNode(); node; node = words.nextNode()) {
      const el = node.parentElement as Element;
      const text = node.textContent?.trim();
      if (!text || el.closest('svg, .hp') || !el.checkVisibility({ visibilityProperty: true }))
        continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      check(text.slice(0, 30), el, range.getBoundingClientRect().right);
    }
    for (const field of sheet.querySelectorAll('input:not(.hp input), textarea, button'))
      check(field.getAttribute('name') ?? 'button', field, field.getBoundingClientRect().right);
    return {
      page: document.documentElement.scrollWidth,
      sheet: Math.round(sheet.getBoundingClientRect().right),
      past,
    };
  }, width);
  expect.soft(seen.page, `page width at ${width} px`).toBeLessThanOrEqual(width);
  expect.soft(seen.sheet, `the form's sheet ends, at ${width} px`).toBeLessThanOrEqual(width);
  expect.soft(seen.past, `past the screen or the paper at ${width} px`).toEqual([]);
});

const NO_SCRIPT_LINE = 'The form needs JavaScript. Turn it on, or reload the page.';

/** No form that can't work, one plain line in its place, and the way to it still lands there. */
async function saysInsteadOfTheForm(page: Page) {
  await page.goto('/welcome/');
  await page.getByRole('link', { name: 'Join the private testing' }).click();
  await expect(page).toHaveURL(/#join$/);
  const line = page.getByText(NO_SCRIPT_LINE);
  await expect(line).toBeInViewport({ ratio: 0.99 }); // the paper is tilted
  await expect(page.locator('#join')).toMatchAriaSnapshot(`- paragraph: ${NO_SCRIPT_LINE}`);
  await expect(page.locator('#join-form')).toBeHidden();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Request an invitation' })).toHaveCount(0);
}

async function axeFinds(page: Page) {
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

// Axe is a script itself, so the page without one is checked with the form's script blocked.
test('the form’s script blocked: a line says so where the form would be, and axe finds nothing (#1231)', async ({
  page,
}) => {
  await page.route('**/welcome-form.js', (route) => route.abort());
  await saysInsteadOfTheForm(page);
  expect(await axeFinds(page)).toEqual([]);
});

test('an email the server would refuse: the field says what to correct, and nothing is sent (#1213)', async ({
  page,
}) => {
  const typed = 'dana@example';
  const fixed = 'dana@example.com';
  const says = 'Finish the email address with its ending, such as name@example.com.';
  let asked = 0;
  // As api/testing.ts answers what it refuses, should the page send it after all.
  await page.route('**/api/testing', async (route) => {
    asked++;
    const { name, email } = route.request().postDataJSON() as { name: string; email: string };
    const ok = name.trim() !== '' && email.includes('.');
    await route.fulfill({ status: ok ? 200 : 400, json: ok ? { ok } : { error: 'bad-request' } });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' }); // the sheet lifts at once, not over time
  await page.goto('/welcome/');
  const form = page.locator('form#join-form');
  const field = form.getByLabel('Email', { exact: true });
  const button = form.getByRole('button');
  await form.getByLabel('Name', { exact: true }).fill('Dana');
  await form.getByLabel('Email', { exact: true }).fill('dana@example.com');
  await form.getByLabel(/I agree that Waymark may store the details/).check();
  await field.fill(typed);
  // The whole form on screen: a field that has to be scrolled to moves the button, as it should.
  await page.locator('.sheet--form').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await button.hover(); // the sheet lifts under the pointer, so measure it lifted
  const y = (await button.boundingBox())?.y ?? 0;
  // A double tap: both land on the button, which the new words must not push away.
  await button.dblclick();
  await expect(form.getByText(says)).toBeVisible();
  expect((await button.boundingBox())?.y, 'where the button is').toBeCloseTo(y, 0);

  await expect(field).toHaveAccessibleDescription(says);
  await expect(form.getByText(says)).toBeVisible();
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(field).toBeFocused();
  await expect(form.getByLabel(/I agree that Waymark/), 'consent').toBeChecked();
  await expect(field).toHaveValue(typed);
  await expect(form.locator('[aria-invalid]'), 'only the wrong field').toHaveCount(1);
  await expect(form.getByRole('status')).toHaveText('');
  expect(asked, 'requests sent').toBe(0);
  // Again, unchanged: the same words, still nothing sent.
  await field.press('Enter');
  await expect(field).toHaveAccessibleDescription(says);
  expect(asked, 'requests sent').toBe(0);

  // Gone as soon as it is corrected, before any new press.
  await field.fill(fixed);
  await expect(form.getByText(says)).toBeHidden();
  await expect(field).not.toHaveAttribute('aria-invalid');
  await expect(field).not.toHaveAttribute('aria-describedby');
  await button.click();
  await expect(form.getByRole('status')).toHaveText('Thank you! You’re on the list.');
  expect(asked, 'requests sent').toBe(1);
});

test('the sign-up form sends what was typed, only with consent, and says how a refusal went', async ({
  page,
}) => {
  const sent: unknown[] = [];
  let status = 200;
  await page.route('**/api/testing', async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status, json: status === 200 ? { ok: true } : { error: 'full' } });
  });
  await page.goto('/welcome/');
  const form = page.locator('form#join-form');
  const send = form.getByRole('button', { name: 'Request an invitation' });
  const fill = async () => {
    await form.getByLabel('Name', { exact: true }).fill('Dana');
    await form.getByLabel('Email', { exact: true }).fill('dana@example.com');
    await form.getByLabel(/I agree that Waymark may store the details/).check();
  };
  await form.getByLabel('Name', { exact: true }).fill('Dana');
  await form.getByLabel('Email', { exact: true }).fill('dana@example.com');
  await send.click(); // no consent yet
  expect(sent).toEqual([]);

  await fill();
  await send.click();
  await expect(page.locator('#join-status')).toHaveText('Thank you! You’re on the list.');
  expect(sent).toEqual([{ name: 'Dana', email: 'dana@example.com', consent: true, hp_url: '' }]);
  await expect(form.getByLabel('Name', { exact: true })).toHaveValue('');

  status = 429;
  await fill();
  await send.click();
  await expect(page.locator('#join-status')).toHaveText(
    'We’ve had a lot of requests. Please try again later.',
  );
});

// Takes the old #1155 check in: the last answer is gone while the next request is on its way.
test('a request on its way says so, the first time and the next, and a double press sends once (#1180)', async ({
  page,
}) => {
  const held: (() => void)[] = [];
  await page.route('**/api/testing', async (route) => {
    await new Promise<void>((answer) => held.push(answer));
    await route.fulfill({ status: 200, json: { ok: true } });
  });
  await page.goto('/welcome/');
  const form = page.locator('form#join-form');
  const button = form.getByRole('button');
  const status = form.getByRole('status');
  // The words a sighted player can read on the button and in the status.
  const onScreen = () =>
    form.evaluate((el) =>
      [...el.querySelectorAll<HTMLElement>('button, #join-status')]
        .filter((part) => part.getBoundingClientRect().width > 1)
        .map((part) => part.innerText)
        .join(' '),
    );

  await test.step('nothing filled in: nothing is sent, and nothing says it is', async () => {
    await button.click();
    await expect(form.getByLabel('Name', { exact: true })).toBeFocused();
    await expect(form).not.toContainText(/sending/i);
    expect(held).toHaveLength(0);
  });

  for (const round of [1, 2]) {
    await test.step(`request ${round}`, async () => {
      await form.getByLabel('Name', { exact: true }).fill('Dana');
      await form.getByLabel('Email', { exact: true }).fill('dana@example.com');
      await form.getByLabel(/I agree that Waymark may store the details/).check();
      await button.dblclick();
      await expect.poll(() => held.length).toBe(round);
      // The status is a live region, so a screen reader reads it out wherever focus is.
      await expect(status).toHaveText('Sending your request…');
      await expect.poll(onScreen).toMatch(/sending/i);
      // Impatient: Enter from a field while it is still on its way.
      await form.getByLabel('Name', { exact: true }).press('Enter');
      held[round - 1]?.();
      await expect(status).toHaveText('Thank you! You’re on the list.');
      await expect(button).toHaveAccessibleName('Request an invitation');
      await expect(form).not.toContainText(/sending/i);
      expect(held, 'requests sent').toHaveLength(round);
    });
  }
});

test('Join the private testing takes you to the form, with no scroll snap to pull you back', async ({
  page,
}) => {
  await page.goto('/welcome/');
  // Adam's phone test (2026-11-29): snapping felt goofy, and the button seemed to do nothing.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType)).toBe(
    'none',
  );
  await page.getByRole('link', { name: 'Join the private testing' }).click();
  await expect(page).toHaveURL(/#join$/);
  await expect
    .poll(() => page.locator('#join').evaluate((el) => Math.round(el.getBoundingClientRect().top)))
    .toBeLessThan(40);
});

test('the signed-out redirect leaves no kept deck behind (#748)', async ({ page }) => {
  await fakeSupabase(page);
  // Seed on a page of our origin that doesn't redirect, then visit the bare address.
  await page.goto('/welcome/');
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('waymark-content', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('x');
        open.onsuccess = () => {
          open.result.close();
          resolve();
        };
        open.onerror = () => reject(open.error);
      }),
  );
  const names = () => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(await names()).toContain('waymark-content');
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome\/$/);
  await expect.poll(names).not.toContain('waymark-content');
});

test('signed in at the bare address: it stays and opens the city (#748)', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await expect(page).not.toHaveURL(/\/welcome\//);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toHaveCount(0);
  await expect(page.locator('.app__loading')).toHaveCount(0);
  await expect(page.locator('a.city__place').first()).toBeVisible();
  await expect(page).not.toHaveURL(/\/welcome\//);
});
