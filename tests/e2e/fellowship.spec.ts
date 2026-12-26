import type { Locator, Page, Route } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { pixels, ratio } from './contrast.ts';
import { doublePress, heldEnter } from './second-tap.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';
import { STARTER } from '../../src/core/home/layout.ts';
import { NOTES } from '../../src/core/home/notes.ts';
import { floorPoint } from '../../src/core/home/corner/grid.ts';

// The Fellowship in Your House (task 3.1, #326) and a friend's house (tasks 3.2 and 7.9, #327, #444).
// docs/game/fellowship.md, docs/game/fellowship-build.md §5–6.

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const CHEN = '00000000-0000-0000-0000-0000000000c3';

const withFellowship = (fellowship: NonNullable<Extras['fellowship']>) =>
  ({ fellowship }) satisfies Extras;

test.describe('the Fellowship in Your House', () => {
  test('with no friends, it says how codes work, and nothing else social shows', async ({
    page,
  }) => {
    await signedIn(page);
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel).toContainText('No friends here yet. Give a friend your code below');
    await expect(panel.getByLabel('Your friend code: K 7 Q M 4 R X A')).toHaveText('K7QM-4RXA');
    await expect(panel.getByRole('list', { name: 'Your friends' })).toHaveCount(0);
    await expect(panel.getByRole('list', { name: 'Requests for you' })).toHaveCount(0);
    await page.goto('/');
    await expect(page.locator('a.city__place').first()).toBeVisible();
    await expect(page.getByText(/Fellowship|friend/i)).toHaveCount(0);
  });

  test('a player with no name is told friends see “A traveler” until they choose one', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], { name: '' });
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel).toContainText('Friends see you as “A traveler”');
    // Named, it says nothing of it.
    await signedIn(page);
    await page.reload();
    await expect(panel.getByLabel(/Your friend code/)).toBeVisible();
    await expect(panel).not.toContainText('A traveler');
  });

  test('a request can be accepted, and the friend joins the list', async ({ page }) => {
    const extras = withFellowship({ requests: [{ id: BASMA, name: 'Basma', look: {} }] });
    await signedIn(page, [], [], undefined, [], extras);
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel).toContainText('Basma would like to join your Fellowship.');
    await panel.getByRole('button', { name: 'Accept' }).click();
    await expect(panel.getByRole('status').last()).toHaveText('Basma joined your Fellowship.');
    const friends = panel.getByRole('list', { name: 'Your friends' });
    await expect(friends.getByRole('heading', { name: 'Basma' })).toBeVisible();
    expect(extras.fellowship.calls).toContainEqual({
      fn: 'answer_friend',
      args: { p_other: BASMA, p_accept: true },
    });
  });

  test('a friend’s code is sent however it was typed, and the answer says nothing of it', async ({
    page,
  }) => {
    const extras = withFellowship({});
    await signedIn(page, [], [], undefined, [], extras);
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    const send = panel.getByRole('button', { name: 'Send a request' });
    await panel.getByLabel('Add a friend').fill('abcd');
    await expect(send).toBeDisabled();
    await panel.getByLabel('Add a friend').fill('abcd-efgh');
    await send.click();
    await expect(panel.getByRole('status').last()).toHaveText(
      'Sent. If that code is right, they’ll see your request, and you’ll be friends when they accept.',
    );
    expect(extras.fellowship.calls).toContainEqual({
      fn: 'ask_friend',
      args: { p_code: 'ABCDEFGH' },
    });
    await expect(panel.getByLabel('Add a friend')).toHaveValue('');
  });

  test('a refused request says why, kindly', async ({ page }) => {
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({ refuse: { ask_friend: 'daily-limit' } }),
    );
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await panel.getByLabel('Add a friend').fill('ABCDEFGH');
    await panel.getByRole('button', { name: 'Send a request' }).click();
    await expect(panel.getByRole('status').last()).toHaveText(
      'That’s enough for today. Try again tomorrow.',
    );
  });

  test('a friend shows what §3 shares, and can be removed after a second press', async ({
    page,
  }) => {
    const extras = withFellowship({
      friends: [
        friendCard(BASMA, 'Basma', {
          title: 'Keyer',
          level: 5,
          streak: 12,
          ranks: ['morse:rank-listener'],
          achievements: ['first-light'],
        }),
      ],
    });
    await signedIn(page, [], [], undefined, [], extras);
    await page.goto('/house#fellowship');
    const friend = page.getByRole('list', { name: 'Your friends' }).getByRole('listitem').first();
    await expect(friend).toContainText('Level 5 · Keyer');
    await expect(friend).toContainText('12 days in a row · 1 achievement');
    await expect(friend.getByRole('list', { name: 'Basma’s ranks' })).toHaveText('Listener');
    await friend.getByRole('button', { name: 'Remove' }).click();
    await friend.getByRole('button', { name: 'Cancel' }).click();
    await friend.getByRole('button', { name: 'Remove' }).click();
    await friend.getByRole('button', { name: 'Yes, remove Basma' }).click();
    await expect(page.getByText('Basma has left your Fellowship.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Your friends' })).toHaveCount(0);
  });

  test('a name with markup in it is shown as plain text', async ({ page }) => {
    const evil = '<img src=x onerror=alert(1)>';
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({ friends: [friendCard(BASMA, evil)] }),
    );
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel.getByRole('heading', { name: evil })).toBeVisible();
    await expect(panel.locator('img')).toHaveCount(0);
  });

  test('fits a 320-pixel screen', async ({ page }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own phone size; one run is enough');
    await page.setViewportSize({ width: 320, height: 700 });
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({
        friends: [friendCard(BASMA, 'Basma', { title: 'Keyer', ranks: ['morse:rank-listener'] })],
        requests: [{ id: CHEN, name: 'Chen', look: {} }],
      }),
    );
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel.getByRole('heading', { name: 'Basma' })).toBeVisible();
    const box = await panel.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 320).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    if (process.env.SHOT) await panel.screenshot({ path: process.env.SHOT });
  });
});

