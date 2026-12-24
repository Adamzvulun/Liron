import { gzipSync } from 'node:zlib';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, expectCrash, test, fadesDone } from './fixtures.ts';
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

// What a visit costs a phone, counted as the square's budget counts it (load-budget.spec.ts): text
// gzipped, pictures and fonts as they are. The other sites' requests and the tab icons are left out.
test('the page downloads no more than 400 kB in all, pictures included', async ({
  page,
  baseURL,
}) => {
  const sizes = new Map<string, Promise<number>>();
  page.on('requestfinished', (request) => {
    const url = request.url();
    if (!url.startsWith(`${baseURL}/`)) return;
    sizes.set(
      url.slice(baseURL?.length),
      request.response().then(async (response) => {
        if (!response) throw new Error(`no response for ${url}`);
        const body = await response.body();
        const type = response.headers()['content-type'] ?? '';
        return /text|javascript|json|svg/.test(type) ? gzipSync(body).length : body.length;
      }),
    );
  });
  await page.goto('/welcome/');
  // The lazy pictures too: a visitor who reads it all and turns every tab gets them.
  await page.evaluate(() =>
    Promise.all(
      [...document.images].map((img) => {
        img.loading = 'eager';
        return img.decode();
      }),
    ),
  );
  await page.waitForLoadState('networkidle');
  for (const picture of ['city', 'caravanserai', 'signal-tower', 'house'])
    expect([...sizes.keys()].join(' '), picture).toMatch(new RegExp(`/${picture}-[\\w-]+\\.webp`));
  const files = await Promise.all(
    [...sizes].map(async ([path, size]) => [path, await size] as const),
  );
  const kb = Math.round(files.reduce((sum, [, size]) => sum + size, 0) / 100) / 10;
  expect(
    kb,
    files.map(([path, size]) => `${path} ${Math.round(size / 100) / 10}`).join(', '),
  ).toBeLessThanOrEqual(400);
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

test('with text at 200%, nothing scrolls sideways at 320, 375 or 861 px and the form stays whole (#1180, #1213)', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'phone', 'sets its own narrow sizes; one run is enough');
  // Text at twice its usual 16 px, by the test protocol: close to the browser's setting, not the same.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no signboard mid-swing
  for (const width of [320, 375, 861]) {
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
  }
});

for (const { size, widths } of [
  { size: 32, widths: [320, 375, 412, 861] },
  { size: 20, widths: [320, 375] },
  { size: 16, widths: [320, 375, 412, 861] },
]) {
  test(`with ${size} px text, signboard words are whole and none reaches onto its frame (#1180)`, async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own narrow sizes; one run is enough');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.enable');
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: size } });
    await page.emulateMedia({ reducedMotion: 'reduce' }); // no signboard mid-swing
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/welcome/');
      await page.evaluate(() => document.fonts.ready);
      const onFrame = await page.locator('.sign').evaluateAll((signs) =>
        signs.flatMap((sign) => {
          const style = getComputedStyle(sign);
          const range = document.createRange();
          range.selectNodeContents(sign);
          // The ink of a letter can reach left of the letter's own place, as the tail of a J does.
          const ctx = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
          ctx.font = `${style.fontSize} ${style.fontFamily}`;
          const tail = ctx.measureText(sign.textContent?.[0] ?? '').actualBoundingBoxLeft;
          const ink = range.getBoundingClientRect().left - tail;
          // The drawn frame fills about the outer half of the border.
          const frame = sign.getBoundingClientRect().left + parseFloat(style.borderLeftWidth) / 2;
          return ink >= frame ? [] : [`${sign.textContent}: ${Math.round(frame - ink)} px`];
        }),
      );
      expect.soft(onFrame, `on the frame at ${width} px`).toEqual([]);
      // Every word on one line and on its board, in high contrast too. Ordinary colors last, so the
      // next width's frame check runs in them.
      for (const forcedColors of ['active', 'none'] as const) {
        await page.emulateMedia({ forcedColors });
        const broken = await page.locator('.sign').evaluateAll((signs) =>
          signs.flatMap((sign) => {
            const node = sign.firstChild as Text;
            const board = sign.getBoundingClientRect();
            return [...node.data.matchAll(/\S+/g)].flatMap((word) => {
              const range = document.createRange();
              range.setStart(node, word.index);
              range.setEnd(node, word.index + word[0].length);
              const lines = [...range.getClientRects()];
              const whole =
                lines.length === 1 &&
                board.right <= innerWidth + 0.5 &&
                (lines[0]?.left ?? 0) >= board.left &&
                (lines[0]?.right ?? 0) <= board.right + 0.5;
              return whole ? [] : [word[0]];
            });
          }),
        );
        expect.soft(broken, `cut at ${width} px, forced colors ${forcedColors}`).toEqual([]);
      }
    }
  });
}

