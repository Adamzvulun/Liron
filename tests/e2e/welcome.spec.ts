import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, fakeSupabase, signedIn } from './fake-supabase.ts';

// The landing page (ADR 0060): plain HTML at /welcome/, the front door for signed-out visitors.

test('signed out, the bare address lands on the landing page', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'One city, every skill you’re after.',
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

test('Nour walks the trail: the picture loads, and a line shows at each stop', async ({ page }) => {
  await page.goto('/welcome/');
  const nour = page.getByRole('button', { name: 'Talk to Nour, the lamplighter' });
  await expect
    .poll(() =>
      nour.locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth),
    )
    .toBeGreaterThan(0);
  // On the first screen Nour hasn't reached a stop, so no line shows yet.
  await expect(page.locator('.say.is-on')).toHaveCount(0);

  await page.locator('#diff-title').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const line = page.locator('[data-stop="diff"] .say');
  await expect(line).toHaveClass(/is-on/);
  await expect(line).toContainText('Try the medallions');
  await expect(page.locator('.say.is-on')).toHaveCount(1);
  // Clicking Nour gives the next line at this stop.
  await nour.click();
  await expect(line).toContainText('No energy bar here');

  // At the board, typing a name in the form gets a greeting.
  await page.locator('#join-title').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await expect(page.locator('[data-stop="join"] .say')).toHaveClass(/is-on/);
  await page.getByLabel('Name', { exact: true }).fill('Dana Levi');
  await expect(page.locator('[data-stop="join"] .say')).toContainText('Nice to meet you, Dana!');
});

test('the viewer: the tabs show each place, by click and by arrow key', async ({ page }) => {
  await page.goto('/welcome/');
  const tabs = page.getByRole('tablist', { name: 'Places in the city' });
  await expect(tabs.getByRole('tab')).toHaveCount(4);
  await expect(tabs.getByRole('tab', { name: 'The square' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('tabpanel')).toHaveCount(1);
  // During the crossfade two panels show for a moment, so name the one to check.
  await expect(page.getByRole('tabpanel', { name: 'The square' })).toContainText(
    'Two halls are open',
  );

  await tabs.getByRole('tab', { name: 'Signal Tower' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Signal Tower' })).toContainText(
    'The Morse hall',
  );
  await expect(page.getByRole('img', { name: 'Inside the Signal Tower' })).toBeVisible();

  await page.keyboard.press('ArrowRight');
  await expect(tabs.getByRole('tab', { name: 'Your house' })).toBeFocused();
  await expect(page.getByRole('tabpanel', { name: 'Your house' })).toContainText('It starts bare');
});

test('Sign in leads to the login form', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/welcome/');
  await page
    .getByRole('navigation', { name: 'Top' })
    .getByRole('link', { name: 'Sign in' })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('the page has its four stops, buttons and sign-up form, and asks Supabase for nothing', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().startsWith(FAKE_SUPABASE_URL)) asked.push(r.url());
  });
  await page.goto('/welcome/');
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
});

test('no sideways scroll at 320 px, at 375 px, or at 1280 px with 200% zoom (640 px)', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'phone', 'sets its own narrow sizes; one run is enough');
  for (const width of [320, 375, 640]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/welcome/');
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect.soft(wide, `sideways scroll at ${width} px`).toBe(false);
  }
});

test('under reduced motion nothing animates, and Nour still walks', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/welcome/');
  await page.locator('#diff-title').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await expect(page.locator('[data-stop="diff"] .say')).toHaveClass(/is-on/);
  const moving = await page.evaluate(
    () =>
      [...document.querySelectorAll('.pane, .say, .sign, .medal, .sheet')].filter((el) => {
        const s = getComputedStyle(el);
        return s.animationName !== 'none' || parseFloat(s.transitionDuration) > 0;
      }).length,
  );
  expect(moving).toBe(0);
});

