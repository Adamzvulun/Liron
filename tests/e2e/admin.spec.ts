import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import { expect, test, fadesDone, pastDoubleTap } from './fixtures.ts';
import { fakeSession, signedIn, type SubjectCall } from './fake-supabase.ts';
import { asking, listed, markLive, atAal1 } from './keeper.ts';

// The admin page (#840): the database's is_admin() decides (#839); the page asks nothing else.
test('only the keeper gets in: not listed, a list that can’t be read, a check that fails', async ({
  page,
}) => {
  await test.step('an account that is not listed sees the lost page and no key', async () => {
    await listed(page, false);
    await page.route('**/rest/v1/rpc/is_admin', (route) => route.fulfill({ json: false }));
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Lost?' })).toBeVisible();
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Keeper’s room' })).toHaveCount(0);
  });
  await test.step('no key either when asking fails', async () => {
    await page.route('**/rest/v1/rpc/admin_listed', (route) =>
      route.fulfill({ status: 500, json: { message: 'boom' } }),
    );
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Keeper’s room' })).toHaveCount(0);
  });
  await test.step('a failed check shows nothing of the room, and Try again works', async () => {
    let mended = false;
    await page.route('**/rest/v1/rpc/admin_listed', (route) => route.fulfill({ json: true }));
    await page.route('**/rest/v1/rpc/is_admin', (route) =>
      mended
        ? route.fulfill({ json: true })
        : route.fulfill({ status: 500, json: { message: 'boom' } }),
    );
    await page.goto('/admin');
    const again = page.getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible();
    await expect(page.getByRole('tablist')).toHaveCount(0);
    mended = true;
    await pastDoubleTap(page);
    await again.click();
    await expect(page.getByRole('tab')).toHaveCount(5);
  });
});

/** The code step is as wide as its content, not squeezed to nothing by what holds it. */
const codeStepHasItsWidth = (page: Page) =>
  expect
    .poll(() => page.locator('.admin-mfa').evaluate((el) => (el as HTMLElement).offsetWidth))
    .toBeGreaterThan(280);

test('the code: asked for, a wrong one says so, one with a space opens the tabs; axe is clean', async ({
  page,
}) => {
  await atAal1(page, [{ id: 'f1', factor_type: 'totp', status: 'verified' }]);
  let right = false;
  let verified = false;
  // Registered last, so it answers first: admin only once the code has passed.
  await page.route('**/rest/v1/rpc/is_admin', (route) => route.fulfill({ json: verified }));
  await page.route('**/auth/v1/factors/f1/challenge', (route) =>
    route.fulfill({ json: { id: 'c1', type: 'totp', expires_at: 4102444800 } }),
  );
  await page.route('**/auth/v1/factors/f1/verify', (route) => {
    if (!right)
      return route.fulfill({
        status: 400,
        json: { code: 'mfa_verification_failed', message: 'Invalid' },
      });
    verified = true;
    return route.fulfill({ json: fakeSession() });
  });
  await page.route('**/auth/v1/token?grant_type=refresh_token', (route) =>
    route.fulfill({ json: fakeSession() }),
  );
  await page.goto('/admin');
  // The step lives inside the keeper's sheet, not on a page of its own.
  const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
  const input = sheet.getByLabel('6-digit code');
  await expect(input).toHaveAttribute('autocomplete', 'one-time-code');
  await codeStepHasItsWidth(page);
  await expect(input).toBeFocused();
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await input.fill('123456');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('alert')).toContainText('That code didn’t work');
  await expect(input).toBeFocused();
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  // Typed or pasted with a space, as authenticator apps show it, it is read whole.
  await input.fill('123 456');
  await expect(input).toHaveValue('123456');
  await input.fill('');
  await input.pressSequentially('123 456');
  await expect(input).toHaveValue('123456');
  right = true;
  await pastDoubleTap(page);
  await sheet.getByRole('button', { name: 'Verify' }).click();
  // Done reloads the same sheet to the sections.
  await expect(sheet.getByRole('tab')).toHaveCount(5);
  await expect(page.getByRole('button', { name: 'Close the keeper’s room' })).toBeFocused();
  await expect(page.getByLabel('6-digit code')).toHaveCount(0);
});

