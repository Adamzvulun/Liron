import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn } from './fake-supabase.ts';
import { doublePress, heldEnter } from './second-tap.ts';

// Settings' rows (#964, ADR 0068): six groups, and a long part opens under its row.

test.beforeEach(async ({ page }) => {
  await signedIn(page, [], [], null, [], {
    invites: { inviter: true },
    fellowship: { friends: [friendCard('00000000-0000-4000-8000-0000000000b1', 'Basma')] },
  });
  await page.goto('/settings');
  // The Friends group comes last, once both of its answers are in.
  await expect(page.getByRole('switch', { name: 'Share my milestones' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Invite a friend' })).toBeVisible();
});

test('the groups come in their order, and what Adam can see is in plain view', async ({
  page,
}, info) => {
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'You',
    'Your stories',
    // A mouse has the square's movement to stop (#1042); a touch screen only sounds.
    info.project.name === 'phone' ? 'Sound' : 'Sound and movement',
    'Friends',
    'Help',
    'Account',
  ]);
  await expect(
    page.getByText('What Adam, who runs Waymark, can see', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Your name, email, progress, settings, activity and the messages you send Adam, never your notes, recordings or pasted lyrics. Adam can also change your name, your daily goal and the stories you follow, give you gold or gems, and put you back at the start of a subject. Adam can block you from signing in, let you back in, and delete your account.',
    ),
  ).toBeVisible();
});

test('a row opens and closes from the keyboard, right under itself, and keeps the focus', async ({
  page,
}) => {
  const row = page.getByRole('button', { name: 'Password', exact: true });
  const field = page.getByLabel('New password', { exact: true });
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  await expect(row).toBeFocused();
  await expect(field).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(field).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Space');
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  await expect(row).toBeFocused();
  await expect(field).toHaveCount(0);
});

test('a press anywhere on a row counts, its line and its right end too', async ({ page }) => {
  const share = page.getByRole('switch', { name: 'Share my milestones' });
  const was = await share.isChecked();
  const line = page.locator('.settings__row', { has: share });
  await line.scrollIntoViewIfNeeded();
  const row = await line.boundingBox();
  if (!row) throw new Error('no row');
  await page.mouse.click(row.x + row.width / 2, row.y + row.height - 6);
  await expect(share).toBeChecked({ checked: !was });
  await page.getByText('Where our words come from').click({ force: true });
  await expect(page.getByRole('link', { name: 'Maknuune' })).toBeVisible();
});

// 640 px is a 1280 px window at 200% zoom.
for (const width of [320, 412, 640, 1280])
  test(`at ${width} px nothing scrolls sideways, closed or open`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth);
    expect(await wide()).toBeLessThanOrEqual(width);
    if (width === 412) {
      // It was 1,749 px of sections run together (2026-12-21).
      // A mouse has one row a phone doesn't (#1042): the ceiling is for what a phone shows.
      const extra = await page
        .locator('.settings__row', { hasText: 'Movement on the square' })
        .evaluateAll((rows) => rows.reduce((h, row) => h + row.getBoundingClientRect().height, 0));
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      // With “Your stories” (#1487), Report a problem (#1515) and What’s new (#1511), and #1531's
      // two switch rows (101 px on a phone) become four slider rows (317 px): 1,734 measured.
      // #1639's two sentences on what Adam can change and do: 1,808 measured.
      // #1791’s row for feedback on what you say, 105 px: 1,913 measured.
      expect(height - extra).toBeLessThan(1927);
    }
    for (const row of await page.locator('.settings__row').all())
      expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    const closed = page.locator('main [aria-expanded="false"]');
    while (await closed.count()) await closed.first().click();
    await page.getByRole('button', { name: 'Create invite link' }).click();
    await expect(page.getByLabel('Invite link')).toBeVisible();
    expect(await wide()).toBeLessThanOrEqual(width);
  });