test('with text at 200%, “every” and “Headphones” and “Questions” are not cut in two at 320 px, in high contrast too (#1180)', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'phone', 'sets its own narrow size; one run is enough');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/welcome/');
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('button', { name: 'Open all' }).click();
  for (const forcedColors of ['none', 'active'] as const) {
    await page.emulateMedia({ forcedColors });
    for (const [where, word] of [
      ['h1', 'every'],
      ['details p', 'Headphones'],
      ['.sign', 'Questions'],
    ] as const) {
      const lines = await page.locator(where, { hasText: word }).evaluate((el, word) => {
        const node = el.firstChild as Text;
        const range = document.createRange();
        range.setStart(node, node.data.indexOf(word));
        range.setEnd(node, node.data.indexOf(word) + word.length);
        return range.getClientRects().length;
      }, word);
      expect.soft(lines, `lines that “${word}” is on, forced colors ${forcedColors}`).toBe(1);
    }
  }
});

test('with text at 200%, the skip link shows nothing until it has focus (#1180)', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'phone', 'sets its own narrow size; one run is enough');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/welcome/');
  await page.evaluate(() => document.fonts.ready);
  const link = page.getByRole('link', { name: 'Skip to the content' });
  const box = () => link.evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
  expect((await box()).bottom, 'how far it shows').toBeLessThanOrEqual(0);
  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport({ ratio: 1 });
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

test.describe('the invitation form without JavaScript (#1231)', () => {
  test.use({ javaScriptEnabled: false });

  test('a line says so where the form would be', async ({ page }) => {
    await saysInsteadOfTheForm(page);
  });
});

// Axe is a script itself, so the page without one is checked with the form's script blocked.
test('the form’s script blocked: a line says so where the form would be, and axe finds nothing (#1231)', async ({
  page,
}) => {
  await page.route('**/welcome-form.js', (route) => route.abort());
  await saysInsteadOfTheForm(page);
  expect(await axeFinds(page)).toEqual([]);
});

test('the form’s script failing on its way leaves no half a form (#1231)', async ({ page }) => {
  expectCrash();
  await page.addInitScript(() => {
    Element.prototype.after = () => {
      throw new Error('an old browser');
    };
  });
  await saysInsteadOfTheForm(page);
});

