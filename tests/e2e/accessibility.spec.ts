import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test, fadesDone, pastDoubleTap } from './fixtures.ts';
import { ground, ratio } from './contrast.ts';
import { emailLinkFragment, fakeSupabase, friendCard, signedIn } from './fake-supabase.ts';
import { BASMA, BETS, MORSE, PAIRS_WORDS, SCREENS, VIEWS, WORD_ROWS } from './screens.ts';
import { ROOF_STARTER, STARTER } from '../../src/core/home/layout.ts';

// Every screen (the Caravanserai's views each with their own content, below) against WCAG 2.2 A and AA (2.2 since #691), with axe-core (ADR 0051). Adam, 2026-11-19: "not
// automatically every CI, once we push a major release". So it runs on a release PR into `main`
// and on every local run, like the phone's full set (playwright.config.ts), and is skipped on a
// PR into `dev`.
const release = !process.env.CI || process.env.PHONE_ALL === '1';

/** What axe finds on the page as it stands, one line per problem and element. */
async function problems(page: Page): Promise<string[]> {
  // Let the screen settle: paintings fade in, and a door opens after its data arrives.
  await page.waitForLoadState('networkidle');
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')}`),
  );
}

test.describe('accessibility (ADR 0051)', () => {
  test.skip(!release, 'runs on a release PR into main, and locally');

  test('the sign-in screens', async ({ page }) => {
    await fakeSupabase(page);
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    await page.getByRole('button', { name: 'Forgot your password?' }).click();
    await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('choosing a password from an email link', async ({ page }) => {
    await fakeSupabase(page);
    await page.goto(`/${emailLinkFragment('invite')}`);
    await expect(page.getByRole('heading', { name: 'Set your password' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('creating an account from an invite link', async ({ page }) => {
    await fakeSupabase(page);
    await page.route('**/api/join', (route) => route.fulfill({ json: { open: true } }));
    await page.goto(`/join#${'ab'.repeat(32)}`);
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create account' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('Settings', async ({ page }) => {
    await signedIn(page, [], [], MORSE, [], { invites: { inviter: true } });
    await page.goto('/');
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('button', { name: 'Invite a friend' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    // Every row that opens, open at once: each stays open while the next one is pressed.
    const closed = page.locator('main [aria-expanded="false"]');
    const count = await closed.count();
    expect(count).toBe(6); // Name, Invite a friend, Report a problem, Credits, Password, Another account
    for (let left = count; left > 0; left--) await closed.first().click();
    await page.getByRole('button', { name: 'Create invite link' }).click();
    await expect(page.getByLabel('Invite link')).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('Nour’s welcome, and a first-visit card', async ({ page }) => {
    await signedIn(page, [], [], null, [], { firstPage: true, guideSeen: [] });
    await page.goto('/');
    await page.getByRole('button', { name: 'Look around the square first' }).click();
    const meeting = page.getByRole('region', { name: 'Nour, the lamplighter' });
    // The meeting card itself, not an older first line.
    await expect(meeting.getByText('The lamplighter', { exact: true })).toBeVisible();
    await expect(meeting.getByRole('button', { name: 'Show me around' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    await page.goto('/market');
    await expect(page.getByRole('region', { name: 'About The Market' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('the first visit to Your House, with the card up and closed (#1283)', async ({ page }) => {
    await signedIn(page, [], [], null, [], { guideSeen: [] });
    await page.goto('/house');
    const got = page.getByRole('button', { name: 'Got it' });
    await expect(got).toBeVisible();
    await expect(page.locator('.corner__loading')).toHaveCount(0);
    // Upright, the gold button stands on the plain ground below the room. Its face is a border
    // image, which axe can't see, so it measures the words against that ground: read the screen.
    const gold = page.locator('.corner__slot .btn--main');
    const words = await gold.evaluate((b) => getComputedStyle(b).color.match(/\d+/g)?.map(Number));
    expect(ratio(words ?? [], await ground(gold))).toBeGreaterThanOrEqual(4.5);
    const unseen = 'color-contrast (serious): .btn--main';
    expect((await problems(page)).filter((line) => line !== unseen)).toEqual([]);
    await got.click();
    await expect(got).toHaveCount(0);
    expect(await problems(page)).toEqual([]);
  });

  test('the Market: a ware tried on, and seen at home (#1280)', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 10 });
    await page.goto('/market');
    for (const [opens, name] of [
      ['Try it on: Red tarboosh', 'Red tarboosh'],
      ['See it at home: Chair', 'Chair'],
    ] as const) {
      await page.getByRole('button', { name: opens, exact: true }).click();
      const dialog = page.getByRole('dialog', { name });
      await expect(dialog.getByRole('img')).toBeVisible();
      expect(await problems(page)).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    }
  });

  test('the home: decorating, a friend’s room and their shelf (v1.4)', async ({ page }) => {
    await signedIn(page, [], [], MORSE, [], {
      owned: ['home-chair', 'wallpaper-zellige'],
      fellowship: {
        friends: [friendCard(BASMA, 'Basma', { ranks: ['morse:rank-listener'] })],
      },
    });
    await page.goto('/house');
    await page.getByRole('button', { name: 'Decorate' }).click();
    await page.getByRole('button', { name: 'Pick up the chair' }).click();
    await expect(page.getByRole('region', { name: 'Decorate' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    await page.goto(`/house/visit/${BASMA}`);
    await expect(page.getByRole('group', { name: /^Basma’s room/ })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    await page.getByRole('button', { name: 'In this room', exact: true }).click();
    await page.getByRole('button', { name: 'Shelf: see their trophies' }).click();
    await expect(page.getByRole('dialog', { name: 'Basma’s trophies' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('the home lived in: notes, coziness and Turn (v1.5)', async ({ page }) => {
    await signedIn(page, [], [], MORSE, [], {
      owned: ['home-chair'],
      held: ['home-chair'],
      home: {
        ...STARTER,
        pieces: [...STARTER.pieces, { id: 'home-chair', at: [6, 2], facing: 'away' }],
      },
      fellowship: {
        friends: [friendCard(BASMA, 'Basma', { cozy: 7 })],
        notes: [{ id: 1, from: BASMA, name: 'Basma', note: 'tea', day: '2026-11-02' }],
        left: { [BASMA]: '73' },
      },
    });
    await page.goto('/house');
    await expect(page.locator('.room-cozy__line')).toBeVisible();
    await page.getByRole('button', { name: 'Decorate' }).click();
    await page.getByRole('group', { name: /decorating/ }).waitFor();
    expect(await problems(page)).toEqual([]);
    // Away and back, so the room opens afresh with the Fellowship open.
    await page.goto('/notice-board');
    await page.goto('/house#fellowship');
    await expect(page.getByRole('heading', { name: 'Notes in your letterbox' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    await page.goto(`/house/visit/${BASMA}`);
    await page.getByRole('button', { name: 'In this room', exact: true }).click();
    await page.getByRole('button', { name: 'Letterbox: leave a note' }).click();
    await expect(page.getByRole('dialog', { name: 'Basma’s letterbox' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('the roof: the offer, your roof decorating, a friend’s roof (v1.6)', async ({ page }) => {
    await signedIn(page, [], [], MORSE, [], { gems: 4 });
    await page.goto('/house');
    await page.getByRole('button', { name: 'The roof…' }).click();
    await expect(page.getByRole('group', { name: 'Open the roof' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    const roof = { ...ROOF_STARTER, pieces: [{ id: 'home-chair', at: [6, 2], facing: 'away' }] };
    await signedIn(page, [], [], MORSE, [], {
      owned: ['home-chair', 'home-plant'],
      roof,
      fellowship: { friends: [friendCard(BASMA, 'Basma')], roofs: { [BASMA]: roof } },
    });
    await page.goto('/notice-board');
    await page.goto('/house#roof');
    await page.getByRole('button', { name: 'Decorate' }).click();
    await page.getByRole('group', { name: /^Your roof, decorating/ }).waitFor();
    expect(await problems(page)).toEqual([]);
    await page.goto(`/house/visit/${BASMA}`);
    await page.getByRole('button', { name: 'Up to their roof' }).click();
    await expect(page.getByRole('group', { name: /^Basma’s roof/ })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('Decorate seen from the corner, in the room and on the roof (#1331)', async ({ page }) => {
    await signedIn(page, [], [], MORSE, [], { owned: ['home-chair'], roof: ROOF_STARTER });
    for (const [address, name] of [
      ['/house?view=corner', /^Your room, decorating/],
      ['/house?view=corner#roof', /^Your roof, decorating/],
    ] as const) {
      // Away and back: from one address to the other would not load the page again.
      await page.goto('/notice-board');
      await page.goto(address);
      await page.getByRole('button', { name: 'Decorate' }).click();
      await page.getByRole('group', { name }).waitFor();
      expect(await problems(page)).toEqual([]);
      await page.getByRole('button', { name: 'Pick up the chair' }).click();
      await expect(page.getByRole('button', { name: 'Put it back' })).toBeVisible();
      expect(await problems(page)).toEqual([]);
    }
  });

  test('the singer’s corner (15.7)', async ({ page }) => {
    const road = {
      lesson: 8,
      done: true,
      guest: true,
      ranks: ['guest'],
      words: { chapter: 6, trials: [2, 3, 4, 5] },
    };
    const song = { songbook: [], songbook_lines: [], songs: [], song_fixes: [] };
    await signedIn(page, [], [], road, [], { song });
    await page.goto('/caravanserai?open=song');
    await expect(page.getByRole('heading', { name: 'Your songbook' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  for (const { view, state, rows, ready } of VIEWS) {
    test(`/caravanserai?open=${view}, with its content`, async ({ page }) => {
      await signedIn(page, [], [], state, rows);
      await page.goto(`/caravanserai?open=${view}`);
      await expect(
        page
          .getByText(ready)
          .or(page.getByRole('button', { name: ready, exact: true }))
          .first(),
      ).toBeVisible();
      expect(await problems(page)).toEqual([]);
    });
  }

  for (const [door, state, rows, dealt] of [
    ['/signal-tower?open=pairs', { unlocked: 4, met: [...'KMUR'] }, [], 8],
    ['/caravanserai?open=pairs', PAIRS_WORDS, WORD_ROWS, 12],
  ] as const) {
    test(`${door}: Pairs’ open table, with cards up, and the result`, async ({ page }) => {
      // Twelve cards tried two by two, each read for its name.
      test.setTimeout(90_000);
      await signedIn(page, [], [], state, [...rows]);
      await page.goto(door);
      await page.getByRole('switch', { name: 'Show the sounds in writing' }).click();
      await pastDoubleTap(page);
      await page.getByRole('button', { name: 'Deal the cards' }).click();
      await expect(page.getByRole('group', { name: 'Cards' })).toBeVisible();
      expect(await problems(page)).toEqual([]);
      const card = (n: number) => page.getByRole('button', { name: new RegExp(`^Card ${n},`) });
      const name = (n: number) => card(n).ariaSnapshot();
      const done = page.getByRole('heading', { name: 'All pairs found' });
      const places = Array.from({ length: dealt }, (_, i) => i + 1);
      let scanned = false;
      await pastDoubleTap(page);
      for (const a of places)
        for (const b of places.filter((n) => n > a)) {
          if ((await done.count()) > 0) break;
          if (/found/.test(await name(a)) || /found/.test(await name(b))) continue;
          await card(a).click();
          await card(b).click();
          await expect(card(b)).toHaveAccessibleName(/closed|found/);
          // A found pair among closed cards: every kind of face but a lone open one.
          if (!scanned && /found/.test(await name(b))) {
            scanned = true;
            await card(places.find((n) => n !== a && n !== b) ?? 1).click();
            expect(await problems(page)).toEqual([]);
          }
        }
      await expect(done).toBeVisible();
      expect(await problems(page)).toEqual([]);
    });
  }

  test('the bet on yourself, in each state (#1912)', async ({ page }) => {
    for (const [, extras] of BETS) {
      await signedIn(page, [], [], null, [], extras);
      await page.goto('/notice-board');
      await expect(page.getByRole('region', { name: 'A bet on yourself' })).toBeVisible();
      expect(await problems(page)).toEqual([]);
      await page.unrouteAll();
    }
  });

  for (const path of SCREENS) {
    test(`${path}`, async ({ page }) => {
      await signedIn(page, [], [], MORSE, [], {
        fellowship: { friends: [friendCard(BASMA, 'Basma')] },
      });
      await page.goto(path);
      expect(await problems(page)).toEqual([]);
    });
  }
});