test('Tab brings each row into view whole, on a short narrow phone (#970)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByRole('heading', { level: 1 }).focus();
  const cut: string[] = [];
  let stops = 0;
  for (;;) {
    await page.keyboard.press('Tab');
    const row = await page.evaluate(() => {
      const row = document.activeElement?.closest('.settings__row');
      if (!row) return null;
      const r = row.getBoundingClientRect();
      return { name: row.textContent, whole: r.top >= 0 && r.bottom <= innerHeight };
    });
    if (!row) break;
    stops++;
    if (!row.whole) cut.push(row.name ?? '');
  }
  expect(cut).toEqual([]);
  expect(stops).toBeGreaterThan(8);
});

test('an empty status line is still there to be read out when it fills (#970)', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Name', exact: true }).click();
  const empty = page.locator('.settings__form [role="status"]:empty');
  await expect(empty).toHaveCount(1);
  // Hidden with display: none it would leave the accessibility tree, and "Saved" go unheard.
  expect(await empty.evaluate((e) => getComputedStyle(e).display)).not.toBe('none');
});

test('the tab is named for Settings, and for the app again on the way out (#1001)', async ({
  page,
}) => {
  await expect(page).toHaveTitle('Settings – Waymark');
  await page.getByRole('link', { name: 'Back to the square' }).click();
  await expect(page).toHaveTitle('Waymark');
});

test('the Credits links are big enough to tap (#1001)', async ({ page }) => {
  await page.getByRole('button', { name: 'Credits', exact: true }).click();
  for (const name of ['Maknuune', 'CC BY-SA 4.0']) {
    const box = await page.getByRole('link', { name }).boundingBox();
    expect(box?.height, name).toBeGreaterThanOrEqual(24);
  }
});

test('a press on the arrow of an open row closes it', async ({ page }) => {
  const row = page.getByRole('button', { name: 'Password', exact: true });
  await row.click();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  const arrow = await row.locator('..').locator('.settings__arrow').boundingBox();
  if (!arrow) throw new Error('no arrow');
  await page.mouse.click(arrow.x + arrow.width / 2, arrow.y + arrow.height / 2);
  await expect(row).toHaveAttribute('aria-expanded', 'false');
});

/** Keeps the matching saves waiting until `answer`; while `fail` is on they then fail. */
async function heldSaves(page: Page, url: string, method: string) {
  const saves = { sent: 0, fail: true, answer: () => {} };
  const held = new Promise<void>((done) => (saves.answer = done));
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    saves.sent++;
    await held;
    if (!saves.fail) return route.fallback();
    return route.fulfill({ status: 500, json: { message: 'boom' } });
  });
  return saves;
}

test('a name that fails to save after its row closed says so there, until a save works', async ({
  page,
}) => {
  const saves = await heldSaves(page, '**/rest/v1/profiles*', 'PATCH');
  const row = page.getByRole('button', { name: 'Name', exact: true });
  const field = page.getByLabel('Your name');
  await row.click();
  await field.fill('Zed');
  await row.click(); // leaving the field saves, and the row closes
  await expect.poll(() => saves.sent).toBe(1);
  saves.answer();
  const failed = 'Couldn’t save your name. Try again.';
  await expect(row).toHaveAccessibleDescription(failed);
  await expect(page.getByText(failed)).toBeVisible();

  saves.fail = false;
  await row.click();
  await field.fill('Zee');
  await field.press('Enter');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await row.click();
  await expect(row).toHaveAccessibleDescription('Zee');
  await expect(page.getByText(failed)).toHaveCount(0);
});

test('a password that fails to save after its row closed says so there, until one is saved', async ({
  page,
}) => {
  const saves = await heldSaves(page, '**/auth/v1/user', 'PUT');
  const row = page.getByRole('button', { name: 'Password', exact: true });
  const send = async () => {
    await page.getByLabel('New password', { exact: true }).fill('a long new password');
    await page.getByLabel('Confirm password', { exact: true }).fill('a long new password');
    await page.getByRole('button', { name: 'Save new password' }).click();
  };
  await row.click();
  await send();
  await expect.poll(() => saves.sent).toBe(1);
  await row.click();
  saves.answer();
  const failed = 'Couldn’t change the password. Try again.';
  await expect(row).toHaveAccessibleDescription(failed);
  await expect(page.getByText(failed)).toBeVisible();
  // Opened again it is said once, by the form's own line.
  await row.click();
  await expect(page.getByText(failed)).toHaveCount(1);

  saves.fail = false;
  await send();
  await expect(page.getByText('Password changed.', { exact: false })).toBeVisible();
  await row.click();
  await expect(row).toHaveAccessibleDescription('');
  await expect(page.getByText(failed)).toHaveCount(0);
});