test('with a slow script, the line is never seen, and #join lands right (#1231)', async ({
  page,
}) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route('**/welcome-form.js', async (route) => {
    await held;
    await route.continue();
  });
  const asked = page.waitForRequest('**/welcome-form.js');
  await page.goto('/welcome/#join', { waitUntil: 'commit' });
  await asked;
  // The page is painted as far as the form’s heading, and nothing of the line is there yet: so the
  // form can’t come in late and push things. A deferred or later script shows the line here.
  await expect(page.getByRole('heading', { name: 'Request an invitation' })).toBeVisible();
  await expect(page.getByText(NO_SCRIPT_LINE)).toHaveCount(0);
  release();
  await expect(page.locator('#join-form')).toBeVisible();
  await expect(page.getByText(NO_SCRIPT_LINE)).toBeHidden();
  await expect
    .poll(() => page.locator('#join').evaluate((el) => Math.round(el.getBoundingClientRect().top)))
    .toBeLessThan(40);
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

for (const { label, typed, fixed, says } of [
  {
    label: 'Name',
    typed: '   ',
    fixed: 'Dana',
    says: 'Type your name. Spaces alone don’t count.',
  },
  {
    label: 'Email',
    typed: 'dana@example',
    fixed: 'dana@example.com',
    says: 'Finish the email address with its ending, such as name@example.com.',
  },
]) {
  test(`${label} the server would refuse: the field says what to correct, and nothing is sent (#1213)`, async ({
    page,
  }) => {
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
    const field = form.getByLabel(label, { exact: true });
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
    await expect(field).toHaveValue(label === 'Email' ? typed.trim() : typed);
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
}

test('both fields refused after a success: each says why, the old answer goes, and nothing is sent (#1213)', async ({
  page,
}) => {
  let asked = 0;
  await page.route('**/api/testing', async (route) => {
    asked++;
    await route.fulfill({ status: 200, json: { ok: true } });
  });
  await page.goto('/welcome/');
  const form = page.locator('form#join-form');
  const name = form.getByLabel('Name', { exact: true });
  const email = form.getByLabel('Email', { exact: true });
  const fill = async (who: string, address: string) => {
    await name.fill(who);
    await email.fill(address);
    await form.getByLabel(/I agree that Waymark may store the details/).check();
    await form.getByRole('button').click();
  };
  await fill('Dana', 'dana@example.com');
  await expect(form.getByRole('status')).toHaveText('Thank you! You’re on the list.');

  const nour = page.locator('[data-stop="join"] .say');
  await expect(nour).toContainText('Pinned!');

  await fill('   ', 'dana@example');
  await expect(nour, 'what Nour says').not.toContainText('Pinned!');
  await expect(name).toHaveAccessibleDescription('Type your name. Spaces alone don’t count.');
  await expect(email).toHaveAccessibleDescription(
    'Finish the email address with its ending, such as name@example.com.',
  );
  await expect(name).toBeFocused();
  await expect(form.getByRole('status')).toHaveText('');
  expect(asked, 'requests sent').toBe(1);
});

for (const { width, height } of [
  { width: 320, height: 360 },
  { width: 412, height: 400 },
  { width: 1280, height: 800 },
]) {
  for (const wrong of ['Email', 'Name']) {
    test(`Enter in a field near the top at ${width}x${height}: ${wrong}, refused, is whole on screen (#1213)`, async ({
      page,
    }) => {
      test.skip(test.info().project.name !== 'phone', 'sets its own size; one run is enough');
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/welcome/');
      await page.evaluate(() => document.fonts.ready);
      const form = page.locator('form#join-form');
      const email = form.getByLabel('Email', { exact: true });
      await form.getByLabel('Name', { exact: true }).fill(wrong === 'Name' ? '   ' : 'Dana');
      await email.fill('dana@example');
      await form.getByLabel(/I agree that Waymark may store the details/).check();
      // The field being typed in, 40 px below the top.
      await email.evaluate((el) => {
        el.scrollIntoView({ block: 'start', behavior: 'instant' });
        scrollBy({ top: -40, behavior: 'instant' });
      });
      await email.press('Enter');
      const field = form.getByLabel(wrong, { exact: true });
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      await expect(field).toBeFocused();
      // Its label, box and message, give or take the pixel a scroll rounds to.
      await expect(field.locator('..')).toBeInViewport({ ratio: 0.99 });
    });
  }
}

test('a refusal leaves the button and Nour’s greeting where they are (#1213)', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'sets its own narrow size; one run is enough');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/welcome/');
  await page.evaluate(() => document.fonts.ready);
  // As in a browser that doesn't hold the scroll by itself when the page grows above.
  await page.evaluate(() => {
    document.documentElement.style.overflowAnchor = 'none';
    document.getElementById('join')?.scrollIntoView({ behavior: 'instant' });
  });
  const nour = page.locator('[data-stop="join"] .say');
  await expect(nour).toHaveClass(/is-on/);
  const form = page.locator('form#join-form');
  // The button at the foot of the screen, so that the fields above it have room to move up.
  await form.getByRole('button').evaluate((el) => {
    el.scrollIntoView({ block: 'end', behavior: 'instant' });
  });
  await form.getByLabel('Name', { exact: true }).fill('Dana');
  await expect(nour).toContainText('Nice to meet you, Dana!');
  await form.getByLabel('Email', { exact: true }).fill('dana@example');
  await form.getByLabel(/I agree that Waymark may store the details/).check();
  const button = form.getByRole('button');
  await button.hover();
  const y = (await button.boundingBox())?.y ?? 0;
  await button.click();
  await expect(form.getByLabel('Email', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  expect((await button.boundingBox())?.y, 'where the button is').toBeCloseTo(y, 0);
  await expect(nour).toContainText('Nice to meet you, Dana!');
});

test('a double click begun on the button does not untick the consent it lands on (#1213)', async ({
  page,
}) => {
  await page.goto('/welcome/');
  const form = page.locator('form#join-form');
  const box = form.getByLabel(/I agree that Waymark may store the details/);
  await form.getByLabel('Name', { exact: true }).fill('   ');
  await form.getByLabel('Email', { exact: true }).fill('dana@example.com');
  await box.check();
  await form.getByRole('button').click();
  // The rest of the run, where the page has put the consent words under the pointer.
  const words = form.getByText(/I agree that Waymark may store the details/);
  await words.scrollIntoViewIfNeeded();
  await words.hover();
  for (const clickCount of [2, 3, 4]) {
    await page.mouse.down({ clickCount });
    await page.mouse.up({ clickCount });
    await expect(box, `after click ${clickCount}`).toBeChecked();
  }
  // A new click there is the visitor's own, and counts.
  await words.click();
  await expect(box).not.toBeChecked();
});

// The second tap, wherever the refusal has moved the page to. As a phone may report it (both taps
// single, `mouse.click`) and as a computer does (`mouse.dblclick`, the second one counted).
for (const [wrong, label] of [
  ['   ', 'refused by the page'],
  ['', 'refused by the browser'],
] as const) {
  for (const twice of ['two single taps', 'a double click']) {
    test(`${twice} on the button, the name ${label}: focus stays on the name (#1254)`, async ({
      page,
    }) => {
      let asked = 0;
      await page.route('**/api/testing', async (route) => {
        asked++;
        await route.fulfill({ status: 200, json: { ok: true } });
      });
      await page.setViewportSize({ width: 320, height: 360 }); // the name is far above the button
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/welcome/');
      await page.evaluate(() => document.fonts.ready);
      const form = page.locator('form#join-form');
      const name = form.getByLabel('Name', { exact: true });
      await name.fill(wrong);
      await form.getByLabel('Email', { exact: true }).fill('dana@example.com');
      await form.getByLabel(/I agree that Waymark may store the details/).check();
      const button = form.getByRole('button');
      await button.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await button.hover();
      const box = await button.boundingBox();
      if (!box) throw new Error('no button');
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      if (twice === 'a double click') await page.mouse.dblclick(x, y);
      else {
        // A finger on the phone, which has a touch screen; each tap counts as the first.
        const touch = test.info().project.name === 'phone';
        const press = () => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
        await press();
        await press();
      }
      await expect(name).toBeFocused();
      if (wrong) {
        await expect(name).toHaveAccessibleDescription('Type your name. Spaces alone don’t count.');
      }
      await expect(form.getByLabel(/I agree that Waymark/), 'consent').toBeChecked();
      expect(asked, 'requests sent').toBe(0);
      // A later tap is the visitor's own, at the very same spot too: it takes the focus off the name.
      await page.waitForTimeout(450);
      await page.mouse.click(x, y);
      await expect(name).not.toBeFocused();
      await form.getByLabel('Email', { exact: true }).click();
      await expect(form.getByLabel('Email', { exact: true })).toBeFocused();
    });
  }
}

test('two fast clicks on the consent box itself both count (#1213)', async ({ page }) => {
  await page.goto('/welcome/');
  const box = page.getByLabel(/I agree that Waymark may store the details/);
  // A click on the button before is forgotten by the next one.
  await page.locator('#join-form button').click();
  await box.dblclick();
  await expect(box).not.toBeChecked();
  await box.check();
  await box.dblclick();
  await expect(box).toBeChecked();
});

for (const width of [320, 412]) {
  test(`at ${width} px the mail address stays clear of the lines around it and breaks only after the @ (#1213)`, async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own narrow size; one run is enough');
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/welcome/');
    await page.evaluate(() => document.fonts.ready);
    const link = page.locator('.sheet--privacy a');
    await page.keyboard.press('Shift'); // the keyboard was last used, so focus draws the ring
    await link.focus();
    const seen = await link.evaluate((a) => {
      const style = getComputedStyle(a);
      const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
      const range = document.createRange();
      range.selectNodeContents(a.previousSibling as Node);
      // The words before the address, on the lines above its own.
      const boxes = [...a.getClientRects()];
      const top = boxes[0]?.top ?? 0;
      const above = [...range.getClientRects()].filter((r) => r.top < top - 5);
      // The address, line by line as it is laid out.
      const lines = new Map<number, string>();
      const words = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
      for (let node = words.nextNode() as Text | null; node; node = words.nextNode() as Text | null)
        for (let i = 0; i < node.length; i++) {
          const letter = document.createRange();
          letter.setStart(node, i);
          letter.setEnd(node, i + 1);
          const line = Math.round(letter.getBoundingClientRect().top);
          lines.set(line, (lines.get(line) ?? '') + node.data[i]);
        }
      return {
        ringOnWords: above.filter((r) => r.bottom > top - ring + 0.5).length,
        tapOnWords: above.filter((r) => r.bottom > top + 0.5).length,
        brokenElsewhere: [...lines.values()].slice(0, -1).filter((line) => !line.endsWith('@')),
      };
    });
    expect(seen).toEqual({ ringOnWords: 0, tapOnWords: 0, brokenElsewhere: [] });
  });
}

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

for (const { outcome, status: code, says } of [
  { outcome: 'a success', status: 200, says: 'Thank you! You’re on the list.' },
  {
    outcome: 'a refusal',
    status: 429,
    says: 'We’ve had a lot of requests. Please try again later.',
  },
  {
    outcome: 'a lost connection',
    status: 0,
    says: 'Something went wrong. Please try again in a moment.',
  },
]) {
  test(`Enter on the button leaves focus on it or on the answer: ${outcome} (#1180)`, async ({
    page,
  }) => {
    let asked = 0;
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/api/testing', async (route) => {
      asked++;
      await held;
      if (!code) return route.abort();
      await route.fulfill({ status: code, json: {} });
    });
    await page.goto('/welcome/');
    const form = page.locator('form#join-form');
    const focused = () =>
      page.evaluate(() => {
        const on = document.activeElement;
        if (on?.matches('#join-form button')) return 'the button';
        return on?.closest('#join-status') ? 'the answer' : (on?.tagName ?? 'nothing');
      });

    // By keyboard all the way to the button.
    await form.getByLabel('Name', { exact: true }).fill('Dana');
    await form.getByLabel('Email', { exact: true }).fill('dana@example.com');
    await form.getByLabel(/I agree that Waymark may store the details/).press('Space');
    await page.keyboard.press('Tab');
    await expect(form.getByRole('button')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => asked).toBe(1);
    // The browser drops focus from a disabled button only when it next draws the page.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    expect.soft(['the button', 'the answer'], 'focus while sending').toContain(await focused());
    // Impatient: Enter again before the answer.
    await page.keyboard.press('Enter');
    answer();
    await expect(form.getByRole('status')).toHaveText(says);
    expect(['the button', 'the answer'], 'focus after the answer').toContain(await focused());
    expect(asked, 'requests sent').toBe(1);
    // The guard against a double send is lifted, so a failed request can be tried again.
    await expect(form.getByRole('button')).not.toHaveAttribute('aria-disabled');
    if (code !== 200) {
      await form.getByRole('button').press('Enter');
      await expect.poll(() => asked, 'requests sent on trying again').toBe(2);
    }
  });
}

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