test('no authenticator yet: a setup that fails can be tried again, then shows; axe is clean', async ({
  page,
}) => {
  await atAal1(page, []);
  let mended = false;
  await page.route('**/auth/v1/factors', (route) =>
    route.fulfill({
      status: mended ? 200 : 500,
      json: {
        id: 'n1',
        type: 'totp',
        totp: {
          qr_code:
            '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>',
          secret: 'JBSWY3DPEHPK3PXP',
          uri: 'otpauth://totp/x',
        },
      },
    }),
  );
  await page.goto('/admin');
  await expect(page.getByText('Couldn’t set up the code.')).toBeVisible();
  mended = true;
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  await expect(page.getByText('JBSWY3DPEHPK3PXP')).toBeVisible();
  await expect(page.getByText(/second authenticator on another device/)).toBeVisible();
  await codeStepHasItsWidth(page);
  await expect(page.getByLabel('6-digit code')).toBeVisible();
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test(
  'the room from the purse and from /admin: by keyboard, focus held and given back; axe is clean',
  { tag: '@phone' },
  async ({ page }) => {
    await listed(page, true);
    // Enough to scroll, on a computer too; the first read fails.
    const row = { at: '2027-03-05T10:00:00Z', action: 'accept', note: null, target_name: 'Dana' };
    let failing = true;
    await page.route('**/rest/v1/rpc/admin_actions_list', (route) =>
      route.fulfill(
        failing ? { status: 500, json: {} } : { json: Array.from({ length: 100 }, () => row) },
      ),
    );
    await page.goto('/');
    const button = page.getByRole('button', { name: 'Keeper’s room' });
    // Both reachable on a phone and a desktop: a trial click fails if something covers one.
    await button.click({ trial: true });
    await page.getByRole('link', { name: 'Settings' }).click({ trial: true });
    // The key comes before the gear, as in the mockup.
    const [key, gear] = await Promise.all([
      button.boundingBox(),
      page.getByRole('link', { name: 'Settings' }).boundingBox(),
    ]);
    expect(key && gear && key.x < gear.x).toBe(true);
    await button.click();
    const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('tab')).toHaveCount(5);
    await expect(page.getByRole('button', { name: 'Close the keeper’s room' })).toBeFocused();
    await fadesDone(page);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await page.getByRole('tab', { name: 'Home' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'People' })).toBeFocused();
    await expect(page.getByRole('tab', { name: 'People' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByRole('tabpanel', { name: 'People' })).toBeVisible();
    await page.keyboard.press('End');
    const log = page.getByRole('tab', { name: 'Log' });
    await expect(log).toBeFocused();
    await expect(log).toHaveAttribute('aria-selected', 'true');
    const panel = page.getByRole('tabpanel', { name: 'Log' });
    const again = panel.getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible();
    failing = false;
    await again.press('Enter');
    const entry = 'Accepted a request';
    await expect(panel.getByText(entry).first()).toBeVisible();
    // Nothing in the log takes the focus, so the panel does, still after a retry: Tab, then scroll.
    await expect(panel).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(log).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(panel).toBeFocused();
    await page.keyboard.press('End');
    await expect.poll(() => panel.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    const long = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(long.violations.map((v) => v.id)).toEqual([]);
    await page.keyboard.press('Shift+Tab');
    await expect(log).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('tab', { name: 'Tools' })).toBeFocused();
    const tools = page.getByRole('tabpanel', { name: 'Tools' });
    await expect(tools.getByLabel('Message', { exact: true })).toBeVisible();
    await expect(tools.getByText(entry)).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(log).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Home' })).toBeFocused();
    // Tab stays inside the sheet.
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
    await page.getByRole('button', { name: 'Close the keeper’s room' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
    // Escape closes it too.
    await button.click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(button).toBeFocused();
    // The address opens the city with the sheet, and closing goes home.
    await page.goto('/admin');
    await expect(sheet.getByRole('tab')).toHaveCount(5);
    await page.getByRole('button', { name: 'Close the keeper’s room' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await expect(button).toBeFocused();
  },
);

// The tightest screen: every section, axe on each, and nothing wider than 320 px, at 200% text too.
test('at 320 px every section is axe-clean and spills nothing sideways, at 200% text too', async ({
  page,
}) => {
  // Long by design: five axe scans of the sheet (about 3 s each) and two walks. Alone it takes
  // about 18 s, too near the 30 s limit on a loaded machine.
  test.slow();
  await page.setViewportSize({ width: 320, height: 640 });
  await listed(page, true);
  await page.route('**/rest/v1/rpc/admin_messages', (route) =>
    route.fulfill({
      json: [mail('m1', 'Bartholomew-Maximilian Featherstonehaugh', 'x'.repeat(300))],
    }),
  );
  const who = (id: string, name: string, email: string) => ({
    id,
    name,
    email,
    created_at: '2027-03-01T10:00:00Z',
    last_day: null,
    level: 3,
    gold: 5,
    gems: 1,
    banned: false,
  });
  const long = 'dana.with.a.very.long.address.that.never.breaks@example-domain-name.com';
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: [who('1', 'Dana Longname-Hyphenated', long), who('2', 'Noa', 'n@x.com')],
    }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) => route.fulfill({ json: [] }));
  await page.route('**/rest/v1/rpc/admin_requests', (route) =>
    route.fulfill({
      json: [
        {
          id: 'r1',
          name: 'Dana Longname-Hyphenated',
          email: long,
          created_at: '2027-03-01T10:00:00Z',
        },
      ],
    }),
  );
  // Unbroken strings in Health and the Log too, so the walk checks real rows there, not empty states.
  const unbroken = 'somethingVeryLongIndeedThatNeverBreaksAnywhereInsideOneSingleWordOfText';
  await page.route('**/rest/v1/rpc/admin_errors', (route) =>
    route.fulfill({
      json: [
        {
          message: `Cannot read properties of undefined (reading ${unbroken})`,
          version: '1.4',
          n: 5,
          players: 2,
          last_seen: '2027-03-05T10:00:00Z',
          route: `/arabic/${unbroken}`,
          example_id: 42,
          per_day: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0, 1, 1],
        },
      ],
    }),
  );
  await page.route('**/rest/v1/rpc/admin_actions_list', (route) =>
    route.fulfill({
      json: [
        {
          at: '2027-03-05T10:00:00Z',
          action: 'decline_request',
          note: unbroken,
          target_name: null,
        },
      ],
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Keeper’s room' }).click();
  const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
  const spills = () =>
    sheet.evaluate(
      (el) =>
        document.documentElement.scrollWidth > innerWidth ||
        [...el.querySelectorAll('*')].some((e) => e.getBoundingClientRect().right > innerWidth + 1),
    );
  const clean = async () => {
    await fadesDone(page);
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze()
      ).violations.map((v) => v.id),
    ).toEqual([]);
  };
  /** The five tabs: each label whole, on one line and inside its tab; no tab over another. */
  const tabsHold = async (oneRow: boolean) => {
    const tabs = sheet.getByRole('tab');
    await expect(tabs).toHaveCount(5);
    for (const tab of await tabs.all()) await expect(tab).toBeInViewport({ ratio: 1 });
    const { cut, covered, rows } = await tabs.evaluateAll((all) => {
      const boxes = all.map((el) => el.getBoundingClientRect());
      return {
        cut: all
          .filter((el, i) => {
            const label = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent?.trim());
            const range = document.createRange();
            range.selectNodeContents(label ?? el);
            const lines = [...range.getClientRects()];
            const box = boxes[i] as DOMRect;
            return (
              lines.length !== 1 ||
              lines.some((l) => l.left < box.left - 0.5 || l.right > box.right + 0.5)
            );
          })
          .map((el) => el.textContent),
        covered: all
          .filter((_, i) =>
            boxes.some((b, j) => {
              const a = boxes[i] as DOMRect;
              return (
                j !== i &&
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
              );
            }),
          )
          .map((el) => el.textContent),
        rows: new Set(boxes.map((b) => Math.round(b.top))).size,
      };
    });
    expect(cut, 'a tab’s label is cut').toEqual([]);
    expect(covered, 'a tab covers another').toEqual([]);
    if (oneRow) expect(rows, 'the tabs are on one row').toBe(1);
  };
  const walk = async (withAxe: boolean) => {
    for (const name of ['Home', 'People', 'Health', 'Tools', 'Log']) {
      await sheet.getByRole('tab', { name }).click();
      await expect(sheet.getByRole('tabpanel', { name })).toBeVisible();
      if (name === 'People') {
        const back = sheet.getByRole('button', { name: '‹ People' });
        if (await back.isVisible()) await back.click();
        await expect(sheet.getByText('2 players').filter({ visible: true }).first()).toBeVisible();
      }
      // Health and the Log stay mounted when hidden, so look only inside the open section.
      if (name === 'Health' || name === 'Log')
        await expect(
          sheet.getByRole('tabpanel', { name }).getByText(unbroken).first(),
        ).toBeVisible();
      expect(await spills(), `${name} is wider than the screen`).toBe(false);
      if (withAxe) await clean();
    }
    await sheet.getByRole('tab', { name: 'People' }).click();
    await sheet.getByRole('button', { name: /^Dana/ }).filter({ visible: true }).click();
    await expect(sheet.locator('#player-name')).toBeFocused();
    expect(await spills(), 'a player’s page is wider than the screen').toBe(false);
    if (withAxe) await clean();
  };
  await tabsHold(true);
  await walk(true);
  // The root is 112.5% of the browser's size, so twice that is 225%.
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  await tabsHold(false);
  await walk(false);
  // In forced colors the room stays solid: nothing of the city shows through it (#1411).
  await page.emulateMedia({ forcedColors: 'active' });
  await fadesDone(page);
  const overCity = await sheet.screenshot({ animations: 'disabled' });
  await sheet.evaluate((room) => {
    for (let el: Element = room; el.parentElement; el = el.parentElement) {
      for (const beside of el.parentElement.children) {
        if (beside !== el && beside instanceof HTMLElement) beside.style.visibility = 'hidden';
      }
      if (el.parentElement === document.body) break;
    }
  });
  const alone = await sheet.screenshot({ animations: 'disabled' });
  expect(overCity.equals(alone), 'the city shows through the room').toBe(true);
});

test('Home shows the numbers, graphs and roads; a Needs you item opens Health; axe is clean', async ({
  page,
}) => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_listed', (route) => route.fulfill({ json: true }));
  let services = 0;
  await page.route('**/api/services', (route) => {
    services++;
    expect(route.request().headers().authorization).toMatch(/^Bearer \S+/);
    return route.fulfill({ json: { say: true, talk: false, radio: true, voice: false } });
  });
  const days = Array.from({ length: 30 }, (_, i) => ({
    day: `2027-03-${String(i + 1).padStart(2, '0')}`,
    active: i % 5,
    minutes: i * 3,
    joined: i % 2,
    errors: 0,
  }));
  await page.route('**/rest/v1/rpc/admin_overview', (route) =>
    route.fulfill({
      json: {
        players: 1234,
        joined_7d: 5,
        active_today: 2,
        active_7d: 7,
        active_30d: 9,
        minutes_7d: 80,
        days,
      },
    }),
  );
  await page.route('**/rest/v1/rpc/admin_progress', (route) =>
    route.fulfill({
      json: [
        { subject_id: 'morse', state: {}, last_day: '2020-01-01' },
        { subject_id: 'morse', state: {}, last_day: '2020-01-02' },
      ],
    }),
  );
  const asked: unknown[] = [];
  await page.route('**/rest/v1/rpc/admin_errors', (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({
      json: [
        {
          message: 'Cannot read properties of undefined',
          version: '1.4',
          n: 5,
          players: 2,
          last_seen: new Date().toISOString(),
          route: '/arabic/letters',
          example_id: 42,
          per_day: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0, 1, 1],
        },
      ],
    });
  });
  await page.route('**/rest/v1/rpc/admin_usage', (route) =>
    route.fulfill({
      json: {
        songs_spent_micro: 2500000,
        groq_used: 1500,
        groq_cap: 1500,
        speech_at_cap: 1,
        speech_cap: 100,
        song_at_cap: 0,
        song_cap: 30,
        testing_requests: 2,
        testing_cap: 50,
        db_bytes: 212 * 1024 * 1024,
        db_cap_bytes: 500 * 1024 * 1024,
      },
    }),
  );
  await page.route('**/rest/v1/rpc/admin_error_stack', (route) =>
    route.fulfill({ json: 'TypeError: x\n    at render (app.js:1:1)' }),
  );
  await page.goto('/admin');
  const home = page.getByRole('tabpanel', { name: 'Home' });
  await expect(home.getByText('1,234')).toBeVisible();
  await expect(home.getByRole('heading', { name: 'Needs you' })).toBeVisible();
  await expect(home.getByRole('img', { name: /New players a day/ })).toBeVisible();
  await expect(home.getByRole('img', { name: /Errors a day/ })).toBeVisible();
  await expect(home.getByRole('meter')).toHaveCount(0); // the limits live on Health now
  await expect(home.getByRole('img', { name: /Active players a day/ })).toBeVisible();
  const table = home.getByRole('table', { name: /Morse road/ });
  await expect(table.getByRole('row', { name: /^\S.* 2 2$/ })).toBeVisible();
  await fadesDone(page);
  await mailAxe(page);
  await home.getByRole('button', { name: /Errors in the last day/ }).click();
  await expect(page.getByRole('tab', { name: 'Health' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Health' })).toBeFocused();
  const panel = page.getByRole('tabpanel', { name: 'Health' });
  await expect(panel).toContainText('Cannot read properties of undefined');
  await expect(panel).toContainText('5 times · 2 players');
  await expect(panel).toContainText('1 today · 5 in 14 days');
  await expect(panel.getByRole('img', { name: /Last 14 days, oldest first/ })).toBeVisible();
  await expect(panel.getByRole('meter')).toHaveCount(4);
  await expect(panel.getByRole('meter', { name: 'Database size' })).toHaveAttribute(
    'aria-valuetext',
    '212 MB of 500 MB, 42% used',
  );
  await expect(panel).toContainText('At the limit');
  const show = panel.getByRole('button', { name: 'Show stack' });
  await expect(show).toHaveAttribute('aria-expanded', 'false');
  await show.click();
  // Open, the same button says what it will do now (#1415).
  await expect(panel.getByRole('button', { name: 'Hide stack' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(panel.locator('pre')).toContainText('at render');
  // the window already chosen does nothing; the other one fetches again
  await panel.getByRole('button', { name: '7 days' }).click();
  await expect(panel).toContainText('5 times · 2 players');
  await panel.getByRole('button', { name: '30 days' }).click();
  await expect(panel).toContainText('5 times · 2 players');
  // Home asks once for the last day; the Health panel's own asks follow.
  expect(asked.slice(1)).toEqual([{ p_days: 7 }, { p_days: 30 }]);
  await expect(page.getByRole('region', { name: 'Services' }).getByRole('listitem')).toHaveText([
    'Sit and talk: not set up on this site',
    'Say it: set up',
    'Radio operators: set up',
    'Regulars’ voices: not set up on this site',
  ]);
  expect(services).toBe(1);
  await fadesDone(page);
  await mailAxe(page);
});

test('the Log is read each time it is shown; Tools posts and asks before clearing; axe is clean', async ({
  page,
}) => {
  await asking(page, true);
  const entries = [
    {
      at: '2027-03-05T10:00:00Z',
      action: 'decline_request',
      note: 'domain example.com',
      target_name: null,
    },
  ];
  await page.route('**/rest/v1/rpc/admin_actions_list', (route) =>
    route.fulfill({ json: entries }),
  );
  const calls: string[] = [];
  for (const fn of ['admin_post_announcement', 'admin_clear_announcement']) {
    await page.route(`**/rest/v1/rpc/${fn}`, (route) => {
      calls.push(`${fn} ${route.request().postData() ?? ''}`);
      return route.fulfill({ json: null });
    });
  }
  await page.goto('/admin');
  const show = async (name: string) => {
    await pastDoubleTap(page);
    await page.getByRole('tab', { name }).click();
    return page.getByRole('tabpanel', { name });
  };
  const log = await show('Log');
  await expect(log).toContainText('decline_request');
  await expect(log).toContainText('domain example.com');
  entries.unshift({
    at: '2027-03-06T10:00:00Z',
    action: 'service_rest',
    note: 'Say it',
    target_name: null,
  });
  const panel = await show('Tools');
  await expect(panel.getByRole('button', { name: 'Post' })).toBeDisabled();
  await expect(panel).not.toContainText('domain example.com');
  // Shown again, it is read again.
  await show('Log');
  await expect(log.getByText('Switched off')).toBeVisible();
  await mailAxe(page);
  await show('Tools');
  await panel.getByLabel('Message', { exact: true }).fill('Maintenance tonight');
  await expect(panel.getByText('19 of 280 characters')).toBeVisible();
  await panel.getByRole('button', { name: 'Post' }).click();
  await expect(panel.getByText('Posted.')).toBeVisible();
  expect(calls).toEqual(['admin_post_announcement {"p_text":"Maintenance tonight","p_days":7}']);
  await panel.getByRole('button', { name: 'Clear' }).click();
  await expect(panel.getByText('Clear the message for everyone?')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Keep', exact: true })).toBeFocused();
  await panel.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Clear' })).toBeFocused();
  await panel.getByRole('button', { name: 'Clear' }).click();
  expect(calls).toHaveLength(1);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await panel.getByRole('button', { name: 'Yes, clear' }).click();
  await expect(panel.getByText('Cleared.')).toBeVisible();
  expect(calls).toHaveLength(2);
});

// The Test tab (#859): only the admin's own saved state changes; the calls carry no player.
const testTab = async (page: import('@playwright/test').Page) => {
  const calls: SubjectCall[] = [];
  await signedIn(page);
  await page.route('**/rest/v1/rpc/is_admin', (route) => route.fulfill({ json: true }));
  // Registered last, so it answers first and records.
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_subject_state'))
      calls.push({ rpc: 'save_subject_state', args: r.postDataJSON() });
  });
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Tools' }).click();
  await expect(page.getByRole('button', { name: 'Unlock everything' })).toBeVisible();
  return calls;
};
const states = (calls: SubjectCall[]) =>
  calls.map((c) => c.args as { p_subject: string; p_state: Record<string, unknown> });
test('the Test tab asks before it replaces your own progress, saves only yours, and a failure retries', async ({
  page,
}) => {
  const calls = await testTab(page);
  await page
    .getByRole('button', { name: /^Put me here:/ })
    .nth(3)
    .click();
  await expect(page.getByRole('button', { name: 'Keep', exact: true })).toBeFocused();
  // The words are read with each answer, and only there.
  for (const name of ['Keep', 'Yes, do it'])
    await expect(page.getByRole('button', { name, exact: true })).toHaveAccessibleDescription(
      /replaces your own saved progress.*can’t be undone/,
    );
  await expect(page.getByRole('status').filter({ hasText: 'can’t be undone' })).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  expect(calls).toHaveLength(0);
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Done: you’re at/ })).toBeVisible();
  await expect(page.locator('#test-put-3')).toBeFocused();
  expect(calls).toHaveLength(1);
  // Only a subject and a state: nothing names a player.
  expect(Object.keys(calls[0]?.args as object).sort()).toEqual(['p_state', 'p_subject']);
  expect(states(calls)[0]?.p_subject).toBe('morse');
  expect(states(calls)[0]?.p_state.runs).toBeGreaterThanOrEqual(1);
  await test.step('the practice launcher links a door and level, and refuses one out of range', async () => {
    await page.getByLabel('Door').selectOption('koch');
    await page.getByLabel('Level').fill('3');
    await expect(page.getByRole('link', { name: 'Open the practice' })).toHaveAttribute(
      'href',
      '/signal-tower?open=koch&level=3',
    );
    await page.getByLabel('Level').fill('999');
    await expect(page.getByRole('link', { name: 'Open the practice' })).toHaveCount(0);
  });
  // Keep saves nothing.
  await page.getByRole('button', { name: 'Back to the start' }).click();
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Back to the start' })).toBeFocused();
  expect(calls).toHaveLength(1);
  await page.getByRole('button', { name: 'Back to the start' }).click();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'back at the start' })).toBeVisible();
  expect(
    states(calls)
      .slice(1)
      .map((c) => [c.p_subject, c.p_state.runs]),
  ).toEqual([['morse', 0]]);
  await test.step('a failed save shows an alert, and a retry works', async () => {
    let fail = true;
    // Registered after the fake database's, so it answers first.
    await page.route('**/rest/v1/rpc/save_subject_state', (route) =>
      fail ? route.fulfill({ status: 500, json: { message: 'boom' } }) : route.fallback(),
    );
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Back to the start' }).click();
    await page.getByRole('button', { name: 'Yes, do it' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t save morse' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back to the start' })).toBeFocused();
    fail = false;
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Back to the start' }).click();
    await page.getByRole('button', { name: 'Yes, do it' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'back at the start' })).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t save' })).toHaveCount(0);
  });
  await test.step('Unlock everything saves every road, and a door shut before is open after', async () => {
    await page.goto('/signal-tower?open=far');
    await expect(page.getByText('Opens once you’ve passed the Lamp Signal.')).toBeVisible();
    await page.goto('/admin');
    await page.getByRole('tab', { name: 'Tools' }).click();
    const before = calls.length;
    await page.getByRole('button', { name: 'Unlock everything' }).click();
    await page.getByRole('button', { name: 'Yes, do it' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'every step' })).toBeVisible();
    expect(
      states(calls)
        .slice(before)
        .map((c) => c.p_subject),
    ).toEqual(['morse', 'arabic']);
    // In the same visit: the button goes with the samples, and the keyboard stays in the room.
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Take the samples away' }).press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'samples are gone' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Unlock everything' })).toBeFocused();
    await page.goto('/signal-tower?open=far');
    await expect(page.getByRole('heading', { name: 'The Far Station' })).toBeVisible();
    await expect(page.getByText('Opens once you’ve passed the Lamp Signal.')).toHaveCount(0);
  });
});