test('a second tap while sharing saves is not taken: the switch ends on what is saved', async ({
  page,
}) => {
  const saves = await heldSaves(page, '**/rest/v1/profiles*', 'PATCH');
  const share = page.getByRole('switch', { name: 'Share my milestones' });
  await share.click();
  await expect(share).toHaveAttribute('aria-busy', 'true');
  await share.click({ force: true }); // aria-disabled, so Playwright would wait
  saves.answer();
  await expect(page.getByText('Couldn’t save that. Try again.')).toBeVisible();
  await expect(share).toBeChecked();
  await expect(share).toBeFocused();
  await expect(share).not.toHaveAttribute('aria-busy');
  expect(saves.sent).toBe(1);
});

test('a sharing save whose answer is lost shows what the server holds', async ({ page }) => {
  await page.route('**/rest/v1/profiles*', (route) => {
    if (route.request().method() === 'PATCH') return route.fulfill({ status: 500, json: {} });
    if (!route.request().url().includes('select=share_milestones')) return route.fallback();
    return route.fulfill({ json: { share_milestones: false } });
  });
  const share = page.getByRole('switch', { name: 'Share my milestones' });
  const read = page.waitForResponse((r) => r.url().includes('select=share_milestones'));
  await share.click();
  await read;
  await expect(share).not.toHaveAttribute('aria-busy');
  await expect(share).not.toBeChecked();
  await expect(page.getByText('Couldn’t save that. Try again.')).toHaveCount(0);
});

test('a tapped row is not left underlined on a phone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a mouse keeps its hover underline');
  const row = page.getByRole('button', { name: 'Credits', exact: true });
  await row.hover(); // a tap leaves the hover behind it
  await expect(row).toHaveCSS('text-decoration-line', 'none');
});

test('at 320 px with 200% text no word of a switch’s title is broken', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.addStyleTag({
    content: ':root { font-size: 225%; }' /* twice the city's own 112.5% */,
  });
  const broken = await page.locator('label.settings__press').evaluateAll((labels) =>
    labels.flatMap((label) => {
      const text = label.firstChild as Text;
      return [...text.data.matchAll(/\S+/g)].flatMap((word) => {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        return range.getClientRects().length > 1 ? [word[0]] : [];
      });
    }),
  );
  expect(broken).toEqual([]);
});

for (const turning of ['off', 'on'] as const)
  test(`turning sharing ${turning}, with the answer and the read-back both lost, it never says private`, async ({
    page,
  }) => {
    let lost = turning === 'off';
    await page.route('**/rest/v1/profiles*', (route) => {
      const { method, url } = { method: route.request().method(), url: route.request().url() };
      return lost && (method === 'PATCH' || url.includes('select=share_milestones'))
        ? route.abort()
        : route.fallback();
    });
    const share = page.getByRole('switch', { name: 'Share my milestones' });
    if (turning === 'on') {
      await share.click();
      await expect(share).not.toHaveAttribute('aria-busy');
      await expect(share).not.toBeChecked();
      lost = true;
    }
    let failed = 0;
    page.on('requestfailed', (r) => {
      if (r.method() === 'GET' && r.url().includes('select=share_milestones')) failed++;
    });
    await page.clock.install();
    await share.click();
    // supabase-js tries a failed read three times more before it gives up. Each wait is skipped
    // only once its try has failed: jumped early, the app’s own 10 s give-up says the same words.
    for (const [i, wait] of [1000, 2000, 4000].entries()) {
      await expect.poll(() => failed).toBe(i + 1);
      await page.clock.runFor(wait);
    }
    await expect(
      page.getByText('Couldn’t check whether that saved, so you may be sharing.'),
    ).toBeVisible();
    expect(failed).toBe(4);
    await expect(share).toBeChecked();
    await expect(share).not.toHaveAttribute('aria-busy');
  });