/** Chromium's PDF, read without a library: its big pictures, and the page each link is on. */
function readPdf(pdf: Buffer) {
  const text = pdf.toString('latin1');
  const objects = new Map(
    [...text.matchAll(/^(\d+) 0 obj\n([\s\S]*?)^endobj/gm)].map((m) => [m[1], m[2] ?? '']),
  );
  const refs = (list = '') => [...list.matchAll(/(\d+) 0 R/g)].map((m) => m[1]);
  const pagesUnder = (id?: string): string[] => {
    const object = objects.get(id ?? '') ?? '';
    const kids = /\/Kids \[([^\]]*)\]/.exec(object);
    return kids ? refs(kids[1]).flatMap(pagesUnder) : [object];
  };
  const pages = pagesUnder(/\/Type \/Catalog\s+\/Pages (\d+) 0 R/.exec(text)?.[1]);
  const pageOf = (url: string) =>
    1 +
    pages.findIndex((page) =>
      refs(/\/Annots \[([^\]]*)\]/.exec(page)?.[1]).some((id) =>
        objects.get(id)?.includes(`(${url})`),
      ),
    );
  return {
    pages: pages.length,
    pageOf,
    pictures: [...text.matchAll(/\/Subtype \/Image\s+\/Width (\d+)\s+\/Height (\d+)/g)]
      .filter((m) => Number(m[1]) >= 1000)
      .map((m) => `${m[1]}x${m[2]}`),
  };
}