test('the FAQ: nine questions, Open all, a question opens from the keyboard, and print opens all', async ({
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
  await test.step('printing opens every answer', async () => {
    // Shut them all first: print must open them itself.
    await page.getByRole('button', { name: 'Close all' }).click();
    await expect(items.locator('p:visible')).toHaveCount(0);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.window details p:visible')).toHaveCount(9);
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the FAQ still opens, and no dead Open all button shows', async ({ page }) => {
    await page.goto('/welcome/');
    await expect(page.locator('#faq-toggle')).toBeHidden();
    // No dead tabs or Nour either: the square stays on show.
    await expect(page.getByRole('tablist')).toBeHidden();
    await expect(page.locator('.guide')).toBeHidden();
    await expect(page.getByRole('img', { name: /The city square/ })).toBeVisible();
    await page.getByText('Is it free?').click();
    await expect(page.getByText('There’s nothing to pay for')).toBeVisible();
  });
});

test('axe finds nothing at all, of any severity', async ({ page }) => {
  await page.goto('/welcome/');
  await page.waitForLoadState('networkidle');
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
  const mail = page.getByRole('link', { name: /@/ });
  expect((await mail.boundingBox())?.height).toBeGreaterThanOrEqual(44); // #1001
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
    await form.getByLabel(/I agree that Waymark may store the details/).check();
  };
  // Without consent, nothing is sent.
  await form.getByLabel('Name', { exact: true }).fill('Dana');
  await form.getByRole('button', { name: 'Request an invitation' }).click();
  expect(sent).toEqual([]);

  await fill();
  await form.getByRole('button', { name: 'Request an invitation' }).click();
  await expect(page.locator('#join-status')).toHaveText('Thank you! You’re on the list.');
  expect(sent).toEqual([{ name: 'Dana', email: 'dana@example.com', consent: true, hp_url: '' }]);
  await expect(form.getByLabel('Name', { exact: true })).toHaveValue('');

  status = 429;
  await fill();
  await form.getByRole('button', { name: 'Request an invitation' }).click();
  await expect(page.locator('#join-status')).toHaveText(
    'We’ve had a lot of requests. Please try again later.',
  );
});

test('a second request clears the old answer while it is on its way (#1155)', async ({ page }) => {
  let asked = 0;
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/api/testing', async (route) => {
    if (++asked === 2) await held;
    await route.fulfill({ status: 200, json: { ok: true } });
  });
  await page.goto('/welcome/');
  const form = page.locator('form#join-form');
  const send = async () => {
    await form.getByLabel('Name', { exact: true }).fill('Dana');
    await form.getByLabel('Email', { exact: true }).fill('dana@example.com');
    await form.getByLabel(/I agree that Waymark may store the details/).check();
    await form.getByRole('button', { name: 'Request an invitation' }).click();
  };
  const status = page.locator('#join-status');
  await send();
  await expect(status).toHaveText('Thank you! You’re on the list.');
  await send();
  await expect.poll(() => asked).toBe(2);
  await expect(status).toHaveText('');
  answer();
  await expect(status).toHaveText('Thank you! You’re on the list.');
});

test('the empty consent box is drawn light, so it does not read as ticked (#1155)', async ({
  page,
}) => {
  await page.goto('/welcome/');
  await expect(page.getByLabel(/I agree that Waymark may store/)).toHaveCSS(
    'color-scheme',
    'light',
  );
});

test('Nour’s focus ring is whole at both ends of the trail (#1155)', async ({ page }) => {
  await page.goto('/welcome/');
  const nour = page.getByRole('button', { name: 'Talk to Nour, the lamplighter' });
  // How far the ring reaches past what the rail shows, at the top and at the bottom.
  const cut = () =>
    nour.evaluate((el) => {
      const s = getComputedStyle(el);
      const ring = parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset);
      const on = el.getBoundingClientRect();
      const rail = (el.closest('.rail') as HTMLElement).getBoundingClientRect();
      return {
        drawn: s.outlineStyle !== 'none',
        top: Math.max(0, Math.round(rail.top - (on.top - ring))),
        bottom: Math.max(0, Math.round(on.bottom + ring - rail.bottom)),
      };
    });
  await page.keyboard.press('Shift'); // the keyboard was last used, so focus draws the ring
  await nour.focus();
  expect(await cut()).toEqual({ drawn: true, top: 0, bottom: 0 });
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  expect(await cut()).toEqual({ drawn: true, top: 0, bottom: 0 });
});