test('requests: Decline asks first; Accept sends only the id and answers on its card; axe is clean', async ({
  page,
}) => {
  await asking(page, true);
  const mk = (id: string, name: string) => ({
    id,
    name,
    email: `${name.toLowerCase()}@example.com`,
    learn: null,
    created_at: '2027-03-01T10:00:00Z',
  });
  let rows = [mk('r1', 'Dana'), mk('r2', 'Lee'), mk('r3', 'Kim'), mk('r4', 'Sam'), mk('r5', 'Ola')];
  await page.route('**/rest/v1/rpc/admin_decline_request', (route) => {
    const id = route.request().postDataJSON().p_id;
    rows = rows.filter((r) => r.id !== id);
    if (id === 'r3')
      return route.fulfill({ status: 404, json: { code: 'P0002', message: 'no such request' } });
    return route.fulfill({ status: 204, body: '' });
  });
  let loads = 0;
  await page.route('**/rest/v1/rpc/admin_requests', (route) => {
    loads += 1;
    return route.fulfill({ json: rows });
  });
  const sent: { body: unknown; auth: string | undefined }[] = [];
  await page.route('**/api/admin', (route) => {
    const body = route.request().postDataJSON() as { id: string };
    sent.push({ body, auth: route.request().headers().authorization });
    if (body.id === 'r2') {
      rows = rows.filter((r) => r.id !== 'r2');
      return route.fulfill({ json: { already: true } });
    }
    if (body.id === 'r3') return route.fulfill({ status: 502, json: { error: 'failed' } });
    if (body.id === 'r4') {
      rows = rows.filter((r) => r.id !== 'r4');
      return route.fulfill({ status: 404, json: { error: 'no-request' } });
    }
    rows = rows.filter((r) => r.id !== body.id);
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  await expect(page.getByRole('heading', { name: '5 waiting' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'People 5 waiting' })).toBeVisible();
  await page.getByRole('button', { name: 'Show all 5' }).click();
  const card = (email: string) => page.getByRole('listitem').filter({ hasText: email });

  await page.getByRole('button', { name: 'Decline Ola' }).click();
  await expect(page.getByText('Decline Ola?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yes, decline' })).toBeFocused();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Decline Ola' })).toBeFocused();
  await expect(page.getByRole('heading', { name: '5 waiting' })).toBeVisible();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Decline Ola' }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Yes, decline' }).click();
  await expect(page.getByRole('heading', { name: '4 waiting' })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'People 4 waiting' })).toBeVisible();
  await expect(page.getByText('ola@example.com')).toHaveCount(0);

  await page.getByRole('button', { name: 'Accept Dana' }).click();
  await expect(card('dana@example.com').getByText('Invite sent.')).toBeVisible();
  await expect(card('dana@example.com').getByRole('heading', { name: 'Dana' })).toBeFocused();
  await expect(card('dana@example.com').getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '3 waiting' })).toBeVisible();
  expect(sent[0]?.body).toEqual({ action: 'accept', id: 'r1' });
  expect(sent[0]?.auth).toMatch(/^Bearer \S+$/);

  await page.getByRole('button', { name: 'Accept Lee' }).click();
  await expect(page.getByText('Already a player')).toBeVisible();
  await expect(page.getByRole('heading', { name: '2 waiting' })).toBeVisible();

  await page.getByRole('button', { name: 'Accept Kim' }).click();
  await expect(card('kim@example.com').getByRole('status')).toHaveText(
    'Couldn’t send the invite. Try again.',
  );
  await expect(page.getByRole('button', { name: 'Accept Kim' })).toBeFocused();

  const before = loads;
  await page.getByRole('button', { name: 'Accept Sam' }).click();
  await expect(page.getByRole('heading', { name: '1 waiting' })).toBeVisible();
  // The heading changes before the list's request leaves.
  await expect.poll(() => loads).toBeGreaterThan(before);
  await expect(page.getByText('sam@example.com')).toHaveCount(0);
  // Reading the list again keeps the answered cards.
  await expect(card('dana@example.com').getByText('Invite sent.')).toBeVisible();
  await expect(card('lee@example.com').getByText('Already a player')).toBeVisible();
  // A Decline of a row already gone reads the list again.
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Decline Kim' }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Yes, decline' }).click();
  await expect(page.getByRole('heading', { name: '0 waiting' })).toBeFocused();
  await expect(page.getByText('kim@example.com')).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('an invite with no answer can be pressed again or declined, and a row already gone is said', async ({
  page,
}) => {
  await asking(page, true);
  let rows = ['Dana', 'Lee'].map((name, i) => ({
    id: `r${i}`,
    name,
    email: `${name.toLowerCase()}@example.com`,
    learn: null,
    created_at: '2027-03-01T10:00:00Z',
  }));
  await page.route('**/rest/v1/rpc/admin_requests', (route) => route.fulfill({ json: rows }));
  await page.route('**/rest/v1/rpc/admin_decline_request', (route) =>
    route.fulfill({ status: 404, json: { code: 'P0002', message: 'no such request' } }),
  );
  const open: Route[] = [];
  await page.route('**/api/admin', (route) => void open.push(route));
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  const card = (name: string) =>
    page.getByRole('listitem').filter({ hasText: `${name.toLowerCase()}@example.com` });
  const answer = (name: string) => card(name).getByRole('status');

  // The server's own "no answer" from the mail call is none here either.
  await page.getByRole('button', { name: 'Accept Lee' }).click();
  await expect.poll(() => open.length).toBe(1);
  // While it sends, a later press on that card sends nothing more.
  await pastDoubleTap(page);
  await card('Lee').getByText('Sending…').click({ force: true });
  await page.waitForTimeout(500); // a second invite would be on its way by now
  expect(open).toHaveLength(1);
  await open[0]?.fulfill({ status: 504, json: { error: 'timeout' } });
  await expect(answer('Lee')).toHaveText('No answer yet. The invite may have gone out.');
  // Pressed again, and the row is gone: the first press got through.
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Accept Lee' }).click();
  await expect.poll(() => open.length).toBe(2);
  await open[1]?.fulfill({ status: 404, json: { error: 'no-request' } });
  await expect(answer('Lee')).toHaveText(
    'This request is already cleared. The invite may have gone out.',
  );
  // The invite went out and the row is gone, but the answer says only that none came.
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Accept Dana' }).click();
  await expect.poll(() => open.length).toBe(3);
  rows = [];
  await open[2]?.fulfill({ status: 504, json: { error: 'timeout' } });
  await expect(answer('Dana')).toContainText('No answer yet.');
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Decline Dana' }).click();
  await page.getByRole('button', { name: 'Yes, decline' }).click();
  await expect(answer('Dana')).toHaveText(
    'This request is already cleared. The invite may have gone out.',
  );
  await expect(card('Dana').getByRole('button')).toHaveCount(0);
  await expect(card('Dana').getByRole('heading', { name: 'Dana' })).toBeFocused();
  await expect(page.getByRole('heading', { name: '0 waiting' })).toBeVisible();
});