test('an old name save that fails after a newer one worked says nothing and changes nothing', async ({
  page,
}) => {
  let fail = () => {};
  const held = new Promise<void>((done) => (fail = done));
  let sent = 0;
  await page.route('**/rest/v1/profiles*', async (route) => {
    if (route.request().method() !== 'PATCH' || ++sent > 1) return route.fallback();
    await held;
    return route.fulfill({ status: 500, json: { message: 'boom' } });
  });
  const row = page.getByRole('button', { name: 'Name', exact: true });
  const field = page.getByLabel('Your name');
  await row.click();
  await field.fill('Zed');
  await field.press('Enter');
  await expect.poll(() => sent).toBe(1);
  await field.fill('Zee');
  await field.press('Enter');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const lost = page.waitForResponse((r) => r.status() === 500);
  fail();
  await lost;
  // The old save's answer is in once its "Saved" line has been written over.
  await expect(page.getByText('Saved', { exact: true })).toHaveCount(0);
  await row.click();
  await expect(row).toHaveAccessibleDescription('Zee');
  await expect(page.getByText('Couldn’t save your name. Try again.')).toHaveCount(0);
});

// The three leftovers of #1143.
test('a sharing read that never answers is given up, and the switch says so', async ({ page }) => {
  let reads = 0;
  await page.route('**/rest/v1/profiles*', (route) => {
    if (route.request().method() === 'PATCH') return route.fulfill({ status: 500, json: {} });
    if (!route.request().url().includes('select=share_milestones')) return route.fallback();
    reads++;
    return new Promise(() => {});
  });
  await page.clock.install();
  const share = page.getByRole('switch', { name: 'Share my milestones' });
  await share.click(); // turning it off
  await expect.poll(() => reads).toBe(1);
  await page.clock.runFor(10_000);
  await expect(
    page.getByText('Couldn’t check whether that saved, so you may be sharing.'),
  ).toBeVisible();
  await expect(share).toBeChecked();
  await expect(share).not.toHaveAttribute('aria-busy');
  await expect(share).toBeFocused();
});

test('turning sharing on with a save that hangs says nothing it can’t know', async ({ page }) => {
  let on = true;
  await page.route('**/rest/v1/profiles*', (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') {
      if (on) return new Promise(() => {});
      return route.fulfill({ status: 204 });
    }
    return route.fallback();
  });
  const share = page.getByRole('switch', { name: 'Share my milestones' });
  on = false;
  await share.click(); // off, saved
  await expect(share).not.toHaveAttribute('aria-busy');
  on = true;
  await page.clock.install();
  await share.click();
  await page.clock.runFor(10_000);
  await expect(share).toBeChecked();
  await expect(
    page.getByText('Couldn’t check whether that saved, so you may be sharing. Reload to see.'),
  ).toBeVisible();
});

test('a sharing save that lands after it was given up on is read again', async ({ page }) => {
  // What the server holds, changed as each write lands.
  let server = true;
  let writes = 0;
  let land = () => {};
  const held = new Promise<void>((done) => (land = done));
  await page.route('**/rest/v1/profiles*', async (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') {
      const { share_milestones } = request.postDataJSON() as { share_milestones: boolean };
      if (++writes === 2) await held;
      server = share_milestones;
      return route.fulfill({ status: 204 });
    }
    if (!request.url().includes('select=share_milestones')) return route.fallback();
    return route.fulfill({ json: { share_milestones: server } });
  });
  const share = page.getByRole('switch', { name: 'Share my milestones' });
  await share.click(); // off, saved
  await expect(share).not.toHaveAttribute('aria-busy');
  await page.clock.install();
  await share.click(); // on: hangs
  await expect.poll(() => writes).toBe(2);
  await page.clock.runFor(10_000);
  await expect(share).not.toHaveAttribute('aria-busy');
  await share.click(); // off again, saved
  await expect.poll(() => server).toBe(false);
  await expect(share).not.toHaveAttribute('aria-busy');
  await expect(share).not.toBeChecked();
  land(); // the old "on" arrives last
  await expect(share).toBeChecked();
  await expect(page.getByText('Couldn’t save that. Try again.')).toBeVisible();
});