// The question takes the place of the button that asked, so a second press lands on “Yes” (#1456).
test.describe('removing a friend and making a new code take a press of their own', () => {
  const KEEP = /^(Cancel|Keep\b)/;
  const ASKS = [
    {
      ask: 'Remove',
      yes: 'Yes, remove Basma',
      sends: 'remove_friend',
      done: 'Basma has left your Fellowship.',
    },
    {
      ask: 'Make a new code',
      yes: 'Yes, make a new code',
      sends: 'new_friend_code',
      done: 'You have a new code. The old one no longer works.',
    },
  ];

  async function open(page: Page) {
    const extras = withFellowship({ friends: [friendCard(BASMA, 'Basma')] });
    await page.setViewportSize(
      test.info().project.name === 'phone'
        ? { width: 360, height: 640 }
        : { width: 1280, height: 800 },
    );
    await signedIn(page, [], [], undefined, [], extras);
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel.getByLabel(/Your friend code/)).toBeVisible();
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    const button = (name: string | RegExp) =>
      panel.getByRole('button', { name, exact: typeof name === 'string' });
    const sent = (fn: string) => (extras.fellowship.calls ?? []).filter((c) => c.fn === fn).length;
    return { panel, button, sent };
  }

  /** The focus is in the open window, on something drawn: not dropped to the page. */
  const focusInSight = (page: Page) =>
    page.evaluate(() => {
      const at = document.activeElement;
      return !!at?.closest('[aria-modal="true"]') && at.checkVisibility();
    });

  for (const { ask, yes, sends, done } of ASKS) {
    // The third of three comes half a second after the question opened (#1463).
    for (const [how, presses] of [
      ['a double press', {}],
      ['three presses 250 ms apart', { times: 3, gap: 250 }],
    ] as const) {
      test(`${how} on ${ask}: only the question`, async ({ page, hasTouch }) => {
        const { panel, button, sent } = await open(page);
        await doublePress(page, button(ask), hasTouch, presses);
        expect(sent(sends), 'a later press answered the question').toBe(0);
        await expect(button(yes)).toBeVisible();
        await expect(button(KEEP)).toBeVisible();
        // A press of its own, over half a second later, still answers.
        await (hasTouch ? button(yes).tap() : button(yes).click());
        await expect(panel.getByRole('status').last()).toHaveText(done);
        expect(sent(sends)).toBe(1);
      });
    }

    for (const how of ['held down', 'pressed twice fast']) {
      test(`Enter ${how} on ${ask} only asks`, async ({ page }) => {
        const { panel, button, sent } = await open(page);
        if (how === 'held down') await heldEnter(page, button(ask));
        else {
          await button(ask).press('Enter');
          await page.waitForTimeout(80);
          await page.keyboard.press('Enter');
          await page.waitForTimeout(600);
        }
        expect(sent(sends), 'the key answered the question').toBe(0);
        await expect(button(yes)).toBeVisible();
        await expect(button(KEEP)).toBeVisible();
        expect(await focusInSight(page)).toBe(true);
        await button(yes).press('Enter');
        await expect(panel.getByRole('status').last()).toHaveText(done);
        expect(sent(sends)).toBe(1);
      });
    }

    test(`a double press on the way back from ${ask} presses nothing else`, async ({
      page,
      hasTouch,
    }) => {
      const { panel, button, sent } = await open(page);
      await button(ask).click();
      await page.waitForTimeout(600);
      await doublePress(page, button(KEEP), hasTouch);
      await expect(button(/^Yes,/)).toHaveCount(0);
      await expect(button(ask)).toBeVisible();
      await expect(panel.getByRole('heading', { name: 'Basma' })).toBeVisible();
      await expect(page).toHaveURL(/\/house#fellowship$/);
      await expect(panel.locator('input:focus')).toHaveCount(0);
      expect(sent('remove_friend') + sent('new_friend_code')).toBe(0);
    });
  }
});