test('a player is searched and opened; a reset asks first, a gift keeps its key; axe is clean', async ({
  page,
}) => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: [
        { id: '1', name: 'Dana', email: 'dana@x.com', level: 1, gold: 0, gems: 0, banned: false },
        {
          id: '2',
          name: 'Noa',
          email: 'noa@x.com',
          created_at: '2027-03-01T10:00:00Z',
          last_day: null,
          level: 3,
          gold: 5,
          gems: 1,
          banned: false,
        },
      ],
    }),
  );
  let asked: unknown = null;
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) => {
    asked = route.request().postDataJSON();
    return route.fulfill({ json: [{ subject_id: 'morse', state: {}, last_day: '2027-03-04' }] });
  });
  const calls: string[] = [];
  let fail = false;
  for (const fn of ['admin_reset_progress', 'admin_gift']) {
    await page.route(`**/rest/v1/rpc/${fn}`, (route) => {
      calls.push(`${fn} ${route.request().postData() ?? ''}`);
      return fail
        ? route.fulfill({
            status: 400,
            json: { message: 'no progress for that player and subject' },
          })
        : route.fulfill({ json: null });
    });
  }
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  await page.getByRole('searchbox').fill('NOA@');
  await expect(page.getByRole('button', { name: 'Dana' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Noa' }).click();
  await expect(page.getByText('Level 3 · 5 gold · Gems: 1')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Noa' })).toBeFocused();
  await expect(page.getByRole('progressbar', { name: 'Morse road' })).toBeVisible();
  expect(asked).toEqual({ p_id: '2' });
  await page.getByRole('button', { name: '‹ People' }).click();
  await expect(page.getByRole('button', { name: 'Noa' })).toBeFocused();
  await expect(page.getByRole('searchbox')).toHaveValue('NOA@');
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Noa' }).click();
  const panel = page.getByRole('tabpanel', { name: 'People' });
  await panel.getByRole('button', { name: 'Reset Morse road' }).click();
  await expect(panel.getByText('Reset Morse road for this player?')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Keep', exact: true })).toBeFocused();
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Reset Morse road' })).toBeFocused();
  expect(calls).toEqual([]);
  await panel.getByRole('button', { name: 'Reset Morse road' }).click();
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Yes, reset' }).click();
  await expect(panel.getByRole('status').filter({ hasText: 'Reset Morse road.' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Reset Morse road' })).toBeFocused();
  expect(calls).toEqual(['admin_reset_progress {"p_player":"2","p_subject":"morse"}']);
  await expect(panel.getByRole('button', { name: 'Give' })).toBeDisabled();
  await panel.getByLabel(/^Gold/).fill('100');
  await panel.getByLabel(/^Why/).fill('lost a day');
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Give' }).click();
  await expect(panel.getByRole('status').filter({ hasText: 'Gave 100 gold.' })).toBeVisible();
  const sent = () =>
    JSON.parse(calls.at(-1)?.replace('admin_gift ', '') ?? '') as { p_key: string };
  const first = sent();
  expect(first).toEqual({
    p_player: '2',
    p_gold: 100,
    p_gems: 0,
    p_note: 'lost a day',
    p_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
  // Focus stays on what was pressed, so nothing scrolls the answer away.
  await expect(panel.getByRole('button', { name: 'Give' })).toBeFocused();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  fail = true;
  await panel.getByLabel(/^Gems/).fill('2');
  await panel.getByLabel(/^Why/).fill('again');
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Give' }).click();
  await expect(panel.getByRole('alert').filter({ hasText: 'hasn’t started' })).toBeVisible();
  // A second try of the same form keeps its key; a changed form gets a new one.
  const failed = sent().p_key;
  expect(failed).not.toBe(first.p_key);
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Give' }).click();
  await expect.poll(() => calls.length).toBe(4);
  expect(sent().p_key).toBe(failed);
  await panel.getByLabel(/^Gems/).fill('3');
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Give' }).click();
  await expect.poll(() => calls.length).toBe(5);
  expect(sent().p_key).not.toBe(failed);
});

test('access is switched off after asking and on again; deleting waits for the typed name', async ({
  page,
}) => {
  await asking(page, true);
  let banned = false;
  let deleted = false;
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: [
        {
          id: '22222222-2222-2222-2222-222222222222',
          name: 'Noa',
          email: 'noa@x.com',
          created_at: '2027-03-01T10:00:00Z',
          last_day: null,
          level: 3,
          gold: 5,
          gems: 1,
          banned,
        },
      ].filter(() => !deleted),
    }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) => route.fulfill({ json: [] }));
  const sent: { auth: string | undefined; body: string }[] = [];
  await page.route('**/api/admin', (route) => {
    sent.push({
      auth: route.request().headers()['authorization'],
      body: route.request().postData() ?? '',
    });
    banned = (route.request().postDataJSON() as { action: string }).action === 'ban';
    deleted = !!route.request().postData()?.includes('"delete"');
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  await page.getByRole('button', { name: 'Noa' }).click();
  const panel = page.getByRole('tabpanel', { name: 'People' });
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Switch off' }).click();
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Keep', exact: true }).click();
  expect(sent).toEqual([]);
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Switch off' }).click();
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Yes, switch off' }).click();
  await expect(panel.getByText('Access is off.')).toBeVisible();
  await expect(panel.getByText(/· Access off/)).toBeVisible();
  expect(sent.map((s) => s.body)).toEqual([
    '{"action":"ban","user":"22222222-2222-2222-2222-222222222222"}',
  ]);
  expect(sent[0]?.auth).toMatch(/^Bearer \S+/);
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Switch on' }).click();
  await expect(panel.getByText('Access is on.')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Switch off' })).toBeFocused();
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Delete account' }).click();
  await expect(panel.getByLabel(/^Delete this account/)).toBeFocused();
  const yes = panel.getByRole('button', { name: 'Yes, delete' });
  await expect(yes).toBeDisabled();
  await panel.getByLabel(/^Delete this account/).fill('Noa ');
  await expect(yes).toBeDisabled();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await panel.getByLabel(/^Delete this account/).fill('Noa');
  await yes.click();
  await expect(panel.getByText('Deleted Noa.')).toBeVisible();
  expect(sent).toHaveLength(3);
  expect(sent[1]?.body).toBe('{"action":"unban","user":"22222222-2222-2222-2222-222222222222"}');
  expect(sent[2]?.body).toBe('{"action":"delete","user":"22222222-2222-2222-2222-222222222222"}');
  // Back on the list, the deleted player is gone without a reload.
  await page.getByRole('button', { name: '‹ People' }).click();
  await expect(panel.getByText('No players yet.')).toBeVisible();
  // Forward steps off the deleted player again: nothing of theirs comes back.
  await page.goForward();
  await expect
    .poll(() =>
      page.evaluate(() => (history.state as { keeper?: { player?: string } })?.keeper?.player),
    )
    .toBeUndefined();
  await expect(panel.getByText('No players yet.')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Delete account' })).toHaveCount(0);
});

// What the keeper sees of a gift (#1107): the answer beside Give, and a Give that shows whether
// it can be pressed.
const atNoa = async (page: Page) => {
  await listed(page, true);
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: [
        {
          id: '2',
          name: 'Noa',
          email: 'noa@x.com',
          created_at: '2027-03-01T10:00:00Z',
          last_day: null,
          level: 3,
          gold: 5,
          gems: 1,
          banned: false,
        },
      ],
    }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) => route.fulfill({ json: [] }));
  // No sign-ups, so the only alert on the screen can be the gift's.
  await page.route('**/rest/v1/rpc/admin_requests', (route) => route.fulfill({ json: [] }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Keeper’s room' }).click();
  const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
  await sheet.getByRole('tab', { name: 'People' }).click();
  await sheet.getByRole('button', { name: 'Noa' }).click();
  const card = sheet.getByRole('region', { name: 'Give gold or gems' });
  return {
    sheet,
    card,
    give: card.getByRole('button'),
    gold: card.getByLabel(/^Gold/),
    why: card.getByLabel(/^Why/),
  };
};

/** The gifts sent, by key; `answer` is what the database does with each, counted from 0. */
const gifts = async (page: Page, answer: (route: Route, n: number) => Promise<unknown>) => {
  const keys: string[] = [];
  await page.route('**/rest/v1/rpc/admin_gift', (route) => {
    keys.push((route.request().postDataJSON() as { p_key: string }).p_key);
    return answer(route, keys.length - 1);
  });
  return keys;
};
const given = (route: Route) => route.fulfill({ json: null });
const refused = (route: Route) =>
  route.fulfill({ status: 400, json: { message: 'player not found' } });
const lost = (route: Route) => route.abort('connectionreset');

/** The keeper has Give in the middle of the screen, and presses it. */
const press = async (give: Locator) => {
  await pastDoubleTap(give.page());
  await give.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await give.click();
};

/** Without scrolling, the message is whole on the screen and next to Give. */
const besideGive = async (message: Locator, give: Locator) => {
  await expect(message).toBeInViewport({ ratio: 1 });
  await expect(give).toBeInViewport({ ratio: 1 });
  const [m, g] = await Promise.all([message.boundingBox(), give.boundingBox()]);
  if (!m || !g) throw new Error('nothing to measure');
  const gap = Math.max(0, m.y - (g.y + g.height), g.y - (m.y + m.height));
  expect(gap, 'pixels between Give and its message').toBeLessThanOrEqual(96);
};

const readOut = (message: Locator) =>
  message.evaluate((el) => !!el.closest('[role="alert"], [data-was-there]'));

/** What tells two looks of a button apart without color: fading, edge, shadow, art and words. */
const look = (button: Locator) =>
  button.evaluate((el) => {
    const s = getComputedStyle(el);
    return JSON.stringify([
      s.opacity,
      s.filter,
      s.borderTopStyle,
      s.borderTopWidth,
      s.boxShadow === 'none',
      s.borderImageSource,
      s.textDecorationLine,
      el.textContent,
    ]);
  });
test('a gift: a refusal is said beside Give; then it sends once and the gold above is new', async ({
  page,
}) => {
  const { sheet, card, give, gold, why } = await atNoa(page);
  let answer = () => {};
  const answered = new Promise<void>((done) => (answer = done));
  const keys = await gifts(page, async (route, n) => {
    if (n === 0) return refused(route);
    await answered;
    await page.route('**/rest/v1/rpc/admin_players', (r) =>
      r.fulfill({
        json: [
          {
            id: '2',
            name: 'Noa',
            email: 'noa@x.com',
            created_at: '2027-03-01T10:00:00Z',
            last_day: null,
            level: 3,
            gold: 105,
            gems: 1,
            banned: false,
          },
        ],
      }),
    );
    return given(route);
  });
  await expect(give).toBeDisabled();
  await gold.fill('100');
  await why.fill('lost a day');
  await expect(give).toBeEnabled();
  const ready = await look(give);
  await press(give);
  const no = sheet.getByRole('alert');
  await expect(no).toContainText('no wallet');
  await besideGive(no, give);
  await expect(gold).toHaveValue('100');
  await expect(why).toHaveValue('lost a day');
  // Whatever Give did while sending, a keyboard player is still in the card.
  expect(await card.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await markLive(page);
  await press(give);
  await page.mouse.move(0, 0);
  await expect.poll(() => keys.length).toBe(2);
  await expect.poll(() => look(give), 'sending, against ready').not.toBe(ready);
  // Later than a double tap, so it is Give that has to say no, not the room.
  await pastDoubleTap(page);
  await give.click({ force: true });
  // Time for a second gift to reach the database, were one sent.
  await page.waitForTimeout(500);
  expect(keys).toHaveLength(2);
  answer();
  const done = sheet.getByText('Gave 100 gold.');
  await expect(done).toBeVisible();
  // A second press on the emptied form keeps the answer on screen.
  await pastDoubleTap(page);
  await give.click({ force: true });
  await expect(done).toBeVisible();
  await besideGive(done, give);
  expect(await readOut(done), 'a screen reader hears it').toBe(true);
  await expect(sheet.getByText(/no wallet/)).toHaveCount(0);
  await expect(gold).toHaveValue('');
  await expect(sheet.getByText('105 gold · Gems: 1')).toBeVisible();
});

const anyway = (route: Route) => route.fulfill({ json: null });
const again = async (give: Locator, keys: string[], sent: number) => {
  await press(give);
  await expect.poll(() => keys.length).toBe(sent);
};

// Held since #1105: the same key, so the database pays once.
test('a gift with no answer keeps its key: after another gift, a time-out and leaving', async ({
  page,
}) => {
  // The time limit, shortened so the test needn't sit it out.
  await page.addInitScript(() => {
    const real = AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout = (ms) => real(ms === 20_000 ? 1_000 : ms);
  });
  const { sheet, give, gold, why } = await atNoa(page);
  const keys = await gifts(page, (route, n) =>
    n === 0 ? lost(route) : n === 2 ? new Promise(() => {}) : anyway(route),
  );
  await gold.fill('100');
  await why.fill('lost a day');
  await again(give, keys, 1);
  const no = sheet.getByRole('alert');
  await expect(no).not.toBeEmpty();
  await besideGive(no, give);
  await expect(gold).toHaveValue('100');
  await why.fill('another');
  await again(give, keys, 2);
  await expect(why).toHaveValue('');
  await gold.fill('100');
  await why.fill('lost a day');
  await again(give, keys, 3);
  await expect(no).toContainText('may or may not have gone through');
  await pastDoubleTap(page);
  await sheet.getByRole('button', { name: '‹ People' }).click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('may or may not have gone through');
  await expect(ask).not.toContainText('hasn’t been sent');
  await pastDoubleTap(page);
  await ask.getByRole('button', { name: 'Discard it' }).click();
  // “Discard it” was where the name is now: a tap there so soon is a double tap’s second.
  await pastDoubleTap(page);
  await sheet.getByRole('button', { name: 'Noa' }).click();
  await gold.fill('100');
  await why.fill('lost a day');
  await again(give, keys, 4);
  await expect(sheet.getByText('Gave 100 gold.')).toBeVisible();
  expect(keys[1]).not.toBe(keys[0]);
  expect(keys).toEqual([keys[0], keys[1], keys[0], keys[0]]);
});

// The seven small faults of #1136.
const fillGift = async (gold: Locator, why: Locator) => {
  await gold.fill('100');
  await why.fill('lost a day');
};
/** Answers the first gift only when `answer` is called; later ones at once. */
const heldGift = async (page: Page) => {
  let answer = () => {};
  const keys = await gifts(page, async (route, n) => {
    // The first and third gifts wait for `answer`.
    if (n === 0 || n === 2) await new Promise<void>((done) => (answer = done));
    return given(route);
  });
  return { keys, answer: () => answer() };
};
test('a gift that went through after the keeper closed the room is not paid again unasked', async ({
  page,
}) => {
  const { sheet, give, gold, why } = await atNoa(page);
  const { keys, answer } = await heldGift(page);
  await fillGift(gold, why);
  await again(give, keys, 1);
  // Answered while its tab is hidden, then seen on coming back: it is forgotten.
  await sheet.getByRole('tab', { name: 'Home' }).click();
  const hidden = page.waitForResponse('**/rest/v1/rpc/admin_gift');
  answer();
  await (await hidden).finished();
  await pastDoubleTap(page);
  await sheet.getByRole('tab', { name: 'People' }).click();
  const gave = sheet.getByText('Gave 100 gold.');
  await gave.scrollIntoViewIfNeeded();
  await expect(gave).toBeInViewport();
  await fillGift(gold, why);
  await again(give, keys, 2);
  expect(keys[1]).not.toBe(keys[0]);
  await expect(gold).toHaveValue('');
  await fillGift(gold, why);
  await again(give, keys, 3);
  await sheet.getByRole('button', { name: 'Close' }).click();
  const done = page.waitForResponse('**/rest/v1/rpc/admin_gift');
  answer();
  await (await done).finished();
  await page.getByRole('button', { name: 'Keeper’s room' }).click();
  await sheet.getByRole('tab', { name: 'People' }).click();
  await sheet.getByRole('button', { name: 'Noa' }).click();
  await fillGift(gold, why);
  await press(give);
  await expect(sheet.getByText(/had already gone through/)).toBeVisible();
  // A second tap finds an empty form: a later one than the room’s guard stops.
  await pastDoubleTap(page);
  await give.click({ force: true });
  expect(keys).toHaveLength(3);
  // Typed again, it is a second gift, and is paid.
  await fillGift(gold, why);
  await again(give, keys, 4);
  await expect(sheet.getByText('Gave 100 gold.')).toBeVisible();
  expect(keys[3]).not.toBe(keys[2]);
});

/** The room with 25 sign-ups and 40 players; an Accept is answered at once. */
const crowded = async (page: Page) => {
  await listed(page, true);
  await page.route('**/rest/v1/rpc/admin_requests', (route) =>
    route.fulfill({
      json: Array.from({ length: 25 }, (_, i) => ({
        id: `r${i + 1}`,
        name: `Asker ${i + 1}`,
        email: `asker${i + 1}@example.com`,
        learn: null,
        created_at: '2027-03-01T10:00:00Z',
      })),
    }),
  );
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: Array.from({ length: 40 }, (_, i) => ({
        id: String(i),
        name: `Player ${i + 1}`,
        email: `p${i}@x.com`,
        created_at: '2027-03-01T10:00:00Z',
        last_day: null,
        level: 3,
        gold: 5,
        gems: 1,
        banned: false,
      })),
    }),
  );
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  await expect(page.getByRole('heading', { name: '25 waiting' })).toBeVisible();
};

// One guard for the whole room: the second of a double tap presses nothing more.
const twoTaps = async (page: Page, button: Locator, across = 0.5) => {
  const at = await button.boundingBox();
  if (!at) throw new Error('nothing to tap');
  const spot = [at.x + at.width * across, at.y + at.height / 2] as const;
  await page.mouse.click(...spot);
  await page.waitForTimeout(150);
  await page.mouse.click(...spot);
};
/** Scrolls the room until the button’s middle is at this height. */
const atHeight = (button: Locator, y: number) =>
  button.evaluate((el, y) => {
    // The sheet’s body scrolls on a phone, the panel on a computer.
    const scrolls = (e: Element) =>
      e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY);
    let scroller = el.parentElement;
    while (scroller && !scrolls(scroller)) scroller = scroller.parentElement;
    const box = el.getBoundingClientRect();
    if (scroller) scroller.scrollTop += box.top + box.height / 2 - y;
  }, y);

test('a double tap on “Show fewer” sends no invite', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await crowded(page);
  const sent: string[] = [];
  await page.route('**/api/admin', (route) => {
    sent.push(route.request().postData() ?? '');
    return route.fulfill({ json: { ok: true } });
  });
  await page.getByRole('button', { name: 'Show all 25' }).click();
  const fold = page.getByRole('button', { name: 'Show fewer' });
  await atHeight(fold, 360);
  expect(Math.abs(((await fold.boundingBox())?.y ?? 0) + 22 - 360)).toBeLessThan(40);
  // Toward its left end: an Accept is the left half of a card’s two.
  await twoTaps(page, fold, 0.15);
  await page.waitForTimeout(300);
  expect(sent).toEqual([]);
  await expect(page.getByRole('button', { name: 'Show all 25' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Yes, decline' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '‹ People' })).toHaveCount(0);
});

// Players’ messages (#1516).
const mail = (id: string, name: string, body: string, over: object = {}) => ({
  id,
  name,
  kind: 'bug',
  body,
  place: '/caravanserai',
  version: '2.1.0',
  user_agent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36',
  screen: '390x844',
  created_at: '2027-03-01T10:00:00Z',
  closed_at: null,
  answer: null,
  ...over,
});
const mailRoom = async (page: Page, rows: object[]) => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_requests', (route) => route.fulfill({ json: [] }));
  const zero = { players: 1, joined_7d: 0, active_today: 0, active_7d: 0, active_30d: 0 };
  await page.route('**/rest/v1/rpc/admin_overview', (route) =>
    route.fulfill({ json: { ...zero, minutes_7d: 0, days: [] } }),
  );
  const seen = { loads: 0 };
  await page.route('**/rest/v1/rpc/admin_messages', (route) => {
    seen.loads += 1;
    return route.fulfill({ json: rows });
  });
  return seen;
};
const mailAxe = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
};

test('a message is read, answered and closed by keyboard; the badge and Home follow', async ({
  page,
}) => {
  const rows = [
    mail('m1', 'Dana', 'It froze.\nTwice.'),
    mail('m2', 'Lee', '<img src=x onerror="window.pwned=1"> https://example.com'),
  ];
  const seen = await mailRoom(page, rows);
  const closes: unknown[] = [];
  await page.route('**/rest/v1/rpc/admin_close_message', (route) => {
    closes.push(route.request().postDataJSON());
    // The server keeps it closed, for a later read.
    Object.assign(rows[0] as object, {
      closed_at: '2027-03-05T10:00:00Z',
      answer: 'Fixed in the next one.',
    });
    return route.fulfill({ status: 204, body: '' });
  });
  await page.goto('/admin');
  await expect(page.getByRole('tab', { name: 'People 2 waiting' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Messages waiting/ })).toBeVisible();
  await page.getByRole('tab', { name: 'People 2 waiting' }).click();
  await expect(page.getByRole('heading', { name: 'Messages: 2 open' })).toBeVisible();
  const card = page.getByRole('listitem').filter({ hasText: 'It froze.' });
  await expect(card.getByRole('heading', { name: 'Something is broken' })).toBeVisible();
  await expect(card).toContainText('Dana · Mar 1, 2027');
  await expect(card).toContainText(
    'Place: /caravanserai · Version 2.1.0 · Chrome on Windows · Window 390x844',
  );
  await expect(card.getByText('It froze.')).toHaveCSS('white-space', 'pre-wrap');
  // A player’s words are letters: no picture, no link, nothing run.
  await expect(page.getByText('<img src=x onerror="window.pwned=1">')).toBeVisible();
  await expect(page.getByRole('tabpanel').locator('img, a[href*="example.com"]')).toHaveCount(0);
  expect(await page.evaluate(() => 'pwned' in window)).toBe(false);
  await mailAxe(page);

  await card.getByRole('textbox', { name: 'Answer (optional)' }).focus();
  await page.keyboard.type('Fixed in the next one.');
  await page.keyboard.press('Tab');
  await expect(card.getByRole('button', { name: 'Close message from Dana' })).toBeFocused();
  await page.keyboard.press('Enter');
  const heading = page.getByRole('heading', { name: 'Messages: 1 open' });
  await expect(heading).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'Message closed.' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'People 1 waiting' })).toBeVisible();
  expect(closes).toEqual([{ p_id: 'm1', p_answer: 'Fixed in the next one.' }]);
  await expect(card).toHaveCount(0);
  await page.getByRole('button', { name: 'Show closed (1)' }).press('Enter');
  await expect(card).toContainText('Fixed in the next one.');
  await mailAxe(page);
  await page.getByRole('tab', { name: 'Home' }).click();
  await expect(page.getByRole('button', { name: /Message waiting/ })).toBeVisible();
  // Once on opening, once on coming back: nothing else asks.
  await expect.poll(() => seen.loads).toBe(2);
  // A message and a request come in meanwhile: coming back to Home reads them too (#1415).
  await pastDoubleTap(page);
  await page.getByRole('tab', { name: 'Health' }).click();
  rows.push(mail('m3', 'Noa', 'A new one.'));
  await page.route('**/rest/v1/rpc/admin_requests', (route) =>
    route.fulfill({
      json: [
        {
          id: 'r1',
          name: 'Kim',
          email: 'k@x.com',
          learn: null,
          created_at: '2027-03-01T10:00:00Z',
        },
      ],
    }),
  );
  await pastDoubleTap(page);
  await page.getByRole('tab', { name: 'Home' }).click();
  await expect(page.getByRole('button', { name: /Messages waiting/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Request waiting/ })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'People 3 waiting' })).toBeVisible();
  expect(seen.loads).toBe(3);
});