test('a printed page can be read, with backgrounds on (#1155)', async ({ page }) => {
  await page.goto('/welcome/');
  await page.emulateMedia({ media: 'print' });
  const faint = await page.evaluate(() => {
    const rgba = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number);
    const light = (color: string) => {
      const [r = 0, g = 0, b = 0] = rgba(color).map((n) => {
        const c = n / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    // The nearest painted color behind an element; bare paper is white.
    const ground = (el: Element | null): string => {
      if (!el) return 'rgb(255, 255, 255)';
      const color = getComputedStyle(el).backgroundColor;
      return (rgba(color)[3] ?? 1) > 0 ? color : ground(el.parentElement);
    };
    return [...document.querySelectorAll('body *:not(svg *)')].flatMap((el) => {
      const words = [...el.childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent?.trim())
        .join('');
      const box = el.getBoundingClientRect();
      const shown = el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      // The skip link and the honeypot sit off the page.
      if (!words || !shown || box.right <= 0 || box.bottom <= 0) return [];
      const [a, b] = [light(getComputedStyle(el).color), light(ground(el))];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      return ratio >= 4.5 ? [] : [`${words.slice(0, 30)}: ${ratio.toFixed(1)}`];
    });
  });
  expect(faint).toEqual([]);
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

test('Nour rides the trail (sticky, no script per frame) and reaches each stop where it is', async ({
  page,
}) => {
  await page.goto('/welcome/');
  await expect(page.locator('.guide')).toHaveCSS('position', 'sticky');
  await page.locator('#join-title').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  // The stop Nour is at is the board: stops are measured after the speech bubbles fill.
  await expect(page.locator('.leg.is-here')).toHaveAttribute('id', 'join');
  await expect(page.locator('.leg.is-here')).toHaveCount(1);
  // Nour is down the trail with you, just under the middle of the screen.
  const top = await page.locator('.guide').evaluate((el) => el.getBoundingClientRect().top);
  const height = page.viewportSize()?.height ?? 0;
  expect(top).toBeGreaterThan(height * 0.2);
  expect(top).toBeLessThan(height * 0.6);
  // The lit line trailing up from Nour is long enough to reach the trail's top from anywhere.
  const reach = await page.evaluate(() => ({
    line: parseFloat(
      getComputedStyle(document.querySelector('.guide') as Element, '::before').height,
    ),
    trail: (document.querySelector('.trail') as HTMLElement).offsetHeight,
  }));
  expect(reach.line).toBeGreaterThan(reach.trail);
});

test('Hear W plays a Morse letter only when tapped, by mouse or keyboard (#701)', async ({
  page,
}) => {
  // Counts the tones started, in place of real sound.
  await page.addInitScript(() => {
    const w = window as unknown as { tones: number };
    w.tones = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      w.tones++;
      return start.apply(this, args);
    };
  });
  await page.goto('/welcome/');
  const hear = page.getByRole('button', { name: 'Hear W, for Waymark' });
  await expect(hear).toBeVisible();
  const tones = () => page.evaluate(() => (window as unknown as { tones: number }).tones);
  expect(await tones()).toBe(0);
  await hear.click();
  await expect.poll(tones).toBe(1);
  await hear.focus();
  await page.keyboard.press('Enter');
  await expect.poll(tones).toBe(2);
});

test('signed out at the bare address: the first script redirects without the app’s bundle (#748)', async ({
  page,
}) => {
  await fakeSupabase(page);
  // With the bundle blocked, only first.js can send the visitor on (the app's own fallback can't run).
  await page.route(/\/assets\/main-.*\.js/, (route) => route.abort());
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome\/$/);
});

test('after deleting an account, the bare address shows the goodbye, not the landing page (#748)', async ({
  page,
}) => {
  await fakeSupabase(page);
  await page.addInitScript(() => sessionStorage.setItem('waymark:goodbye', '1'));
  await page.route(/\/assets\/main-.*\.js/, (route) => route.abort());
  await page.goto('/');
  // Give the first script time to act if it were going to.
  await page.waitForTimeout(500);
  await expect(page).not.toHaveURL(/\/welcome\//);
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

test('the focus ring shows on the cream notes (3:1 or better)', async ({ page }) => {
  await page.goto('/welcome/');
  await page.getByLabel('Name', { exact: true }).focus();
  await page.keyboard.press('Tab'); // by keyboard, so the ring is drawn
  const seen = await page.evaluate(() => {
    const on = document.activeElement as HTMLElement;
    const sheet = on.closest('.sheet') as HTMLElement;
    const light = (color: string) => {
      const [r = 0, g = 0, b = 0] = (color.match(/\d+/g) ?? []).slice(0, 3).map((n) => {
        const c = Number(n) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ring = light(getComputedStyle(on).outlineColor);
    const paper = light(getComputedStyle(sheet).backgroundColor);
    return (Math.max(ring, paper) + 0.05) / (Math.min(ring, paper) + 0.05);
  });
  expect(seen).toBeGreaterThanOrEqual(3);
});

test('in high contrast the tabs have no side bars, and the chosen one is marked', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/welcome/');
  const edges = (name: string) =>
    page.getByRole('tab', { name }).evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.borderTopWidth, s.borderLeftWidth, s.borderImageSource];
    });
  expect(await edges('Signal Tower')).toEqual(['0px', '0px', 'none']);
  expect(await edges('The square')).toEqual(['3px', '3px', 'none']);
});