for (const { format, landscape, text, edge } of [
  ...['A4', 'Letter'].flatMap((format) =>
    [false, true].map((landscape) => ({ format, landscape, text: 16, edge: '1cm' })),
  ),
  { format: 'Letter', landscape: false, text: 24, edge: '1cm' }, // text at 150%
  { format: 'A4', landscape: false, text: 24, edge: '1in' },
  { format: 'Letter', landscape: false, text: 16, edge: '0' }, // the print dialog's “None”
]) {
  const paper = `${format}${landscape ? ' landscape' : ''}${text === 16 ? '' : ` with ${text} px text`}${edge === '1cm' ? '' : `, ${edge} margins`}`;
  test(`printed on ${paper}: the form is on one page and all four pictures print (#1180, #1213)`, async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'desktop', 'paper is one size; one run is enough');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.enable');
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: text } });
    await page.goto('/welcome/');
    await page.waitForLoadState('networkidle');
    // A tiny link in the sheet's first corner and one in its last: the PDF says which page each is on.
    await page.evaluate(() => {
      const sheet = document.querySelector('#join-form')?.closest('.sheet') as HTMLElement;
      for (const end of ['top', 'bottom']) {
        const mark = sheet.appendChild(document.createElement('a'));
        mark.href = `https://mark.invalid/${end}`;
        Object.assign(mark.style, { position: 'absolute', left: '0', width: '4px', height: '4px' });
        mark.style.setProperty(end, '0');
      }
      // And one in the form's title, which stays with it.
      const title = document.querySelector('#join-title') as HTMLElement;
      const stay = title.appendChild(document.createElement('a'));
      stay.href = 'https://mark.invalid/title';
      stay.textContent = '.';
      // And one in the headline and in each picture's caption.
      document.querySelectorAll('h1, .pane figcaption').forEach((el, i) => {
        const mark = el.appendChild(document.createElement('a'));
        mark.href = `https://mark.invalid/hero-${i}`;
        mark.textContent = '.';
      });
    });
    // As the print dialog has it: backgrounds off.
    const margin = { top: edge, bottom: edge, left: edge, right: edge };
    const printed = readPdf(await page.pdf({ format, landscape, margin }));
    if (landscape) {
      // As many as it took before the front page had these print rules.
      expect.soft(printed.pages, 'pages').toBeLessThanOrEqual(6);
      expect
        .soft(
          [0, 1, 2, 3, 4].map((i) => printed.pageOf(`https://mark.invalid/hero-${i}`)),
          'the pages of the headline and the four pictures',
        )
        .toEqual([1, 1, 1, 1, 1]);
    }
    const first = printed.pageOf('https://mark.invalid/top');
    expect(first, 'the page the form starts on').toBeGreaterThan(0);
    expect.soft(printed.pageOf('https://mark.invalid/title'), 'the page of its title').toBe(first);
    expect
      .soft(printed.pageOf('https://mark.invalid/bottom'), 'the page the form ends on')
      .toBe(first);
    expect.soft(printed.pictures, 'pictures in the PDF').toHaveLength(4);

    // In the PDF is not the same as to be seen: no picture lies on top of another.
    await page.emulateMedia({ media: 'print' });
    const unseen = () =>
      page.evaluate(() => {
        const shown = [...document.querySelectorAll<HTMLImageElement>('.viewer img')];
        return shown.flatMap((img, i) => {
          const a = img.getBoundingClientRect();
          const covered = shown.slice(i + 1).some((other) => {
            const b = other.getBoundingClientRect();
            return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          });
          const seen = img.checkVisibility({ opacityProperty: true, visibilityProperty: true });
          return seen && !covered && a.width > 100 && img.naturalWidth ? [] : [img.alt];
        });
      });
    // The panes fade, so wait for them.
    await expect.poll(unseen, { message: 'pictures not seen on paper' }).toEqual([]);
  });
}