test('a close that fails keeps the answer; signed out says so; a double tap sends once', async ({
  page,
}) => {
  await mailRoom(page, [mail('m1', 'Dana', 'It froze.')]);
  const open: Route[] = [];
  await page.route('**/rest/v1/rpc/admin_close_message', (route) => void open.push(route));
  await page.goto('/admin');
  await page.getByRole('tab', { name: /^People/ }).click();
  const answer = page.getByRole('textbox', { name: 'Answer (optional)' });
  await answer.fill('On it');
  const close = page.getByRole('button', { name: /^Clos(e message|ing)/ });
  await close.click();
  await pastDoubleTap(page);
  await close.press('Enter');
  await expect.poll(() => open.length).toBe(1);
  await open[0]?.fulfill({ status: 500, json: { message: 'boom' } });
  const card = page.getByRole('listitem').filter({ hasText: 'It froze.' });
  await expect(card.getByRole('status')).toHaveText('Couldn’t do that. Try again.');
  await expect(answer).toHaveValue('On it');
  await expect(close).toBeFocused();
  expect(open).toHaveLength(1);
  await pastDoubleTap(page);
  await close.click();
  await expect.poll(() => open.length).toBe(2);
  await open[1]?.fulfill({ status: 401, json: { message: 'JWT expired' } });
  await expect(card.getByRole('status')).toHaveText(
    'You’re no longer signed in, so nothing was changed.',
  );
  await expect(card.getByRole('button', { name: 'Sign in again' })).toBeVisible();
  await expect(answer).toHaveValue('On it');
});

