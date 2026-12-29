import type { Page } from '@playwright/test';
import { expect, test, watchTimers } from './fixtures.ts';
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

test(
  'the groups come in their order, and what Adam can see is in plain view',
  { tag: '@phone' },
  async ({ page }, info) => {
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
    // No browser-blue flash on a tap (#1143).
    await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCSS(
      '-webkit-tap-highlight-color',
      'rgba(0, 0, 0, 0)',
    );
  },
);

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

  await page.getByRole('button', { name: 'Name', exact: true }).press('Enter');
  const empty = page.locator('.settings__form [role="status"]:empty');
  await expect(empty).toHaveCount(1);
  // Hidden with display: none it would leave the accessibility tree, and "Saved" go unheard.
  expect(await empty.evaluate((e) => getComputedStyle(e).display)).not.toBe('none');
});

test('at 320 px with 200% text nothing scrolls sideways and no switch’s title is broken', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  // Before the text grows: at 200% every row is tall whatever it asks for.
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  for (const row of await page.locator('.settings__row').all())
    expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await page.addStyleTag({
    content: ':root { font-size: 225%; }' /* twice the city's own 112.5% */,
  });
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await wide()).toBeLessThanOrEqual(320);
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
  const closed = page.locator('main [aria-expanded="false"]');
  while (await closed.count()) await closed.first().click();
  await page.getByRole('button', { name: 'Create invite link' }).click();
  await expect(page.getByLabel('Invite link')).toBeVisible();
  expect(await wide()).toBeLessThanOrEqual(320);
});

/** The server's side of sharing: what it holds, and how the next save and read are answered. */
async function sharingServer(page: Page) {
  const server = {
    on: true,
    writes: 0,
    reads: 0,
    write: 'ok' as 'ok' | 'refused' | 'answer lost' | 'cut' | 'held',
    read: 'ok' as 'ok' | 'cut' | 'silent',
    /** Lets the held save land. */
    land: () => {},
  };
  const held = new Promise<void>((done) => (server.land = done));
  await page.route('**/rest/v1/profiles*', async (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') {
      server.writes++;
      const how = server.write;
      if (how === 'cut') return route.abort();
      if (how === 'held') await held;
      if (how === 'refused') return route.fulfill({ status: 500, json: {} });
      server.on = (request.postDataJSON() as { share_milestones: boolean }).share_milestones;
      return route.fulfill({ status: how === 'answer lost' ? 500 : 204 });
    }
    if (!request.url().includes('select=share_milestones')) return route.fallback();
    server.reads++;
    if (server.read === 'cut') return route.abort();
    if (server.read === 'silent') return;
    return route.fulfill({ json: { share_milestones: server.on } });
  });
  return server;
}

const COULDNT_SAVE = 'Couldn’t save that. Try again.';
const MAY_BE_SHARING = 'Couldn’t check whether that saved, so you may be sharing. Reload to see.';

test('a sharing save that fails or loses its answer ends on what the server holds, and never says private unread', async ({
  page,
}) => {
  const server = await sharingServer(page);
  const share = page.getByRole('switch', { name: 'Share my milestones' });

  await test.step('a second tap while it saves is not taken', async () => {
    let refuse = () => {};
    const held = new Promise<void>((done) => (refuse = done));
    await page.route(
      '**/rest/v1/profiles*',
      async (route) => {
        if (route.request().method() !== 'PATCH') return route.fallback();
        server.writes++;
        await held;
        return route.fulfill({ status: 500, json: {} });
      },
      { times: 1 },
    );
    await share.click();
    await expect(share).toHaveAttribute('aria-busy', 'true');
    await share.click({ force: true }); // aria-disabled, so Playwright would wait
    refuse();
    await expect(page.getByText(COULDNT_SAVE)).toBeVisible();
    await expect(share).toBeChecked();
    await expect(share).toBeFocused();
    await expect(share).not.toHaveAttribute('aria-busy');
    expect(server.writes).toBe(1);
  });

  await test.step('only the answer is lost: it shows what was saved', async () => {
    server.write = 'answer lost';
    await share.click();
    await expect(share).not.toHaveAttribute('aria-busy');
    await expect(share).not.toBeChecked();
    await expect(page.getByText(COULDNT_SAVE)).toHaveCount(0);
  });

  await test.step('turning it off, the save and the read-back both lost', async () => {
    server.write = 'ok';
    await share.click(); // on again, saved
    await expect(share).not.toHaveAttribute('aria-busy');
    await expect(share).toBeChecked();
    server.write = server.read = 'cut';
    const before = server.reads;
    await page.clock.install();
    // Stands still but for the skips, so the app’s own 10 s give-up, with the same words, is not met.
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    const timerSet = await watchTimers(page);
    await share.click();
    // supabase-js tries a failed read three times more before it gives up. Each wait is skipped
    // once its timer is set.
    for (const wait of [1000, 2000, 4000]) {
      await timerSet(wait);
      await page.clock.runFor(wait);
    }
    await expect(page.getByText(MAY_BE_SHARING)).toBeVisible();
    expect(server.reads - before).toBe(4);
    await expect(share).toBeChecked();
    await expect(share).not.toHaveAttribute('aria-busy');
  });
});