test('a password saved after its row closed says so there, and is sent once', async ({ page }) => {
  const saves = await heldSaves(page, '**/auth/v1/user', 'PUT');
  saves.fail = false;
  const row = page.getByRole('button', { name: 'Password', exact: true });
  const fill = async () => {
    await page.getByLabel('New password', { exact: true }).fill('a long new password');
    await page.getByLabel('Confirm password', { exact: true }).fill('a long new password');
  };
  await row.click();
  await fill();
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect.poll(() => saves.sent).toBe(1);
  await row.click();
  await row.click();
  // Opened again during the save: it says so, and Enter sends nothing.
  await expect(page.getByRole('button', { name: 'Saving…' })).toBeVisible();
  await fill();
  await page.getByLabel('Confirm password', { exact: true }).press('Enter');
  await row.click();
  saves.answer();
  const done = 'Password changed. Use it next time you sign in.';
  await expect(row).toHaveAccessibleDescription(done);
  expect(saves.sent).toBe(1);
  // Opened, it says so in the part; closed and opened again, it starts over.
  await row.click();
  await expect(page.locator('.settings__done')).toHaveText(done);
  await row.click();
  await row.click();
  await expect(page.getByRole('button', { name: 'Save new password' })).toBeVisible();
});

test('a tap flashes no blue, and what is pressed still looks pressed', async ({ page }) => {
  for (const name of ['Password', 'Credits', 'Sign out']) {
    const row = page.getByRole('button', { name, exact: true });
    await expect(row).toHaveCSS('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)');
    await row.hover();
    await page.mouse.down();
    await expect(row).toHaveCSS('opacity', '0.7');
    await page.mouse.move(0, 0);
    await page.mouse.up();
    await expect(row).toHaveCSS('opacity', '1');
  }
});

// Each open link counts toward the 20 a player may have, and only the newest is shown (#1463).
test.describe('“Create another link” makes one link at a time', () => {
  for (const away of [0, 150])
    for (const how of ['a double press', 'Enter held 1.2 s']) {
      test(`${how}, the answer ${away} ms away`, async ({ page, hasTouch }, info) => {
        await page.setViewportSize(
          info.project.name === 'phone'
            ? { width: 360, height: 640 }
            : { width: 1280, height: 800 },
        );
        const made: string[] = [];
        await page.route('**/rest/v1/rpc/make_invite', async (route) => {
          const code = String(made.length + 1).padStart(64, 'c');
          made.push(code);
          // The line’s own delay.
          await new Promise((resolve) => setTimeout(resolve, away));
          await route.fulfill({ json: code });
        });
        await page.getByRole('button', { name: 'Invite a friend' }).click();
        await page.getByRole('button', { name: 'Create invite link' }).click();
        const link = page.getByLabel('Invite link');
        const another = page.getByRole('button', { name: 'Create another link' });
        await expect(another).toBeVisible();
        /** The newest link is the one shown, and there are `count`. */
        const links = async (count: number) => {
          await expect.poll(() => made.length).toBe(count);
          await expect(link).toHaveValue(new RegExp(`/join#${made[count - 1]}$`));
          await expect(another).toBeVisible();
        };

        // A second since the last press: this one is meant.
        await page.waitForTimeout(1000);
        // 250 ms between the two, so the first answer is in before the second.
        if (how === 'a double press') await doublePress(page, another, hasTouch, { gap: 250 });
        else await heldEnter(page, another, { repeats: 21 });
        await links(2);

        await page.waitForTimeout(1000);
        await (hasTouch ? another.tap() : another.click());
        await links(3);
      });
    }
});