test('Delete asks first; a failure keeps the message; one already gone says so and goes', async ({
  page,
}) => {
  await mailRoom(page, [mail('m1', 'Dana', 'First.'), mail('m2', 'Lee', 'Second.')]);
  let deletes = 0;
  await page.route('**/rest/v1/rpc/admin_delete_message', (route) => {
    deletes += 1;
    if (deletes === 1) return route.fulfill({ status: 500, json: { message: 'boom' } });
    if (deletes === 2) return route.fulfill({ status: 204, body: '' });
    return route.fulfill({ status: 404, json: { code: 'P0002', message: 'no such message' } });
  });
  await page.goto('/admin');
  await page.getByRole('tab', { name: /^People/ }).click();
  const ask = page.getByRole('button', { name: 'Delete message from Dana' });
  const yes = page.getByRole('button', { name: 'Yes, delete' });
  await ask.press('Enter');
  await expect(yes).toBeFocused();
  await expect(
    page.getByText(
      'The player loses it too. A copy stays in the locked weekly backup for up to 90 days.',
    ),
  ).toBeVisible();
  expect(deletes).toBe(0);
  await mailAxe(page);
  await page.getByRole('button', { name: 'Keep', exact: true }).press('Enter');
  await expect(ask).toBeFocused();
  await ask.press('Enter');
  await yes.press('Enter');
  await expect(
    page.getByRole('status').filter({ hasText: 'Couldn’t do that. Try again.' }),
  ).toBeVisible();
  await expect(ask).toBeFocused();
  await expect(page.getByText('First.')).toBeVisible();
  await pastDoubleTap(page);
  await ask.press('Enter');
  await yes.press('Enter');
  await expect(page.getByRole('heading', { name: 'Messages: 1 open' })).toBeFocused();
  await expect(page.getByText('First.')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'People 1 waiting' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete message from Lee' }).press('Enter');
  await yes.press('Enter');
  await expect(
    page.getByRole('status').filter({ hasText: 'That message was already deleted.' }),
  ).toBeVisible();
  await expect(page.getByText('Second.')).toHaveCount(0);
  await expect(page.getByText('No messages yet.')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'People', exact: true })).toBeVisible();
});