// The leftovers of #1143.
test('a sharing read or save that never answers is given up and said, and a save that lands late is read again', async ({
  page,
}) => {
  const server = await sharingServer(page);
  const share = page.getByRole('switch', { name: 'Share my milestones' });
  await page.clock.install();

  await test.step('the read after a failed save never answers', async () => {
    server.write = 'refused';
    server.read = 'silent';
    await share.click(); // turning it off
    await expect.poll(() => server.reads).toBe(1);
    await page.clock.runFor(10_000);
    await expect(page.getByText(MAY_BE_SHARING)).toBeVisible();
    await expect(share).toBeChecked();
    await expect(share).not.toHaveAttribute('aria-busy');
    await expect(share).toBeFocused();
  });

  await test.step('a save that hangs lands after a newer one', async () => {
    server.write = 'ok';
    server.read = 'ok';
    await share.click(); // off, saved
    await expect(share).not.toHaveAttribute('aria-busy');
    await expect(share).not.toBeChecked();
    server.write = 'held';
    await share.click(); // on: hangs
    await expect.poll(() => server.writes).toBe(3);
    await page.clock.runFor(10_000);
    await expect(page.getByText(MAY_BE_SHARING)).toBeVisible();
    await expect(share).toBeChecked();
    await expect(share).not.toHaveAttribute('aria-busy');
    server.write = 'ok';
    await share.click(); // off again, saved
    await expect.poll(() => server.on).toBe(false);
    await expect(share).not.toHaveAttribute('aria-busy');
    await expect(share).not.toBeChecked();
    server.land(); // the old "on" arrives last
    await expect(share).toBeChecked();
    await expect(page.getByText(COULDNT_SAVE)).toBeVisible();
  });
});

/** Keeps each matching save waiting until `answer`; while `fail` is on it then fails. */
async function heldSaves(page: Page, url: string, method: string) {
  const saves = { sent: 0, fail: true, answer: () => {} };
  let held: Promise<void>;
  const hold = () => {
    held = new Promise<void>((done) => {
      saves.answer = () => {
        done();
        hold();
      };
    });
  };
  hold();
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    saves.sent++;
    await held;
    if (!saves.fail) return route.fallback();
    return route.fulfill({ status: 500, json: { message: 'boom' } });
  });
  return saves;
}

test('a name or password save that ends after its row closed says so there, and a password is sent once', async ({
  page,
}) => {
  await test.step('name: a failure is said on the closed row, until a save works', async () => {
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
    await expect.poll(() => saves.sent).toBe(2);
    saves.answer();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    await row.click();
    await expect(row).toHaveAccessibleDescription('Zee');
    await expect(page.getByText(failed)).toHaveCount(0);
  });

  await test.step('password', async () => {
    const saves = await heldSaves(page, '**/auth/v1/user', 'PUT');
    const row = page.getByRole('button', { name: 'Password', exact: true });
    const button = page.getByRole('button', { name: 'Save new password' });
    const fill = async () => {
      await page.getByLabel('New password', { exact: true }).fill('a long new password');
      await page.getByLabel('Confirm password', { exact: true }).fill('a long new password');
    };
    await row.click();
    await fill();
    await button.click();
    await expect.poll(() => saves.sent).toBe(1);
    await row.click();
    await row.click();
    // Opened again during the save: it says so, and Enter sends nothing.
    await expect(page.getByRole('button', { name: 'Saving…' })).toBeVisible();
    await fill();
    await page.getByLabel('Confirm password', { exact: true }).press('Enter');
    await row.click();
    saves.answer();
    const failed = 'Couldn’t change the password. Try again.';
    await expect(row).toHaveAccessibleDescription(failed);
    await expect(page.getByText(failed)).toBeVisible();
    expect(saves.sent).toBe(1);
    // Opened again it is said once, by the form's own line.
    await row.click();
    await expect(page.getByText(failed)).toHaveCount(1);

    saves.fail = false;
    await fill();
    await button.click();
    await expect.poll(() => saves.sent).toBe(2);
    await row.click();
    saves.answer();
    const done = 'Password changed. Use it next time you sign in.';
    await expect(row).toHaveAccessibleDescription(done);
    await expect(page.getByText(failed)).toHaveCount(0);
    expect(saves.sent).toBe(2);
    // Opened, it says so in the part; closed and opened again, it starts over.
    await row.click();
    await expect(page.locator('.settings__done')).toHaveText(done);
    await row.click();
    await row.click();
    await expect(button).toBeVisible();
  });
});

// Each open link counts toward the 20 a player may have, and only the newest is shown (#1463).
test(
  '“Create another link” makes one link at a time',
  { tag: '@phone' },
  async ({ page, hasTouch }) => {
    const made: string[] = [];
    await page.route('**/rest/v1/rpc/make_invite', async (route) => {
      const code = String(made.length + 1).padStart(64, 'c');
      made.push(code);
      // The line’s own delay.
      await new Promise((resolve) => setTimeout(resolve, 150));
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
    await doublePress(page, another, hasTouch, { gap: 250 });
    await links(2);

    await page.waitForTimeout(1000);
    await heldEnter(page, another, { repeats: 21 });
    await links(3);

    await page.waitForTimeout(1000);
    await (hasTouch ? another.tap() : another.click());
    await links(4);
  },
);