test.describe('a friend’s house (task 3.2)', () => {
  test('their room as they arranged it: walk, sit, see their shelf, change nothing, go home', async ({
    page,
  }) => {
    const rpcs: string[] = [];
    page.on('request', (r) => {
      const name = /\/rpc\/(\w+)$/.exec(r.url())?.[1];
      if (name) rpcs.push(name);
    });
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({
        friends: [
          friendCard(BASMA, 'Basma', {
            title: 'Keyer',
            level: 5,
            ranks: ['morse:rank-listener'],
            achievements: ['first-light'],
            look: { gear: { pet: 'sand-cat' } },
            cozy: 7,
          }),
        ],
        homes: {
          [BASMA]: {
            ...STARTER,
            pieces: [...STARTER.pieces, { id: 'home-chair', at: [6, 1], facing: 'left' }],
          },
        },
      }),
    );
    await page.goto('/house#fellowship');
    await page.getByRole('link', { name: 'Visit Basma’s house' }).click();
    await expect(page).toHaveURL(new RegExp(`/house/visit/${BASMA}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Basma’s house');
    // Her room as she arranged it (task 7.9): her chair is there, and she stands by the window.
    const room = page.getByRole('group', { name: /^Basma’s room/ });
    const stage = page.locator('.corner__scene');
    await expect(room).toBeVisible();
    await expect(stage).toHaveAttribute('data-at', '0,4');
    await expect(stage).toHaveAttribute('data-host', 'still:6,0');
    await expect(stage.locator('g[data-friend="Basma"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Decorate' })).toHaveCount(0);
    const say = page.locator('.corner__said');
    const use = async (name: string) => {
      await page.getByRole('button', { name: 'In this room', exact: true }).click();
      await page
        .getByRole('navigation', { name: 'In this room' })
        .getByRole('button', { name })
        .click();
    };
    // Her cupboard and desk say a line and open nothing.
    for (const [piece, line] of [
      ['Cupboard', 'Their clothes, and the mirror. Not yours to open.'],
      ['Desk', 'Their ledger lies open. It’s theirs to read.'],
    ]) {
      await use(`${piece}: look`);
      await expect(say).toHaveText(line);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    // Her shelf shows her card.
    await use('Shelf: see their trophies');
    const shelf = page.getByRole('dialog', { name: 'Basma’s trophies' });
    await expect(shelf).toContainText('Level 5 · Keyer');
    await expect(shelf).toContainText('Their room: Snug');
    await expect(shelf.getByRole('region', { name: 'Trophies' })).toContainText('Listener');
    await expect(shelf).toContainText('First Light');
    await expect(shelf.getByRole('heading', { name: 'Gear' })).toHaveCount(0);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
    await shelf.getByRole('button', { name: 'Back to the room' }).click();
    // Her letterbox takes a note from the set (task 8.1): one a day, and a new one replaces it.
    await use('Letterbox: leave a note');
    const letterbox = page.getByRole('dialog', { name: 'Basma’s letterbox' });
    await letterbox.getByRole('button', { name: /The tea is very hot/ }).click();
    await expect(letterbox.getByRole('status')).toHaveText('Your note is in Basma’s letterbox.');
    await letterbox.getByRole('button', { name: /73.*Best regards/ }).click();
    await expect(letterbox.getByRole('button', { name: /73/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(letterbox.getByRole('button', { name: /The tea/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await letterbox.getByRole('button', { name: 'Back to the room' }).click();
    // Sit in her chair, put her lantern out (for you only), and greet her.
    await use('Lantern: light or put out');
    await expect(stage.locator('[data-piece="home:lantern"]')).toHaveCount(1);
    await expect(stage.locator('[data-piece="home:lantern"][data-state="lit"]')).toHaveCount(0);
    await use('Chair: sit down');
    await expect(stage).toHaveAttribute('data-seated', 'true', { timeout: 10_000 });
    // Her chair is on its saved square, [6, 1]: you got there from a square beside it.
    const [col = 0, row = 0] = ((await stage.getAttribute('data-at')) ?? '').split(',').map(Number);
    expect(Math.abs(col - 6) + Math.abs(row - 1)).toBeLessThanOrEqual(1);
    // Tap where she stands: the square under the window.
    const [x, y] = floorPoint(6.5, 0.5);
    const [sx, sy] = await stage.evaluate(
      (el, [px, py]) => {
        const to = (el as SVGSVGElement).getScreenCTM() as DOMMatrix;
        const p = new DOMPoint(px, py).matrixTransform(to);
        return [p.x, p.y] as const;
      },
      // At the chest, where her figure is painted.
      [x, y - 60] as const,
    );
    await page.mouse.click(sx, sy);
    await expect(say).toHaveText('Basma is glad you came by.');
    // Nothing of hers was saved; only the notes were sent, to her letterbox.
    expect(rpcs.filter((r) => r === 'save_home')).toEqual([]);
    expect(rpcs.filter((r) => r === 'leave_note')).toEqual(['leave_note', 'leave_note']);
    await page.getByRole('link', { name: '← Back to your house' }).click();
    await expect(page).toHaveURL(/\/house$/);
    await expect(page.getByRole('group', { name: /^Your room/ })).toBeVisible();
  });

  test('a house that can’t be reached says so, with the way back', async ({ page }) => {
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({ friends: [friendCard(BASMA, 'Basma')] }),
    );
    await page.route('**/rest/v1/rpc/home_of', (route) => route.fulfill({ status: 500, json: {} }));
    await page.goto(`/house/visit/${BASMA}`);
    await expect(page.getByRole('status').filter({ hasText: 'house' })).toHaveText(
      'Couldn’t reach this house just now.',
    );
    await expect(page.locator('.corner__scene')).toHaveCount(0);
    await page.getByRole('link', { name: 'Back to your house' }).click();
    await expect(page.getByRole('group', { name: /^Your room/ })).toBeVisible();
  });

  test('a note you left today is remembered, and her letterbox says so', async ({ page }) => {
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({ friends: [friendCard(BASMA, 'Basma')], left: { [BASMA]: 'cul' } }),
    );
    // An old link to the corner view opens the same house.
    await page.goto(`/house/visit/${BASMA}?view=corner`);
    await page.getByRole('button', { name: 'In this room', exact: true }).click();
    await page.getByRole('button', { name: 'Letterbox: leave a note' }).click();
    const letterbox = page.getByRole('dialog', { name: 'Basma’s letterbox' });
    await expect(letterbox.getByRole('status')).toHaveText(
      'Today you left Basma a note: See you later',
    );
    await expect(letterbox.getByRole('button', { name: /CUL/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('notes friends left are in your letterbox, and the feed says who stopped by', async ({
    page,
  }) => {
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({
        friends: [friendCard(BASMA, 'Basma')],
        notes: [
          { id: 2, from: BASMA, name: 'Basma', note: 'tea', day: '2026-11-02' },
          // A note this build doesn't know is left out, not shown as a code.
          { id: 1, from: BASMA, name: 'Basma', note: 'retired', day: '2026-11-01' },
        ],
        feed: [
          {
            id: -2,
            who: BASMA,
            name: 'Basma',
            me: false,
            kind: 'visit',
            detail: 'tea',
            day: '2026-11-02',
          },
        ],
      }),
    );
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel.getByRole('heading', { name: 'Notes in your letterbox' })).toBeVisible();
    const slips = panel.locator('.notes__slip');
    await expect(slips).toHaveCount(1);
    await expect(slips.first()).toContainText('Basma');
    await expect(slips.first().locator('bdi[lang="ar"]')).toHaveText('الشّاي سُخُن كْتير.');
    await expect(slips.first()).toContainText('The tea is very hot.');
    await page.goto('/notice-board');
    await expect(page.locator('.party-feed__line')).toHaveText(
      'Basma stopped by your room and left a note: الشّاي سُخُن كْتير. (The tea is very hot.)',
    );
  });

  test('someone who isn’t a friend finds the door closed', async ({ page }) => {
    await signedIn(page);
    await page.goto(`/house/visit/${CHEN}`);
    await expect(page.getByText('This door is closed.')).toBeVisible();
    await expect(page.getByRole('link', { name: '← Back to your house' })).toBeVisible();
    await expect(page.getByRole('link', { name: /^← / })).toHaveCount(1);
  });
});

// The answer to a pressed phrase stands at that phrase, in the window (#1397).
test.describe('leaving a note says in sight what became of it', () => {
  const SENDING = 'Sending…';
  const SENT = 'Your note is in Basma’s letterbox.';
  const FAILED = 'Couldn’t reach the letterbox just now. Try again in a moment.';
  const SILENT = 'Your note may not have been sent. Check your connection and try again.';
  const PHONE = { width: 390, height: 844, text: 100 };
  const SIZES = [
    PHONE,
    { width: 1280, height: 800, text: 100 },
    { width: 320, height: 568, text: 200 },
  ];

  /** Her letterbox, open, with `leave_note` answered by the test. */
  async function letterboxAt(
    page: Page,
    size: (typeof SIZES)[number],
    answer: (route: Route) => unknown,
    name = 'Basma',
    left: Record<string, string> = {},
  ) {
    await page.clock.install();
    const extras = withFellowship({ friends: [friendCard(BASMA, name)], left });
    await signedIn(page, [], [], undefined, [], extras);
    await page.route('**/rest/v1/rpc/leave_note', answer);
    await page.setViewportSize(size);
    await page.goto(`/house/visit/${BASMA}`);
    await expect(page.locator('.corner__scene')).toBeVisible();
    if (size.text !== 100) {
      await page.addStyleTag({ content: `:root { font-size: ${size.text}% !important; }` });
    }
    await page.getByRole('button', { name: 'In this room', exact: true }).click();
    await page.getByRole('button', { name: 'Letterbox: leave a note' }).click();
    const box = page.getByRole('dialog', { name: `${name}’s letterbox` });
    // Just opened, it takes no press for half a second (panels.tsx).
    await expect(box.locator('.notes__pick').first()).toBeVisible();
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    return { box, phrases: box.locator('.notes__pick') };
  }

  /** `words` are wholly in the window, straight under `phrase`, with nothing on top. */
  async function seenAt(box: Locator, phrase: Locator, words: string) {
    const line = box.getByText(words, { exact: true }).filter({ visible: true }).first();
    await expect(line).toBeInViewport({ ratio: 1 });
    const [a, b] = [await phrase.boundingBox(), await line.boundingBox()];
    if (!a || !b) throw new Error('not drawn');
    expect(b.y - (a.y + a.height)).toBeGreaterThanOrEqual(0);
    expect(b.y - (a.y + a.height)).toBeLessThan(16);
    expect(
      await line.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }),
    ).toBe(true);
    await expect(box.getByRole('status')).toHaveText(words);
  }

  const nth = (held: Route[], i: number): Route => {
    const route = held[i];
    if (!route) throw new Error(`no try ${i}`);
    return route;
  };

  const rect = (of: Locator) => of.evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);

  const shot = async (page: Page, name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
  };

  for (const size of SIZES) {
    const at = `at ${size.width}x${size.height}, ${size.text}% text`;

    for (const [outcome, words, answer] of [
      ['sent', SENT, (route: Route) => route.fulfill({ json: null })],
      ['failed', FAILED, (route: Route) => route.fulfill({ status: 500, json: {} })],
      ['offline', FAILED, (route: Route) => route.abort('internetdisconnected')],
    ] as const) {
      test(`${outcome}: the first and last phrase, ${at}`, async ({ page }) => {
        let release = () => {};
        const { box, phrases } = await letterboxAt(page, size, async (route) => {
          await new Promise<void>((r) => (release = r));
          await answer(route);
        });
        for (const phrase of [phrases.first(), phrases.last()]) {
          await phrase.click();
          await seenAt(box, phrase, SENDING);
          if (size.width === 390) await shot(page, 'sending');
          release();
          await seenAt(box, phrase, words);
          await expect(phrase).toBeFocused();
          if (size.width === 390) await shot(page, outcome);
        }
      });
    }

    test(`no answer: the first and last phrase, ${at}`, async ({ page }) => {
      const { box, phrases } = await letterboxAt(page, size, () => {});
      for (const phrase of [phrases.first(), phrases.last()]) {
        await phrase.click();
        await seenAt(box, phrase, SENDING);
        await page.clock.fastForward(10_000);
        await seenAt(box, phrase, SILENT);
        await expect(phrase).not.toHaveAttribute('aria-disabled', 'true');
        await expect(phrase).toBeEnabled();
        if (size.width === 390) await shot(page, 'no-answer');
      }
    });
  }

  test('an answer after ten seconds tells the truth', async ({ page }) => {
    const held: Route[] = [];
    const { box, phrases } = await letterboxAt(page, PHONE, (route) => void held.push(route));
    const [first, last] = [phrases.first(), phrases.last()];
    await first.click();
    await expect.poll(() => held.length).toBe(1);
    await page.clock.fastForward(10_000);
    await expect(box.getByRole('status')).toHaveText(SILENT);
    await nth(held, 0).fulfill({ json: null });
    await seenAt(box, first, SENT);
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    // And one that failed after all says that.
    await last.click();
    await expect.poll(() => held.length).toBe(2);
    await page.clock.fastForward(10_000);
    await expect(box.getByRole('status')).toHaveText(SILENT);
    await nth(held, 1).fulfill({ status: 500, json: {} });
    await seenAt(box, last, FAILED);
    await expect(first).toHaveAttribute('aria-pressed', 'true');
  });

  test('an old try that lands over a newer one is told as it now is', async ({ page }) => {
    const held: Route[] = [];
    const { box, phrases } = await letterboxAt(page, PHONE, (route) => void held.push(route));
    const [first, last] = [phrases.first(), phrases.last()];
    await first.click();
    await page.clock.fastForward(10_000);
    await last.click();
    await expect.poll(() => held.length).toBe(2);
    // The database takes the newer one first, and the older one after it.
    await nth(held, 1).fallback();
    await expect(box.getByRole('status')).toHaveText(SENT);
    await nth(held, 0).fallback();
    await seenAt(box, last, 'Today you left Basma a note: The tea is very hot.');
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(last).toHaveAttribute('aria-pressed', 'false');
  });

  test('an old try that lands while a newer one is on its way leaves its words', async ({
    page,
  }) => {
    const held: Route[] = [];
    const { box, phrases } = await letterboxAt(page, PHONE, (route) => void held.push(route));
    const [first, last] = [phrases.first(), phrases.last()];
    await first.click();
    await page.clock.fastForward(10_000);
    await last.click();
    await expect.poll(() => held.length).toBe(2);
    await nth(held, 0).fallback();
    // What was saved has been read: the old phrase is marked.
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await seenAt(box, last, SENDING);
    await nth(held, 1).fallback();
    await seenAt(box, last, SENT);
    await expect(last).toHaveAttribute('aria-pressed', 'true');
    await expect(first).toHaveAttribute('aria-pressed', 'false');
  });

  test('what was read before a newer try was answered is not told', async ({ page }) => {
    const held: Route[] = [];
    const { box, phrases } = await letterboxAt(page, PHONE, (route) => void held.push(route));
    const reads: Route[] = [];
    await page.route('**/rest/v1/rpc/my_note_for', (route) => void reads.push(route));
    const [first, last] = [phrases.first(), phrases.last()];
    await first.click();
    await page.clock.fastForward(10_000);
    await last.click();
    await expect.poll(() => held.length).toBe(2);
    await nth(held, 0).fallback();
    await expect.poll(() => reads.length).toBe(1);
    await nth(held, 1).fallback();
    await expect(box.getByRole('status')).toHaveText(SENT);
    const read = page.waitForResponse('**/rest/v1/rpc/my_note_for');
    await nth(reads, 0).fulfill({ json: 'tea' }); // the first phrase, as it was before the newer try
    await (await read).finished();
    // Two frames, for the page to have drawn what it made of it.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    await expect(box.getByRole('status')).toHaveText(SENT);
    await expect(last).toHaveAttribute('aria-pressed', 'true');
    await expect(first).toHaveAttribute('aria-pressed', 'false');
  });

  for (const size of SIZES) {
    test(`the long words of an old try that lands move nothing, at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      const name = 'Wilhelmina Featherstonehaugh-Cholmondley'; // 40, the longest a name can be
      const held: Route[] = [];
      const { box, phrases } = await letterboxAt(
        page,
        size,
        (route) => void held.push(route),
        name,
      );
      const long = phrases.filter({ hasText: 'I sat a while by your window.' });
      const last = phrases.last();
      await long.click();
      await page.clock.fastForward(10_000);
      await last.click();
      await expect.poll(() => held.length).toBe(2);
      await nth(held, 1).fallback();
      const sent = `Your note is in ${name}’s letterbox.`;
      await expect(box.getByRole('status')).toHaveText(sent);
      const tops = () =>
        phrases.evaluateAll((all) => all.map((el) => el.getBoundingClientRect().y));
      const before = await tops();
      const height = () => box.locator('.notes__list').evaluate((el) => el.scrollHeight);
      const tall = await height();
      await nth(held, 0).fallback();
      await seenAt(box, last, `Today you left ${name} a note: I sat a while by your window.`);
      expect(await tops()).toEqual(before);
      expect(await height()).toBe(tall);
    });
  }

  test('the same phrase pressed again is answered in sight', async ({ page }) => {
    let release = () => {};
    const { box, phrases } = await letterboxAt(page, PHONE, async (route) => {
      await new Promise<void>((r) => (release = r));
      await route.fulfill({ status: 500, json: {} });
    });
    const phrase = phrases.nth(5);
    await phrase.click();
    await seenAt(box, phrase, SENDING);
    release();
    await seenAt(box, phrase, FAILED);
    // Scrolled away, then back until only its top shows at the foot.
    await phrase.evaluate((el) => {
      el.scrollIntoView({ block: 'end' });
      const panel = el.closest('.room-panel');
      if (panel) panel.scrollTop -= el.getBoundingClientRect().height - 16;
    });
    const at = await rect(phrase);
    const [x, y] = [at.x + at.width / 2, at.y + 8];
    await page.mouse.click(x, y);
    await seenAt(box, phrase, SENDING);
    // What is under the finger now is never another phrase.
    expect(
      await phrase.evaluate(
        (el, [px, py]) => {
          const under = document.elementFromPoint(px, py)?.closest('.notes__pick');
          return !under || under === el;
        },
        [x, y] as const,
      ),
    ).toBe(true);
    release();
    await seenAt(box, phrase, FAILED);
  });

  for (const size of SIZES) {
    test(`no phrase moves once it is pressed, at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      let release = () => {};
      const { box, phrases } = await letterboxAt(page, size, async (route) => {
        await new Promise<void>((r) => (release = r));
        await route.fulfill({ json: null });
      });
      const tops = () =>
        phrases.evaluateAll((all) => all.map((el) => el.getBoundingClientRect().y));
      // Where each sits in the list, which no scrolling changes.
      const places = () =>
        phrases.evaluateAll((all) => all.map((el) => (el as HTMLElement).offsetTop));
      // Second, then a later one, then an earlier one: the line leaves one place for another.
      for (const i of [1, 3, 0]) {
        const phrase = phrases.nth(i);
        const before = await places();
        await phrase.click();
        await seenAt(box, phrase, SENDING);
        // It and those above keep their places: only the window may move, to show the line.
        expect((await places()).slice(0, i + 1)).toEqual(before.slice(0, i + 1));
        const sending = await tops();
        release();
        await seenAt(box, phrase, SENT);
        expect(await tops()).toEqual(sending);
      }
    });
  }

  // A phrase at the foot of the window, whole or only its top: the line scrolls the list.
  for (const shown of [1000, 16]) {
    test(`a second tap on the same spot never sends another phrase (${shown}px shown)`, async ({
      page,
    }) => {
      const sent: unknown[] = [];
      const { box, phrases } = await letterboxAt(page, PHONE, (route) => {
        sent.push(route.request().postDataJSON().p_note);
        return route.fulfill({ json: null });
      });
      const phrase = phrases.nth(5);
      await phrase.evaluate((el, px) => {
        el.scrollIntoView({ block: 'end' });
        const hidden = Math.max(0, el.getBoundingClientRect().height - px);
        const panel = el.closest('.room-panel');
        if (panel) panel.scrollTop -= hidden;
      }, shown);
      const at = await rect(phrase);
      const [x, y] = [at.x + at.width / 2, Math.min(at.y + at.height, 844) - 3];
      await page.mouse.click(x, y);
      await seenAt(box, phrase, SENT);
      expect((await rect(phrase)).y).toBeLessThan(at.y);
      // What is under the finger now: this phrase, its line or nothing, never another phrase.
      expect(
        await phrase.evaluate(
          (el, [px, py]) => {
            const under = document.elementFromPoint(px, py)?.closest('.notes__pick');
            return !under || under === el;
          },
          [x, y] as const,
        ),
      ).toBe(true);
      await page.mouse.click(x, y);
      await seenAt(box, phrase, SENT);
      expect(new Set(sent).size).toBe(1);
    });
  }

  // The small finds (#1433).
  const reopen = async (page: Page, box: Locator) => {
    await box.getByText('← Back to the room').click();
    await expect(box).toHaveCount(0);
    await page.getByRole('button', { name: 'Letterbox: leave a note' }).click();
    await expect(box.locator('.notes__pick').first()).toBeVisible();
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  };

  for (const [width, height, text, name] of [
    [390, 844, 200, 'Christopher Robinson'],
    [320, 568, 100, 'Wilhelmina Featherstonehaugh-Cholmondley'],
  ] as const) {
    test(`a double tap at the end of the list sends one note, at ${width}x${height}, ${text}% text`, async ({
      page,
      hasTouch,
    }) => {
      const sent: unknown[] = [];
      const { box, phrases } = await letterboxAt(
        page,
        { width, height, text },
        (route) => {
          sent.push(route.request().postDataJSON().p_note);
          return route.fulfill({ json: null });
        },
        name,
        { [BASMA]: 'window' },
      );
      await expect(box.getByRole('status')).toHaveText(
        `Today you left ${name} a note: I sat a while by your window.`,
      );
      await box.evaluate((el) => (el.scrollTop = el.scrollHeight));
      await doublePress(page, phrases.filter({ hasText: 'I liked your room.' }), hasTouch);
      await expect(box.getByRole('status')).toHaveText(`Your note is in ${name}’s letterbox.`);
      expect([...new Set(sent)]).toEqual(['liked']);
    });
  }

  for (const size of [
    { width: 390, height: 844, text: 200 },
    { width: 320, height: 568, text: 100 },
    { width: 844, height: 390, text: 100 },
  ]) {
    test(`a phrase tapped at the top is answered clear of the way back, at ${size.width}x${size.height}, ${size.text}% text`, async ({
      page,
    }) => {
      const sent: unknown[] = [];
      const { box, phrases } = await letterboxAt(page, size, (route) => {
        sent.push(route.request().postDataJSON().p_note);
        return route.fulfill({ json: null });
      });
      const phrase = phrases.filter({ hasText: /The weather.s nice today\./ });
      // Scrolled until only its last 30px show at the top, under and beside the way back.
      await phrase.evaluate((el) => {
        const panel = el.closest('.room-panel');
        if (panel) panel.scrollTop += el.getBoundingClientRect().bottom - 30;
      });
      const [at, back] = [await rect(phrase), await rect(box.locator('.room-panel__close'))];
      const [x, y] = [(back.right + at.right) / 2, 20];
      expect(x).toBeGreaterThan(back.right);
      await page.mouse.click(x, y);
      const line = box.getByText(SENT, { exact: true }).filter({ visible: true }).first();
      await expect(line).toBeVisible();
      // Points along its first line of words that something else is drawn over, of 9.
      const covered = () =>
        line.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const [first] = range.getClientRects();
          if (!first) return 9;
          let n = 0;
          for (const across of [0.02, 0.3, 0.6]) {
            for (const down of [0.15, 0.5, 0.85]) {
              const on = document.elementFromPoint(
                first.x + first.width * across,
                first.y + first.height * down,
              );
              if (!el.contains(on)) n++;
            }
          }
          return n;
        });
      await expect.poll(covered).toBe(0);
      // And the list having moved, a second tap there sends no other phrase.
      await page.mouse.click(x, y);
      await page.waitForTimeout(600);
      expect([...new Set(sent)]).toEqual(['weather']);
    });
  }

  // Without that room the list slides up as the line goes: under a second tap, on touch.
  test('the “Today you left” line keeps its room at the first press', async ({ page }) => {
    const { box, phrases } = await letterboxAt(page, PHONE, () => {}, 'Basma', {
      [BASMA]: 'window',
    });
    await expect(box.getByRole('status')).toContainText('Today you left Basma a note');
    const height = () => box.evaluate((el) => [el.scrollHeight, el.clientHeight] as const);
    const [before, window] = await height();
    // It scrolls, so its height is what is in it.
    expect(before).toBeGreaterThan(window);
    await phrases.first().click();
    await expect(box.getByRole('status')).toHaveText(SENDING);
    const [button, answer] = [
      await rect(phrases.first()),
      await rect(box.locator('.notes__answer')),
    ];
    // All that is new is the answer and the gap over it. `scrollHeight` is a whole number.
    const grown = (await height())[0] - before;
    expect(Math.abs(grown - (answer.bottom - button.bottom))).toBeLessThan(1);
  });

  test('opened again, it claims no note until the letterbox has answered', async ({ page }) => {
    const { box, phrases } = await letterboxAt(
      page,
      PHONE,
      (route) => route.fulfill({ json: null }),
      'Basma',
      { [BASMA]: 'window' },
    );
    await expect(box.getByRole('status')).toContainText('Today you left Basma a note');
    // As in a tab left open overnight, on a line that is slow or gone.
    let asked = 0;
    await page.route('**/rest/v1/rpc/my_note_for', () => void asked++);
    await reopen(page, box);
    await expect.poll(() => asked).toBeGreaterThan(0);
    await expect(box.getByRole('status')).toHaveText('');
    await expect(phrases.and(box.locator('[aria-pressed="true"]'))).toHaveCount(0);
  });

  test('a double tap on one phrase sends it once', async ({ page, hasTouch }) => {
    const sent: unknown[] = [];
    const { box, phrases } = await letterboxAt(page, PHONE, (route) => {
      sent.push(route.request().postDataJSON().p_note);
      return route.fulfill({ json: null });
    });
    await doublePress(page, phrases.first(), hasTouch);
    await expect(box.getByRole('status')).toHaveText(SENT);
    expect(sent).toHaveLength(1);
  });

  test('the status line is there to be heard before a note is pressed', async ({ page }) => {
    let release = () => {};
    const { box, phrases } = await letterboxAt(page, PHONE, async (route) => {
      await new Promise<void>((r) => (release = r));
      await route.fulfill({ json: null });
    });
    // A screen reader reads out changes to a status it already has, not one that arrives with them.
    await expect(box.getByRole('status')).toHaveCount(1);
    await expect(box.getByRole('status')).toHaveText('');
    await phrases.first().click();
    await expect(box.getByRole('status')).toHaveText(SENDING);
    release();
    await expect(box.getByRole('status')).toHaveText(SENT);
  });

  test('back to the room and in again while a note is on its way, it still says Sending', async ({
    page,
  }) => {
    const held: Route[] = [];
    const { box, phrases } = await letterboxAt(page, PHONE, (route) => void held.push(route));
    await phrases.nth(1).click();
    await expect.poll(() => held.length).toBe(1);
    await reopen(page, box);
    await expect(box.getByRole('status')).toHaveText(SENDING);
    await nth(held, 0).fallback();
    await expect(box.getByRole('status')).toContainText('Basma');
    await expect(box.getByRole('status')).not.toHaveText(SENDING);
    await expect(phrases.nth(1)).toHaveAttribute('aria-pressed', 'true');
  });

  test('a note that lands late, after leaving and coming back, is not told as another', async ({
    page,
  }) => {
    const held: Route[] = [];
    const { box, phrases } = await letterboxAt(page, PHONE, (route) => void held.push(route));
    await phrases.nth(1).click();
    await expect.poll(() => held.length).toBe(1);
    await reopen(page, box);
    // Forced: whether it takes this press while the first is still out is left to the fix.
    await phrases.nth(2).click({ force: true });
    await page.waitForTimeout(600);
    // The newest lands first and the oldest last: what the database keeps is that one.
    let saved = '';
    for (const route of [...held].reverse()) {
      saved = route.request().postDataJSON().p_note;
      const answered = page.waitForResponse((r) => r.request() === route.request());
      await route.fallback();
      await (await answered).finished();
    }
    const kept = phrases.nth(NOTES.findIndex((n) => n.id === saved));
    await expect(kept).toHaveAttribute('aria-pressed', 'true');
    await expect(box.locator('.notes__pick[aria-pressed="true"]')).toHaveCount(1);
    const words = NOTES.find((n) => n.id === saved)?.english;
    // The status may say it was sent, but never name another note.
    await expect(box.getByRole('status')).toHaveText(
      new RegExp(`^(${SENT}|Today you left Basma a note: ${words})$`),
    );
  });

  test('a keyboard sees where it is on the pressed phrase', async ({ page }) => {
    const { box, phrases } = await letterboxAt(page, PHONE, (route) =>
      route.fulfill({ json: null }),
    );
    /** Pixels that change by 3:1 as the keyboard’s focus comes, in lines of 1px around it. */
    const ringOn = async (i: number) => {
      const phrase = phrases.nth(i);
      const focus = async () => {
        await phrases.nth(i - 1).focus();
        await page.keyboard.press('Tab');
        await expect(phrase).toBeFocused();
      };
      await focus();
      await page.mouse.move(0, 0);
      const r = await rect(phrase);
      const clip = { x: r.x - 8, y: r.y - 8, width: r.width + 16, height: r.height + 16 };
      const on = await pixels(phrase, clip);
      // The dialog keeps the focus, so it is sent to the way back, far from the phrase.
      await box
        .locator('.room-panel__close')
        .evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
      const off = await pixels(phrase, clip);
      let changed = 0;
      for (let p = 0; p < on.data.length; p += 4) {
        if (ratio(on.data.slice(p, p + 3), off.data.slice(p, p + 3)) >= 3) changed++;
      }
      const scale = on.width / clip.width;
      return changed / (2 * (r.width + r.height) * scale * scale);
    };
    // The measure itself: a phrase not pressed shows its focus today.
    expect(await ringOn(3)).toBeGreaterThanOrEqual(1);
    await phrases.nth(1).focus();
    await page.keyboard.press('Enter');
    await seenAt(box, phrases.nth(1), SENT);
    expect(await ringOn(1)).toBeGreaterThanOrEqual(1);
  });
});

test.describe('the party feed and sharing (task 3.3)', () => {
  const ME = '00000000-0000-0000-0000-00000000000a';
  const feed = [
    {
      id: 3,
      who: BASMA,
      name: 'Basma',
      me: false,
      kind: 'rank',
      detail: 'morse:rank-keyer',
      day: '2026-11-02',
    },
    { id: 2, who: ME, name: 'Adam', me: true, kind: 'streak', detail: '7', day: '2026-11-01' },
    {
      id: 1,
      who: BASMA,
      name: 'Basma',
      me: false,
      kind: 'achievement',
      detail: 'first-light',
      day: '2026-10-28',
    },
  ];

  test('friends’ milestones are pinned on the Notice Board, newest first', async ({ page }) => {
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({ friends: [friendCard(BASMA, 'Basma')], feed }),
    );
    await page.goto('/notice-board');
    const news = page.getByRole('region', { name: 'Word in the square' });
    await expect(news.getByRole('listitem')).toHaveText([
      'Basma took the rank of Keyer at the Signal Tower.Today',
      'You kept a 7-day streak.Yesterday',
      'Basma earned First Light.Oct 28',
    ]);
  });

  test('a player with no friends sees no feed and no sharing switch', async ({ page }) => {
    await signedIn(page, [], [], undefined, [], withFellowship({ feed }));
    await page.goto('/notice-board');
    // The day's quests are on the board; the feed isn't.
    await expect(page.locator('.notice-board .hud__quests')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Word in the square' })).toHaveCount(0);
    await page.goto('/');
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('switch', { name: 'Clicks and chimes' })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Share my milestones' })).toHaveCount(0);
    // Nor a heading over nothing: they can't invite either.
    await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Friends' })).toHaveCount(0);
  });

  test('a player with a friend can stop sharing their milestones', async ({ page }) => {
    const profileUpdates: unknown[] = [];
    await signedIn(
      page,
      profileUpdates,
      [],
      undefined,
      [],
      withFellowship({ friends: [friendCard(BASMA, 'Basma')] }),
    );
    await page.goto('/');
    await page.getByRole('link', { name: 'Settings' }).click();
    const share = page.getByRole('switch', { name: 'Share my milestones' });
    await expect(share).toBeChecked();
    await share.click();
    await expect(share).not.toBeChecked();
    await expect.poll(() => profileUpdates).toContainEqual({ share_milestones: false });
  });
});

test.describe('friends in the square (task 3.3)', () => {
  test('friends stand in the square, and each one is a way to their house', async ({
    page,
  }, info) => {
    test.skip(info.project.name === 'phone', 'on a phone the square pans; one viewport is enough');
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({ friends: [friendCard(BASMA, 'Basma'), friendCard(CHEN, 'Chen')] }),
    );
    await page.goto('/');
    const basma = page.getByRole('link', { name: 'Basma, a friend: visit their house' });
    await expect(basma).toBeVisible();
    await expect(page.locator('.city__friend')).toHaveCount(2);
    await basma.click();
    await expect(page).toHaveURL(new RegExp(`/house/visit/${BASMA}$`));
  });

  test('a player with no friends has the square to themself', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    await expect(page.locator('a.city__place').first()).toBeVisible();
    await page.waitForTimeout(700);
    await expect(page.locator('.city__friend')).toHaveCount(0);
  });
});