test('printed with backgrounds off, the gold buttons still look like buttons (#1180)', async ({
  page,
}) => {
  await page.goto('/welcome/');
  await page.emulateMedia({ media: 'print' });
  const buttons = await page.locator('.btn:visible').evaluateAll((all) =>
    all.map((el) => {
      const s = getComputedStyle(el);
      // Ink that shows on white paper: a color that is neither clear nor white.
      const ink = (style: string, width: string, color: string) => {
        const [r, g, b, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
        return (
          style !== 'none' &&
          parseFloat(width) > 0 &&
          a > 0 &&
          !(r === 255 && g === 255 && b === 255)
        );
      };
      const edged = ['top', 'right', 'bottom', 'left'].every((side) =>
        ink(
          s.getPropertyValue(`border-${side}-style`),
          s.getPropertyValue(`border-${side}-width`),
          s.getPropertyValue(`border-${side}-color`),
        ),
      );
      // Or the gold itself is asked to print whatever the backgrounds setting says.
      const filled = s.getPropertyValue('print-color-adjust') === 'exact';
      const outlined = ink(s.outlineStyle, s.outlineWidth, s.outlineColor);
      return { says: el.textContent?.trim(), looksLikeOne: edged || outlined || filled };
    }),
  );
  expect(buttons).toEqual([
    { says: 'Join the private testing', looksLikeOne: true },
    { says: 'Request an invitation', looksLikeOne: true },
  ]);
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

test('in high contrast the button looks different while its request is on the way (#1180)', async ({
  page,
}) => {
  await page.route('**/api/testing', () => {}); // never answered
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/welcome/');
  const form = page.locator('form#join-form');
  const button = form.getByRole('button');
  const look = () =>
    button.evaluate((el) => {
      const s = getComputedStyle(el);
      return { words: s.color, edge: s.borderTopColor, filter: s.filter };
    });
  await form.getByLabel('Name', { exact: true }).fill('Dana');
  await form.getByLabel('Email', { exact: true }).fill('dana@example.com');
  await form.getByLabel(/I agree that Waymark may store the details/).check();
  await button.focus();
  const idle = await look();
  await button.press('Enter');
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await page.mouse.move(0, 0);
  const sending = await look();
  expect.soft(sending.words, 'the words').not.toBe(idle.words);
  expect.soft(sending.edge, 'the edge').not.toBe(idle.edge);
  // A filter would dim the focus ring too.
  expect(sending.filter).toBe('none');
});
